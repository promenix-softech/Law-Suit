// Civil Suits Field: the field-staff app (native Android, Jetpack Compose).
// Talks to the Civil Suits tasks table and case-files storage over Supabase REST with the public
// (publishable) key; every read and write is limited by row-level security in the database.
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

// Public values (safe to ship): project URL and publishable key. Override with -P for another project.
val supabaseUrl: String = providers.gradleProperty("fieldSupabaseUrl")
    .orElse("https://ohdtudvmcahdnqnhfqzp.supabase.co").get()
val supabaseKey: String = providers.gradleProperty("fieldSupabaseKey")
    .orElse("sb_publishable_ZxAuBUGBaYDY7d8InA65iQ_AOxOAYad").get()

// Public address of the privacy policy page; Google Play wants it reachable inside the app too.
// Empty until the page is live: the links are then hidden.
val privacyPolicyUrl: String = providers.gradleProperty("fieldPrivacyPolicyUrl").orElse("").get()
if (privacyPolicyUrl.isEmpty()) logger.warn("fieldPrivacyPolicyUrl is not set: this build shows no privacy policy link.")

// Store screenshots only: lets a debug build be captured. Release builds always block screenshots.
val allowScreenshots: Boolean = providers.gradleProperty("fieldAllowScreenshots").orNull == "true"

extra["releaseEnvPrefix"] = "FIELD"
apply(from = "../../play-release.gradle.kts") // version and release signing

@Suppress("UNCHECKED_CAST")
val releaseSigning = extra["releaseSigning"] as Map<String, String>
val appVersionCode = extra["appVersionCode"] as Int
val appVersionName = extra["appVersionName"] as String

android {
    namespace = "com.promenix.civilsuitsfield"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.promenix.civilsuitsfield"
        minSdk = 26
        targetSdk = 36
        versionCode = appVersionCode
        versionName = appVersionName
        buildConfigField("String", "SUPABASE_URL", "\"$supabaseUrl\"")
        buildConfigField("String", "SUPABASE_KEY", "\"$supabaseKey\"")
        buildConfigField("String", "PRIVACY_POLICY_URL", "\"$privacyPolicyUrl\"")
        buildConfigField("boolean", "ALLOW_SCREENSHOTS", "false")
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
        debug {
            buildConfigField("boolean", "ALLOW_SCREENSHOTS", "$allowScreenshots")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // Without a key only a demo APK (assembleRelease) gets the debug key; bundleRelease stops.
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }

    lint {
        abortOnError = false
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-core")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.fragment:fragment-ktx:1.8.5")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.biometric:biometric:1.1.0")
    implementation("androidx.exifinterface:exifinterface:1.3.7")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}
