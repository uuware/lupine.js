package com.uuware.lupine

import android.app.Activity
import android.content.Intent
import android.view.View

/**
 * The native part of a plugin: native.call('area.name', ...) and views of its own types (with a dot in them).
 * Values are String, Double, Boolean, ByteArray or null. Everything runs on the UI thread.
 */
abstract class Module(val host: ModuleHost) {
  abstract val area: String
  open val viewTypes: List<String> get() = emptyList()
  /** the app has started */
  open fun start() {}
  /** false: there is no such function */
  open fun call(name: String, args: Array<Any?>, answer: (ok: Boolean, value: Any?) -> Unit): Boolean = false
  open fun callSync(name: String, args: Array<Any?>): Any? = throw IllegalArgumentException("no such function: $area.$name")
  open fun createView(type: String, emit: (event: String, payload: Any?) -> Unit): ModuleView = throw IllegalArgumentException(type)
  open fun onNewIntent(intent: Intent) {}
  open fun onResume() {}
  open fun onPause() {}
}

/** Children, frame, background and so on are up to the framework. */
interface ModuleView {
  val view: View
  fun setProp(name: String, value: Any?)
  fun listen(event: String) {}
  fun command(name: String, value: Any?) {}
  fun removed() {}
}

class ModuleHost(
  val activity: Activity,
  /** an event of the app: native.on(event, fn) */
  val emit: (event: String, payload: Any?) -> Unit,
  val startForResult: (intent: Intent, done: (result: Int, data: Intent?) -> Unit) -> Unit,
  /** 'microphone' and 'camera', or the names of Android permissions, separated by commas: one of them is enough */
  val permission: (kind: String, done: (Boolean) -> Unit) -> Unit,
  val images: Images
)

fun Array<Any?>.text(i: Int) = getOrNull(i) as? String ?: ""
fun Array<Any?>.number(i: Int, fallback: Double = 0.0) = getOrNull(i) as? Double ?: fallback
fun Array<Any?>.bool(i: Int) = getOrNull(i) == true

/** look and behavior that every view has, see isCommonProp in runtime.cpp */
internal val commonProps = setOf(
  "testID", "hidden", "transition", "repeat", "pointerEvents", "grabTouches", "feedback", "catchTouches", "backgroundColor", "backgroundImage", "boxShadow", "opacity", "scale", "rotate",
  "overflow", "borderColor", "borderWidth", "borderRadius", "borderTopLeftRadius", "borderTopRightRadius", "borderBottomRightRadius", "borderBottomLeftRadius"
)
