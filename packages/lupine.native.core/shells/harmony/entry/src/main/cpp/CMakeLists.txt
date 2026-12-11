# The native part of the HarmonyOS shell: lupine_core (Yoga, the JS engine, the node tree) and the host made of ArkUI nodes.
# lupine-native passes -DLUPINE_CORE=... -DLUPINE_ENGINE=quickjs -DQUICKJS=... -DLUPINE_TESTING=ON|OFF
cmake_minimum_required(VERSION 3.22)
project(lupine_harmony C CXX)
set(CMAKE_CXX_STANDARD 20)
set(LUPINE_CORE "" CACHE PATH "lupine.native.core")
add_subdirectory(${LUPINE_CORE}/cpp core)
add_library(entry SHARED harmony_host.cpp text.cpp drawing.cpp http.cpp images.cpp blur.cpp clipboard.cpp video.cpp sound.cpp gl_view.cpp)
# the libraries of HMS (rcp: HTTP) are next to those of OpenHarmony in the SDK, not where the linker looks
if(OHOS_ARCH STREQUAL "x86_64")
  set(HMS_TRIPLE x86_64-linux-ohos)
else()
  set(HMS_TRIPLE aarch64-linux-ohos)
endif()
set(HMS_LIB ${CMAKE_SYSROOT}/../../../hms/native/sysroot/usr/lib/${HMS_TRIPLE})
target_link_libraries(entry PRIVATE lupine_core libace_napi.z.so libace_ndk.z.so libhilog_ndk.z.so libdeviceinfo_ndk.z.so
  libnative_drawing.so libnative_vsync.so librawfile.z.so libuv.so libz.so libohfileuri.so libimage_source.so libpixelmap.so libimage_packer.so libpasteboard.so libudmf.so libavplayer.so libnative_window.so libEGL.so libnative_media_core.so libnative_media_codecbase.so libnative_media_acodec.so libnative_media_avdemuxer.so libnative_media_avsource.so ${HMS_LIB}/librcp_c.so)
