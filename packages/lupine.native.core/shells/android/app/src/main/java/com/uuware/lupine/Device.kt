package com.uuware.lupine

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.hardware.fingerprint.FingerprintManager
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.text.format.DateFormat
import android.util.Base64
import java.security.KeyStore
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

// What the device can do, see device.ts.

class DeviceModule(host: ModuleHost) : Module(host) {
  override val area = "device"
  private val context = host.activity

  override fun callSync(name: String, args: Array<Any?>): Any? {
    if (name != "info") return super.callSync(name, args)
    val config = context.resources.configuration
    val version = context.packageManager.getPackageInfo(context.packageName, 0).versionName
    return listOf(
      Build.VERSION.RELEASE, Build.MODEL, Build.MANUFACTURER, version, context.packageName, if (config.smallestScreenWidthDp >= 600) 1 else 0,
      context.resources.displayMetrics.density, TimeZone.getDefault().id, if (DateFormat.is24HourFormat(context)) 1 else 0, config.fontScale,
      // animations off in the developer options or in accessibility ("remove animations")
      if (android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f) 1 else 0
    ).joinToString("\n")
  }

  @Suppress("DEPRECATION")
  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    val window = context.window
    when (name) {
      "vibrate" -> {
        val vibrator = context.getSystemService(Vibrator::class.java)
        val pattern = args.text(0).split(',').map { it.toDouble().toLong() }
        if (pattern.sum() == 0L) vibrator.cancel()
        else if (Build.VERSION.SDK_INT >= 26) vibrator.vibrate(VibrationEffect.createWaveform(longArrayOf(0) + pattern, -1))
        else vibrator.vibrate(longArrayOf(0) + pattern, -1)
        answer(true, null)
      }
      "brightness" -> {
        val own = window.attributes.screenBrightness
        answer(true, if (own >= 0) own.toDouble() else Settings.System.getInt(context.contentResolver, Settings.System.SCREEN_BRIGHTNESS, 128) / 255.0)
      }
      "setBrightness" -> {
        window.attributes = window.attributes.apply { screenBrightness = args.number(0).toFloat() }
        answer(true, null)
      }
      "volume" -> {
        val audio = context.getSystemService(AudioManager::class.java)
        answer(true, audio.getStreamVolume(AudioManager.STREAM_MUSIC).toDouble() / audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC))
      }
      "openSettings" -> {
        context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
        answer(true, null)
      }
      else -> return false
    }
    return true
  }
}

class NetworkModule(host: ModuleHost) : Module(host) {
  override val area = "network"

  private fun kind(c: NetworkCapabilities?) = when {
    c == null || !c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) -> "none"
    c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
    c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
    c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
    else -> "unknown"
  }

  // watch, called once
  override fun callSync(name: String, args: Array<Any?>): Any? {
    val manager = host.activity.getSystemService(ConnectivityManager::class.java)
    val send = { kind: String -> host.activity.runOnUiThread { host.emit("network", kind) } }
    manager.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
      override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) = send(kind(capabilities))
      override fun onLost(network: Network) = send("none")
    })
    return kind(manager.getNetworkCapabilities(manager.activeNetwork))
  }
}

/** Preferences, encrypted with a key that never leaves the keystore. */
class SecureModule(host: ModuleHost) : Module(host) {
  override val area = "secure"
  private val thread = Executors.newSingleThreadExecutor()
  private val store by lazy { host.activity.getSharedPreferences("lupine.secure", Context.MODE_PRIVATE) }
  private val key: SecretKey by lazy {
    KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.getKey("lupine", null) as? SecretKey
      ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
        init(
          KeyGenParameterSpec.Builder("lupine", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build()
        )
        generateKey()
      }
  }

  private fun cipher() = Cipher.getInstance("AES/GCM/NoPadding")
  private fun get(name: String): String? {
    val data = Base64.decode(store.getString(name, null) ?: return null, Base64.DEFAULT)
    return cipher().run {
      init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, data, 0, 12))
      String(doFinal(data, 12, data.size - 12))
    }
  }
  private fun set(name: String, value: String) = cipher().run {
    init(Cipher.ENCRYPT_MODE, key)
    store.edit().putString(name, Base64.encodeToString(iv + doFinal(value.toByteArray()), Base64.NO_WRAP)).apply()
  }

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    thread.execute {
      val (ok, value) = try {
        true to when (name) {
          "get" -> get(args.text(0))
          "set" -> set(args.text(0), args.text(1)).let { null }
          else -> store.edit().remove(args.text(0)).apply().let { null }
        }
      } catch (e: Exception) {
        false to (e.message ?: e.toString())
      }
      host.activity.runOnUiThread { answer(ok, value) }
    }
    return true
  }
}

