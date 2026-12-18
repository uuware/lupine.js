package com.uuware.lupine

import android.app.Dialog
import android.content.Context
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import android.view.Surface
import android.view.TextureView
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.widget.HorizontalScrollView
import android.widget.ScrollView
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Draws a 24 x 24 path (absolute M L C Z) in one color. */
class Icon(context: Context) : View(context) {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    strokeCap = Paint.Cap.ROUND
    strokeJoin = Paint.Join.ROUND
    style = Paint.Style.STROKE
    strokeWidth = 2f
  }
  private var path = Path()

  var color: Int
    get() = paint.color
    set(value) {
      paint.color = value
      invalidate()
    }

  fun setFill(fill: Boolean) {
    paint.style = if (fill) Paint.Style.FILL else Paint.Style.STROKE
    invalidate()
  }

  fun setStrokeWidth(width: Float) {
    paint.strokeWidth = width
    invalidate()
  }

  fun setPath(text: String) {
    path = Path()
    var i = 0
    val v = FloatArray(6)
    while (i < text.length) {
      val command = text[i++]
      val start = i
      while (i < text.length && text[i] !in "MLCZ") i++
      val numbers = text.substring(start, i).trim()
      if (numbers.isNotEmpty()) numbers.split(' ').forEachIndexed { n, t -> v[n] = t.toFloat() }
      when (command) {
        'M' -> path.moveTo(v[0], v[1])
        'L' -> path.lineTo(v[0], v[1])
        'C' -> path.cubicTo(v[0], v[1], v[2], v[3], v[4], v[5])
        'Z' -> path.close()
      }
    }
    invalidate()
  }

  override fun onDraw(canvas: Canvas) {
    val scale = min(width, height) / 24f
    canvas.scale(scale, scale)
    canvas.drawPath(path, paint)
  }
}

/** The border of a scroll view: over what scrolls inside, where the view is. */
fun drawFrontBorder(view: View, canvas: Canvas) {
  val look = view.background as? Look ?: return
  if (!look.borderInFront) return
  canvas.save()
  canvas.translate(view.scrollX.toFloat(), view.scrollY.toFloat())
  look.drawBorder(canvas)
  canvas.restore()
}

/** Horizontal scrolling; with paging it stops at multiples of its width. */
class Pager(context: Context) : HorizontalScrollView(context) {
  val culls = Culls()
  var paging = false
  var locked = false
  var onPage: ((Int) -> Unit)? = null
  var onScroll: (() -> Unit)? = null
  val stops = Snap(this, true)
  private var page = 0
  private var touched = false
  private var flung = false

  init {
    isHorizontalScrollBarEnabled = false
  }

  fun show(to: Int) {
    page = to
    touched = false
    post { if (isLaidOut) smoothScrollTo(page * width, 0) else scrollTo(page * width, 0) }
  }

  private fun snap(to: Int) {
    val last = ((getChildAt(0)?.width ?: 0) / width.coerceAtLeast(1) - 1).coerceAtLeast(0)
    smoothScrollTo(to.coerceIn(0, last) * width, 0)
  }

  override fun fling(velocityX: Int) {
    if (stops.step > 0) return stops.fling(velocityX)
    if (!paging) return super.fling(velocityX)
    flung = true
    snap(if (velocityX > 0) scrollX / width + 1 else scrollX / width)
  }

  override fun computeScroll() {
    if (!stops.move()) super.computeScroll()
  }

  override fun draw(canvas: Canvas) {
    super.draw(canvas)
    drawFrontBorder(this, canvas)
  }

  override fun onInterceptTouchEvent(event: MotionEvent) = !locked && (stops.catches(event) || super.onInterceptTouchEvent(event))

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (locked) return false
    if (event.actionMasked == MotionEvent.ACTION_DOWN || event.actionMasked == MotionEvent.ACTION_MOVE) {
      touched = true
      flung = false
    }
    val result = super.onTouchEvent(event)
    if (paging && !flung && (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL))
      snap((scrollX / width.toFloat()).roundToInt())
    stops.released(event)
    return result
  }

  override fun onScrollChanged(l: Int, t: Int, oldl: Int, oldt: Int) {
    super.onScrollChanged(l, t, oldl, oldt)
    culls.scrolled(l, t, width, height)
    onScroll?.invoke()
    if (!touched || width == 0) return
    val now = (l / width.toFloat()).roundToInt()
    if (now != page) {
      page = now
      onPage?.invoke(now)
    }
  }
}

