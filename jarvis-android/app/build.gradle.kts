plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.jarvis.assistant"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.jarvis.assistant"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
        // arm64 covers almost all phones; add "armeabi-v7a" for very old 32-bit phones
        ndk { abiFilters += listOf("arm64-v8a") }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Signed with the debug key so the release APK installs directly.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    androidResources { noCompress += "onnx" }

    packaging {
        resources {
            excludes += listOf(
                "META-INF/DEPENDENCIES", "META-INF/LICENSE*", "META-INF/NOTICE*",
                "META-INF/*.kotlin_module", "META-INF/versions/**", "META-INF/INDEX.LIST",
                "META-INF/io.netty.versions.properties", "META-INF/FastDoubleParser-*",
                "META-INF/thirdparty-LICENSE", "META-INF/bigint-LICENSE", "META-INF/native-image/**",
            )
        }
    }
}

dependencies {
    // On-device "Hey Jarvis" wake word (openWakeWord models run with ONNX Runtime)
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.32.0")
    // Claude API for conversation and natural-language commands
    implementation("com.anthropic:anthropic-java:3.24.0")
}
