// Shared by apps/android and apps/field-android: version numbers and release signing.
//
// The app's build file sets extra["releaseEnvPrefix"] (CIVILSUITS or FIELD) and then applies this.
// Results, as project extras:
//   appVersionCode (Int), appVersionName (String)
//   releaseSigning (Map with storeFile, storePassword, keyAlias, keyPassword; empty = no key given)
//
// Version: version.properties next to the app's settings.gradle.kts. CI may override it with the
// environment variables APP_VERSION_CODE and APP_VERSION_NAME.
//
// Signing key: never in this repository. Give either
//   <PREFIX>_KEYSTORE_PROPERTIES = path of a keystore.properties file outside the repository
//     (or the Gradle property -PkeystoreProperties=<path>), with the keys storeFile,
//     storePassword, keyAlias, keyPassword; or
//   <PREFIX>_KEYSTORE_PATH, <PREFIX>_KEYSTORE_PASSWORD, <PREFIX>_KEY_ALIAS, <PREFIX>_KEY_PASSWORD.
// Without a key, debug builds and demo APKs still build; bundleRelease (the Play upload) stops.
import java.util.Properties

val prefix = extra["releaseEnvPrefix"] as String
val repoRoot: File = rootDir.canonicalFile.parentFile.parentFile

fun env(name: String): String? = providers.environmentVariable(name).orNull?.trim()?.ifEmpty { null }

fun loadProperties(file: File) = Properties().apply { file.inputStream().use { load(it) } }

// ------------------------------------------------------------------ version

val versionFile = loadProperties(rootProject.file("version.properties"))
val code = env("APP_VERSION_CODE") ?: versionFile.getProperty("versionCode").trim()
extra["appVersionCode"] = code.toIntOrNull()?.takeIf { it in 1..2_100_000_000 }
    ?: throw GradleException("versionCode must be a whole number from 1 to 2100000000, but is '$code'.")
extra["appVersionName"] = env("APP_VERSION_NAME") ?: versionFile.getProperty("versionName").trim()

// ------------------------------------------------------------------ signing

val problems = mutableListOf<String>()
val signing = mutableMapOf<String, String>()

fun outsideRepo(file: File, what: String) {
    if (file.canonicalFile.startsWith(repoRoot)) problems += "$what is inside the repository ($file). Keep it outside."
}

val propertiesPath = providers.gradleProperty("keystoreProperties").orNull?.trim()?.ifEmpty { null }
    ?: env("${prefix}_KEYSTORE_PROPERTIES")
val keystorePath = env("${prefix}_KEYSTORE_PATH")
if (propertiesPath != null) {
    val file = File(propertiesPath)
    if (!file.isAbsolute) {
        problems += "The keystore.properties path must be a full path, but is '$propertiesPath'."
    } else if (!file.isFile) {
        problems += "keystore.properties was not found at $file."
    } else {
        outsideRepo(file, "keystore.properties")
        val values = loadProperties(file)
        for (key in listOf("storeFile", "storePassword", "keyAlias", "keyPassword")) {
            val value = values.getProperty(key)?.trim().orEmpty()
            if (value.isEmpty()) problems += "'$key' is missing in $file."
            signing[key] = value
        }
    }
} else if (keystorePath != null) {
    signing["storeFile"] = keystorePath
    for ((key, name) in listOf("storePassword" to "KEYSTORE_PASSWORD", "keyAlias" to "KEY_ALIAS", "keyPassword" to "KEY_PASSWORD")) {
        val value = env("${prefix}_$name")
        if (value == null) problems += "The environment variable ${prefix}_$name is missing."
        signing[key] = value.orEmpty()
    }
}
signing["storeFile"]?.takeIf { it.isNotEmpty() }?.let { path ->
    val file = File(path)
    if (!file.isAbsolute) {
        problems += "storeFile must be a full path, but is '$path' (in a properties file on Windows write C:/keys/app.jks)."
    } else if (!file.isFile) {
        problems += "The keystore was not found at $file."
    } else {
        outsideRepo(file, "The keystore")
    }
}
extra["releaseSigning"] = if (problems.isEmpty()) signing.toMap() else emptyMap<String, String>()

// Android Studio's "Generate Signed App Bundle" window hands the key over by itself.
val signedByStudio = providers.gradleProperty("android.injected.signing.store.file").isPresent
val keyGiven = signing.isNotEmpty() || signedByStudio
val app = path
gradle.taskGraph.whenReady {
    val names = allTasks.filter { it.path.startsWith("$app:") }.map { it.name }.toSet()
    val bundle = "bundleRelease" in names || "signReleaseBundle" in names
    val release = bundle || "packageRelease" in names
    if (release && problems.isNotEmpty() && !signedByStudio) {
        throw GradleException("Release signing is set up incompletely:\n  - " + problems.joinToString("\n  - "))
    }
    if (bundle && !keyGiven) {
        throw GradleException(
            "No release signing key was given, so the Play bundle was not built. It is never signed with the debug key.\n" +
                "Set ${prefix}_KEYSTORE_PROPERTIES to the full path of your keystore.properties (outside the repository).\n" +
                "See docs/play-store/build-on-laptop.md.",
        )
    }
}
