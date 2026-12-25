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
  /**
   * overflow: hidden. Not with clipChildren: Android then cuts each child at the child's own borders, so that a badge over
   * the edge of a button is cut although there is room for it in this box.
   */
  var clip = false
    set(value) {
      field = value
      clipToOutline = value
      invalidate()
    }
  val touches = Touches(this, context.resources.displayMetrics.density)
  private val path = Path()

  init {
    clipChildren = false
    clipToPadding = false
  }

  /**
   * It is or was half transparent. Android then draws a view with all that is in it into a picture of the view's own size:
   * a shadow and a badge over the edge were cut off. One with something outside gets no such picture, each part of it is
   * half transparent for itself.
   */
  var fades = false
    set(value) {
      if (value && !field) invalidate() // the answer below is asked for while drawing
      field = value || field
    }
  override fun hasOverlappingRendering() = !(fades && reaches(0f, 0f, width.toFloat(), height.toFloat()))

  /** something is drawn outside of these borders (in the coordinates of this box) */
  private fun reaches(l: Float, t: Float, r: Float, b: Float): Boolean {
    if ((background as? Look)?.shadowOutside(l, t, r, b) == true) return true
    if (clip) return false
    for (i in 0 until childCount) {
      val c = getChildAt(i)
      if (c.visibility != VISIBLE || c.width == 0 || c.height == 0) continue
      val x = c.left + c.translationX
      val y = c.top + c.translationY
      // half a pixel is only rounded
      if (x < l - 1 || y < t - 1 || x + c.width > r + 1 || y + c.height > b + 1) return true
      if (c is Box && c.reaches(l - x, t - y, r - x, b - y)) return true
    }
    return false
  }

  override fun setPressed(pressed: Boolean) {
    super.setPressed(pressed)
    if (feedback && hasOnClickListeners() && pressed) fades = true
    if (feedback && hasOnClickListeners()) alpha = if (pressed) baseAlpha * 0.6f else baseAlpha
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (through) return false
    if (touches.send == null) return super.dispatchTouchEvent(event)
    touches.handle(event)
    super.dispatchTouchEvent(event)
    return true
  }

  /** while drawing: the part that a scroll view around shows (with a screen more on each side); see Culls */
  private val window = android.graphics.Rect()
  private var culls: Culls? = null
  private var leftOut = false

  override fun drawChild(canvas: Canvas, child: View, drawingTime: Long): Boolean {
    val w = window
    // one that moves may come into sight without a new drawing of this box
    if (culls != null && child.translationX == 0f && child.translationY == 0f && child.animation == null &&
      (child.right < w.left || child.left > w.right || child.bottom < w.top || child.top > w.bottom)) {
      leftOut = true
      return false
    }
    return super.drawChild(canvas, child, drawingTime)
  }

  override fun dispatchDraw(canvas: Canvas) {
    culls = if (childCount > 1) Culls.window(this, window) else null
    leftOut = false
    drawChildren(canvas)
    if (leftOut) {
      // in the coordinates of the content of the scroll view: window was in ours
      var x = 0
      var y = 0
      var v: View = this
      while (true) {
        val p = v.parent as? View ?: break
        x += v.left
        y += v.top
        if (p is Scroller || p is Pager) break
        v = p
      }
      culls?.add(this, window.left + x, window.top + y, window.right + x, window.bottom + y)
    }
    culls = null
  }

  // an outline knows only one radius
  private fun drawChildren(canvas: Canvas) {
    val look = background as? Look
    if (!clip || look == null) return super.dispatchDraw(canvas)
    canvas.save()
    if (look.uniform) canvas.clipRect(0, 0, width, height) // a canvas in memory knows no outlines
    else {
      look.shape(path, 0f)
      canvas.clipPath(path)
    }
    super.dispatchDraw(canvas)
    canvas.restore()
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
