package com.uuware.lupine

import android.content.Context
import android.graphics.Canvas
import android.graphics.Path
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup

/** Children sit exactly where Yoga put them. */
class Box(context: Context) : ViewGroup(context) {
  class Frame(@JvmField var x: Int, @JvmField var y: Int, w: Int, h: Int) : LayoutParams(w, h)

  var onSize: ((Int, Int) -> Unit)? = null
  /** look pressed */
  var feedback = true
  var baseAlpha = 1f
  /** invisible to touches, with everything inside */
  var through = false
  /** overflow: hidden */
  var clip = false
    set(value) {
      field = value
      clipChildren = value
      clipToOutline = value
      invalidate()
    }
  val touches = Touches(this, context.resources.displayMetrics.density)
  private val path = Path()

  init {
    clipChildren = false
    clipToPadding = false
  }

  override fun setPressed(pressed: Boolean) {
    super.setPressed(pressed)
    if (feedback && hasOnClickListeners()) alpha = if (pressed) baseAlpha * 0.6f else baseAlpha
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (through) return false
    if (touches.send == null) return super.dispatchTouchEvent(event)
    touches.handle(event)
    super.dispatchTouchEvent(event)
    return true
  }

  // an outline knows only one radius
  override fun dispatchDraw(canvas: Canvas) {
    val look = background as? Look
    if (!clip || look == null) return super.dispatchDraw(canvas)
    if (look.uniform) super.dispatchDraw(canvas)
    else {
      canvas.save()
      look.shape(path, 0f)
      canvas.clipPath(path)
      super.dispatchDraw(canvas)
      canvas.restore()
    }
    look.drawBorder(canvas)
  }

  override fun onMeasure(widthSpec: Int, heightSpec: Int) {
    for (i in 0 until childCount) {
      val child = getChildAt(i)
      val f = child.layoutParams
      child.measure(
        MeasureSpec.makeMeasureSpec(f.width, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(f.height, MeasureSpec.EXACTLY)
      )
    }
    setMeasuredDimension(View.resolveSize(layoutParams?.width ?: 0, widthSpec), View.resolveSize(layoutParams?.height ?: 0, heightSpec))
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    for (i in 0 until childCount) {
      val child = getChildAt(i)
      val f = child.layoutParams as Frame
      child.layout(f.x, f.y, f.x + f.width, f.y + f.height)
    }
  }

  override fun onSizeChanged(w: Int, h: Int, oldW: Int, oldH: Int) {
    onSize?.invoke(w, h)
  }

  /** Without removeView, which would drop the focus. */
  fun move(child: View, index: Int) {
    detachViewFromParent(child)
    attachViewToParent(child, index, child.layoutParams)
    invalidate()
  }

  override fun checkLayoutParams(p: LayoutParams?) = p is Frame
  override fun generateDefaultLayoutParams() = Frame(0, 0, 0, 0)
  override fun generateLayoutParams(p: LayoutParams) = Frame(0, 0, p.width, p.height)
}
