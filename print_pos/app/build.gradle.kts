plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val localEnvFile = rootProject.projectDir.parentFile.resolve(".env")

fun localEnvValue(name: String): String? {
    val prefix = "$name="
    val line = localEnvFile.takeIf { it.isFile }?.useLines { lines ->
        lines.map { it.trim() }.lastOrNull { it.startsWith(prefix) }
    } ?: return null
    return line.substring(prefix.length)
        .trim()
        .removeSurrounding("\"")
        .removeSurrounding("'")
        .takeIf { it.isNotBlank() }
}

fun releaseSetting(name: String): String? =
    providers.environmentVariable(name).orNull?.takeIf { it.isNotBlank() } ?: localEnvValue(name)

val releaseStoreFile = releaseSetting("PRINT_POS_RELEASE_STORE_FILE")
val releaseStorePassword = releaseSetting("PRINT_POS_RELEASE_STORE_PASSWORD")
val releaseKeyAlias = releaseSetting("PRINT_POS_RELEASE_KEY_ALIAS")
val releaseKeyPassword = releaseSetting("PRINT_POS_RELEASE_KEY_PASSWORD")
val releaseSigningConfigured = !releaseStoreFile.isNullOrBlank() &&
    !releaseStorePassword.isNullOrBlank() &&
    !releaseKeyAlias.isNullOrBlank() &&
    !releaseKeyPassword.isNullOrBlank() &&
    file(releaseStoreFile).isFile

android {
    namespace = "com.pandemana.printpos"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.pandemana.printpos"
        minSdk = 26
        targetSdk = 34
        versionCode = 5
        versionName = "1.0.4"
        manifestPlaceholders["appLabel"] = "Pandemana Print POS"
    }

    signingConfigs {
        if (releaseSigningConfigured) {
            create("release") {
                storeFile = file(releaseStoreFile!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        getByName("debug") {
            applicationIdSuffix = ".pilot"
            versionNameSuffix = "-pilot"
            manifestPlaceholders["appLabel"] = "Pandemana Print POS (Piloto)"
        }
        getByName("release") {
            manifestPlaceholders["appLabel"] = "Pandemana Print POS"
            if (releaseSigningConfigured) signingConfig = signingConfigs.getByName("release")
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

tasks.configureEach {
    if (name == "validateSigningRelease") {
        doFirst {
            if (!releaseSigningConfigured) {
                throw GradleException(
                    "Configura PRINT_POS_RELEASE_STORE_FILE, PRINT_POS_RELEASE_STORE_PASSWORD, " +
                        "PRINT_POS_RELEASE_KEY_ALIAS y PRINT_POS_RELEASE_KEY_PASSWORD en el entorno de compilación " +
                        "o en el archivo .env de la raíz para firmar el APK de producción."
                )
            }
        }
    }
}
