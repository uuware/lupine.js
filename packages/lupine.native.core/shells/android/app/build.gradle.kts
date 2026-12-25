import java.util.Properties

plugins { id("com.android.application") }

fun setting(name: String, fallback: String) = providers.gradleProperty(name).getOrElse(fallback)

val core = setting("lupineCore", "$projectDir/../../..")
val out = setting("lupineOut", "$projectDir/build")
// Hermes from Maven: not with Hermes from source (lupineHermesStatic) or QuickJS-ng (lupineEngine=quickjs)
val hermesFromMaven = setting("lupineHermesStatic", "").isEmpty() && setting("lupineEngine", "jsi") != "quickjs"
layout.buildDirectory.set(file("$out/build"))

android {
  namespace = "com.uuware.lupine"
  compileSdk = 36
  ndkVersion = "27.1.12297006"

  defaultConfig {
    applicationId = setting("lupineAppId", "com.example.lupine")
    minSdk = 24
    targetSdk = 36
    versionCode = setting("lupineAppBuild", "1").toInt()
    versionName = setting("lupineAppVersion", "0.1.0")
    manifestPlaceholders["appName"] = setting("lupineAppName", "LupineApp")
    manifestPlaceholders["appIcon"] = setting("lupineIcon", "@android:drawable/sym_def_app_icon")
    manifestPlaceholders["appScheme"] = setting("lupineAppScheme", "lupine-app")
    manifestPlaceholders["appOrientation"] = setting("lupineOrientation", "unspecified")
    ndk { abiFilters += setting("lupineAbis", "arm64-v8a,x86_64").split(",") }
    externalNativeBuild {
      cmake {
        arguments += listOf(
          "-DANDROID_STL=c++_shared",
          "-DCMAKE_BUILD_TYPE=RelWithDebInfo", // in debug builds, too: sound and scripts are far too slow without
          "-DLUPINE_CORE=$core",
          "-DHERMES_STATIC=${setting("lupineHermesStatic", "")}",
          "-DLUPINE_ENGINE=${setting("lupineEngine", "jsi")}",
          "-DQUICKJS=${setting("lupineQuickjs", "")}",
          "-DLUPINE_AOT_SOURCE=${setting("lupineAot", "")}",
          "-DLUPINE_JSI=${setting("lupineJsi", "")}",
          "-DLUPINE_TESTING=${setting("lupineTesting", "OFF")}",
          "-DLUPINE_DEV=${setting("lupineDev", "OFF")}",
          "-DLUPINE_APP_MODULES=${setting("lupineModules", "")}",
          "-DLUPINE_PLUGIN_CPP=${setting("lupinePluginCpp", "")}",
        )
      }
    }
  }

  // storeFile (relative to the properties file), storePassword, keyAlias, keyPassword
  val signing = setting("lupineSigning", "")
  if (signing.isNotEmpty()) signingConfigs.create("app") {
    val key = Properties().apply { file(signing).reader().use { load(it) } }
    storeFile = file(signing).resolveSibling(key.getProperty("storeFile"))
    storePassword = key.getProperty("storePassword")
    keyAlias = key.getProperty("keyAlias")
    keyPassword = key.getProperty("keyPassword")
  }

  buildTypes {
    // http and ws, for servers of the developer
    debug {
      manifestPlaceholders["cleartext"] = "true"
      if (signing.isNotEmpty()) signingConfig = signingConfigs.getByName("app")
    }
    release {
      manifestPlaceholders["cleartext"] = "false"
      // the debug key is only to try it out
      signingConfig = signingConfigs.getByName(if (signing.isEmpty()) "debug" else "app")
      ndk { debugSymbolLevel = "NONE" }
    }
  }

  // Hermes as static libraries (or QuickJS-ng: also in liblupine.so), or (a version of it) from Maven
  sourceSets.getByName("main").kotlin.directories += if (hermesFromMaven) "src/prebuilt/java" else "src/static/java"

  // the permissions that the app asks for
  setting("lupineManifest", "").let { file -> if (file.isNotEmpty()) listOf("debug", "release").forEach { sourceSets.getByName(it).manifest.srcFile(file) } }

  // icon and splash screen
  setting("lupineImages", "").let { dir -> if (dir.isNotEmpty()) listOf("debug", "release").forEach { sourceSets.getByName(it).res.directories += dir } }

  // what lupine-native has collected from the plugins of the app
  val plugins = setting("lupinePlugins", "")
  if (plugins.isNotEmpty()) sourceSets.getByName("main").run {
    java.directories += "$plugins/java"
    kotlin.directories += "$plugins/java"
    res.directories += "$plugins/res"
  }

  // app.js, app.hbc or app.qbc
  sourceSets.getByName("main").assets.directories += setting("lupineAssets", "$projectDir/src/main/assets")

  externalNativeBuild {
    cmake {
      path = file("src/main/cpp/CMakeLists.txt")
      version = "3.22.1"
      buildStagingDirectory = file("$out/cxx")
    }
  }

  // used without a copy (Host::mapAsset)
  androidResources { noCompress += "onnx" }

  buildFeatures { prefab = true }
  packaging {
    jniLibs {
      useLegacyPackaging = false
      // the same files come with the NDK, Hermes and fbjni
      pickFirsts += listOf("**/libc++_shared.so", "**/libhermesvm.so")
    }
  }
}

dependencies {
  if (hermesFromMaven) {
    implementation("com.facebook.hermes:hermes-android:${setting("lupineHermes", "260318099.0.9")}")
    implementation("com.facebook.fbjni:fbjni:0.7.0")
    implementation("com.facebook.soloader:nativeloader:0.12.1")
  }
  implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
  // lupine-native adds it to apps with a <WebView>
  compileOnly("androidx.webkit:webkit:1.12.1")
  // lupine-native adds it to apps with a <Camera>
  compileOnly("com.google.zxing:core:3.5.3")
  setting("lupineDependencies", "").split(",").filter { it.isNotEmpty() }.forEach { implementation(it) }
}
