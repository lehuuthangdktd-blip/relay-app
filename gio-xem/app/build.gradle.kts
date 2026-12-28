import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val keyProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "com.gioxem"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.gioxem"
        minSdk = 24
        targetSdk = 34
        versionCode = 3
        versionName = "1.2"
        // Đổi máy chủ: gradle assembleRelease -PntfyUrl=https://may-chu-cua-ban
        buildConfigField("String", "NTFY_URL", "\"${findProperty("ntfyUrl") ?: "https://ntfy.sh"}\"")
    }
    buildFeatures { buildConfig = true }
    flavorDimensions += "may"
    productFlavors {
        // Tivi và điện thoại của con: đầy đủ
        create("con") { dimension = "may"; isDefault = true }
        // Điện thoại ba mẹ: không có quyền khóa máy và trợ năng, xem src/bame
        create("bame") { dimension = "may" }
    }
    signingConfigs {
        if (keyProps.isNotEmpty()) create("release") {
            storeFile = rootProject.file(keyProps.getProperty("storeFile"))
            storePassword = keyProps.getProperty("storePassword")
            keyAlias = keyProps.getProperty("keyAlias")
            keyPassword = keyProps.getProperty("keyPassword")
        }
    }
    buildTypes {
        release { signingConfig = signingConfigs.findByName("release") }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    lint { disable += setOf("SetTextI18n", "HardcodedText") }
}

dependencies {
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
