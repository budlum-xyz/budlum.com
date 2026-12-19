plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The Kotlin bindings uniffi-bindgen writes from the built native library.
val uniffiDir = layout.buildDirectory.dir("generated/source/uniffi/kotlin")

android {
    namespace = "com.budlum.garden"
    compileSdk = 36
    ndkVersion = "27.2.12479018"

    defaultConfig {
        applicationId = "com.budlum.garden"
        minSdk = 29
        targetSdk = 36
        versionCode = (project.findProperty("gardenVersionCode") as String?)?.toInt() ?: 1
        versionName = (project.findProperty("gardenVersion") as String?) ?: "1.0.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        ndk {
            abiFilters += listOf("arm64-v8a", "x86_64")
        }
        buildConfigField("String", "SITE_ORIGIN", "\"https://budlum.com\"")
    }

    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
        // The release key exists only in the release workflow, from secrets.
        create("release") {
            val store = System.getenv("GARDEN_KEYSTORE_FILE")
            if (store != null) {
                storeFile = file(store)
                storePassword = System.getenv("GARDEN_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("GARDEN_KEY_ALIAS")
                keyPassword = System.getenv("GARDEN_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            signingConfig = if (System.getenv("GARDEN_KEYSTORE_FILE") != null) signingConfigs.getByName("release") else null
        }
    }

    packaging {
        jniLibs {
            // Stored uncompressed and page aligned, loaded in place.
            useLegacyPackaging = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    sourceSets {
        getByName("main") {
            java.srcDir(uniffiDir)
            jniLibs.srcDir("src/main/jniLibs")
        }
    }

    lint {
        abortOnError = true
        warningsAsErrors = false
        checkReleaseBuilds = true
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
    }

    dependenciesInfo {
        // No signing block of dependency metadata: the build stays reproducible.
        includeInApk = false
        includeInBundle = false
    }
}

kotlin {
    jvmToolchain(17)
}

dependencies {
    implementation("net.java.dev.jna:jna:5.17.0@aar")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")

    testImplementation("junit:junit:4.13.2")

    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test:rules:1.6.1")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}
