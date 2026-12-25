package com.uuware.lupine

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/**
 * Keeps the app going while it plays or speaks behind a locked screen; the notification is what the system shows of it.
 * In the manifest only of apps with the permission 'backgroundAudio' (bin/plugins.js).
 */
class PlaybackService : Service() {
  companion object {
    const val ID = 7101
    var notification: Notification? = null
      set(value) {
        field = value
        if (value != null) last = value
      }
    private var last: Notification? = null
    /** it has started: only then it may be stopped */
    var up = false
    /** the buttons of the notification */
    var onAction: ((String) -> Unit)? = null
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val action = intent?.action
    if (action != null) onAction?.invoke(action)
    up = true
    // Android wants a notification from every start, also when the app has stopped meanwhile
    last?.let { if (Build.VERSION.SDK_INT >= 29) startForeground(ID, it, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK) else startForeground(ID, it) }
    if (notification == null) stopSelf()
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    up = false
    super.onDestroy()
  }

  // the app was wiped out of the list of recent apps: its script is gone, so nothing would be left to stop the voice
  override fun onTaskRemoved(intent: Intent?) {
    onAction?.invoke("stop")
    stopSelf()
  }
}

/** The lock screen, the notification with the controls and the keys of a headset, see mediaControls in device.ts. */
class PlaybackModule(host: ModuleHost) : Module(host) {
  override val area = "playback"
  private val context = host.activity
  private val audio by lazy { context.getSystemService(AudioManager::class.java) }
  private val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
  private var session: MediaSession? = null
  private var awake: PowerManager.WakeLock? = null
  private var quiet: AudioTrack? = null
  private var focus: AudioFocusRequest? = null
  private var playing = false
  private var lost = false // paused because another app plays for a moment
  private var artwork: Bitmap? = null
  private var artworkPath = ""
  private var shown: Array<Any?> = emptyArray()

  private fun tell(action: String) = host.emit("playback", action)

  private val noisy = object : BroadcastReceiver() { // the headphones are pulled out
    override fun onReceive(c: Context, intent: Intent) {
      if (playing) tell("pause")
    }
  }
  private val onFocus = AudioManager.OnAudioFocusChangeListener { change ->
    when (change) {
      AudioManager.AUDIOFOCUS_LOSS, AudioManager.AUDIOFOCUS_LOSS_TRANSIENT, AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> if (playing) {
        tell("pause")
        lost = change != AudioManager.AUDIOFOCUS_LOSS
      }
      AudioManager.AUDIOFOCUS_GAIN -> if (lost) {
        lost = false
        tell("play")
      }
    }
  }

  @Suppress("DEPRECATION")
  private fun begin() {
    if (Build.VERSION.SDK_INT >= 26) {
      val request = focus ?: AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attributes).setWillPauseWhenDucked(true).setOnAudioFocusChangeListener(onFocus).build().also { focus = it }
      audio.requestAudioFocus(request)
    } else audio.requestAudioFocus(onFocus, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
    silence()
    if (awake == null) awake = context.getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lupine:playback").apply { setReferenceCounted(false) }
    // an app that forgets to stop doesn't keep the device awake for ever
    awake?.acquire(6 * 3600000L)
  }

  /**
   * Speech is the sound of its engine, another app: the keys of a headset go to the app that plays, and phones that save
   * power (Huawei) put one that plays nothing to sleep a few seconds after the screen has gone off, in the middle of a
   * text. So the app plays silence of its own as long as it says that it plays.
   */
  private fun silence() {
    if (quiet != null) return
    try {
      val second = ByteArray(16000)
      quiet = AudioTrack.Builder().setAudioAttributes(attributes).setAudioFormat(AudioFormat.Builder().setSampleRate(8000).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
        .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(second.size).build().apply {
          write(second, 0, second.size)
          setLoopPoints(0, second.size / 2, -1)
          play()
        }
    } catch (e: Exception) {
      // no more than the above
    }
  }

  /** nothing plays any more */
  private fun rest() {
    awake?.release()
    quiet?.release()
    quiet = null
  }

  private fun open(): MediaSession = session ?: MediaSession(context, "lupine").apply {
    setCallback(object : MediaSession.Callback() {
      override fun onPlay() = tell("play")
      override fun onPause() = tell("pause")
      override fun onStop() = tell("stop")
      override fun onSkipToNext() = tell("next")
      override fun onSkipToPrevious() = tell("previous")
      override fun onFastForward() = tell("forward")
      override fun onRewind() = tell("backward")
      override fun onSeekTo(pos: Long) = tell("seek,${pos / 1000.0}")
    })
    session = this
    PlaybackService.onAction = ::tell
    val filter = IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
    if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(noisy, filter, Context.RECEIVER_NOT_EXPORTED) else context.registerReceiver(noisy, filter)
  }

  private fun button(icon: Int, name: String): Notification.Action {
    val intent = Intent(name, null, context, PlaybackService::class.java)
    return Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(context, icon), name, PendingIntent.getService(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)).build()
  }

