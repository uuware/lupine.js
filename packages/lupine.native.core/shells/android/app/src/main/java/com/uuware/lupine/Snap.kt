package com.uuware.lupine

import android.view.MotionEvent
import android.view.ViewGroup
import android.widget.OverScroller
import kotlin.math.roundToInt

/** Lets a scrolling view stop at multiples of step (px). */
class Snap(private val view: ViewGroup, private val horizontal: Boolean) {
  var step = 0f
  var onRest: ((Int) -> Unit)? = null
  private val scroller = OverScroller(view.context)
  private var moving = false
  private var from = 0
  private var to = 0
  private var scale = 0f

  private val at get() = if (horizontal) view.scrollX else view.scrollY
  private fun stop(px: Int): Int {
    val content = view.getChildAt(0)
    val max = if (horizontal) content.width - view.width else content.height - view.height
    return (px.coerceAtLeast(0) / step).roundToInt().let { it * step }.roundToInt().coerceAtMost(max.coerceAtLeast(0))
  }

  private fun start(target: Int, distance: Int) {
    from = at
    to = target
    scale = if (distance == 0) 0f else (to - from).toFloat() / distance
    moving = true
    view.postInvalidateOnAnimation()
  }

  /** as the system would, but to a stop */
  fun fling(velocity: Int) {
    scroller.fling(0, 0, 0, velocity, 0, 0, -1000000, 1000000)
    start(stop(at + scroller.finalY), scroller.finalY)
  }

  fun go(px: Int, animated: Boolean) {
    val target = stop(px)
    if (!animated) view.scrollTo(if (horizontal) target else 0, if (horizontal) 0 else target)
    scroller.startScroll(0, 0, 0, target - at, if (animated) 250 else 0)
    start(target, target - at)
  }

  /** in computeScroll: is it on its way by itself? */
  fun move(): Boolean {
    if (!moving) return false
    val more = scroller.computeScrollOffset()
    val px = if (more) from + (scroller.currY * scale).roundToInt() else to
    view.scrollTo(if (horizontal) px else 0, if (horizontal) 0 else px)
    if (more) view.postInvalidateOnAnimation()
    else {
      moving = false
      onRest?.invoke((to / step).roundToInt())
    }
    return true
  }

  /** in onInterceptTouchEvent: a finger stops it */
  fun catches(event: MotionEvent): Boolean {
    if (!moving || event.actionMasked != MotionEvent.ACTION_DOWN) return false
    moving = false
    return true
  }

  /** after onTouchEvent */
  fun released(event: MotionEvent) {
    val end = event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL
    if (end && step > 0 && !moving) go(at, true)
  }
}
