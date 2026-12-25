package com.uuware.lupine

import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.Point
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.text.InputFilter
import android.text.InputType
import android.util.TypedValue
import android.view.Choreographer
import android.view.KeyEvent
import android.view.ContextThemeWrapper
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.WindowInsets
import android.view.animation.DecelerateInterpolator
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.SeekBar
import android.widget.Switch
import android.widget.TextView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.roundToInt

/** Maps the standard components to Android widgets. Called from android_host.cpp, on the UI thread only. */
class LupineHost(private val context: Activity, private val root: Box) {
  private class Entry(val type: String, var view: View, val container: Box?) {
    var look: Look? = null
    var text: TextLook? = null
    var module: ModuleView? = null
    var src = ""
    var headers = ""
    var loaded: ((Int, Int) -> Unit)? = null
    var failed: ((String) -> Unit)? = null
    var min = 0.0
    var max = 1.0
    var step = 0.0
    var value = 0.0
    var transition = 0L
    var translated = false
    var scale = 1f
    var scaleX = 1f
    var scaleY = 1f
    // what the app has chosen itself stays when the appearance changes
    var ownColor = false
    var ownHint = false
    var ownBackground = false
  }

  private val density = context.resources.displayMetrics.density
  private val views = HashMap<Int, Entry>()
  private val handler = Handler(Looper.getMainLooper())
  private val handle: Long

  init {
    views[ROOT] = Entry("view", root, root)
    handle = nativeCreate(density)
    // not inside the layout pass: the result asks for a new layout
    root.onSize = { _, _ -> root.post { updateWindow() } }
  }

  private val images = Images(context)
  val services: Services = Services(context, images) { call, ok, value -> nativeAnswer(handle, call, ok, value) }

  var onAppearance: ((Boolean) -> Unit)? = null
  private val insets = IntArray(4)

  fun setInsets(top: Int, right: Int, bottom: Int, left: Int) {
    intArrayOf(top, right, bottom, left).copyInto(insets)
    root.post { updateWindow() }
  }

  /** the app has been laid out (and its first page has come when it keeps the splash screen: splash.keep) */
  val ready get() = laidOut && (!splashKept || splashDone)
  private var laidOut = false
  @Volatile private var splashKept = false
  @Volatile private var splashDone = false
  private fun splashGone() {
    splashDone = true
    root.post { root.invalidate() }
  }

  fun updateWindow() {
    tellWindow(root.width, root.height)
    laidOut = root.width > 0
  }

  private fun tellWindow(width: Int, height: Int) {
    val dark = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
    val (t, r, b, l) = insets.map { it / density }
    nativeWindow(handle, width / density, height / density, t, r, b, l, dark)
  }

  /** The size the window is about to have, before it has been laid out: what the app measures while it starts is right then. */
  @Suppress("DEPRECATION")
  fun expectWindow() {
    if (root.width > 0) return
    val windows = context.windowManager
    val (width, height) = if (Build.VERSION.SDK_INT >= 30) {
      val metrics = windows.currentWindowMetrics
      val i = metrics.windowInsets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
      intArrayOf(i.top, i.right, i.bottom, i.left).copyInto(insets)
      metrics.bounds.width() to metrics.bounds.height()
    } else {
      val size = Point().also { windows.defaultDisplay.getSize(it) }
      if (!context.isInMultiWindowMode) {
        val real = Point().also { windows.defaultDisplay.getRealSize(it) }
        val bar = systemSize("navigation_bar_height")
        insets[0] = systemSize("status_bar_height")
        insets[1] = if (real.x - size.x >= bar) bar else 0
        insets[2] = if (real.y - size.y >= bar) bar else 0
        size.set(real.x, real.y)
      }
      size.x to size.y
    }
    tellWindow(width, height)
  }

  @Suppress("DiscouragedApi", "InternalInsetResource")
  private fun systemSize(name: String) = context.resources.getIdentifier(name, "dimen", "android").let { if (it > 0) context.resources.getDimensionPixelSize(it) else 0 }

  fun back() = emit(0, "back")
  /** an event of the app itself */
  fun app(name: String, text: String) = emit(0, name, text)
  /** of a keyboard; what is typed into a field or a page belongs to it */
  fun key(event: KeyEvent) {
    val field = context.currentFocus.let { it is TextView && it.onCheckIsTextEditor() || it is WebView }
    if (event.action == KeyEvent.ACTION_DOWN && (!field || event.isCtrlPressed || event.isMetaPressed)) keyText(event)?.let { emit(0, "key", it) }
  }
  fun documents(): String = context.filesDir.path
  fun cache(): String = context.cacheDir.path
  fun assets(): android.content.res.AssetManager = context.assets

  val modules = ModuleHost(context, { event, payload -> emitAny(0, event, payload) }, services::startForResult, services::permission, images).let { host -> (builtin + plugins).map { it(host) } }
  private fun moduleOf(name: String) = name.substringBefore('.', "").let { area -> modules.firstOrNull { it.area == area } }
  private fun emitAny(node: Int, event: String, payload: Any?) = when (payload) {
    null -> nativeEvent(handle, node, event, NULL, null, 0.0)
    is Boolean -> nativeEvent(handle, node, event, BOOL, null, if (payload) 1.0 else 0.0)
    is Number -> nativeEvent(handle, node, event, NUMBER, null, payload.toDouble())
    is ByteArray -> nativeBytes(handle, node, event, payload)
    else -> nativeEvent(handle, node, event, STRING, payload.toString(), 0.0)
  }

