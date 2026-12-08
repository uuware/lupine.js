package com.uuware.lupine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BlendMode
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.ImageDecoder
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.util.LruCache
import android.util.SparseArray
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.util.concurrent.Executors
import kotlin.math.max

fun weightOf(text: String?) = if (text == "bold") 700 else text?.toIntOrNull() ?: 400

/** those that the app has loaded, by family */
val ownFonts = HashMap<String, Typeface>()

fun typeface(family: String?, weight: Int, italic: Boolean): Typeface {
  val base = when (family) {
    null, "", "sans-serif", "system-ui" -> Typeface.DEFAULT
    "monospace" -> Typeface.MONOSPACE
    "serif" -> Typeface.SERIF
    else -> ownFonts[family] ?: Typeface.create(family, Typeface.NORMAL)
  }
  if (Build.VERSION.SDK_INT >= 28) return Typeface.create(base, weight, italic)
  return Typeface.create(base, (if (weight >= 600) Typeface.BOLD else 0) or (if (italic) Typeface.ITALIC else 0))
}

fun headerMap(lines: String): Map<String, String> = lines.split('\n').filter { ": " in it }.associate { it.substringBefore(": ") to it.substringAfter(": ") }

/** Pictures: for Image components (cached by source) and for canvases (by number). UI thread. */
class Images(private val context: Context) {
  // a slow server must not hold up the pictures that are here
  private val local = Executors.newFixedThreadPool(2)
  private val remote = Executors.newFixedThreadPool(6)
  private val main = Handler(Looper.getMainLooper())
  private val cache = object : LruCache<String, Bitmap>(64 shl 20) {
    override fun sizeOf(key: String, value: Bitmap) = value.byteCount
  }
  private val numbered = SparseArray<Bitmap>()
  private var next = 1

  operator fun get(id: Int): Bitmap? = numbered[id]
  fun free(id: Int) = numbered.remove(id)
  fun add(bitmap: Bitmap): Int {
    numbered.put(next, bitmap)
    return next++
  }

  /** headers: "Name: value" lines */
  fun load(src: String, headers: String = "", done: (Bitmap?, String) -> Unit) {
    // a file may have another content later
    val file = if (src.startsWith("/") || src.startsWith("file://")) java.io.File(src.removePrefix("file://")) else null
    val key = if (file != null) "$src\n${file.lastModified()} ${file.length()}" else if (headers.isEmpty()) src else "$src\n$headers"
    cache[key]?.let { return done(it, "") }
    (if (src.startsWith("http")) remote else local).execute {
      var error = "not an image"
      val bitmap = try {
        decode(bytes(src, headers))
      } catch (e: Throwable) {
        error = e.message ?: e.toString()
        null
      }
      main.post {
        if (bitmap != null) cache.put(key, bitmap)
        done(bitmap, error)
      }
    }
  }

  private fun bytes(src: String, headers: String): ByteArray = when {
    src.startsWith("data:") -> Base64.decode(src.substring(src.indexOf(',') + 1), Base64.DEFAULT)
    src.startsWith("asset:/") -> context.assets.open(src.substring(7)).use { it.readBytes() }
    src.startsWith("http") -> (URL(src).openConnection() as HttpURLConnection).run {
      connectTimeout = 20000
      readTimeout = 30000
      headerMap(headers).forEach { (name, value) -> setRequestProperty(name, value) }
      if (responseCode >= 400) throw Exception("status $responseCode")
      inputStream.use { it.readBytes() }
    }
    else -> java.io.File(src.removePrefix("file://")).readBytes()
  }

  private fun decode(data: ByteArray): Bitmap? {
    if (Build.VERSION.SDK_INT >= 28) // follows the orientation in the file
      return ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(data))) { decoder, info, _ ->
        // the software canvas of canvas.png can't draw hardware bitmaps
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        val largest = max(info.size.width, info.size.height)
        if (largest > 4096) decoder.setTargetSampleSize((largest + 4095) / 4096)
      }
    val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(data, 0, data.size, o)
    o.inJustDecodeBounds = false
    o.inSampleSize = max(1, (max(o.outWidth, o.outHeight) + 4095) / 4096)
    return BitmapFactory.decodeByteArray(data, 0, data.size, o)
  }
}

/** The commands of src/canvas.ts. */
class Drawing(private val data: FloatArray, text: String) {
  private val texts = text.split('\u001f')
  private var layer = false
  val size get() = data.size

  init {
    // clearing and blending must not reach what is behind the canvas
    var i = 0
    while (i < data.size) {
      when (data[i++].toInt()) {
        1, 2 -> {}
        3 -> i += 6
        4 -> i += 2 + data[i + 1].toInt()
        10 -> i += 4 + data[i + 3].toInt()
        11 -> {
          i += 7 + data[i + 6].toInt()
          i += 1 + data[i].toInt()
        }
        12 -> {
          i += 8 + data[i + 7].toInt() * 3
          i += 2 + data[i + 1].toInt()
        }
        13 -> {
          // the gradient as in 12, then the line as in 11
          i += 8 + data[i + 7].toInt() * 3
          i += 5 + data[i + 4].toInt()
          i += 1 + data[i].toInt()
        }
        20, 21 -> i += 12
        30 -> i += 11
        41 -> i += 5
        42 -> {
          layer = layer || data[i] != 0f
          i += 1
        }
        50 -> {
          layer = true
          i += 4
        }
        else -> i = data.size
      }
    }
  }

