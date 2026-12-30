import java.io.File

plugins {
  alias(libs.plugins.android.application)
}

android {
  namespace = "com.fabriciococconi.korda"
  compileSdk = 36

  defaultConfig {
    applicationId = "com.fabriciococconi.korda"
    minSdk = 26
    targetSdk = 36
    versionCode = 10
    versionName = "1.5.0"
  }

  val keystorePath = (project.findProperty("kordaKeystore") as String?)
    ?: "${System.getProperty("user.home")}/.android/korda-release.jks"
  val keystoreFile = File(keystorePath)

  signingConfigs {
    create("release") {
      if (keystoreFile.exists()) {
        storeFile = keystoreFile
        storePassword = (project.findProperty("kordaStorePass") as String?) ?: "korda2026"
        keyAlias = (project.findProperty("kordaKeyAlias") as String?) ?: "korda"
        keyPassword = (project.findProperty("kordaKeyPass") as String?) ?: "korda2026"
      } else {
        val dbg = signingConfigs.getByName("debug")
        storeFile = dbg.storeFile
        storePassword = dbg.storePassword
        keyAlias = dbg.keyAlias
        keyPassword = dbg.keyPassword
      }
    }
  }

  buildTypes {
    release {
      isMinifyEnabled = false
      signingConfig = signingConfigs.getByName("release")
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
    }
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }

  buildFeatures {
    aidl = false
    buildConfig = false
    shaders = false
  }

  packaging {
    resources {
      excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
  }
}

dependencies {
  implementation(libs.androidx.core.ktx)
  implementation(libs.androidx.activity.ktx)
  implementation(libs.androidx.webkit)
  implementation(libs.androidx.media)
}