class Scroller(context: Context) : ScrollView(context) {
  val culls = Culls()
  var locked = false
  var onScroll: (() -> Unit)? = null
  val stops = Snap(this, false)

  init {
    isNestedScrollingEnabled = true // in another one
  }

  override fun fling(velocityY: Int) = if (stops.step > 0) stops.fling(velocityY) else super.fling(velocityY)
  override fun computeScroll() {
    if (!stops.move()) super.computeScroll()
  }
  override fun draw(canvas: Canvas) {
    super.draw(canvas)
    drawFrontBorder(this, canvas)
  }
  override fun onInterceptTouchEvent(event: MotionEvent) = !locked && (stops.catches(event) || super.onInterceptTouchEvent(event))
  override fun onTouchEvent(event: MotionEvent) = !locked && super.onTouchEvent(event).also { stops.released(event) }
  override fun onScrollChanged(l: Int, t: Int, oldl: Int, oldt: Int) {
    super.onScrollChanged(l, t, oldl, oldt)
    culls.scrolled(l, t, width, height)
    onScroll?.invoke()
  }
}

/**
 * What a scroll view can't show isn't drawn: a box inside one leaves out of its drawing the children that are more than a
 * screen away from what it shows (Box.drawChild). Every frame of Android goes through all that the window draws, so on a
 * long page each frame of an animation paid for the whole page (measured on a Huawei with a line that moves: 36 % of a
 * core, 59 % with 300 cards below it out of sight). The box draws again when the scrolling has come half a screen nearer
 * to what it left out.
 */
class Culls {
  private class Left(val box: java.lang.ref.WeakReference<Box>, val l: Int, val t: Int, val r: Int, val b: Int)
  private val list = ArrayList<Left>()

  /** box left out what is outside l, t, r, b (in the coordinates of the content of the scroll view) */
  fun add(box: Box, l: Int, t: Int, r: Int, b: Int) {
    list.removeAll { it.box.get().let { b -> b == null || b === box } }
    list.add(Left(java.lang.ref.WeakReference(box), l, t, r, b))
  }

  fun scrolled(x: Int, y: Int, width: Int, height: Int) {
    if (list.isEmpty()) return
    list.removeAll {
      val box = it.box.get() ?: return@removeAll true
      val near = x - width / 2 < it.l || x + width + width / 2 > it.r || y - height / 2 < it.t || y + height + height / 2 > it.b
      if (near) box.invalidate()
      near
    }
  }

  companion object {
    /** The part of box that its scroll view shows, with a screen more on each side, in the box's coordinates; null: all */
    fun window(box: View, out: android.graphics.Rect): Culls? {
      var x = 0
      var y = 0
      var v: View = box
      while (true) {
        val p = v.parent as? View ?: return null
        // a box that moves or turns: what it shows can't be told this way
        if (v.translationX != 0f || v.translationY != 0f || v.rotation != 0f || v.scaleX != 1f || v.scaleY != 1f) return null
        x += v.left
        y += v.top
        val culls = (p as? Scroller)?.culls ?: (p as? Pager)?.culls
        if (culls != null) {
          if (p.width == 0 || p.height == 0) return null
          out.set(p.scrollX - x - p.width, p.scrollY - y - p.height, p.scrollX - x + 2 * p.width, p.scrollY - y + 2 * p.height)
          return culls
        }
        v = p
      }
    }
  }
}

/** Reports every finger, whatever the views inside do with them. */
class Touches(private val view: View, private val density: Float) {
  var send: ((String) -> Unit)? = null
  /** 1: a touch that moves anyhow, 'x' or 'y': that way */
  var grab = 0
  private val place = IntArray(2)
  private var startX = 0f
  private var startY = 0f
  private var decided = false

  /** Keeps scroll views from taking it over. */
  private fun claim(e: MotionEvent) {
    if (e.actionMasked == MotionEvent.ACTION_DOWN) {
      startX = e.rawX
      startY = e.rawY
      decided = false
    }
    var ours = grab == 1
    if (grab > 1 && !decided && e.actionMasked == MotionEvent.ACTION_MOVE) {
      val dx = abs(e.rawX - startX)
      val dy = abs(e.rawY - startY)
      decided = max(dx, dy) > ViewConfiguration.get(view.context).scaledTouchSlop / 2 // earlier than they do
      ours = decided && (dx > dy) == (grab == 'x'.code)
    }
    if (ours) view.parent?.requestDisallowInterceptTouchEvent(true)
  }