class BiometricsModule(host: ModuleHost) : Module(host) {
  override val area = "biometrics"
  private val context = host.activity

  @Suppress("DEPRECATION")
  private fun enrolled() = when {
    Build.VERSION.SDK_INT >= 30 -> context.getSystemService(BiometricManager::class.java).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) == BiometricManager.BIOMETRIC_SUCCESS
    Build.VERSION.SDK_INT >= 29 -> context.getSystemService(BiometricManager::class.java).canAuthenticate() == BiometricManager.BIOMETRIC_SUCCESS
    Build.VERSION.SDK_INT >= 28 -> context.getSystemService(FingerprintManager::class.java)?.hasEnrolledFingerprints() == true
    else -> false
  }

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    val has = { feature: String -> context.packageManager.hasSystemFeature(feature) }
    if (name == "available") answer(true, if (!enrolled()) "none" else if (has(PackageManager.FEATURE_FINGERPRINT)) "fingerprint" else if (has(PackageManager.FEATURE_FACE)) "face" else "other")
    else if (Build.VERSION.SDK_INT < 28) return false
    else BiometricPrompt.Builder(context).setTitle(args.text(0))
      .setNegativeButton(context.getString(android.R.string.cancel), context.mainExecutor) { _, _ -> answer(true, false) }
      .build().authenticate(CancellationSignal(), context.mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = answer(true, true)
        override fun onAuthenticationError(code: Int, message: CharSequence) = when (code) {
          BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED, BiometricPrompt.BIOMETRIC_ERROR_CANCELED, BiometricPrompt.BIOMETRIC_ERROR_TIMEOUT -> answer(true, false)
          else -> answer(false, message.toString())
        }
      })
    return true
  }
}

class SpeechModule(host: ModuleHost) : Module(host) {
  /** from: where it goes on after a pause; base: where the text began that the engine has; run: how often it was given to the engine (an old end doesn't count) */
  private class Item(val id: Long, val args: Array<Any?>, val answer: (Boolean, Any?) -> Unit, var from: Int = 0, var base: Int = 0, var run: Int = 0, var started: Boolean = false)

  override val area = "speech"
  private var voice: TextToSpeech? = null
  private var ready = false
  private var paused = false
  private var all: Map<String, Voice> = emptyMap()
  private val early = ArrayList<() -> Unit>()
  private val waiting = ArrayList<Item>() // spoken now and those behind it

  private fun on(tag: String, fn: (Item) -> Unit) = host.activity.runOnUiThread {
    val (id, run) = tag.split(':').map { it.toLong() }
    waiting.firstOrNull { it.id == id && it.run.toLong() == run }?.let(fn)
  }
  private fun end(item: Item, error: String? = null) {
    if (waiting.remove(item)) item.answer(error == null, error)
  }

