package com.uuware.lupine

import android.Manifest
import android.app.Activity
import android.app.Application
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.view.HapticFeedbackConstants
import android.view.WindowManager
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.roundToInt

/** What the app can ask for besides views. The results are null, Boolean, Double, String or ByteArray. UI thread. */
class Services(private val context: Activity, private val images: Images, private val answer: (call: Int, ok: Boolean, value: Any?) -> Unit) {
  private val threads = Executors.newCachedThreadPool()
  private val main = Handler(Looper.getMainLooper())
  private val results = HashMap<Int, (Int, Intent?) -> Unit>()
  private val permissions = HashMap<Int, () -> Unit>()
  private var nextRequest = 1

  fun onActivityResult(request: Int, result: Int, data: Intent?) = results.remove(request)?.invoke(result, data)
  fun onPermission(request: Int) = permissions.remove(request)?.invoke()

  fun startForResult(intent: Intent, done: (Int, Intent?) -> Unit) {
    val request = nextRequest++
    results[request] = done
    @Suppress("DEPRECATION")
    context.startActivityForResult(intent, request)
  }

  private var shares = 0

  /**
   * The share dialog, and what became of it. It says which app was chosen, but not that it was closed or (before
   * Android 15) that its Copy was tapped: back in the app with nothing chosen, nothing copied since and the app never
   * out of sight, it was closed. Dialogs of some makers say nothing at all: then the app was out of sight ("unknown").
   */
  private fun choose(send: Intent, title: String?, done: (String) -> Unit) {
    val action = "${context.packageName}.SHARED${++shares}"
    val since = System.currentTimeMillis()
    var chosen = false
    var paused = false
    var hidden = false
    var over = false
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(c: Context?, intent: Intent?) {
        chosen = true
      }
    }
    if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(receiver, IntentFilter(action), Context.RECEIVER_NOT_EXPORTED) else context.registerReceiver(receiver, IntentFilter(action))
    val life = object : Application.ActivityLifecycleCallbacks {
      override fun onActivityPaused(activity: Activity) {
        if (activity === context) paused = true
      }
      override fun onActivityStopped(activity: Activity) {
        if (activity === context) hidden = true
      }
      override fun onActivityResumed(activity: Activity) {
        // the broadcast may come a little later, and the clipboard can be asked when the window has the focus
        if (activity === context && paused && !over) main.postDelayed({ finish() }, 700)
      }
      override fun onActivityDestroyed(activity: Activity) {
        if (activity === context) end()
      }
      override fun onActivityCreated(activity: Activity, state: Bundle?) {}
      override fun onActivityStarted(activity: Activity) {}
      override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) {}

