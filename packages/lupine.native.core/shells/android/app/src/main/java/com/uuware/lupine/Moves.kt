package com.uuware.lupine

import android.animation.TimeInterpolator
import android.graphics.Point
import android.graphics.Rect
import android.util.Property
import android.view.Choreographer
import android.view.View
import android.view.animation.AccelerateDecelerateInterpolator

/**
 * Changes of opacity, translation, scale and rotation, with a transition (ms). Each frame of an animation draws the whole
 * window again, so: what can't be seen changes at once (no frames for it); decoration (a transition of SLOW_MS or more: a
 * light that goes along a line, colors that change slowly) goes in steps, all of them together, about 30 a second instead
 * of the rate of the screen (120 on some phones); the rest is Android's own animation.
 */
class Moves {
  private class Move(val view: View, val property: Property<View, Float>, val from: Float, val to: Float, val start: Long, val ms: Long, val ease: TimeInterpolator)

  private val moves = ArrayList<Move>()
  private var waiting = false
  private val step = Choreographer.FrameCallback { step(it / 1_000_000) }
  private val shownRect = Rect()
  private val shownAt = Point()

  /** ease: null for that of Android's animation of the view (as before) */
  fun set(view: View, ms: Long, ease: TimeInterpolator?, vararg to: Pair<Property<View, Float>, Float>) {
    moves.removeAll { m -> m.view === view && to.any { it.first === m.property } }
    if (ms <= 0 || !view.isAttachedToWindow) return to.forEach { (p, v) -> p.set(view, v) }
    val seen = canBeSeen(view)
    if (seen && ms >= SLOW_MS) {
      val start = System.nanoTime() / 1_000_000
      to.forEach { (p, v) -> moves.add(Move(view, p, p.get(view), v, start, ms, ease ?: EASE)) }
      if (!waiting) {
        waiting = true
        Choreographer.getInstance().postFrameCallback(step)
      }
      return
    }
    // where it can't be seen it takes no time, and still replaces an animation of the same property that is under way
    val a = view.animate().setDuration(if (seen) ms else 0)
    if (ease != null) a.interpolator = ease
    to.forEach { (p, v) ->
      when (p) {
        View.ALPHA -> a.alpha(v)
        View.TRANSLATION_X -> a.translationX(v)
        View.TRANSLATION_Y -> a.translationY(v)
        View.SCALE_X -> a.scaleX(v)
        View.SCALE_Y -> a.scaleY(v)
        View.ROTATION -> a.rotation(v)
        View.ROTATION_X -> a.rotationX(v)
        View.ROTATION_Y -> a.rotationY(v)
        else -> p.set(view, v)
      }
    }
    a.start()
  }

  private fun step(now: Long) {
    waiting = false
    val it = moves.iterator()
    while (it.hasNext()) {
      val m = it.next()
      // gone from the screen: at its end at once
      val t = if (!m.view.isAttachedToWindow || !canBeSeen(m.view)) 1f else ((now - m.start).toFloat() / m.ms).coerceIn(0f, 1f)
      m.property.set(m.view, m.from + (m.to - m.from) * m.ease.getInterpolation(t))
      if (t >= 1f) it.remove()
    }
    if (moves.isNotEmpty()) {
      waiting = true
      Choreographer.getInstance().postFrameCallbackDelayed(step, STEP_MS)
    }
  }

  /**
   * Can the view be seen, where it is now or where the layout puts it (its own transform may be what brings it in)? Not
   * when it or a parent is hidden, it is scrolled or clipped away, or the app is not on the screen.
   */
  private fun canBeSeen(view: View): Boolean {
    if (!view.isShown || view.windowVisibility != View.VISIBLE) return false
    if (view.width == 0 || view.height == 0 || view.getGlobalVisibleRect(shownRect)) return true
    val parent = view.parent as? View ?: return true
    if (parent.width == 0 || parent.height == 0) return true
    if (!parent.getGlobalVisibleRect(shownRect, shownAt)) return false
    return shownRect.intersects(shownAt.x + view.left, shownAt.y + view.top, shownAt.x + view.right, shownAt.y + view.bottom)
  }

  companion object {
    /** ms: a transition this long is decoration */
    private const val SLOW_MS = 500L
    /** ms after a step: the next one comes with the frame after that, about 30 a second at 60 or 120 frames a second */
    private const val STEP_MS = 25L
    private val EASE = AccelerateDecelerateInterpolator()
  }
}
