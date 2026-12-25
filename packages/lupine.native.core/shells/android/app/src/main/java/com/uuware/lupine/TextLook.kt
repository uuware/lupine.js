package com.uuware.lupine

import android.content.Context
import android.graphics.Paint
import android.text.Spannable
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextPaint
import android.text.TextUtils
import android.text.style.LineHeightSpan
import android.text.style.MetricAffectingSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.widget.TextView
import kotlin.math.roundToInt

class Label(context: Context) : TextView(context) {
  /** a part of it was pressed */
  var onSpan: ((Int) -> Unit)? = null
  private var down = -1

  /** the id of the part there, -1: none */
  fun spanAt(x: Float, y: Float): Int {
    val lines = layout ?: return -1
    val all = text as? Spanned ?: return -1
    val left = x - totalPaddingLeft + scrollX
    val top = y - totalPaddingTop + scrollY
    if (top < 0 || top >= lines.height) return -1
    val line = lines.getLineForVertical(top.toInt())
    if (left < lines.getLineLeft(line) || left >= lines.getLineRight(line)) return -1
    // the character under it: an offset is the nearest gap between two
    val near = lines.getOffsetForHorizontal(line, left)
    val at = if (lines.getPrimaryHorizontal(near) > left) near - 1 else near
    return all.getSpans(at, at + 1, TextLook.Part::class.java).firstOrNull { all.getSpanStart(it) <= at && at < all.getSpanEnd(it) }?.id ?: -1
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (onSpan == null) return super.onTouchEvent(event)
    if (event.actionMasked == MotionEvent.ACTION_DOWN) down = spanAt(event.x, event.y)
    if (down < 0) return super.onTouchEvent(event)
    if (event.actionMasked == MotionEvent.ACTION_UP && spanAt(event.x, event.y) == down) onSpan?.invoke(down)
    return true
  }
}

