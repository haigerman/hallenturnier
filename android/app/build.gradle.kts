plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Optionaler fester Signaturschlüssel (GitHub-Secrets, siehe README).
// Ohne ihn wird mit einem Debug-Schlüssel signiert.
val signierDatei: String? = System.getenv("SIGNING_STORE_FILE")
val buildNummer = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "de.hallenturnier.admin"
    compileSdk = 35

    defaultConfig {
        applicationId = "de.hallenturnier.admin"
        minSdk = 26
        targetSdk = 35
        versionCode = buildNummer
        versionName = "1.0.$buildNummer"
    }

    signingConfigs {
        if (signierDatei != null) {
            create("fest") {
                storeFile = file(signierDatei)
                storePassword = System.getenv("SIGNING_STORE_PASSWORD")
                keyAlias = System.getenv("SIGNING_KEY_ALIAS")
                keyPassword = System.getenv("SIGNING_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName(if (signierDatei != null) "fest" else "debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    // Die Turnierlogik der Homepage wird 1:1 in die App übernommen.
    sourceSets["main"].assets.srcDir("../../docs/lib")
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}