  fun call(call: Int, name: String, args: Array<Any?>) {
    val module = moduleOf(name) ?: return services.call(call, name, args)
    try {
      if (module.call(name.substringAfter('.'), args) { ok, value -> nativeAnswer(handle, call, ok, value) }) return
      services.call(call, name, args)
    } catch (e: Exception) {
      nativeAnswer(handle, call, false, e.message ?: e.toString())
    }
  }
  fun callSync(name: String, args: Array<Any?>): Any? {
    // the splash screen stays while the first page loads (10 s at most)
    if (name == "splash.keep") {
      splashKept = true
      root.postDelayed({ splashGone() }, 10000)
      return null
    }
    if (name == "splash.done") {
      splashGone()
      return null
    }
    if (name != "view.window") return moduleOf(name)?.callSync(name.substringAfter('.'), args) ?: if (moduleOf(name) != null) null else services.callSync(name, args)
    // what was just laid out by Yoga has its place only after Android's own layout
    if (root.isLayoutRequested && root.width > 0) {
      root.measure(View.MeasureSpec.makeMeasureSpec(root.width, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(root.height, View.MeasureSpec.EXACTLY))
      root.layout(root.left, root.top, root.right, root.bottom)
    }
    val at = IntArray(2).also { entry((args[0] as Double).toInt()).view.getLocationInWindow(it) }
    return "${at[0] / density},${at[1] / density}"
  }

  private val hints = if (Build.VERSION.SDK_INT >= 31) FrameHints(context) else null
  private val onFrame = Choreographer.FrameCallback {
    val start = System.nanoTime()
    nativeFrame(handle, it / 1e6)
    hints?.took(System.nanoTime() - start)
  }
  /** once for a picture: a loop that is stopped and started again between two pictures asks twice, and both would go on for ever */
  fun requestFrame() = Choreographer.getInstance().run {
    removeFrameCallback(onFrame)
    postFrameCallback(onFrame)
  }

  fun fontsChanged() = views.values.forEach { it.text?.refresh() }

  fun draw(node: Int, commands: FloatArray, texts: String) {
    (entry(node).view as CanvasView).drawing = Drawing(commands, texts)
  }

  fun language(): String = Locale.getDefault().toLanguageTag()

  private val store by lazy { context.getSharedPreferences("lupine", Context.MODE_PRIVATE) }
  fun getItem(key: String): String? = store.getString(key, null)
  fun setItem(key: String, value: String?) = store.edit().putString(key, value).apply()

  fun run(code: ByteArray, url: String) = nativeRun(handle, code, url)

  private fun px(dp: Float) = (dp * density).roundToInt()
  private fun entry(node: Int) = views.getValue(node)
  private fun emit(node: Int, name: String) = nativeEvent(handle, node, name, NULL, null, 0.0)
  private fun emit(node: Int, name: String, text: String) = nativeEvent(handle, node, name, STRING, text, 0.0)
  private fun emit(node: Int, name: String, on: Boolean) = nativeEvent(handle, node, name, BOOL, null, if (on) 1.0 else 0.0)

  // controls are created in the app's theme
  private var themed: Context = context
  private var dark = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
  private fun plainText() = if (dark) 0xfff2f2f7.toInt() else 0xff1c1c1e.toInt()
  private fun setAppearance(dark: Boolean) {
    this.dark = dark
    themed = ContextThemeWrapper(context, if (dark) R.style.Dark else R.style.Light)
    onAppearance?.invoke(dark)
    views.values.forEach { if (it.module == null) retheme(it) }
  }

  /** gives a control that exists the look of a new one */
  private fun retheme(e: Entry) {
    when (val view = e.view) {
      is Switch -> Switch(themed).let {
        view.thumbDrawable = it.thumbDrawable
        view.trackDrawable = it.trackDrawable
      }
      is Button -> Button(themed).let {
        if (!e.ownColor) view.setTextColor(it.textColors)
        val own = view.backgroundTintList
        if (e.look == null) view.background = it.background
        // null would take the color of the theme away
        if (own != null) view.backgroundTintList = own
      }
      is Input -> Input(themed, view.multiline).let {
        if (!e.ownColor) view.setTextColor(it.textColors)
        if (!e.ownHint) view.setHintTextColor(it.hintTextColors)
        view.highlightColor = it.highlightColor
        if (android.os.Build.VERSION.SDK_INT >= 29) view.textCursorDrawable = it.textCursorDrawable
        if (!e.ownBackground && e.look == null) view.background = it.background
      }
      is TextView -> if (!e.ownColor) view.setTextColor(plainText())
      is SeekBar -> SeekBar(themed).let {
        view.progressDrawable = it.progressDrawable
        view.thumb = it.thumb
      }
      is ProgressBar -> ProgressBar(themed, null, if (e.value > 0) android.R.attr.progressBarStyle else android.R.attr.progressBarStyleSmall).let {
        val tint = view.indeterminateTintList
        view.indeterminateDrawable = it.indeterminateDrawable
        if (e.ownColor) view.indeterminateTintList = tint
      }
      is Icon -> if (!e.ownColor) view.color = plainText()
    }
  }

  fun createView(node: Int, type: String) {
    val context = themed
    if ('.' in type) {
      val module = modules.first { type in it.viewTypes }.createView(type) { event, payload -> if (views.containsKey(node)) emitAny(node, event, payload) }
      views[node] = Entry(type, module.view, null).apply { this.module = module }
      return
    }
    var container: Box? = null
    val view: View = when (type) {
      "text" -> Label(context).apply {
        includeFontPadding = false
        setTextSize(TypedValue.COMPLEX_UNIT_DIP, 14f)
        setTextColor(plainText())
      }
      "button" -> Button(context).apply { isAllCaps = false }
      "input" -> Input(context)
      "textarea" -> Input(context, true)
      "image" -> ImageView(context).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
      "canvas" -> CanvasView(context, images, density)
      "spinner" -> ProgressBar(context, null, android.R.attr.progressBarStyleSmall)
      "video" -> VideoView(context)
      "webview" -> web(node, context)
      "switch" -> Switch(context)
      "slider" -> SeekBar(context).apply { max = 1000 }
      "icon" -> Icon(context).apply { color = plainText() }
      "scroll" -> {
        container = Box(context)
        Scroller(context).apply {
          clip(this)
          isFillViewport = false
          addView(container, ViewGroup.LayoutParams(0, 0))
        }
      }
      else -> Box(context).also { container = it }
    }
    views[node] = Entry(type, view, container).apply { if (view is TextView) text = TextLook(view, density) }
  }

  @android.annotation.SuppressLint("SetJavaScriptEnabled")
  private fun web(node: Int, context: Context): WebView = object : WebView(context) {
    // boxes don't clip their children
    override fun onDraw(canvas: android.graphics.Canvas) {
      canvas.save()
      canvas.clipRect(scrollX, scrollY, scrollX + width, scrollY + height)
      super.onDraw(canvas)
      canvas.restore()
    }
  }.apply {
    settings.javaScriptEnabled = true
    settings.domStorageEnabled = true
    // of the host: a view that was just taken away has none, and a message of its page may still come
    val got = { text: String -> this@LupineHost.handler.post { if (views.containsKey(node)) emit(node, "message", text) } }
    val listens = try {
      WebMessages.listen(this) { got(it) }
    } catch (e: LinkageError) { // built without androidx.webkit
      false
    }
    // an old WebView: without the place a message comes from (origins of <WebView> refuses it then)
    if (!listens) addJavascriptInterface(object {
      @JavascriptInterface
      fun postMessage(text: String) {
        got(text.removePrefix("\u0001"))
      }
    }, "lupine")
    webViewClient = object : WebViewClient() {
      override fun onPageFinished(view: WebView, url: String) {
        if (views.containsKey(node) && views.getValue(node).loaded != null) emit(node, "load", url)
      }

      // a page that wants to open the app of its site (zhihu://, intent://): it stays as it is instead of an error page
      override fun shouldOverrideUrlLoading(view: WebView, request: android.webkit.WebResourceRequest): Boolean =
        request.url.scheme?.lowercase() !in setOf("http", "https", "about", "data", "blob", "file", "javascript", null)

      // the process of the page has ended (memory): without an answer Android ends the app, too
      override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
        view.visibility = View.INVISIBLE
        return true
      }
    }
  }

