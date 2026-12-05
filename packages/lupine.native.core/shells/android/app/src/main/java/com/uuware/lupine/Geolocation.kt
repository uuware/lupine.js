package com.uuware.lupine

import android.annotation.SuppressLint
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper

/** Where the device is, from the system itself, without Google Play. See device.ts. */
@SuppressLint("MissingPermission")
class GeolocationModule(host: ModuleHost) : Module(host) {
  override val area = "geolocation"
  private val manager by lazy { host.activity.getSystemService(LocationManager::class.java) }
  private val main = Handler(Looper.getMainLooper())

  private inner class Listener(val fn: (Location) -> Unit) : LocationListener {
    override fun onLocationChanged(location: Location) = fn(location)
    // abstract in older versions
    override fun onProviderEnabled(provider: String) {}
    override fun onProviderDisabled(provider: String) {}
    @Deprecated("")
    override fun onStatusChanged(provider: String, status: Int, extras: Bundle?) {}
  }
  private var watcher: Listener? = null

  private fun listen(high: Boolean, listener: Listener) {
    val on = manager.getProviders(true)
    val wanted = when {
      Build.VERSION.SDK_INT >= 31 && LocationManager.FUSED_PROVIDER in on -> listOf(LocationManager.FUSED_PROVIDER)
      high -> listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
      else -> listOf(LocationManager.NETWORK_PROVIDER)
    }
    val providers = wanted.intersect(on.toSet()).ifEmpty { on.toSet() - LocationManager.PASSIVE_PROVIDER }
    if (providers.isEmpty()) throw Exception("location is switched off")
    for (p in providers) {
      if (Build.VERSION.SDK_INT >= 31) {
        val quality = if (high) android.location.LocationRequest.QUALITY_HIGH_ACCURACY else android.location.LocationRequest.QUALITY_LOW_POWER
        manager.requestLocationUpdates(p, android.location.LocationRequest.Builder(1000).setQuality(quality).build(), host.activity.mainExecutor, listener)
      } else manager.requestLocationUpdates(p, 1000, 0f, listener, Looper.getMainLooper())
    }
  }

  private fun text(l: Location) = listOf(l.latitude, l.longitude, l.accuracy, if (l.hasAltitude()) l.altitude else "", if (l.hasBearing()) l.bearing else "", if (l.hasSpeed()) l.speed else "", l.time).joinToString(",")

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    if (name == "stop") {
      watcher?.let { manager.removeUpdates(it) }
      watcher = null
      answer(true, null)
      return true
    }
    // the user can choose to give only the second one
    host.permission("android.permission.ACCESS_FINE_LOCATION,android.permission.ACCESS_COARSE_LOCATION") { granted ->
      if (name == "permission") return@permission answer(true, if (granted) "granted" else "denied")
      if (!granted) return@permission answer(false, "location: denied")
      try {
        if (name == "start") {
          watcher?.let { manager.removeUpdates(it) }
          watcher = Listener { host.emit("geolocation", text(it)) }.also { listen(args.bool(0), it) }
          answer(true, null)
        } else get(args.bool(0), answer)
      } catch (e: Exception) {
        answer(false, e.message ?: e.toString())
      }
    }
    return true
  }

  private fun get(high: Boolean, answer: (Boolean, Any?) -> Unit) {
    var listener: Listener? = null
    val finish = { l: Location? ->
      main.removeCallbacksAndMessages(listener)
      manager.removeUpdates(listener!!)
      if (l != null) answer(true, text(l)) else answer(false, "no location")
    }
    listener = Listener(finish)
    listen(high, listener)
    // indoors: the last place it was at, if there is one
    main.postAtTime({ finish(manager.getProviders(true).mapNotNull(manager::getLastKnownLocation).maxByOrNull { it.time }) }, listener, android.os.SystemClock.uptimeMillis() + 20000)
  }
}