      fun end(): Boolean {
        if (over) return false
        over = true
        context.unregisterReceiver(receiver)
        context.application.unregisterActivityLifecycleCallbacks(this)
        return true
      }
      fun finish() {
        if (!end()) return
        // only the description: Android tells the user when an app reads what was copied
        val copied = Build.VERSION.SDK_INT >= 26 && (clipboard().primaryClipDescription?.timestamp ?: 0) >= since
        done(if (chosen || copied) "shared" else if (hidden || Build.VERSION.SDK_INT < 26) "unknown" else "dismissed")
      }
    }
    context.application.registerActivityLifecycleCallbacks(life)
    val flags = PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_IMMUTABLE
    val told = PendingIntent.getBroadcast(context, shares, Intent(action).setPackage(context.packageName), flags)
    try {
      context.startActivity(Intent.createChooser(send, title, told.intentSender))
    } catch (e: Exception) {
      life.end()
      throw e
    }
  }

  private fun background(call: Int, work: () -> Any?) = threads.execute {
    val (ok, value) = try {
      true to work()
    } catch (e: Throwable) {
      false to (e.message ?: e.toString())
    }
    main.post { answer(call, ok, value) }
  }

  private val measure = Paint(Paint.ANTI_ALIAS_FLAG)

  fun callSync(name: String, a: Array<Any?>): Any? = when (name) {
    "text.measure" -> {
      measure.textSize = (a[1] as Double).toFloat()
      measure.typeface = typeface(a[4] as? String, (a[2] as? Double ?: 400.0).toInt(), a[3] == true)
      measure.measureText(a[0] as String).toDouble()
    }
    "image.free" -> {
      images.free((a[0] as Double).toInt())
      null
    }
    "image.pixels" -> raw(images[(a[0] as Double).toInt()] ?: throw IllegalArgumentException("no such image"))
    "image.create" -> {
      val bitmap = Bitmap.createBitmap((a[1] as Double).toInt(), (a[2] as Double).toInt(), Bitmap.Config.ARGB_8888)
      if (!LupineHost.nativePicture(bitmap, a[0] as ByteArray)) throw IllegalArgumentException("not as many pixels as the picture has")
      images.add(bitmap).toDouble()
    }
    "canvas.pixels" -> raw(paintCanvas(a))
    "launchArgs" -> context.intent?.getStringExtra("args") ?: ""
    else -> throw IllegalArgumentException("no such function: $name")
  }

  fun call(call: Int, name: String, a: Array<Any?>) {
    try {
      run(call, name, a)
    } catch (e: Exception) {
      answer(call, false, e.message ?: e.toString())
    }
  }

  /** commands, texts, width, height, scale */
  private fun paintCanvas(a: Array<Any?>): Bitmap {
    val data = ByteBuffer.wrap(a[0] as ByteArray).order(ByteOrder.nativeOrder()).asFloatBuffer()
    val drawing = Drawing(FloatArray(data.remaining()).also { data.get(it) }, text(a, 1))
    val scale = (a[4] as? Double ?: 1.0).toFloat()
    val w = max(1, ((a[2] as Double) * scale).roundToInt())
    val h = max(1, ((a[3] as Double) * scale).roundToInt())
    val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.scale(scale, scale)
    drawing.paint(canvas, images, true)
    return bitmap
  }

  /** The C++ side reads such a bitmap itself: RGBA, not premultiplied. */
  private fun raw(bitmap: Bitmap): Any = if (bitmap.config == Bitmap.Config.ARGB_8888) bitmap else pixels(bitmap)

  /** RGBA, not premultiplied */
  private fun pixels(bitmap: Bitmap): ByteArray {
    val out = ByteArray(bitmap.width * bitmap.height * 4)
    if (LupineHost.nativePixels(bitmap, out, 0)) return out
    // pixels of another kind, or only on the graphics card
    val colors = IntArray(bitmap.width * bitmap.height)
    bitmap.getPixels(colors, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
    for (i in colors.indices) colors[i] = (colors[i] shl 8) or (colors[i] ushr 24)
    ByteBuffer.wrap(out).asIntBuffer().put(colors)
    return out
  }

  private fun text(a: Array<Any?>, i: Int) = a.getOrNull(i) as? String ?: ""

  private fun run(call: Int, name: String, a: Array<Any?>) {
    when (name) {
      "http.fetch" -> background(call) { fetch(text(a, 0), text(a, 1), text(a, 2), a.getOrNull(3) as? ByteArray, (a.getOrNull(4) as? Double)?.toLong() ?: 0, text(a, 5)) }
      "image.load" -> images.load(text(a, 0), text(a, 1)) { bitmap, error ->
        if (bitmap == null) answer(call, false, error)
        else answer(call, true, "${images.add(bitmap)},${bitmap.width},${bitmap.height}")
      }
      "font.load" -> {
        val (family, src) = listOf(text(a, 0), text(a, 1))
        background(call) {
          val font = if (src.startsWith("asset:/")) Typeface.createFromAsset(context.assets, src.substring(7)) else File(src).let { if (it.exists()) Typeface.createFromFile(it) else throw Exception("no such file: $src") }
          main.post { ownFonts[family] = font }
          null
        }
      }
      "canvas.pixels" -> {
        val bitmap = paintCanvas(a)
        background(call) { pixels(bitmap) }
      }
      "canvas.png" -> {
        val bitmap = paintCanvas(a)
        background(call) { ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray() }
      }
      "clipboard.set" -> {
        clipboard().setPrimaryClip(ClipData.newPlainText("", text(a, 0)))
        answer(call, true, null)
      }
      "clipboard.get" -> answer(call, true, clipboard().primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(context)?.toString() ?: "")
      "link.open" -> {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(text(a, 0))))
        answer(call, true, null)
      }
      "link.canOpen" -> answer(call, true, Intent(Intent.ACTION_VIEW, Uri.parse(text(a, 0))).resolveActivity(context.packageManager) != null)
      "share" -> {
        val send = Intent(Intent.ACTION_SEND)
        val words = listOf(text(a, 0), text(a, 1)).filter { it.isNotEmpty() }.joinToString("\n")
        if (words.isNotEmpty()) send.putExtra(Intent.EXTRA_TEXT, words)
        if (text(a, 2).isNotEmpty()) {
          val uri = share(File(text(a, 2)))
          send.putExtra(Intent.EXTRA_STREAM, uri)
          send.clipData = ClipData.newRawUri("", uri)
          send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        send.type = if (text(a, 2).isEmpty()) "text/plain" else mime(text(a, 2))
        choose(send, text(a, 3).ifEmpty { null }) { answer(call, true, it) }
      }
      "haptics" -> {
        val kind = when (text(a, 0)) {
          "heavy" -> HapticFeedbackConstants.LONG_PRESS
          "selection" -> HapticFeedbackConstants.CLOCK_TICK
          "success" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.LONG_PRESS
          "error", "warning" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
          else -> HapticFeedbackConstants.VIRTUAL_KEY
        }
        context.window.decorView.performHapticFeedback(kind)
        answer(call, true, null)
      }
      "decorationRate" -> {
        // a step comes with the first frame after stepMs: 25 ms is 30 a second at 60 or 120 frames a second
        val n = (a.getOrNull(0) as? Number)?.toDouble() ?: 30.0
        Moves.stepMs = kotlin.math.max(0L, kotlin.math.round(1000.0 / kotlin.math.max(1.0, n) - 8).toLong())
        answer(call, true, null)
      }
      "keepAwake" -> {
        if (a.getOrNull(0) == true) context.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else context.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        answer(call, true, null)
      }
      "statusBar" -> {
        context.window.darkIcons(text(a, 0) != "light")
        val buttons = text(a, 1)
        if (Build.VERSION.SDK_INT >= 26 && buttons.isNotEmpty()) context.window.darkIcons(buttons != "light", navigation = true)
        answer(call, true, null)
      }
      "orientation" -> {
        context.requestedOrientation = when (text(a, 0)) {
          "portrait" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
          "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
          else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        }
        answer(call, true, null)
      }
      "permission" -> permission(text(a, 0)) { answer(call, true, if (it) "granted" else "denied") }
      "pick.image" -> if (a.getOrNull(0) == true) takePhoto(call) else pick(call, "image/*", a.getOrNull(1) == true)
      "pick.file" -> pick(call, text(a, 0).ifEmpty { "*/*" }, a.getOrNull(1) == true)
      "save.image" -> background(call) { saveImage(File(text(a, 0))) }
      "print" -> {
        val file = File(text(a, 0))
        (context.getSystemService(Context.PRINT_SERVICE) as PrintManager).print(file.name, PrintFile(file), null)
        answer(call, true, null)
      }
      else -> answer(call, false, "$name is not available on android")
    }
  }

  private fun clipboard() = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
  private fun mime(path: String) = MimeTypeMap.getSingleton().getMimeTypeFromExtension(path.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream"
  private fun share(file: File): Uri = FileProvider.getUriForFile(context, context.packageName + ".files", file)

  // [size of the head, u32] [status \n url \n Name: value ...] [body]
  // max: bytes of the answer at most (0: any). file: a good answer goes there as it comes, its size is the body then
  private fun fetch(method: String, url: String, headers: String, body: ByteArray?, max: Long, file: String): ByteArray {
    val c = URL(url).openConnection() as HttpURLConnection
    try {
      c.connectTimeout = 30000
      c.readTimeout = 60000
      c.instanceFollowRedirects = false // src/polyfills.ts does it
      try {
        c.requestMethod = method
      } catch (e: java.net.ProtocolException) {
        // PATCH: HttpURLConnection only knows the methods of 1997
        c.requestMethod = "POST"
        c.setRequestProperty("X-HTTP-Method-Override", method)
      }
      headerMap(headers).forEach { (name, value) -> c.setRequestProperty(name, value) }
      if (body != null) {
        c.doOutput = true
        c.setFixedLengthStreamingMode(body.size)
        c.outputStream.use { it.write(body) }
      }
      val status = c.responseCode
      val stream = if (status >= 400) c.errorStream else c.inputStream
      val copy = { from: java.io.InputStream, to: java.io.OutputStream ->
        val part = ByteArray(65536)
        var size = 0L
        while (true) {
          val n = from.read(part)
          if (n < 0) break
          size += n
          if (max > 0 && size > max) throw java.io.IOException("the answer is larger than $max bytes")
          to.write(part, 0, n)
        }
        size
      }
      val content = if (file.isNotEmpty() && status in 200..299) {
        val part = java.io.File("$file.part")
        try {
          val size = java.io.FileOutputStream(part).use { to -> stream?.use { copy(it, to) } ?: 0L }
          if (!part.renameTo(java.io.File(file))) throw java.io.IOException("can't write $file")
          size.toString().toByteArray()
        } finally {
          part.delete()
        }
      } else java.io.ByteArrayOutputStream().also { to -> stream?.use { copy(it, to) } }.toByteArray()
      val head = StringBuilder().append(status).append('\n').append(c.url)
      c.headerFields.forEach { (key, values) -> if (key != null) values.forEach { head.append('\n').append(key).append(": ").append(it) } }
      val headBytes = head.toString().toByteArray()
      return ByteBuffer.allocate(4 + headBytes.size + content.size).order(ByteOrder.LITTLE_ENDIAN).putInt(headBytes.size).put(headBytes).put(content).array()
    } finally {
      c.disconnect()
    }
  }

  fun permission(kind: String, done: (Boolean) -> Unit) {
    val names = when (kind) {
      "microphone" -> Manifest.permission.RECORD_AUDIO
      "camera" -> Manifest.permission.CAMERA
      else -> if ('.' in kind) kind else return done(true) // the photo picker and the media store ask for nothing
    }.split(',')
    val granted = { names.any { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED } }
    if (granted()) return done(true)
    val request = nextRequest++
    permissions[request] = { done(granted()) }
    context.requestPermissions(names.toTypedArray(), request)
  }

  /** copies what was picked into the cache, answers with the paths */
  private fun pick(call: Int, types: String, multiple: Boolean) {
    val list = types.split(',').map { it.trim() }.toTypedArray()
    val intent = Intent(Intent.ACTION_GET_CONTENT).setType(if (list.size == 1) list[0] else "*/*").putExtra(Intent.EXTRA_MIME_TYPES, list).addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
    startForResult(intent) { result, data ->
      val uris = ArrayList<Uri>()
      if (result == Activity.RESULT_OK) {
        data?.clipData?.let { clip -> for (i in 0 until clip.itemCount) uris.add(clip.getItemAt(i).uri) }
        if (uris.isEmpty()) data?.data?.let { uris.add(it) }
      }
      background(call) { uris.joinToString("\n") { copy(it) } }
    }
  }

  private fun copy(uri: Uri): String {
    val name = context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
    val dir = File(context.cacheDir, "picked/${System.nanoTime()}").apply { mkdirs() }
    val file = File(dir, (name ?: "file").replace('/', '_'))
    context.contentResolver.openInputStream(uri)!!.use { from -> file.outputStream().use { from.copyTo(it) } }
    return file.path
  }

  private fun takePhoto(call: Int) {
    val start = {
      val file = File(context.cacheDir, "picked/${System.nanoTime()}.jpg").apply { parentFile!!.mkdirs() }
      val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, share(file))
        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
      startForResult(intent) { result, _ -> answer(call, true, if (result == Activity.RESULT_OK && file.length() > 0) file.path else "") }
    }
    // an app that declares the camera permission also needs it for this
    val declared = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions?.contains(Manifest.permission.CAMERA) == true
    if (declared) permission("camera") { if (it) start() else answer(call, true, "") }
    else start()
  }

  private fun saveImage(file: File): String {
    val values = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, file.name)
      put(MediaStore.MediaColumns.MIME_TYPE, mime(file.name))
    }
    val uri = context.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: throw Exception("cannot save")
    context.contentResolver.openOutputStream(uri)!!.use { to -> file.inputStream().use { it.copyTo(to) } }
    return uri.toString()
  }

  /** a PDF file */
  private class PrintFile(private val file: File) : PrintDocumentAdapter() {
    override fun onLayout(old: PrintAttributes?, new: PrintAttributes, signal: CancellationSignal, callback: LayoutResultCallback, extras: Bundle?) {
      if (signal.isCanceled) callback.onLayoutCancelled()
      else callback.onLayoutFinished(PrintDocumentInfo.Builder(file.name).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), old != new)
    }
    override fun onWrite(pages: Array<PageRange>, to: ParcelFileDescriptor, signal: CancellationSignal, callback: WriteResultCallback) {
      try {
        ParcelFileDescriptor.AutoCloseOutputStream(to).use { out -> file.inputStream().use { it.copyTo(out) } }
        callback.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
      } catch (e: Exception) {
        callback.onWriteFailed(e.message)
      }
    }
  }
}
