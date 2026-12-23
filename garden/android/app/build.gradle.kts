plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The Kotlin bindings uniffi-bindgen writes from the built native library.
val uniffiDir = layout.buildDirectory.dir("generated/source/uniffi/kotlin")

// One place names the version: gardenVersion in gradle.properties. The code
// follows from it, so every build of one version is the same build.
val gardenVersion = providers.gradleProperty("gardenVersion").get()

android {
    namespace = "com.budlum.garden"
    compileSdk = 36
    ndkVersion = "27.2.12479018"

    defaultConfig {
        applicationId = "com.budlum.garden"
        minSdk = 29
        targetSdk = 36
        versionCode = gardenVersion.split(".").fold(0) { code, part -> code * 100 + part.toInt() }
        versionName = gardenVersion
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        buildConfigField("String", "SITE_ORIGIN", "\"https://budlum.com\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            // Built unsigned. garden/sign.sh signs the file that was tested.
            signingConfig = null
            // A phone's own library and no other: the emulator's would
            // double what everybody downloads.
            ndk { abiFilters += "arm64-v8a" }
        }
        debug {
            ndk { abiFilters += listOf("arm64-v8a", "x86_64") }
        }
    }

    packaging {
        jniLibs {
            // Compressed: the APK comes from the site over whatever
            // connection there is, and is a third of the size this way. The
            // system unpacks the library when it installs the app.
            useLegacyPackaging = true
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
        // A debug build knows nobody in the open network (src/debug/assets), so
        // that no test becomes a validator of the testnet people are in. The
        // one test that goes there has the release's own list.
        getByName("androidTest") {
            assets.srcDir("src/main/assets")
        }
    }

    lint {
        lintConfig = file("lint.xml")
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