/** Everything that decides how a text looks. */
class TextLook(private val view: TextView, private val density: Float) {
  private var text = ""
  private var spans: String? = null
  private var size = 14f
  private var weight = 400
  private var italic = false
  private var family: String? = null
  private var lineHeight = 0f
  private var letterSpacing = 0f
  private var decoration = ""
  private val label = view !is Input
  private var gradient: Gradient? = null
  // the gradient covers the view: a new size (or padding), a new gradient
  private val resized = android.view.View.OnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> shade() }

  /** true if the property is one of these */
  fun set(name: String, text: String?, number: Double, isNull: Boolean): Boolean {
    when (name) {
      "text" -> {
        this.text = text ?: ""
        spans = null
        write()
      }
      "spans" -> {
        spans = text
        write()
      }
      "fontSize" -> {
        size = if (isNull) 14f else number.toFloat()
        view.setTextSize(TypedValue.COMPLEX_UNIT_DIP, size)
        spacing()
        if (spans != null || lineHeight > 0) write()
      }
      "fontWeight" -> {
        weight = weightOf(text)
        font()
      }
      "fontStyle" -> {
        italic = text == "italic"
        font()
      }
      "fontFamily" -> {
        family = text
        font()
      }
      "lineHeight" -> {
        lineHeight = number.toFloat() * density
        write()
      }
      "letterSpacing" -> {
        letterSpacing = number.toFloat()
        spacing()
      }
      "textDecorationLine" -> {
        decoration = text ?: ""
        val flags = Paint.UNDERLINE_TEXT_FLAG or Paint.STRIKE_THRU_TEXT_FLAG
        view.paintFlags = view.paintFlags and flags.inv() or when (decoration) {
          "underline" -> Paint.UNDERLINE_TEXT_FLAG
          "line-through" -> Paint.STRIKE_THRU_TEXT_FLAG
          else -> 0
        }
      }
      "textAlign" -> view.gravity = (view.gravity and Gravity.VERTICAL_GRAVITY_MASK) or when (text) {
        "center" -> Gravity.CENTER_HORIZONTAL
        "right" -> Gravity.RIGHT
        else -> Gravity.START
      }
      "numberOfLines" -> {
        view.maxLines = if (number > 0) number.toInt() else Int.MAX_VALUE
        view.ellipsize = if (number > 0) TextUtils.TruncateAt.END else null
      }
      "textGradient" -> {
        gradient = if (isNull) null else parseGradient(text ?: "")
        view.removeOnLayoutChangeListener(resized)
        if (gradient != null) view.addOnLayoutChangeListener(resized)
        shade()
      }
      else -> return false
    }
    return true
  }

  /** the letters show the gradient (over the whole view, as background-clip: text) */
  private fun shade() {
    val g = gradient
    view.paint.shader = if (g == null || view.width == 0 || view.height == 0) null
    else g.shader(view.width.toFloat(), view.height.toFloat()).apply {
      // the text is drawn inside the padding
      setLocalMatrix(android.graphics.Matrix().apply { setTranslate(-view.totalPaddingLeft.toFloat(), -view.totalPaddingTop.toFloat()) })
    }
    view.invalidate()
  }

  /** a font was loaded */
  fun refresh() = font()

  private fun font() {
    view.typeface = typeface(family, weight, italic)
    if (spans != null) write()
  }

  private fun spacing() {
    view.letterSpacing = if (size > 0) letterSpacing / size else 0f
  }

  private fun write() {
    // what stands in a field is its value (Input.write)
    if (!label) return
    val parts = spans
    if (parts == null && lineHeight <= 0) {
      view.text = text
      return
    }
    val all = SpannableStringBuilder()
    if (parts == null) all.append(text)
    else parts.split('\u001e').forEach { part ->
      // text, color, size, weight, decoration, background, id, style, family
      val f = part.split('\u001f')
      if (f.size < 6) return@forEach
      val from = all.length
      all.append(f[0])
      val span = Part(f.getOrNull(6)?.toIntOrNull() ?: -1, if (f[1].isEmpty()) null else cssColor(f[1]), f[2].toFloatOrNull()?.times(density), face(f[3], f.getOrElse(7) { "" }, f.getOrElse(8) { "" }), f[4], if (f[5].isEmpty()) null else cssColor(f[5]))
      all.setSpan(span, from, all.length, Spannable.SPAN_EXCLUSIVE_EXCLUSIVE)
    }
    if (lineHeight > 0) all.setSpan(Lines(lineHeight.roundToInt()), 0, all.length, Spannable.SPAN_INCLUSIVE_INCLUSIVE)
    view.text = all
  }

  private fun face(weight: String, style: String, own: String) =
    if (weight.isEmpty() && style.isEmpty() && own.isEmpty()) null
    else typeface(own.ifEmpty { family }, if (weight.isEmpty()) this.weight else weightOf(weight), if (style.isEmpty()) italic else style == "italic")

  internal class Part(val id: Int, val color: Int?, val size: Float?, val face: android.graphics.Typeface?, val decoration: String, val background: Int?) : MetricAffectingSpan() {
    override fun updateMeasureState(paint: TextPaint) = updateDrawState(paint)
    override fun updateDrawState(paint: TextPaint) {
      if (color != null) paint.color = color
      if (background != null) paint.bgColor = background
      if (size != null) paint.textSize = size
      if (face != null) paint.typeface = face
      if (decoration == "underline") paint.isUnderlineText = true
      if (decoration == "line-through") paint.isStrikeThruText = true
    }
  }

  /** the text in the middle of its line */
  private class Lines(private val height: Int) : LineHeightSpan {
    override fun chooseHeight(text: CharSequence, start: Int, end: Int, top: Int, v: Int, fm: Paint.FontMetricsInt) {
      val extra = height - (fm.descent - fm.ascent)
      fm.descent += extra / 2
      fm.ascent = fm.descent - height
      fm.top = fm.ascent
      fm.bottom = fm.descent
    }
  }
}
