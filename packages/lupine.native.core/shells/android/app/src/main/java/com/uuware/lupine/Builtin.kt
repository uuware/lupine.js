package com.uuware.lupine

/** The modules that are always there; those of the app's plugins are in Plugins.kt, which lupine-native writes. */
internal val builtin: List<(ModuleHost) -> Module> = listOf(::WebSockets, ::DeviceModule, ::NetworkModule, ::SecureModule, ::BiometricsModule, ::SpeechModule, ::MotionModule, ::NotificationsModule, ::GeolocationModule, ::CameraModule, ::GLModule, ::WebStorage, ::Picture)
