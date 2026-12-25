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

  /** `repeat` of a view (see Repeat in animation.ts); before: the value the property had, held: one set meanwhile (the
   * value is theirs again when it ends; translation, rotation and scale move from there) */
  class Repeat(val property: Property<View, Float>, val from: Float, val to: Float, val ms: Long, val alternate: Boolean, val ease: TimeInterpolator, val offset: Long, val rest: Long) {
    internal var view: View? = null
    internal var start = 0L
    internal var before = 0f
    internal var held: Float? = null
  }
  private val repeats = ArrayList<Repeat>()

  private val moves = ArrayList<Move>()
  private var waiting = false
  private var idle = false
  private val step = Choreographer.FrameCallback { step(it / 1_000_000) }
  private val shownRect = Rect()
  private val shownAt = Point()

  /** ease: null for that of Android's animation of the view (as before) */
  fun set(view: View, ms: Long, ease: TimeInterpolator?, vararg pairs: Pair<Property<View, Float>, Float>) {
    if (view is Box && pairs.any { (p, v) -> p === View.ALPHA && (v < 1f || view.alpha < 1f) }) view.fades = true
    // a property that repeats is the repeat's; the value is its own again when the repeat ends
    var to = pairs
    if (repeats.isNotEmpty()) {
      to = pairs.filter { (p, v) ->
        val r = repeats.firstOrNull { it.view === view && it.property === p }
        r?.held = v
        r == null
      }.toTypedArray()
      if (to.isEmpty()) return
    }
    moves.removeAll { m -> m.view === view && to.any { it.first === m.property } }
    if (ms <= 0 || !view.isAttachedToWindow) return to.forEach { (p, v) -> p.set(view, v) }
    val seen = canBeSeen(view)
    if (seen && ms >= SLOW_MS) {
      val start = System.nanoTime() / 1_000_000
      to.forEach { (p, v) -> moves.add(Move(view, p, p.get(view), v, start, ms, ease ?: EASE)) }
      wake()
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

  /** The repeats of view from now on (none: an empty list): what it had and doesn't have now is its own value again. */
  fun repeat(view: View, list: List<Repeat>) {
    if (view is Box && list.any { it.property === View.ALPHA }) view.fades = true
    val now = System.nanoTime() / 1_000_000
    val old = repeats.filter { it.view === view }
    repeats.removeAll { it.view === view }
    for (r in old) if (list.none { it.property === r.property }) r.property.set(view, r.held ?: r.before)
    for (r in list) {
      val was = old.firstOrNull { it.property === r.property }
      r.view = view
      r.start = now
      r.before = was?.before ?: r.property.get(view)
      r.held = was?.held
      moves.removeAll { m -> m.view === view && m.property === r.property }
      repeats.add(r)
    }
    if (list.isNotEmpty()) wake()
  }

  /** a step with the next frame, also if the steps were idle */
  private fun wake() {
    if (waiting && !idle) return
    if (waiting) Choreographer.getInstance().removeFrameCallback(step)
    waiting = true
    idle = false
    Choreographer.getInstance().postFrameCallback(step)
  }

  /** the view is gone */
  fun forget(view: View) {
    repeats.removeAll { it.view === view }
    moves.removeAll { it.view === view }
  }

  private fun step(now: Long) {
    waiting = false
    var shown = false
    for (r in repeats) {
      val view = r.view ?: continue
      // what can't be seen isn't changed: no frame for it
      if (!canBeSeen(view)) continue
      shown = true
      val round = r.rest + (if (r.alternate) 2 else 1) * r.ms
      val at = Math.floorMod(now - r.start + r.offset, round)
      var t = if (at < r.rest) 0f else (at - r.rest).toFloat() / r.ms
      if (t > 1f) t = 2f - t
      val v = r.from + (r.to - r.from) * r.ease.getInterpolation(t)
      // as on iOS and the web: on top of the transform of the style
      val base = r.held ?: r.before
      r.property.set(view, when (r.property) {
        View.ALPHA -> v
        View.SCALE_X, View.SCALE_Y -> base * v
        else -> base + v
      })
    }
    val it = moves.iterator()
    while (it.hasNext()) {
      val m = it.next()
      // gone from the screen: at its end at once
      val t = if (!m.view.isAttachedToWindow || !canBeSeen(m.view)) 1f else ((now - m.start).toFloat() / m.ms).coerceIn(0f, 1f)
      m.property.set(m.view, m.from + (m.to - m.from) * m.ease.getInterpolation(t))
      if (t >= 1f) it.remove()
    }
    if (moves.isNotEmpty() || repeats.isNotEmpty()) {
      waiting = true
      // repeats that can't be seen are looked at now and then: they go on when they come into sight
      idle = moves.isEmpty() && !shown
      Choreographer.getInstance().postFrameCallbackDelayed(step, if (idle) IDLE_MS else stepMs)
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
    /** ms after a step of decoration: decorationRate() of the app */
    @JvmStatic var stepMs = STEP_MS
    private const val IDLE_MS = 200L
    private val EASE = AccelerateDecelerateInterpolator()
  }
}