  private fun open() {
    voice = TextToSpeech(host.activity) { status ->
      host.activity.runOnUiThread {
        ready = status == TextToSpeech.SUCCESS
        voice?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
          override fun onStart(id: String) = on(id) {
            if (!it.started) host.emit("speech", "${it.id}")
            it.started = true
          }
          override fun onRangeStart(id: String, start: Int, end: Int, frame: Int) = on(id) {
            it.from = it.base + start
            host.emit("speech", "${it.id},${it.from},${it.base + end}")
          }
          override fun onDone(id: String) = on(id) { end(it) }
          override fun onStop(id: String, interrupted: Boolean) = on(id) { if (!paused) end(it) }
          @Deprecated("")
          override fun onError(id: String) = on(id) { end(it, "cannot speak") }
        })
        if (ready) all = try { voice?.voices?.associateBy { it.name } } catch (e: Exception) { null } ?: emptyMap()
        val first = ArrayList(early)
        early.clear()
        if (!ready) {
          voice = null
          ArrayList(waiting).forEach { end(it, "no speech engine") }
        }
        first.forEach { it() }
      }
    }
  }

  // args: number, text, language, rate, pitch, volume, voice
  private fun give(item: Item) {
    val engine = voice ?: return end(item, "no speech engine")
    val args = item.args
    item.run++
    item.base = item.from
    val chosen = all[args.text(6)]
    if (chosen != null) engine.voice = chosen
    else engine.language = if (args.text(2).isEmpty()) Locale.getDefault() else Locale.forLanguageTag(args.text(2))
    engine.setSpeechRate(args.number(3, 1.0).toFloat())
    engine.setPitch(args.number(4, 1.0).toFloat())
    val options = Bundle().apply { putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, args.number(5, 1.0).toFloat()) }
    if (engine.speak(args.text(1).substring(item.base), TextToSpeech.QUEUE_ADD, options, "${item.id}:${item.run}") != TextToSpeech.SUCCESS) end(item, "cannot speak")
  }

  // "id \t name \t language \t quality \t 1 if it needs the network", one in a line; not those that would have to be downloaded
  private fun list() = all.values.filter { TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in (it.features ?: emptySet()) }.joinToString("\n") {
    val quality = if (it.quality >= Voice.QUALITY_VERY_HIGH) "best" else if (it.quality >= Voice.QUALITY_HIGH) "high" else if (it.quality >= Voice.QUALITY_NORMAL) "normal" else "low"
    "${it.name}\t${it.name}\t${it.locale.toLanguageTag()}\t$quality\t${if (it.isNetworkConnectionRequired) 1 else 0}"
  }

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    if (name != "speak" && name != "voices") return false
    if (voice == null) open()
    val run = {
      if (name == "voices") answer(true, list())
      else {
        val item = Item(args.number(0).toLong(), args, answer)
        waiting.add(item)
        if (!paused) give(item)
      }
    }
    if (ready) run() else early.add(run)
    return true
  }

  override fun callSync(name: String, args: Array<Any?>): Any? {
    when (name) {
      // the engine can only stop: resume gives it the rest, from the word (or, without ranges, the text) it was at
      "pause" -> if (!paused) {
        paused = true
        voice?.stop()
      }
      "resume" -> if (paused) {
        paused = false
        if (ready) ArrayList(waiting).forEach { give(it) }
      }
      "stop" -> {
        paused = false
        val before = ArrayList(early)
        early.clear()
        voice?.stop()
        ArrayList(waiting).forEach { end(it) }
        // those that wait for the engine: into the queue and out of it, so that they are answered
        if (before.isNotEmpty()) {
          paused = true
          before.forEach { it() }
          paused = false
          ArrayList(waiting).forEach { end(it) }
        }
      }
      else -> return super.callSync(name, args)
    }
    return null
  }
}

class MotionModule(host: ModuleHost) : Module(host), SensorEventListener {
  override val area = "motion"
  private val manager by lazy { host.activity.getSystemService(SensorManager::class.java) }
  private val acceleration = FloatArray(3)
  private val gravity = FloatArray(3)
  private val turning = FloatArray(3)
  private val matrix = floatArrayOf(1f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 1f)
  @Volatile private var interval = 0 // ms
  private var last = 0L

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    if (name == "start" && manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) == null) answer(false, "no motion sensors")
    else {
      // faster needs a permission
      interval = if (name == "start") args.number(0).toInt().coerceAtLeast(5) else 0
      listen()
      answer(true, null)
    }
    return true
  }

  // the system takes 5 to 25 ms for every sensor that is switched on or off: not on the thread that draws
  private val switcher by lazy { Handler(HandlerThread("lupine.motion").apply { start() }.looper) }
  private val main = Handler(Looper.getMainLooper())
  @Volatile private var paused = false

  private fun listen() {
    switcher.removeCallbacksAndMessages(null)
    switcher.post {
      manager.unregisterListener(this)
      val ms = interval
      if (ms > 0 && !paused) listOf(Sensor.TYPE_ROTATION_VECTOR, Sensor.TYPE_GYROSCOPE, Sensor.TYPE_LINEAR_ACCELERATION, Sensor.TYPE_ACCELEROMETER)
        .mapNotNull(manager::getDefaultSensor).forEach { manager.registerListener(this, it, ms * 1000, main) }
    }
  }
  override fun onPause() {
    paused = true
    if (interval > 0) listen()
  }
  override fun onResume() {
    paused = false
    if (interval > 0) listen()
  }

  override fun onSensorChanged(e: SensorEvent) {
    if (interval == 0 || paused) return // on its way when they were switched off
    when (e.sensor.type) {
      Sensor.TYPE_ROTATION_VECTOR -> return SensorManager.getRotationMatrixFromVector(matrix, e.values)
      Sensor.TYPE_GYROSCOPE -> return e.values.copyInto(turning, 0, 0, 3).let {}
      Sensor.TYPE_LINEAR_ACCELERATION -> return e.values.copyInto(acceleration, 0, 0, 3).let {}
    }
    e.values.copyInto(gravity, 0, 0, 3)
    // sensors are often faster than what was asked for
    if (e.timestamp - last < interval * 800_000L) return
    last = e.timestamp
    host.emit("motion", (acceleration + gravity + turning.map { Math.toDegrees(it.toDouble()).toFloat() } + matrix.asList()).joinToString(","))
  }
  override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) {}
}
