package com.uuware.lupine

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONObject
import java.util.Calendar

/**
 * A tapped notification opens the app with an intent, and any other app can send one like it. Those that the app has shown
 * have a random text that only it knows: onNotification says where a tap comes from. Those that FCM shows itself (the app
 * was not in front) can't have it: they are 'unknown'.
 */
object TapKey {
  fun of(context: Context): String {
    val store = context.getSharedPreferences("lupine.taps", Context.MODE_PRIVATE)
    return store.getString("key", null) ?: ByteArray(16).also { java.security.SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }.also { store.edit().putString("key", it).apply() }
  }

  /** source: local or push */
  fun mark(context: Context, intent: Intent, source: String): Intent = intent.putExtra("lupine.tap", "$source ${of(context)}")

  fun source(context: Context, intent: Intent): String {
    val (source, key) = (intent.getStringExtra("lupine.tap") ?: "").split(' ').let { if (it.size == 2) it else return "unknown" }
    return if (key == of(context) && (source == "local" || source == "push")) source else "unknown"
  }
}

/** Notifications from the app itself, see device.ts. They are kept in preferences, for when the device restarts. */
private class Schedule(private val context: Context) {
  private val store = context.getSharedPreferences("lupine.notifications", Context.MODE_PRIVATE)
  private val alarms = context.getSystemService(AlarmManager::class.java)
  val manager: NotificationManager = context.getSystemService(NotificationManager::class.java)
  val ids: Set<String> get() = store.all.keys

  operator fun get(id: String) = store.getString(id, null)?.let { JSONObject(it) }

  private fun alarm(id: String) = PendingIntent.getBroadcast(context, 0, Intent(id, null, context, NotificationReceiver::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

  fun set(id: String, n: JSONObject) {
    if (n.getString("repeat").isNotEmpty()) {
      val next = Calendar.getInstance().apply { timeInMillis = n.getLong("at") }
      while (next.timeInMillis <= System.currentTimeMillis()) next.add(Calendar.DAY_OF_YEAR, if (n.getString("repeat") == "week") 7 else 1)
      n.put("at", next.timeInMillis)
    }
    store.edit().putString(id, n.toString()).apply()
    alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, n.getLong("at"), alarm(id))
  }

  fun cancel(id: String) {
    alarms.cancel(alarm(id))
    store.edit().remove(id).apply()
    manager.cancel(id, 0)
  }

  @Suppress("DEPRECATION")
  fun show(id: String) {
    val n = this[id] ?: return
    if (n.getString("repeat").isEmpty()) store.edit().remove(id).apply()
    else set(id, n)
    if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(NotificationChannel("lupine", context.applicationInfo.loadLabel(context.packageManager), NotificationManager.IMPORTANCE_HIGH))
    val open = TapKey.mark(context, Intent(id, null, context, MainActivity::class.java).putExtra("lupine.notification", "$id\n${n.getString("data")}"), "local")
    manager.notify(
      id, 0,
      (if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, "lupine") else Notification.Builder(context).setDefaults(Notification.DEFAULT_ALL))
        .setSmallIcon(R.drawable.notification).setContentTitle(n.getString("title")).setContentText(n.getString("body")).setStyle(Notification.BigTextStyle().bigText(n.getString("body")))
        .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)).setAutoCancel(true).build()
    )
  }
}

class NotificationReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val schedule = Schedule(context)
    if (intent.action == Intent.ACTION_BOOT_COMPLETED) schedule.ids.forEach { schedule.set(it, schedule[it]!!) }
    else schedule.show(intent.action!!)
  }
}

class NotificationsModule(host: ModuleHost) : Module(host) {
  override val area = "notifications"
  private val schedule by lazy { Schedule(host.activity) }

  override fun start() = tapped(host.activity.intent)
  override fun onNewIntent(intent: Intent) = tapped(intent)
  private fun tapped(intent: Intent?) {
    val text = intent?.getStringExtra("lupine.notification") ?: return
    // not again when the app comes back from the list of recent apps
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) host.emit("notification", "\u0001${TapKey.source(host.activity, intent)}\n$text")
  }

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    val allowed = { schedule.manager.areNotificationsEnabled() }
    when (name) {
      "permission" ->
        if (Build.VERSION.SDK_INT < 33) answer(true, if (allowed()) "granted" else "denied")
        else host.permission("android.permission.POST_NOTIFICATIONS") { answer(true, if (it) "granted" else "denied") }
      "schedule" -> {
        if (!allowed()) return answer(false, "notifications: denied").let { true }
        schedule.set(args.text(0), JSONObject().put("title", args.text(1)).put("body", args.text(2)).put("at", args.number(3).toLong()).put("repeat", args.text(4)).put("data", args.text(5)))
        answer(true, null)
      }
      "cancel" -> {
        schedule.cancel(args.text(0))
        answer(true, null)
      }
      "cancelAll" -> {
        schedule.ids.forEach(schedule::cancel)
        schedule.manager.cancelAll()
        answer(true, null)
      }
      "pending" -> answer(true, schedule.ids.joinToString("\u001e") { id -> schedule[id]!!.let { "$id\u001f${it.getString("title")}\u001f${it.getString("body")}\u001f${it.getLong("at")}" } })
      else -> return false
    }
    return true
  }
}
