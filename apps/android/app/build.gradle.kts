// Trusted Web Activity wrapper: the Android app opens the Civil Suits web app full-screen.
// All logic, auth and data stay on the web app; this module only ships a launcher.
plugins {
    id("com.android.application")
}

extra["releaseEnvPrefix"] = "CIVILSUITS"
apply(from = "../../play-release.gradle.kts") // version and release signing

@Suppress("UNCHECKED_CAST")
val releaseSigning = extra["releaseSigning"] as Map<String, String>
val appVersionCode = extra["appVersionCode"] as Int
val appVersionName = extra["appVersionName"] as String

android {
    namespace = "com.promenix.civilsuits"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.promenix.civilsuits"
        minSdk = 24
        targetSdk = 36
        versionCode = appVersionCode
        versionName = appVersionName
    }

    signingConfigs {
        if (releaseSigning.isNotEmpty()) {
            create("release") {
                storeFile = file(releaseSigning.getValue("storeFile"))
                storePassword = releaseSigning.getValue("storePassword")
                keyAlias = releaseSigning.getValue("keyAlias")
                keyPassword = releaseSigning.getValue("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            // Null without a key: assembleRelease is then unsigned and bundleRelease stops.
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.5.0")
}
