# cmake -G Xcode -DCMAKE_SYSTEM_NAME=iOS
cmake_minimum_required(VERSION 3.22)
project(lupine_ios CXX OBJC OBJCXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_OBJCXX_STANDARD 20)

set(LUPINE_CORE ${CMAKE_CURRENT_SOURCE_DIR}/../lupine.native.core CACHE PATH "")
set(LUPINE_APP_NAME LupineApp CACHE STRING "file name")
set(LUPINE_APP_TITLE LupineApp CACHE STRING "what people see")
set(LUPINE_APP_BUILD 1 CACHE STRING "")
set(LUPINE_APP_ID com.example.lupine CACHE STRING "")
set(LUPINE_APP_VERSION 0.1.0 CACHE STRING "")
set(LUPINE_APP_SCHEME "lupine-app" CACHE STRING "links of the app: scheme://...")
set(LUPINE_ASSETS "" CACHE PATH "folder of bundled files")
set(LUPINE_BUNDLE "" CACHE FILEPATH "app.js or app.hbc")
set(LUPINE_CATALOG "" CACHE PATH "asset catalog with the icon and the splash screen")
set(LUPINE_ICON "" CACHE STRING "its icon")
set(LUPINE_LAUNCH_SCREEN "<dict/>" CACHE STRING "UILaunchScreen")
set(LUPINE_TEAM "" CACHE STRING "Apple development team, for devices")
set(LUPINE_REBUNDLE "" CACHE FILEPATH "script that bundles the JS again before a build in Xcode (lupine-native ios --open)")

# what lupine-native has collected from the plugins of the app
set(LUPINE_PLUGINS "" CACHE PATH "plist.xml, urls.xml and hosts.xml")
set(LUPINE_PLUGIN_SOURCES "" CACHE STRING "")
set(LUPINE_PLUGIN_LIBRARIES "" CACHE STRING "")
set(LUPINE_PLUGIN_EMBED "" CACHE STRING "dynamic xcframeworks")
set(LUPINE_PLUGIN_RESOURCES "" CACHE STRING "")
set(LUPINE_ENTITLEMENTS "" CACHE FILEPATH "")
if(LUPINE_PLUGINS)
  file(READ ${LUPINE_PLUGINS}/plist.xml LUPINE_PLIST)
  file(READ ${LUPINE_PLUGINS}/urls.xml LUPINE_URL_TYPES)
  file(READ ${LUPINE_PLUGINS}/hosts.xml LUPINE_HTTP_HOSTS)
endif()
# lupine-native dev: new code comes from the computer over the local network (iOS asks once)
if(LUPINE_DEV)
  string(APPEND LUPINE_PLIST "  <key>NSLocalNetworkUsageDescription</key><string>New code of the app from the computer of the developer (lupine-native dev)</string>\n")
endif()

if(LUPINE_PLUGIN_SOURCES MATCHES "\\.swift")
  enable_language(Swift)
endif()

