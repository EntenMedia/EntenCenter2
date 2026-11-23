plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
    id("com.google.gms.google-services")
}

android {
    namespace = "de.entencenter.app"
    compileSdk = 35

    val ciVersionCode = System.getenv("ANDROID_VERSION_CODE")?.toIntOrNull()
        ?: System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull()?.let { 100 + it }
        ?: 100
    val ciVersionName = System.getenv("ANDROID_VERSION_NAME")?.takeIf { it.isNotBlank() }
        ?: System.getenv("GITHUB_RUN_NUMBER")?.takeIf { it.isNotBlank() }?.let { "1.0.$it" }
        ?: "1.0.0"

    defaultConfig {
        applicationId = "de.entencenter.app.release"
        minSdk = 24
        targetSdk = 35
        versionCode = ciVersionCode
        versionName = ciVersionName
    }

    fun envOrNull(vararg keys: String): String? =
        keys.asSequence()
            .mapNotNull { System.getenv(it)?.trim() }
            .firstOrNull { it.isNotEmpty() }

    val envKeystorePath = envOrNull("KEYSTORE_PATH", "ANDROID_KEYSTORE_PATH")
        ?.takeIf { file(it).exists() }
    val bundledReleaseKeystore = file("keystore/entencenter-release.p12")
    val resolvedReleaseKeystore = when {
        envKeystorePath != null -> file(envKeystorePath)
        bundledReleaseKeystore.exists() -> bundledReleaseKeystore
        else -> null
    }
    val keystorePassword = envOrNull("KEYSTORE_PASSWORD", "ANDROID_KEYSTORE_PASSWORD")
        ?: if (resolvedReleaseKeystore != null) "meinSicheresPasswort123" else null
    val releaseKeyAlias = envOrNull("KEY_ALIAS", "ANDROID_KEY_ALIAS")
        ?: if (resolvedReleaseKeystore != null) "my-app-alias" else null
    val releaseKeyPassword = envOrNull("KEY_PASSWORD", "ANDROID_KEY_PASSWORD")
        ?: keystorePassword
    val releaseKeystoreType = envOrNull("KEYSTORE_TYPE", "ANDROID_KEYSTORE_TYPE")
        ?: if (resolvedReleaseKeystore?.extension?.lowercase() in listOf("p12", "pfx")) "PKCS12" else null
    val hasReleaseSigning =
        resolvedReleaseKeystore != null &&
            resolvedReleaseKeystore.exists() &&
            !keystorePassword.isNullOrBlank() &&
            !releaseKeyAlias.isNullOrBlank() &&
            !releaseKeyPassword.isNullOrBlank()

    val envDebugKeystorePath = envOrNull("DEBUG_KEYSTORE_PATH", "ANDROID_DEBUG_KEYSTORE_PATH")
        ?.takeIf { file(it).exists() }
    val bundledDebugKeystore = file("keystore/entencenter-debug.p12")
    val resolvedDebugKeystore = when {
        envDebugKeystorePath != null -> file(envDebugKeystorePath)
        bundledDebugKeystore.exists() -> bundledDebugKeystore
        else -> null
    }
    val debugKeystorePassword = envOrNull("DEBUG_KEYSTORE_PASSWORD") ?: "android"
    val debugKeyAlias = envOrNull("DEBUG_KEY_ALIAS") ?: "androiddebugkey"
    val debugKeyPassword = envOrNull("DEBUG_KEY_PASSWORD") ?: debugKeystorePassword
    val debugKeystoreType = envOrNull("DEBUG_KEYSTORE_TYPE")
        ?: if (resolvedDebugKeystore?.extension?.lowercase() in listOf("p12", "pfx")) "PKCS12" else null

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = resolvedReleaseKeystore
                if (!releaseKeystoreType.isNullOrBlank()) {
                    storeType = releaseKeystoreType
                }
                storePassword = keystorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
                enableV1Signing = true
                enableV2Signing = true
                enableV3Signing = true
            }
        }
        if (resolvedDebugKeystore != null && resolvedDebugKeystore.exists()) {
            getByName("debug") {
                storeFile = resolvedDebugKeystore
                if (!debugKeystoreType.isNullOrBlank()) {
                    storeType = debugKeystoreType
                }
                storePassword = debugKeystorePassword
                keyAlias = debugKeyAlias
                keyPassword = debugKeyPassword
                enableV1Signing = true
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
            excludes += "/META-INF/LICENSE*"
            excludes += "/META-INF/NOTICE*"
            excludes += "/META-INF/DEPENDENCIES"
            excludes += "/META-INF/INDEX.LIST"
            excludes += "/META-INF/io.netty.versions.properties"
            excludes += "/META-INF/versions/*/module-info.class"
            excludes += "/META-INF/versions/*/OSGI-INF/MANIFEST.MF"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")

    // Jetpack Compose & Material 3
    val composeBom = platform("androidx.compose:compose-bom:2025.02.00")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material3:material3-window-size-class")
    implementation("androidx.compose.material:material-icons-extended")
    debugImplementation("androidx.compose.ui:ui-tooling")

    // Navigation & Serialization
    implementation("androidx.navigation:navigation-compose:2.8.8")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.8.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")

    // Media Playback (ExoPlayer Media3) & Image Loading (Coil)
    implementation("androidx.media3:media3-exoplayer:1.5.1")
    implementation("androidx.media3:media3-ui:1.5.1")
    implementation("io.coil-kt:coil-compose:2.7.0")

    // Firebase AI Logic & App Check
    implementation(platform("com.google.firebase:firebase-bom:35.2.0"))
    implementation("com.google.firebase:firebase-ai")
    implementation("com.google.firebase:firebase-appcheck-recaptcha")
    implementation("com.google.firebase:firebase-appcheck-debug")
}