  /** Boxes let their children draw outside; what scrolls has to stay inside. */
  private fun clip(view: View) {
    view.outlineProvider = ViewOutlineProvider.BOUNDS
    view.clipToOutline = true
  }

  fun destroyView(node: Int) {
    val e = views.remove(node) ?: return
    moves.forget(e.view)
    e.module?.removed()
    (e.view as? Input)?.let {
      it.onText = null
      it.onSubmit = null
    }
    (e.view as? Switch)?.setOnCheckedChangeListener(null)
    (e.view as? SeekBar)?.setOnSeekBarChangeListener(null)
    (e.view as? Pager)?.let {
      it.onPage = null
      it.onScroll = null
      it.stops.onRest = null
    }
    (e.view as? Scroller)?.let {
      it.onScroll = null
      it.stops.onRest = null
    }
    (e.view as? VideoView)?.let {
      it.fullscreen(false)
      it.release()
    }
    (e.view as? WebView)?.destroy()
    e.view.onFocusChangeListener = null
  }

  fun insertView(parent: Int, child: Int, index: Int) {
    val box = entry(parent).container!!
    val view = entry(child).view
    if (view.parent === box) box.move(view, index)
    else box.addView(view, index, (view.layoutParams as? Box.Frame) ?: Box.Frame(0, 0, 0, 0))
  }

  fun detachView(parent: Int, child: Int) {
    val view = entry(child).view
    if (view.findFocus() is EditText) keyboard(view, false)
    entry(parent).container!!.removeView(view)
  }

  fun setFrame(node: Int, x: Float, y: Float, width: Float, height: Float) {
    val view = entry(node).view
    view.layoutParams = Box.Frame(px(x), px(y), px(width), px(height))
  }

  private val moves = Moves()
  private val decelerate = DecelerateInterpolator()

  fun setTranslate(node: Int, x: Float, y: Float) {
    val e = entry(node)
    moves.set(e.view, if (e.translated) e.transition else 0, decelerate, View.TRANSLATION_X to x * density, View.TRANSLATION_Y to y * density)
    e.translated = true
  }

  fun setContentSize(node: Int, width: Float, height: Float) {
    entry(node).container!!.layoutParams = entry(node).container!!.layoutParams.also {
      it.width = px(width)
      it.height = px(height)
    }
  }

  /** scale, scaleX, scaleY (times scale), rotate, rotateX, rotateY (degrees): around the middle, as in CSS */
  private fun setTransform(e: Entry, name: String, value: Float?) {
    val view = e.view
    when (name) {
      "scale", "scaleX", "scaleY" -> {
        when (name) {
          "scale" -> e.scale = value ?: 1f
          "scaleX" -> e.scaleX = value ?: 1f
          else -> e.scaleY = value ?: 1f
        }
        val x = e.scale * e.scaleX
        val y = e.scale * e.scaleY
        moves.set(view, e.transition, null, View.SCALE_X to x, View.SCALE_Y to y)
      }
      "rotate" -> moves.set(view, e.transition, null, View.ROTATION to (value ?: 0f))
      else -> {
        // perspective(1000px) of CSS: the camera is 1000 dp away (Android takes it in inches times dpi, an inch being 72 px)
        view.cameraDistance = 1000 * density * context.resources.displayMetrics.densityDpi / 72f
        if (name == "rotateX") {
          moves.set(view, e.transition, null, View.ROTATION_X to (value ?: 0f))
        } else moves.set(view, e.transition, null, View.ROTATION_Y to (value ?: 0f))
      }
    }
  }

  fun setPadding(node: Int, left: Float, top: Float, right: Float, bottom: Float) {
    val e = entry(node)
    // an EditText keeps the padding of its own background
    if (e.type != "text") return
    // the frame was rounded up: never more than there is
    val (l, t) = listOf(left, top).map { (it * density).toInt() }
    e.view.setPadding(l, t, ((left + right) * density).toInt() - l, ((top + bottom) * density).toInt() - t)
  }

