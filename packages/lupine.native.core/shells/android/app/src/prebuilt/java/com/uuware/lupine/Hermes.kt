package com.uuware.lupine

import com.facebook.soloader.nativeloader.NativeLoader
import com.facebook.soloader.nativeloader.SystemDelegate

/** --hermes=prebuilt: Hermes in libraries of its own. It uses fbjni for its Unicode functions, which loads itself with NativeLoader. */
internal fun loadHermes() {
  NativeLoader.initIfUninitialized(SystemDelegate())
  System.loadLibrary("fbjni")
  System.loadLibrary("hermesvm")
}