  private class Look(val blur: Float, val dx: Float, val dy: Float, val color: Int, val blend: Int)

  fun paint(canvas: Canvas, images: Images, own: Boolean) {
    val saved = if (layer && !own) canvas.saveLayer(null, null) else canvas.save()
    var look = Look(0f, 0f, 0f, 0, 0)
    val looks = ArrayList<Look>()
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    val path = Path()
    val matrix = Matrix()
    val values = FloatArray(9)
    val p = data
    var i = 0

    fun color(rgb: Float, alpha: Float) = (rgb.toInt() and 0xffffff) or ((alpha * 255 + 0.5f).toInt().coerceIn(0, 255) shl 24)
    fun readPath(n: Int, evenOdd: Boolean) {
      path.rewind()
      path.fillType = if (evenOdd) Path.FillType.EVEN_ODD else Path.FillType.WINDING
      val end = i + n
      while (i < end) when (p[i++].toInt()) {
        0 -> {
          path.moveTo(p[i], p[i + 1])
          i += 2
        }
        1 -> {
          path.lineTo(p[i], p[i + 1])
          i += 2
        }
        2 -> {
          path.cubicTo(p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5])
          i += 6
        }
        else -> path.close()
      }
    }
    fun reset(style: Paint.Style) {
      paint.reset()
      paint.isAntiAlias = true
      paint.style = style
      if (look.blur > 0 || look.dx != 0f || look.dy != 0f) paint.setShadowLayer(max(0.1f, look.blur / 2), look.dx, look.dy, look.color)
      blend(paint, look.blend)
    }

