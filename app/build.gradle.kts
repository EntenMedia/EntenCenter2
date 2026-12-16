import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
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

    buildFeatures {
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

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.annotation:annotation:1.9.1")
    implementation("androidx.media3:media3-exoplayer:1.8.0")
    implementation("androidx.media3:media3-ui:1.8.0")
    implementation("io.github.anilbeesetti:nextlib-media3ext:1.8.0-0.9.0")
    implementation("androidx.tvprovider:tvprovider:1.1.0")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("androidx.media:media:1.7.1")
    implementation("androidx.profileinstaller:profileinstaller:1.4.1")
}