  fun handle(e: MotionEvent) {
    val send = send ?: return
    val type = when (e.actionMasked) {
      MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> "start"
      MotionEvent.ACTION_MOVE -> "move"
      MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP -> "end"
      MotionEvent.ACTION_CANCEL -> "cancel"
      else -> return
    }
    claim(e)
    view.getLocationInWindow(place)
    val list = StringBuilder()
    for (i in 0 until e.pointerCount) {
      if (i > 0) list.append(';')
      val x = e.getX(i)
      val y = e.getY(i)
      list.append(e.getPointerId(i)).append(',').append(x / density).append(',').append(y / density)
        .append(',').append((x + place[0]) / density).append(',').append((y + place[1]) / density)
    }
    // a move is about all of them
    val from = if (type == "move") 0 else e.actionIndex
    send("$type,${e.eventTime},$from|$list")
    if (type == "move") for (i in 1 until e.pointerCount) send("$type,${e.eventTime},$i|$list")
    if (type == "cancel") for (i in 1 until e.pointerCount) send("$type,${e.eventTime},0|${list.split(';').drop(i).joinToString(";")}")
  }
}

class CanvasView(context: Context, private val images: Images, private val density: Float) : View(context) {
  val touches = Touches(this, density)
  var through = false
  // What stays the same for a while is kept as a picture: else all of its commands run again in every frame in which
  // something moves over it.
  private val keep = Runnable { if (width in 1..4096 && height in 1..4096 && (drawing?.size ?: 0) > 400) setLayerType(LAYER_TYPE_HARDWARE, null) }
  var drawing: Drawing? = null
    set(value) {
      field = value
      if (layerType != LAYER_TYPE_NONE) setLayerType(LAYER_TYPE_NONE, null)
      removeCallbacks(keep)
      postDelayed(keep, 150)
      invalidate()
    }

  override fun onDraw(canvas: Canvas) {
    canvas.scale(density, density)
    drawing?.paint(canvas, images, false)
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (through) return false
    if (touches.send == null) return super.dispatchTouchEvent(event)
    touches.handle(event)
    super.dispatchTouchEvent(event)
    return true
  }
}

class VideoView(context: Context) : TextureView(context), TextureView.SurfaceTextureListener {
  /** width, height, duration (seconds, 0: unknown) */
  var onLoad: ((Int, Int, Double) -> Unit)? = null
  var onEnd: (() -> Unit)? = null
  var onError: ((String) -> Unit)? = null
  /** position, duration (seconds) */
  var onProgress: ((Double, Double) -> Unit)? = null
  var onBuffering: ((Boolean) -> Unit)? = null
  var paused = false
    set(value) {
      field = value
      if (ready) if (value) player?.pause() else player?.start()
      ticking()
    }
  var muted = false
    set(value) {
      field = value
      player?.setVolume(if (value) 0f else 1f, if (value) 0f else 1f)
    }
  var loop = false
    set(value) {
      field = value
      player?.isLooping = value
    }
  var cover = false
    set(value) {
      field = value
      fit()
    }
  private var player: MediaPlayer? = null
  private var ready = false
  private var src = ""
  private var headers = ""
  /** of this view; the player draws into the one of the full screen while there is one */
  private var surface: Surface? = null
  private var full: Dialog? = null
  private var fullSurface: Surface? = null
  private var fullView: TextureView? = null
  private val main = Handler(Looper.getMainLooper())
  // where it is, about 4 times a second while it plays
  private val tick = object : Runnable {
    override fun run() {
      main.removeCallbacks(this)
      if (!ready || paused) return
      if (player?.isPlaying == true) progress()
      main.postDelayed(this, 250)
    }
  }

  init {
    surfaceTextureListener = this
    isOpaque = false
  }

  fun open(source: String, requestHeaders: String) {
    src = source
    headers = requestHeaders
    start()
  }