    while (i < p.size) {
      val code = p[i++].toInt()
      when (code) {
        1 -> {
          canvas.save()
          looks.add(look)
        }
        2 -> if (looks.isNotEmpty()) {
          canvas.restore()
          look = looks.removeAt(looks.size - 1)
        }
        3 -> {
          values[0] = p[i]
          values[1] = p[i + 2]
          values[2] = p[i + 4]
          values[3] = p[i + 1]
          values[4] = p[i + 3]
          values[5] = p[i + 5]
          values[8] = 1f
          matrix.setValues(values)
          canvas.concat(matrix)
          i += 6
        }
        4 -> {
          val evenOdd = p[i] != 0f
          val n = p[i + 1].toInt()
          i += 2
          readPath(n, evenOdd)
          canvas.clipPath(path)
        }
        10 -> {
          reset(Paint.Style.FILL)
          paint.color = color(p[i], p[i + 1])
          val evenOdd = p[i + 2] != 0f
          val n = p[i + 3].toInt()
          i += 4
          readPath(n, evenOdd)
          canvas.drawPath(path, paint)
        }
        11 -> {
          reset(Paint.Style.STROKE)
          paint.color = color(p[i], p[i + 1])
          paint.strokeWidth = p[i + 2]
          paint.strokeCap = arrayOf(Paint.Cap.BUTT, Paint.Cap.ROUND, Paint.Cap.SQUARE)[p[i + 3].toInt().coerceIn(0, 2)]
          paint.strokeJoin = arrayOf(Paint.Join.MITER, Paint.Join.ROUND, Paint.Join.BEVEL)[p[i + 4].toInt().coerceIn(0, 2)]
          paint.strokeMiter = p[i + 5]
          val dashes = p[i + 6].toInt()
          i += 7
          // an even number is needed
          if (dashes > 0) paint.pathEffect = DashPathEffect(FloatArray(if (dashes % 2 == 0) dashes else dashes * 2) { p[i + it % dashes] }, 0f)
          i += dashes
          val n = p[i++].toInt()
          readPath(n, false)
          canvas.drawPath(path, paint)
        }
        12, 13 -> {
          // a gradient over a path (12), or along its line (13)
          reset(if (code == 12) Paint.Style.FILL else Paint.Style.STROKE)
          val at = i
          val stops = p[i + 7].toInt()
          i += 8
          var offsets = FloatArray(stops) { p[i + it * 3] }
          var colors = IntArray(stops) { color(p[i + it * 3 + 1], p[i + it * 3 + 2]) }
          i += stops * 3
          var evenOdd = false
          if (code == 12) {
            evenOdd = p[i] != 0f
            i += 1
          } else {
            paint.strokeWidth = p[i]
            paint.strokeCap = arrayOf(Paint.Cap.BUTT, Paint.Cap.ROUND, Paint.Cap.SQUARE)[p[i + 1].toInt().coerceIn(0, 2)]
            paint.strokeJoin = arrayOf(Paint.Join.MITER, Paint.Join.ROUND, Paint.Join.BEVEL)[p[i + 2].toInt().coerceIn(0, 2)]
            paint.strokeMiter = p[i + 3]
            val dashes = p[i + 4].toInt()
            i += 5
            if (dashes > 0) paint.pathEffect = DashPathEffect(FloatArray(if (dashes % 2 == 0) dashes else dashes * 2) { p[i + it % dashes] }, 0f)
            i += dashes
          }
          val n = p[i].toInt()
          i += 1
          readPath(n, evenOdd)
          if (stops > 0 && (code == 12 || paint.strokeWidth > 0f)) {
            if (stops == 1) {
              offsets = floatArrayOf(0f, 1f)
              colors = intArrayOf(colors[0], colors[0])
            }
            val radius = p[at + 6]
            paint.shader = when {
              p[at] == 0f -> if (p[at + 1] == p[at + 3] && p[at + 2] == p[at + 4]) null else LinearGradient(p[at + 1], p[at + 2], p[at + 3], p[at + 4], colors, offsets, Shader.TileMode.CLAMP)
              Build.VERSION.SDK_INT >= 31 -> RadialGradient(p[at + 1], p[at + 2], p[at + 5], p[at + 3], p[at + 4], max(radius, 0.01f), LongArray(colors.size) { Color.pack(colors[it]) }, offsets, Shader.TileMode.CLAMP)
              else -> {
                // the inner circle as a part of the outer one
                val inner = p[at + 5] / max(radius, 0.01f)
                RadialGradient(p[at + 3], p[at + 4], max(radius, 0.01f), colors, FloatArray(offsets.size) { inner + offsets[it] * (1 - inner) }, Shader.TileMode.CLAMP)
              }
            }
            canvas.drawPath(path, paint)
          }
        }
        20, 21 -> {
          reset(if (code == 20) Paint.Style.FILL else Paint.Style.STROKE)
          paint.color = color(p[i], p[i + 1])
          paint.strokeWidth = p[i + 2]
          paint.textSize = p[i + 5]
          paint.typeface = typeface(texts.getOrElse(p[i + 11].toInt()) { "" }, p[i + 6].toInt(), p[i + 7] != 0f)
          paint.textAlign = arrayOf(Paint.Align.LEFT, Paint.Align.CENTER, Paint.Align.RIGHT)[p[i + 8].toInt().coerceIn(0, 2)]
          val m = paint.fontMetrics
          val y = p[i + 4] + when (p[i + 9].toInt()) {
            1 -> -m.ascent
            2 -> -(m.ascent + m.descent) / 2
            3 -> -m.descent
            else -> 0f
          }
          canvas.drawText(texts.getOrElse(p[i + 10].toInt()) { "" }, p[i + 3], y, paint)
          i += 12
        }
        30 -> {
          images[p[i].toInt()]?.let {
            reset(Paint.Style.FILL)
            paint.alpha = (p[i + 9] * 255).toInt()
            paint.isFilterBitmap = p[i + 10] != 0f
            val from = Rect(p[i + 1].toInt(), p[i + 2].toInt(), (p[i + 1] + p[i + 3]).toInt(), (p[i + 2] + p[i + 4]).toInt())
            canvas.drawBitmap(it, from, RectF(p[i + 5], p[i + 6], p[i + 5] + p[i + 7], p[i + 6] + p[i + 8]), paint)
          }
          i += 11
        }
        41 -> {
          look = Look(p[i], p[i + 1], p[i + 2], color(p[i + 3], p[i + 4]), look.blend)
          i += 5
        }
        42 -> {
          look = Look(look.blur, look.dx, look.dy, look.color, p[i].toInt())
          i += 1
        }
        50 -> {
          paint.reset()
          paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR)
          canvas.drawRect(p[i], p[i + 1], p[i] + p[i + 2], p[i + 1] + p[i + 3], paint)
          i += 4
        }
        else -> i = p.size
      }
    }
    canvas.restoreToCount(saved)
  }

  private fun blend(paint: Paint, mode: Int) {
    if (mode == 0) return
    if (Build.VERSION.SDK_INT >= 29) {
      paint.blendMode = when (mode) {
        1 -> BlendMode.DST_OUT
        2 -> BlendMode.PLUS
        3 -> BlendMode.MULTIPLY
        4 -> BlendMode.SCREEN
        5 -> BlendMode.DST_OVER
        6 -> BlendMode.SRC_IN
        7 -> BlendMode.SRC_ATOP
        8 -> BlendMode.XOR
        else -> BlendMode.SRC
      }
      return
    }
    paint.xfermode = PorterDuffXfermode(
      when (mode) {
        1 -> PorterDuff.Mode.DST_OUT
        2 -> PorterDuff.Mode.ADD
        3 -> PorterDuff.Mode.MULTIPLY
        4 -> PorterDuff.Mode.SCREEN
        5 -> PorterDuff.Mode.DST_OVER
        6 -> PorterDuff.Mode.SRC_IN
        7 -> PorterDuff.Mode.SRC_ATOP
        8 -> PorterDuff.Mode.XOR
        else -> PorterDuff.Mode.SRC
      }
    )
  }
}
