plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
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
        applicationId = "de.entencenter.nas"
        minSdk = 24
        targetSdk = 35
        versionCode = ciVersionCode
        versionName = ciVersionName
    }

    val envKeystorePath = System.getenv("KEYSTORE_PATH")?.takeIf { it.isNotBlank() && file(it).exists() }
    val bundledReleaseKeystore = file("keystore/entencenter-release.p12")
    val resolvedReleaseKeystore = when {
        envKeystorePath != null -> file(envKeystorePath)
        bundledReleaseKeystore.exists() -> bundledReleaseKeystore
        else -> null
    }
    val keystorePassword = System.getenv("KEYSTORE_PASSWORD")?.takeIf { it.isNotBlank() }
        ?: if (envKeystorePath == null && bundledReleaseKeystore.exists()) "meinSicheresPasswort123" else null
    val releaseKeyAlias = System.getenv("KEY_ALIAS")?.takeIf { it.isNotBlank() }
        ?: if (envKeystorePath == null && bundledReleaseKeystore.exists()) "my-app-alias" else null
    val releaseKeyPassword = System.getenv("KEY_PASSWORD")?.takeIf { it.isNotBlank() }
        ?: if (envKeystorePath == null && bundledReleaseKeystore.exists()) "meinSicheresPasswort123" else null
    val releaseKeystoreType = System.getenv("KEYSTORE_TYPE")?.takeIf { it.isNotBlank() }
        ?: if (resolvedReleaseKeystore?.extension?.lowercase() in listOf("p12", "pfx")) "PKCS12" else null
    val hasReleaseSigning =
        resolvedReleaseKeystore != null &&
            resolvedReleaseKeystore.exists() &&
            !keystorePassword.isNullOrBlank() &&
            !releaseKeyAlias.isNullOrBlank() &&
            !releaseKeyPassword.isNullOrBlank()

    val envDebugKeystorePath = System.getenv("DEBUG_KEYSTORE_PATH")?.takeIf { it.isNotBlank() && file(it).exists() }
    val bundledDebugKeystore = file("keystore/entencenter-debug.p12")
    val resolvedDebugKeystore = when {
        envDebugKeystorePath != null -> file(envDebugKeystorePath)
        bundledDebugKeystore.exists() -> bundledDebugKeystore
        else -> null
    }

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
            }
        }
        if (resolvedDebugKeystore != null && resolvedDebugKeystore.exists()) {
            getByName("debug") {
                storeFile = resolvedDebugKeystore
                if (resolvedDebugKeystore.extension.lowercase() in listOf("p12", "pfx")) {
                    storeType = "PKCS12"
                }
                storePassword = System.getenv("DEBUG_KEYSTORE_PASSWORD")?.takeIf { it.isNotBlank() } ?: "android"
                keyAlias = System.getenv("DEBUG_KEY_ALIAS")?.takeIf { it.isNotBlank() } ?: "androiddebugkey"
                keyPassword = System.getenv("DEBUG_KEY_PASSWORD")?.takeIf { it.isNotBlank() } ?: "android"
                enableV1Signing = true
                enableV2Signing = true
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
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}