  fun measure(node: Int, maxWidth: Float, maxHeight: Float): Long {
    val e = entry(node)
    val view = e.view
    if (e.type == "spinner") return pack(if (e.value > 0) 36f else 20f, if (e.value > 0) 36f else 20f)
    val width =
      if (maxWidth.isInfinite()) View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
      // Yoga rounds the width of a text up
      else View.MeasureSpec.makeMeasureSpec(if (e.type == "text") ceil(maxWidth * density - 0.01f).toInt() else px(maxWidth), if (view is Input) View.MeasureSpec.EXACTLY else View.MeasureSpec.AT_MOST)
    val left = view.paddingLeft
    val top = view.paddingTop
    val right = view.paddingRight
    val bottom = view.paddingBottom
    // Yoga adds the padding itself
    if (e.type == "text") view.setPadding(0, 0, 0, 0)
    // a view of fixed size doesn't notice that its content has changed and would answer from its cache
    view.forceLayout()
    view.measure(width, View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED))
    if (e.type == "text") view.setPadding(left, top, right, bottom)
    // the text is now laid out for this measurement: have it done again for the real frame
    view.requestLayout()
    return pack(view.measuredWidth / density, view.measuredHeight / density)
  }

  private fun pack(w: Float, h: Float) = (w.toRawBits().toLong() shl 32) or (h.toRawBits().toLong() and 0xffffffffL)

  private fun setSlider(e: Entry) {
    val bar = e.view as SeekBar
    // they are set one after the other: for a moment there may be no range (min 1, max still 1)
    val range = (e.max - e.min).takeIf { it > 0 } ?: 1.0
    val steps = if (e.step > 0) (range / e.step).roundToInt().coerceAtLeast(1) else 1000
    if (bar.max != steps) bar.max = steps
    val progress = ((e.value - e.min) / range * steps).roundToInt()
    if (bar.progress != progress) bar.progress = progress
  }

  private fun look(e: Entry): Look =
    e.look ?: Look(density).also {
      e.look = it
      if (e.type == "scroll") {
        // the border stays where the view is, over what scrolls
        it.borderInFront = true
        scroller(e.view).background = it
      } else e.view.background = it
    }

  private fun corners(e: Entry) {
    if (e.type == "image") {
      e.view.clipToOutline = true
      e.view.invalidateOutline()
    } else if ((e.view as? Box)?.clip == true) e.view.invalidateOutline()
  }

  private fun setSource(node: Int, e: Entry, src: String) {
    e.src = src
    val headers = e.headers
    when (val view = e.view) {
      is ImageView -> if (src.isEmpty()) view.setImageDrawable(null) else images.load(src, headers) { bitmap, error ->
        // still there, and still the same picture
        if (views[node] === e && e.src == src && e.headers == headers) {
          view.setImageBitmap(bitmap)
          if (bitmap != null) e.loaded?.invoke(bitmap.width, bitmap.height) else e.failed?.invoke(error)
        }
      }
      is WebView -> view.loadUrl(if (src.startsWith("asset:/")) "file:///android_asset/" + src.substring(7) else if (src.startsWith("/")) "file://$src" else src)
      is VideoView -> view.open(src, headers)
    }
  }

  private fun keyboard(view: View, show: Boolean) {
    val manager = context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
    if (show) manager.showSoftInput(view, 0) else manager.hideSoftInputFromWindow(view.windowToken, 0)
  }

  fun command(node: Int, name: String, text: String?, number: Double) {
    val view = entry(node).view
    entry(node).module?.let { return it.command(name, if (text.isNullOrEmpty()) number else text) }
    when (name) {
      "focus" -> view.post { if (view.requestFocus()) keyboard(view, true) }
      "blur" -> {
        view.clearFocus()
        keyboard(view, false)
      }
      "scrollTo" -> {
        val (x, y, animated) = (text ?: "0,0,0").split(',').map { it.toFloat() }
        val inner = if (view is SwipeRefreshLayout) scroller(view) else view
        // what was just added has no size yet
        view.post {
          val stops = snapOf(inner)
          if (stops != null && stops.step > 0) stops.go(px(if (inner is Pager) x else y), animated != 0f)
          else when (inner) {
            is Scroller -> if (animated != 0f) inner.smoothScrollTo(px(x), px(y)) else inner.scrollTo(px(x), px(y))
            is Pager -> if (animated != 0f) inner.smoothScrollTo(px(x), px(y)) else inner.scrollTo(px(x), px(y))
          }
        }
      }
      "play" -> (view as? VideoView)?.play()
      "pause" -> (view as? VideoView)?.pause()
      "seek" -> (view as? VideoView)?.seek(number)
      "fullscreen" -> (view as? VideoView)?.fullscreen(text == "true" || text == "1" || (text.isNullOrEmpty() && number != 0.0))
      "eval" -> (view as? WebView)?.evaluateJavascript(text ?: "", null)
    }
  }

  /**
   * PROTOTYPE (native-bench "anim"): "prop,from,to,ms,mode,ease" moves for ever in Moves, without JavaScript (mode loop |
   * alternate, ease linear | easeInOut; prop translateX | translateY | opacity | scale | rotate); "prop" alone stops it.
   */
  /** "prop,from,to,ms,alternate,easing,offset,rest; ..." (repeatText of animation.ts) */
  private fun repeats(text: String): List<Moves.Repeat> = text.split(';').filter { it.isNotBlank() }.flatMap { spec ->
    val f = spec.split(',')
    val props: List<android.util.Property<View, Float>> = when (f[0]) {
      "translateX" -> listOf(View.TRANSLATION_X)
      "translateY" -> listOf(View.TRANSLATION_Y)
      "opacity" -> listOf(View.ALPHA)
      "scale" -> listOf(View.SCALE_X, View.SCALE_Y)
      "scaleX" -> listOf(View.SCALE_X)
      "scaleY" -> listOf(View.SCALE_Y)
      "rotate" -> listOf(View.ROTATION)
      else -> emptyList()
    }
    val k = if (f[0].startsWith("translate")) density else 1f
    val ease = when (f.getOrNull(5)) {
      "easeIn" -> android.view.animation.AccelerateInterpolator()
      "easeOut" -> DecelerateInterpolator()
      "easeInOut" -> android.view.animation.AccelerateDecelerateInterpolator()
      else -> android.view.animation.LinearInterpolator()
    }
    fun n(i: Int) = f.getOrNull(i)?.toFloatOrNull() ?: 0f
    props.map { Moves.Repeat(it, n(1) * k, n(2) * k, n(3).toLong().coerceAtLeast(1), n(4) != 0f, ease, n(6).toLong(), n(7).toLong()) }
  }

  /** ms of CPU since the start: the whole app, its main thread, its RenderThread (from /proc, in steps of a tick, 10 ms) */
  private fun cpuTimes(): String {
    val tick = 1000.0 / android.system.Os.sysconf(android.system.OsConstants._SC_CLK_TCK)
    fun ticks(stat: String): Pair<String, Long> {
      val close = stat.lastIndexOf(')')
      val f = stat.substring(close + 2).trim().split(' ')
      return stat.substring(stat.indexOf('(') + 1, close) to f[11].toLong() + f[12].toLong()
    }
    // the process's own line counts the threads that have ended, too
    val total = ticks(java.io.File("/proc/self/stat").readText()).second
    var main = 0L
    var render = 0L
    val pid = android.os.Process.myPid().toString()
    java.io.File("/proc/self/task").listFiles()?.forEach { dir ->
      val (name, t) = try { ticks(java.io.File(dir, "stat").readText()) } catch (e: Exception) { return@forEach }
      if (dir.name == pid) main = t
      if (name == "RenderThread") render += t
    }
    return "${total * tick},${main * tick},${render * tick}"
  }

  private fun scroller(view: View): View = if (view is SwipeRefreshLayout) (0 until view.childCount).map { view.getChildAt(it) }.first { it is Scroller } else view

  fun setProp(node: Int, name: String, kind: Int, text: String?, number: Double) {
    val e = entry(node)
    val view = e.view
    if (e.module != null && name !in commonProps) {
      e.module!!.setProp(name, when (kind) {
        NULL -> null
        BOOL -> number != 0.0
        STRING -> text
        else -> number
      })
      return
    }
    if (e.text?.set(name, text, number, kind == NULL) == true) return
    when (name) {
      "title" -> (view as TextView).text = text ?: ""
      "min" -> {
        e.min = number
        setSlider(e)
      }
      "max" -> {
        e.max = number
        setSlider(e)
      }
      "step" -> {
        e.step = number
        setSlider(e)
      }
      "path" -> (view as Icon).setPath(text ?: "")
      "fill" -> (view as Icon).setFill(number != 0.0)
      "strokeWidth" -> (view as Icon).setStrokeWidth(number.toFloat())
      "bare" -> if (number != 0.0) {
        e.ownBackground = true
        view.background = null
        view.setPadding(0, 0, 0, 0)
      }
      "keyboardType" -> if (text == "decimal") {
        // the system takes only the point: 0,2 would become 02
        (view as Input).keyListener = android.text.method.DigitsKeyListener.getInstance("0123456789.,-")
        view.setRawInputType(InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL or InputType.TYPE_NUMBER_FLAG_SIGNED)
      } else (view as Input).inputType = when (text) {
        "number" -> InputType.TYPE_CLASS_NUMBER
        "email" -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
        else -> view.plain
      }
      "horizontal" -> if (number != 0.0 && e.view is Scroller) {
        // set before the view is inserted
        (e.view as Scroller).removeView(e.container)
        val background = e.view.background
        e.view = Pager(context).apply { clip(this); addView(e.container, ViewGroup.LayoutParams(0, 0)) }
        e.view.background = background
      }
      "paging" -> (e.view as Pager).paging = number != 0.0
      "page" -> (e.view as Pager).show(number.toInt())
      "snapInterval" -> snapOf(scroller(view))?.step = number.toFloat() * density
      "refreshing" -> (e.view as? SwipeRefreshLayout)?.isRefreshing = number != 0.0
      "feedback" -> (view as? Box)?.feedback = number != 0.0
      "catchTouches" -> view.isClickable = number != 0.0
      "hidden" -> view.visibility = if (number != 0.0) View.INVISIBLE else View.VISIBLE
      "transition" -> e.transition = number.toLong()
      "repeat" -> moves.repeat(view, repeats(text ?: ""))
      "overflow" -> if (view is Box) {
        // an outline comes with the background
        if (text == "hidden") look(e)
        view.clip = text == "hidden"
        e.look?.borderInFront = view.clip
      }
      "appearance" -> setAppearance(text == "dark")
      // what plays goes on (mediaControls): the app only steps back
      "exit" -> if (PlaybackService.notification != null) context.moveTaskToBack(true) else context.finish()
      "value" -> when (view) {
        is Input -> view.write(text ?: "")
        is SeekBar -> {
          e.value = number
          setSlider(e)
        }
        is Switch -> if (view.isChecked != (number != 0.0)) view.isChecked = number != 0.0
      }
      "placeholder" -> (view as? TextView)?.hint = text
      "secureTextEntry" -> (view as? Input)?.let {
        // a password would be in another font
        val face = it.typeface
        it.inputType = if (number != 0.0) InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD else it.plain
        it.typeface = face
      }
      "disabled" -> view.isEnabled = number == 0.0
      "backgroundColor" ->
        // a button or a text field keeps its own shape
        if (e.type == "button" || view is Input) {
          view.backgroundTintList = null
          if (e.type == "button" && kind == COLOR) view.backgroundTintList = ColorStateList.valueOf(number.toInt())
        } else if (e.type == "webview") view.setBackgroundColor(if (kind == COLOR) number.toInt() else 0)
        else if (e.type != "video") look(e).color = if (kind == COLOR) number.toInt() else 0
      "backgroundImage" -> look(e).setGradient(text ?: "")
      "boxShadow" -> look(e).setShadow(text ?: "")
      "borderColor" -> if (e.type != "video") look(e).borderColor = if (kind == COLOR) number.toInt() else 0
      "borderWidth" -> if (e.type != "video") look(e).borderWidth = number.toFloat() * density
      "borderRadius" -> if (e.type == "scroll" || e.type == "video" || e.type == "webview") {
        view.outlineProvider = object : ViewOutlineProvider() {
          override fun getOutline(v: View, outline: android.graphics.Outline) = outline.setRoundRect(0, 0, v.width, v.height, number.toFloat() * density)
        }
        view.clipToOutline = true
        // the border follows the corners
        if (e.type == "scroll") look(e).setRadius(number)
      } else {
        look(e).setRadius(number)
        corners(e)
      }
      "borderTopLeftRadius", "borderTopRightRadius", "borderBottomRightRadius", "borderBottomLeftRadius" -> {
        val i = listOf("borderTopLeftRadius", "borderTopRightRadius", "borderBottomRightRadius", "borderBottomLeftRadius").indexOf(name)
        look(e).setCorner(i, if (kind == NULL) null else number)
        corners(e)
      }
      "scale", "scaleX", "scaleY", "rotate", "rotateX", "rotateY" -> setTransform(e, name, if (kind == NULL) null else number.toFloat())
      "src" -> setSource(node, e, text ?: "")
      "headers" -> {
        e.headers = text ?: ""
        if (e.src.isNotEmpty()) setSource(node, e, e.src)
      }
      "html" -> (view as WebView).loadDataWithBaseURL("https://localhost/", text ?: "", "text/html", "utf-8", null)
      "resizeMode" -> when (view) {
        is ImageView -> view.scaleType = when (text) {
          "contain" -> ImageView.ScaleType.FIT_CENTER
          "stretch" -> ImageView.ScaleType.FIT_XY
          "center" -> ImageView.ScaleType.CENTER
          else -> ImageView.ScaleType.CENTER_CROP
        }
        is VideoView -> view.cover = text == "cover"
      }
      "tintColor" -> (view as ImageView).let { if (kind == COLOR) it.setColorFilter(number.toInt()) else it.clearColorFilter() }
      "paused" -> (view as VideoView).paused = number != 0.0
      "muted" -> (view as VideoView).muted = number != 0.0
      "loop" -> (view as VideoView).loop = number != 0.0
      "size" -> {
        // the style can only be chosen when it is created
        val large = text == "large"
        e.value = if (large) 1.0 else 0.0
        if (large && view.parent == null) e.view = ProgressBar(themed)
      }
      "grabTouches" -> touches(view)?.grab = if (text.isNullOrEmpty()) number.toInt() else text[0].code
      // box-none: boxes let touches through
      "pointerEvents" -> {
        (view as? Box)?.through = text == "none"
        (view as? CanvasView)?.through = text == "none"
      }
      "scrollEnabled" -> scroller(view).let {
        (it as? Scroller)?.locked = kind != NULL && number == 0.0
        (it as? Pager)?.locked = kind != NULL && number == 0.0
      }
      "showsIndicator" -> scroller(view).let {
        it.isVerticalScrollBarEnabled = number != 0.0
        it.isHorizontalScrollBarEnabled = number != 0.0 && it is Pager && !it.paging
      }
      "placeholderColor" -> if (kind == COLOR) {
        e.ownHint = true
        (view as TextView).setHintTextColor(number.toInt())
      }
      "maxLength" -> (view as TextView).filters = if (number > 0) arrayOf(InputFilter.LengthFilter(number.toInt())) else emptyArray()
      "editable" -> {
        val on = kind == NULL || number != 0.0
        view.isFocusable = on
        view.isFocusableInTouchMode = on
        (view as TextView).isCursorVisible = on
      }
      "autoFocus" -> if (number != 0.0) view.postDelayed({ if (view.requestFocus()) keyboard(view, true) }, 250)
      "returnKey" -> (view as TextView).imeOptions = when (text) {
        "search" -> EditorInfo.IME_ACTION_SEARCH
        "send" -> EditorInfo.IME_ACTION_SEND
        "next" -> EditorInfo.IME_ACTION_NEXT
        "go" -> EditorInfo.IME_ACTION_GO
        else -> EditorInfo.IME_ACTION_DONE
      }
      "selectable" -> (view as TextView).setTextIsSelectable(number != 0.0)
      "opacity" -> {
        val alpha = if (kind == NULL) 1f else number.toFloat()
        (view as? Box)?.baseAlpha = alpha
        moves.set(view, e.transition, null, View.ALPHA to alpha)
      }
      "color" -> {
        e.ownColor = kind == COLOR
        when (view) {
          is Icon -> view.color = if (kind == COLOR) number.toInt() else plainText()
          is ProgressBar -> if (view !is SeekBar) view.indeterminateTintList = if (kind == COLOR) ColorStateList.valueOf(number.toInt()) else null
          is TextView -> view.setTextColor(if (kind == COLOR) number.toInt() else plainText())
        }
      }
      "testID" -> view.contentDescription = null
    }
  }

  private fun snapOf(view: View) = (view as? Scroller)?.stops ?: (view as? Pager)?.stops
  private var fingerDown = 0L
  private fun touches(view: View) = (view as? Box)?.touches ?: (view as? CanvasView)?.touches

  private fun onScroll(node: Int) {
    val e = views[node] ?: return
    val v = scroller(e.view)
    val c = e.container!!
    emit(node, "scroll", listOf(v.scrollX, v.scrollY, c.width, c.height, v.width, v.height).joinToString(",") { (it / density).toString() })
  }

  fun listen(node: Int, event: String) {
    val e = entry(node)
    val view = e.view
    if (e.module != null && event != "press" && event != "longPress" && event != "touch") return e.module!!.listen(event)
    when (event) {
      "press" -> view.setOnClickListener { emit(node, "press") }
      "spanPress" -> (view as Label).onSpan = { nativeEvent(handle, node, "spanPress", NUMBER, null, it.toDouble()) }
      "longPress" -> view.setOnLongClickListener {
        emit(node, "longPress")
        true
      }
      "touch" -> {
        val own = touches(view)
        if (own != null) own.send = { emit(node, "touch", it) }
        else {
          val touches = Touches(view, density).apply { send = { emit(node, "touch", it) } }
          view.setOnTouchListener { v, event ->
            touches.handle(event)
            v.onTouchEvent(event)
            true
          }
        }
      }
      "scroll" -> scroller(view).let {
        (it as? Scroller)?.onScroll = { onScroll(node) }
        (it as? Pager)?.onScroll = { onScroll(node) }
      }
      "focus", "blur" -> view.setOnFocusChangeListener { _, on -> if (views.containsKey(node)) emit(node, if (on) "focus" else "blur") }
      "load" -> {
        e.loaded = { w, h -> emit(node, "load", "$w,$h") }
        (view as? VideoView)?.onLoad = { w, h, duration -> if (views.containsKey(node)) emit(node, "load", "$w,$h,$duration") }
      }
      "progress" -> (view as? VideoView)?.listenProgress { position, duration -> if (views.containsKey(node)) emit(node, "progress", "$position,$duration") }
      "buffering" -> (view as? VideoView)?.onBuffering = { if (views.containsKey(node)) emit(node, "buffering", it) }
      "contentSize" -> (view as? Input)?.let { contentSize(node, it) }
      "error" -> {
        e.failed = { emit(node, "error", it) }
        (view as? VideoView)?.onError = e.failed
      }
      "end" -> (view as? VideoView)?.onEnd = { emit(node, "end") }
      "snap" -> snapOf(scroller(view))?.onRest = { nativeEvent(handle, node, "snap", NUMBER, null, it.toDouble()) }
      "page" -> (view as Pager).onPage = { nativeEvent(handle, node, "page", NUMBER, null, it.toDouble()) }
      "refresh" -> {
        // set before the view is inserted
        e.view = SwipeRefreshLayout(context).apply {
          addView(view, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
          setOnRefreshListener { emit(node, "refresh") }
        }
      }
      "valueChange" -> if (view is SeekBar) view.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
        override fun onProgressChanged(bar: SeekBar, progress: Int, fromUser: Boolean) {
          if (!fromUser) return
          e.value = e.min + (e.max - e.min) * progress / bar.max
          nativeEvent(handle, node, "valueChange", NUMBER, null, e.value)
        }
        override fun onStartTrackingTouch(bar: SeekBar) {}
        override fun onStopTrackingTouch(bar: SeekBar) {}
      })
      else (view as Switch).setOnCheckedChangeListener { _, on -> emit(node, "valueChange", on) }
      "changeText" -> (view as Input).onText = { emit(node, "changeText", it) }
      "submit" -> (view as Input).onSubmit = { emit(node, "submit", it) }
    }
  }

  /** The size the text of a field needs, with the padding of the field: for a text area all of its lines. */
  private fun contentSize(node: Int, input: Input) {
    var last = ""
    val send = Runnable {
      val lines = input.layout
      if (!views.containsKey(node) || lines == null || input.width == 0) return@Runnable
      val size = "${input.width / density},${(lines.height + input.compoundPaddingTop + input.compoundPaddingBottom) / density}"
      if (size != last) {
        last = size
        emit(node, "contentSize", size)
      }
    }
    val later = {
      input.removeCallbacks(send)
      input.post(send)
    }
    input.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> later() }
    input.addTextChangedListener(object : android.text.TextWatcher {
      override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
      override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
      override fun afterTextChanged(s: android.text.Editable) {
        later()
      }
    })
    later()
  }

  fun setTimer(timer: Int, ms: Double) {
    handler.postDelayed({ nativeTimer(handle, timer) }, ms.toLong())
  }

  private var testing = false

  /** Only called in builds with LUPINE_TESTING. */
  fun test(node: Int, action: String, text: String?, number: Double): Any? {
    if (!testing) {
      // long tests on phones: the screen must not go off, nothing would be laid out or drawn
      testing = true
      context.window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
    val view = entry(node).view
    return when (action) {
      "cpu" -> cpuTimes()
      "screenX" -> IntArray(2).also { view.getLocationInWindow(it) }[0] / density.toDouble()
      "screenY" -> IntArray(2).also { view.getLocationInWindow(it) }[1] / density.toDouble()
      "pixel" -> { // "x,y" in the view (its box before transforms): "r,g,b,a" of what the screen shows there
        val (x, y) = text!!.split(',').map { it.toFloat() * density }
        pixel(view, x, y)
      }
      "click" -> view.isEnabled && view.performClick()
      "longPress" -> view.isEnabled && view.isLongClickable && view.performLongClick()
      "touch" -> {
        emit(node, "touch", text ?: "")
        true
      }
      "loaded" -> (view as? ImageView)?.drawable != null
      "finger" -> { // "down | move | up,x,y" in the view; for the root (no testID) in the page, as measure() gives it
        val (type, x, y) = text!!.split(',')
        // below Android 11 the root starts below the status bar, and page coordinates already contain that
        val place = IntArray(2).also { if (view !== root) view.getLocationInWindow(it) }
        val now = android.os.SystemClock.uptimeMillis()
        if (type == "down") fingerDown = now
        val action = when (type) {
          "down" -> android.view.MotionEvent.ACTION_DOWN
          "move" -> android.view.MotionEvent.ACTION_MOVE
          else -> android.view.MotionEvent.ACTION_UP
        }
        val event = android.view.MotionEvent.obtain(fingerDown, now, action, place[0] + x.toFloat() * density, place[1] + y.toFloat() * density, 0)
        event.source = android.view.InputDevice.SOURCE_TOUCHSCREEN
        context.window.decorView.dispatchTouchEvent(event)
        event.recycle()
        true
      }
      "tapText" -> { // "x,y"
        val (x, y) = text!!.split(',').map { it.toFloat() * density }
        val id = (view as Label).spanAt(x, y)
        if (id >= 0) view.onSpan?.invoke(id)
        id >= 0
      }
      "toggle" -> {
        (view as Switch).toggle()
        true
      }
      "focus" -> view.requestFocus()
      "focused" -> view.isFocused
      "caret" ->
        if (number.isNaN()) (view as Input).selectionEnd.toDouble()
        else {
          (view as Input).setSelection(number.toInt())
          true
        }
      "type" -> {
        (view as Input).text.replace(view.selectionStart, view.selectionEnd, text ?: "")
        true
      }
      "text" -> (view as? TextView)?.text?.toString() ?: ""
      "key" -> { // "code,modifiers"
        val (code, mods) = text!!.split(',')
        val meta = (if ('c' in mods) KeyEvent.META_CTRL_ON else 0) or (if ('m' in mods) KeyEvent.META_META_ON else 0) or (if ('a' in mods) KeyEvent.META_ALT_ON else 0) or (if ('s' in mods) KeyEvent.META_SHIFT_ON else 0)
        context.dispatchKeyEvent(KeyEvent(0, 0, KeyEvent.ACTION_DOWN, code.toInt(), 0, meta))
        true
      }
      "lines" -> (view as TextView).lineCount.toDouble()
      "fits" -> (view as TextView).layout.let { it != null && it.height <= view.height - view.paddingTop - view.paddingBottom + 1 }
      "value" -> if (view is SeekBar) entry(node).let { it.min + (it.max - it.min) * view.progress / view.max } else (view as Switch).isChecked
      "enabled" -> view.isEnabled
      "x" -> view.left / density.toDouble()
      "y" -> view.top / density.toDouble()
      "width" -> view.width / density.toDouble()
      "height" -> view.height / density.toDouble()
      else -> null
    }
  }

  private var shot: android.graphics.Bitmap? = null
  private var shotAt = 0L
  private val copier by lazy { android.os.HandlerThread("pixel").apply { start() } }

  /** the window as it is on the screen (a copy of what was drawn; kept for a moment: tests ask for many points) */
  private fun windowShot(): android.graphics.Bitmap? {
    shot?.let { if (android.os.SystemClock.uptimeMillis() - shotAt < 150) return it }
    val decor = context.window.decorView
    if (decor.width == 0 || decor.height == 0) return null
    val bitmap = android.graphics.Bitmap.createBitmap(decor.width, decor.height, android.graphics.Bitmap.Config.ARGB_8888)
    var copied = false
    if (android.os.Build.VERSION.SDK_INT >= 26) {
      val done = java.util.concurrent.CountDownLatch(1)
      try {
        android.view.PixelCopy.request(context.window, bitmap, { copied = it == android.view.PixelCopy.SUCCESS; done.countDown() }, Handler(copier.looper))
        done.await(3, java.util.concurrent.TimeUnit.SECONDS)
      } catch (_: Exception) {}
    }
    // drawn again in software: without what the GPU draws (videos)
    if (!copied) decor.draw(android.graphics.Canvas(bitmap))
    shot = bitmap
    shotAt = android.os.SystemClock.uptimeMillis()
    return bitmap
  }

  private fun pixel(view: View, x: Float, y: Float): String {
    // the box where the layout put it: the transforms of the view itself don't move the point
    val parent = view.parent as? View
    val at = IntArray(2)
    var left = 0f
    var top = 0f
    if (parent != null) {
      parent.getLocationInWindow(at)
      left = at[0] + view.left - parent.scrollX + view.translationX
      top = at[1] + view.top - parent.scrollY + view.translationY
    } else {
      view.getLocationInWindow(at)
      left = at[0].toFloat()
      top = at[1].toFloat()
    }
    val bitmap = windowShot() ?: return ""
    val px = (left + x).toInt()
    val py = (top + y).toInt()
    if (px !in 0 until bitmap.width || py !in 0 until bitmap.height) return ""
    val c = bitmap.getPixel(px, py)
    return "${android.graphics.Color.red(c)},${android.graphics.Color.green(c)},${android.graphics.Color.blue(c)},${android.graphics.Color.alpha(c)}"
  }

  private external fun nativeCreate(density: Float): Long
  private external fun nativeRun(handle: Long, code: ByteArray, url: String)
  private external fun nativeWindow(handle: Long, width: Float, height: Float, top: Float, right: Float, bottom: Float, left: Float, dark: Boolean)
  private external fun nativeEvent(handle: Long, node: Int, name: String, kind: Int, text: String?, number: Double)
  private external fun nativeBytes(handle: Long, node: Int, name: String, data: ByteArray)
  private external fun nativeTimer(handle: Long, timer: Int)
  private external fun nativeFrame(handle: Long, ms: Double)
  private external fun nativeAnswer(handle: Long, call: Int, ok: Boolean, value: Any?)

  companion object {
    /** 0xAARRGGBB, or the smallest number if it isn't a color */
    @JvmStatic external fun nativeColor(text: String): Long
    /** RGBA, not premultiplied, from `at` on; false: this kind of bitmap can't be read so */
    @JvmStatic external fun nativePixels(bitmap: Bitmap, out: ByteArray, at: Int): Boolean
    /** the other way round: into a bitmap of Android (ARGB_8888) */
    @JvmStatic external fun nativePicture(bitmap: Bitmap, from: ByteArray): Boolean

    private const val ROOT = 1
    private const val NULL = 0
    private const val BOOL = 1
    private const val NUMBER = 2
    private const val STRING = 3
    private const val COLOR = 4

    init {
      loadHermes()
      System.loadLibrary("lupine")
    }
  }
}