set(LUPINE_ENGINE jsi CACHE STRING "jsi or quickjs")
set(HERMES_STATIC "" CACHE PATH "Hermes as static libraries (bin/hermes.js); empty: the framework of Meta")
set(HERMES_FRAMEWORK "")
set(HERMES_LIBRARIES "")
if(LUPINE_ENGINE STREQUAL "jsi")
  if(HERMES_STATIC)
    set(HERMES_INCLUDE ${HERMES_STATIC}/include)
    file(GLOB HERMES_LIBRARIES ${HERMES_STATIC}/lib/*.a)
    list(APPEND HERMES_LIBRARIES "-framework CoreFoundation")
  else()
    set(HERMES_INCLUDE ${LUPINE_DEPS}/hermes-apple/destroot/include)
    set(HERMES_FRAMEWORK ${LUPINE_DEPS}/hermes-apple/destroot/Library/Frameworks/universal/hermesvm.xcframework)
    set(HERMES_LIBRARIES ${HERMES_FRAMEWORK})
  endif()
endif()
add_subdirectory(${LUPINE_CORE}/cpp core)

add_executable(app MACOSX_BUNDLE src/main.mm src/host.mm ${LUPINE_CORE}/apple/apple_host.mm ${LUPINE_CORE}/apple/text.mm ${LUPINE_CORE}/apple/websocket.mm ${LUPINE_CORE}/apple/gl_view.mm ${LUPINE_PLUGIN_SOURCES} ${LUPINE_PLUGIN_RESOURCES} ${LUPINE_CATALOG} ${LUPINE_BUNDLE})
target_include_directories(app PRIVATE ${LUPINE_CORE})
target_compile_definitions(app PRIVATE LUPINE_CODE="$<IF:$<STREQUAL:${LUPINE_ENGINE},quickjs>,qbc,hbc>")
set_source_files_properties(${LUPINE_BUNDLE} ${LUPINE_PLUGIN_RESOURCES} ${LUPINE_CATALOG} PROPERTIES MACOSX_PACKAGE_LOCATION Resources)
set(LUPINE_PLUGIN_OBJC ${LUPINE_PLUGIN_SOURCES})
list(FILTER LUPINE_PLUGIN_OBJC INCLUDE REGEX "\\.m$")
if(LUPINE_PLUGIN_OBJC)
  set_source_files_properties(${LUPINE_PLUGIN_OBJC} PROPERTIES LANGUAGE OBJC) # else they count as C
endif()
include(${LUPINE_CORE}/apple/device.cmake)
target_link_libraries(app PRIVATE lupine_core "-framework UIKit" "-framework QuartzCore" "-framework CoreGraphics" "-framework CoreText" "-framework ImageIO" "-framework WebKit" "-framework Photos" "-framework PhotosUI" "-framework AVFoundation" "-framework CoreMedia" "-framework UniformTypeIdentifiers" "-framework OpenGLES" ${HERMES_LIBRARIES} ${LUPINE_PLUGIN_LIBRARIES})
set(LUPINE_EMBED ${HERMES_FRAMEWORK} ${LUPINE_PLUGIN_EMBED})
set_target_properties(app PROPERTIES
  OUTPUT_NAME ${LUPINE_APP_NAME}
  MACOSX_BUNDLE_INFO_PLIST ${CMAKE_CURRENT_SOURCE_DIR}/Info.plist.in
  XCODE_ATTRIBUTE_PRODUCT_BUNDLE_IDENTIFIER ${LUPINE_APP_ID}
  XCODE_ATTRIBUTE_TARGETED_DEVICE_FAMILY "1,2"
  XCODE_ATTRIBUTE_ASSETCATALOG_COMPILER_APPICON_NAME "${LUPINE_ICON}"
  XCODE_ATTRIBUTE_DEVELOPMENT_TEAM "${LUPINE_TEAM}"
  XCODE_ATTRIBUTE_LD_RUNPATH_SEARCH_PATHS "@executable_path/Frameworks"
  XCODE_EMBED_FRAMEWORKS "${LUPINE_EMBED}"
  XCODE_EMBED_FRAMEWORKS_CODE_SIGN_ON_COPY ON
  XCODE_ATTRIBUTE_CODE_SIGN_ENTITLEMENTS "${LUPINE_ENTITLEMENTS}"
  XCODE_ATTRIBUTE_CLANG_ENABLE_MODULES YES
  XCODE_ATTRIBUTE_CLANG_ENABLE_OBJC_ARC YES
  XCODE_ATTRIBUTE_SWIFT_VERSION 5.0
  XCODE_ATTRIBUTE_ENABLE_BITCODE NO
  # Product → Archive makes an app that can go to the App Store / TestFlight (else a "Generic Xcode Archive")
  XCODE_ATTRIBUTE_SKIP_INSTALL NO
  XCODE_ATTRIBUTE_INSTALL_PATH "$(LOCAL_APPS_DIR)"
  XCODE_ATTRIBUTE_CODE_SIGN_STYLE Automatic
  XCODE_ATTRIBUTE_ENABLE_USER_SCRIPT_SANDBOXING NO
  XCODE_GENERATE_SCHEME ON)
# Run and Archive in Xcode take the newest JS of the app: it is bundled again first (lupine-native skips it, it has just
# bundled it)
if(LUPINE_REBUNDLE)
  add_custom_command(TARGET app PRE_BUILD COMMAND sh ${LUPINE_REBUNDLE} VERBATIM)
endif()
if(LUPINE_ASSETS)
  add_custom_command(TARGET app POST_BUILD COMMAND ${CMAKE_COMMAND} -E copy_directory ${LUPINE_ASSETS} $<TARGET_BUNDLE_CONTENT_DIR:app>/assets)
endif()