  private fun start() {
    release()
    if (src.isEmpty() || !isAvailable) return
    player = MediaPlayer().apply {
      try {
        if (src.startsWith("asset:/")) context.assets.openFd(src.substring(7)).use { setDataSource(it.fileDescriptor, it.startOffset, it.length) }
        else if (headers.isNotEmpty()) setDataSource(context, android.net.Uri.parse(src), headerMap(headers))
        else setDataSource(src)
      } catch (e: Exception) {
        onError?.invoke(e.message ?: e.toString())
        return
      }
      surface = Surface(surfaceTexture)
      setSurface(fullSurface ?: surface)
      isLooping = loop
      setVolume(if (muted) 0f else 1f, if (muted) 0f else 1f)
      setOnPreparedListener {
        ready = true
        fit()
        fullView?.let { fit(it) }
        onLoad?.invoke(videoWidth, videoHeight, duration())
        progress()
        if (!paused) start()
        ticking()
      }
      setOnCompletionListener {
        progress()
        onEnd?.invoke()
      }
      setOnSeekCompleteListener { progress() }
      setOnInfoListener { _, what, _ ->
        if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START) onBuffering?.invoke(true)
        if (what == MediaPlayer.MEDIA_INFO_BUFFERING_END) onBuffering?.invoke(false)
        false
      }
      setOnErrorListener { _, what, _ ->
        onError?.invoke("error $what")
        true
      }
      prepareAsync()
    }
  }

  private fun duration() = player?.takeIf { ready }?.duration?.takeIf { it > 0 }?.div(1000.0) ?: 0.0
  private fun progress() {
    val p = player?.takeIf { ready } ?: return
    onProgress?.invoke(p.currentPosition / 1000.0, duration())
  }
  private fun ticking() {
    main.removeCallbacks(tick)
    if (ready && !paused && onProgress != null) main.postDelayed(tick, 250)
  }
  fun listenProgress(send: (Double, Double) -> Unit) {
    onProgress = send
    progress()
    ticking()
  }

  fun play() {
    paused = false
  }
  fun pause() {
    paused = true
  }
  fun seek(seconds: Double) = player?.takeIf { ready }?.seekTo((seconds * 1000).toInt())
  fun release() {
    ready = false
    main.removeCallbacks(tick)
    player?.release()
    player = null
    surface?.release()
    surface = null
  }

  /** The whole screen: a dialog of its own, the player draws there meanwhile. */
  fun fullscreen(on: Boolean) {
    if (on == (full != null)) return
    if (!on) {
      leave()
      full?.dismiss()
      return
    }
    val big = TextureView(context)
    big.surfaceTextureListener = object : SurfaceTextureListener {
      override fun onSurfaceTextureAvailable(s: SurfaceTexture, w: Int, h: Int) {
        fullSurface = Surface(s)
        player?.setSurface(fullSurface)
        fit(big)
      }
      override fun onSurfaceTextureSizeChanged(s: SurfaceTexture, w: Int, h: Int) = fit(big)
      override fun onSurfaceTextureUpdated(s: SurfaceTexture) {}
      override fun onSurfaceTextureDestroyed(s: SurfaceTexture): Boolean {
        leave()
        return true
      }
    }
    fullView = big
    full = Dialog(context, android.R.style.Theme_Black_NoTitleBar_Fullscreen).apply {
      setContentView(big)
      setOnDismissListener {
        leave()
        full = null
        fullView = null
      }
      show()
      window?.let {
        @Suppress("DEPRECATION")
        if (Build.VERSION.SDK_INT >= 30) it.insetsController?.let { c ->
          c.hide(WindowInsets.Type.systemBars())
          c.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        } else it.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
      }
    }
  }

  /** back to this view */
  private fun leave() {
    val s = fullSurface ?: return
    fullSurface = null
    player?.setSurface(surface)
    s.release()
  }

  private fun fit() = fit(this)
  private fun fit(view: TextureView) {
    val p = player ?: return
    if (!ready || p.videoWidth == 0 || view.width == 0) return
    val kx = view.width / p.videoWidth.toFloat()
    val ky = view.height / p.videoHeight.toFloat()
    // the full screen shows all of it
    val k = if (cover && view === this) max(kx, ky) else min(kx, ky)
    view.setTransform(Matrix().apply { setScale(k / kx, k / ky, view.width / 2f, view.height / 2f) })
  }

  override fun onSurfaceTextureAvailable(s: SurfaceTexture, w: Int, h: Int) = start()
  override fun onSurfaceTextureSizeChanged(s: SurfaceTexture, w: Int, h: Int) = fit()
  override fun onSurfaceTextureUpdated(s: SurfaceTexture) {}
  override fun onSurfaceTextureDestroyed(s: SurfaceTexture): Boolean {
    release()
    return true
  }
}
