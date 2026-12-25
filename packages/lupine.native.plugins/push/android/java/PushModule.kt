package com.uuware.lupine.push

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.uuware.lupine.MainActivity
import com.uuware.lupine.Module
import com.uuware.lupine.ModuleHost
import com.uuware.lupine.R

// Push notifications on Android with Firebase Cloud Messaging, without the google-services plugin of Gradle: the
// options come from lupineNative.plugins.push of the app (the values of its google-services.json). A notification
// that comes while the app is in the background is shown by FCM; tapped, its data (lupine.notification, see
// lupine.api/push) reaches onNotification through the extras of the Intent, as those of the app itself.

private const val APP_ID = "{{firebaseAppId}}"
private const val API_KEY = "{{firebaseApiKey}}"
private const val PROJECT_ID = "{{firebaseProjectId}}"
private const val SENDER_ID = "{{firebaseSenderId}}"
private val configured get() = !APP_ID.startsWith("{{") && !API_KEY.startsWith("{{") && !PROJECT_ID.startsWith("{{") && !SENDER_ID.startsWith("{{")

internal fun channel(context: Context) {
  if (Build.VERSION.SDK_INT >= 26)
    context.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel("lupine", context.applicationInfo.loadLabel(context.packageManager), NotificationManager.IMPORTANCE_HIGH))
}

/** Firebase before the app (its process may be started by a push) */
class PushInit : ContentProvider() {
  override fun onCreate(): Boolean {
    val context = context ?: return false
    if (configured && FirebaseApp.getApps(context).isEmpty())
      FirebaseApp.initializeApp(context, FirebaseOptions.Builder().setApplicationId(APP_ID).setApiKey(API_KEY).setProjectId(PROJECT_ID).setGcmSenderId(SENDER_ID).build())
    channel(context)
    return false
  }
  override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?) = null
  override fun getType(uri: Uri): String? = null
  override fun insert(uri: Uri, values: ContentValues?): Uri? = null
  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?) = 0
  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?) = 0
}

class PushService : FirebaseMessagingService() {
  override fun onNewToken(token: String) {
    Handler(Looper.getMainLooper()).post { PushModule.current?.host?.emit?.invoke("push.token", token) }
  }

  // while the app is in front FCM shows nothing: shown here as FCM would, tapped it opens the app with its data
  @Suppress("DEPRECATION")
  override fun onMessageReceived(message: RemoteMessage) {
    val n = message.notification ?: return
    channel(this)
    val id = message.messageId ?: System.currentTimeMillis().toString()
    val open = TapKey.mark(this, Intent(id, null, this, MainActivity::class.java).putExtra("lupine.notification", message.data["lupine.notification"] ?: "push\n{}"), "push")
    val manager = getSystemService(NotificationManager::class.java)
    manager.notify(
      id, 0,
      (if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, "lupine") else Notification.Builder(this).setDefaults(Notification.DEFAULT_ALL))
        .setSmallIcon(R.drawable.notification).setContentTitle(n.title ?: "").setContentText(n.body ?: "").setStyle(Notification.BigTextStyle().bigText(n.body ?: ""))
        .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)).setAutoCancel(true).build()
    )
  }
}

class PushModule(host: ModuleHost) : Module(host) {
  override val area get() = "push"

  companion object {
    @Volatile internal var current: PushModule? = null
  }

  override fun start() {
    current = this
  }

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    if (name != "token" && name != "stop") return false
    if (!configured || FirebaseApp.getApps(host.activity).isEmpty()) return answer(false, "push: firebaseAppId, firebaseApiKey, firebaseProjectId and firebaseSenderId in lupineNative.plugins.push").let { true }
    val messaging = FirebaseMessaging.getInstance()
    when (name) {
      "token" -> messaging.token.addOnCompleteListener { if (it.isSuccessful) answer(true, it.result) else answer(false, "push: ${it.exception?.message}") }
      else -> messaging.deleteToken().addOnCompleteListener { if (it.isSuccessful) answer(true, null) else answer(false, "push: ${it.exception?.message}") }
    }
    return true
  }
}