  // title, subtitle, album, artwork, actions, playing, duration, position
  @Suppress("DEPRECATION")
  private fun show(args: Array<Any?>) {
    shown = args
    val s = open()
    val names = args.text(4).split(',')
    val duration = args.number(6)
    s.setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, args.text(0)).putString(MediaMetadata.METADATA_KEY_ARTIST, args.text(1)).putString(MediaMetadata.METADATA_KEY_ALBUM, args.text(2))
      .putLong(MediaMetadata.METADATA_KEY_DURATION, if (duration > 0) (duration * 1000).toLong() else -1L).apply { artwork?.let { putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, it) } }.build())
    var can = PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_STOP
    if ("next" in names) can = can or PlaybackState.ACTION_SKIP_TO_NEXT
    if ("previous" in names) can = can or PlaybackState.ACTION_SKIP_TO_PREVIOUS
    if ("forward" in names) can = can or PlaybackState.ACTION_FAST_FORWARD
    if ("backward" in names) can = can or PlaybackState.ACTION_REWIND
    if ("seek" in names) can = can or PlaybackState.ACTION_SEEK_TO
    s.setPlaybackState(PlaybackState.Builder().setActions(can).setState(if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED, (args.number(7) * 1000).toLong(), if (playing) 1f else 0f).build())
    s.isActive = true

    val buttons = ArrayList<Notification.Action>()
    if ("previous" in names) buttons.add(button(android.R.drawable.ic_media_previous, "previous")) else if ("backward" in names) buttons.add(button(android.R.drawable.ic_media_rew, "backward"))
    val middle = buttons.size
    buttons.add(if (playing) button(android.R.drawable.ic_media_pause, "pause") else button(android.R.drawable.ic_media_play, "play"))
    if ("next" in names) buttons.add(button(android.R.drawable.ic_media_next, "next")) else if ("forward" in names) buttons.add(button(android.R.drawable.ic_media_ff, "forward"))
    val manager = context.getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(NotificationChannel("lupine.playback", context.applicationInfo.loadLabel(context.packageManager), NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
    val n = (if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, "lupine.playback") else Notification.Builder(context))
      .setSmallIcon(R.drawable.notification).setContentTitle(args.text(0)).setContentText(args.text(1)).setLargeIcon(artwork).setOngoing(playing).setShowWhen(false)
      .setVisibility(Notification.VISIBILITY_PUBLIC).setCategory(Notification.CATEGORY_TRANSPORT)
      .setContentIntent(PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
      .setStyle(Notification.MediaStyle().setMediaSession(s.sessionToken).setShowActionsInCompactView(*(if (buttons.size == 3) intArrayOf(0, 1, 2) else intArrayOf(middle)))).apply { buttons.forEach { addAction(it) } }.build()
    val running = PlaybackService.notification != null
    PlaybackService.notification = n
    // it stays in front while it is paused: an app in the background may not start it again
    if (running) manager.notify(PlaybackService.ID, n)
    else {
      val intent = Intent(context, PlaybackService::class.java)
      if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
    }
  }

  @Suppress("DEPRECATION")
  private fun clear() {
    playing = false
    lost = false
    rest()
    PlaybackService.notification = null
    val s = session ?: return
    session = null
    s.isActive = false
    s.release()
    context.unregisterReceiver(noisy)
    if (Build.VERSION.SDK_INT >= 26) focus?.let { audio.abandonAudioFocusRequest(it) } else audio.abandonAudioFocus(onFocus)
    if (PlaybackService.up) context.stopService(Intent(context, PlaybackService::class.java))
  }

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    when (name) {
      "clear" -> clear()
      "set" -> {
        if (context.checkSelfPermission("android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK") != PackageManager.PERMISSION_GRANTED && Build.VERSION.SDK_INT >= 34 || context.packageManager.resolveService(Intent(context, PlaybackService::class.java), 0) == null) {
          answer(false, "'backgroundAudio' is missing in lupineNative.permissions")
          return true
        }
        val was = playing
        playing = args.bool(5)
        if (playing && !was) begin()
        if (!playing) rest()
        val path = args.text(3)
        if (path != artworkPath) {
          artworkPath = path
          artwork = null
          if (path.isNotEmpty()) host.images.load(path) { bitmap, _ ->
            if (path == artworkPath && bitmap != null) {
              artwork = bitmap
              if (session != null) show(shown)
            }
          }
        }
        show(args)
      }
      else -> return false
    }
    answer(true, null)
    return true
  }
}
