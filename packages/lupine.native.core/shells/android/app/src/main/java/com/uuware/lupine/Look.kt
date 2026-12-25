package com.uuware.lupine

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.LinearGradient
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.Drawable
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

/** "#rgb" "rgba()" and so on: the parser is the one in C++. */
fun cssColor(text: String): Int? = LupineHost.nativeColor(text).let { if (it == Long.MIN_VALUE) null else it.toInt() }

class Gradient(val angle: Double, val colors: IntArray, val stops: FloatArray) {
  /** over a box of w x h px at 0,0 */
  fun shader(w: Float, h: Float): Shader {
    val a = Math.toRadians(angle)
    // as in CSS: the corners get the first and the last color
    val length = (abs(w * sin(a)) + abs(h * cos(a))).toFloat() / 2
    val dx = (sin(a) * length).toFloat()
    val dy = (-cos(a) * length).toFloat()
    return LinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy, colors, stops, Shader.TileMode.CLAMP)
  }
}

/** "linear-gradient(135deg, #fff 0%, #000)", null if it isn't one */
fun parseGradient(css: String): Gradient? {
  if (!css.startsWith("linear-gradient(")) return null
  val parts = ArrayList<String>()
  var depth = 0
  var from = 0
  val body = css.substring(16, css.length - 1)
  for (i in 0..body.length) {
    val c = if (i < body.length) body[i] else ','
    if (c == '(') depth++
    else if (c == ')') depth--
    else if (c == ',' && depth == 0) {
      parts.add(body.substring(from, i).trim())
      from = i + 1
    }
  }
  val sides = mapOf("to top" to 0.0, "to right" to 90.0, "to bottom" to 180.0, "to left" to 270.0, "to bottom right" to 135.0, "to top right" to 45.0, "to bottom left" to 225.0, "to top left" to 315.0)
  var angle = 180.0
  if (parts[0].endsWith("deg") || parts[0] in sides) angle = parts.removeAt(0).let { sides[it] ?: it.removeSuffix("deg").toDouble() }
  if (parts.size < 2) return null
  val colors = IntArray(parts.size)
  val stops = FloatArray(parts.size)
  parts.forEachIndexed { i, part ->
    val space = part.lastIndexOf(' ')
    val percent = space > 0 && part.endsWith("%")
    stops[i] = if (percent) part.substring(space + 1, part.length - 1).toFloat() / 100 else i / (parts.size - 1f)
    colors[i] = cssColor(if (percent) part.substring(0, space) else part) ?: 0
  }
  return Gradient(angle, colors, stops)
}

/** The background of a view: color or gradient, border, corners, shadow. */
class Look(private val density: Float) : Drawable() {
  var color = 0
    set(value) {
      field = value
      invalidateSelf()
    }
  var borderColor = 0
    set(value) {
      field = value
      invalidateSelf()
    }
  var borderWidth = 0f
    set(value) {
      field = value
      invalidateSelf()
    }
  /** of a view that clips: what is inside must not cover it */
  var borderInFront = false
  private val corners = floatArrayOf(-1f, -1f, -1f, -1f) // px
  private var radius = 0f
  private var gradient: Gradient? = null
  private class Shadow(val x: Float, val y: Float, val blur: Float, val color: Int)
  private var shadow: Shadow? = null

  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val path = Path()

  fun setRadius(dp: Double) {
    radius = dp.toFloat() * density
    invalidateSelf()
  }
  fun setCorner(i: Int, dp: Double?) {
    corners[i] = if (dp == null) -1f else dp.toFloat() * density
    invalidateSelf()
  }
  fun corner(i: Int) = if (corners[i] >= 0) corners[i] else radius
  val uniform get() = corners.all { it < 0 || it == radius }

  /** the shape, inset by px */
  fun shape(out: Path, inset: Float) {
    out.rewind()
    val box = RectF(bounds)
    box.inset(inset, inset)
    val limit = minOf(box.width(), box.height()) / 2
    val r = FloatArray(8) { max(0f, minOf(corner(it / 2) - inset, limit)) }
    out.addRoundRect(box, r, Path.Direction.CW)
  }

  // "linear-gradient(135deg, #fff 0%, #000)"
  fun setGradient(css: String) {
    gradient = parseGradient(css)
    invalidateSelf()
  }

  // "0 4px 12px rgba(0,0,0,0.2)"
  fun setShadow(css: String) {
    shadow = null
    invalidateSelf()
    val m = Regex("^\\s*(-?[\\d.]+)(?:px)?\\s+(-?[\\d.]+)(?:px)?(?:\\s+([\\d.]+)(?:px)?)?(?:\\s+[\\d.]+(?:px)?)?\\s*(.*)$").find(css) ?: return
    val (x, y, blur, color) = m.destructured
    shadow = Shadow(x.toFloat() * density, y.toFloat() * density, (blur.toFloatOrNull() ?: 0f) * density, cssColor(color) ?: 0x4d000000)
  }

  /** the shadow is seen outside of these borders */
  fun shadowOutside(l: Float, t: Float, r: Float, b: Float): Boolean {
    val s = shadow ?: return false
    return bounds.left + s.x - s.blur < l || bounds.top + s.y - s.blur < t || bounds.right + s.x + s.blur > r || bounds.bottom + s.y + s.blur > b
  }

  override fun draw(canvas: Canvas) {
    shape(path, 0f)
    val g = gradient
    // an opaque colour hides the inside of its shadow: one drawing for both, without a clip (that costs in every frame
    // of an animation anywhere in the window). Not in a view that fades: there it would be seen through the colour
    if (shadow != null && g == null && Color.alpha(color) == 255 && (callback as? Box)?.fades != true) {
      val s = shadow!!
      paint.reset()
      paint.isAntiAlias = true
      paint.color = color
      paint.setShadowLayer(max(0.1f, s.blur / 2), s.x, s.y, s.color)
      canvas.drawPath(path, paint)
      if (!borderInFront) drawBorder(canvas)
      return
    }
    shadow?.let {
      // only the shadow: the shape itself may be translucent
      paint.reset()
      paint.isAntiAlias = true
      paint.color = Color.BLACK
      paint.setShadowLayer(max(0.1f, it.blur / 2), it.x, it.y, it.color)
      canvas.save()
      if (android.os.Build.VERSION.SDK_INT >= 26) canvas.clipOutPath(path)
      canvas.drawPath(path, paint)
      canvas.restore()
    }
    paint.reset()
    paint.isAntiAlias = true
    if (g != null) {
      paint.shader = g.shader(bounds.width().toFloat(), bounds.height().toFloat())
      canvas.drawPath(path, paint)
      paint.shader = null
    } else if (color != 0) {
      paint.color = color
      canvas.drawPath(path, paint)
    }
    if (!borderInFront) drawBorder(canvas)
  }

  fun drawBorder(canvas: Canvas) {
    paint.reset()
    paint.isAntiAlias = true
    if (borderWidth > 0 && borderColor != 0) {
      shape(path, borderWidth / 2)
      paint.style = Paint.Style.STROKE
      paint.strokeWidth = borderWidth
      paint.color = borderColor
      canvas.drawPath(path, paint)
    }
  }

  override fun getOutline(outline: Outline) {
    if (bounds.isEmpty) outline.setEmpty()
    else outline.setRoundRect(Rect(bounds), minOf(radius, bounds.width() / 2f, bounds.height() / 2f))
    outline.alpha = 0f
  }
  override fun setAlpha(alpha: Int) {}
  override fun setColorFilter(filter: ColorFilter?) {}
  @Deprecated("")
  override fun getOpacity() = PixelFormat.TRANSLUCENT
}
