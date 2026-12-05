package com.uuware.lupine

import android.view.KeyEvent

private val names = mapOf(
  KeyEvent.KEYCODE_DPAD_UP to "ArrowUp", KeyEvent.KEYCODE_DPAD_DOWN to "ArrowDown", KeyEvent.KEYCODE_DPAD_LEFT to "ArrowLeft", KeyEvent.KEYCODE_DPAD_RIGHT to "ArrowRight",
  KeyEvent.KEYCODE_MOVE_HOME to "Home", KeyEvent.KEYCODE_MOVE_END to "End", KeyEvent.KEYCODE_PAGE_UP to "PageUp", KeyEvent.KEYCODE_PAGE_DOWN to "PageDown", KeyEvent.KEYCODE_FORWARD_DEL to "Delete",
  KeyEvent.KEYCODE_ENTER to "Enter", KeyEvent.KEYCODE_NUMPAD_ENTER to "Enter", KeyEvent.KEYCODE_TAB to "Tab", KeyEvent.KEYCODE_ESCAPE to "Escape", KeyEvent.KEYCODE_DEL to "Backspace"
)

/** "key,modifiers" of a keyboard, as KeyboardEvent.key; null: not a key for an app */
fun keyText(event: KeyEvent): String? {
  val name = when (val code = event.keyCode) {
    in KeyEvent.KEYCODE_F1..KeyEvent.KEYCODE_F12 -> "F${code - KeyEvent.KEYCODE_F1 + 1}"
    else -> names[code] ?: event.getUnicodeChar(event.metaState and (KeyEvent.META_SHIFT_MASK or KeyEvent.META_CAPS_LOCK_ON)).let { if (it >= 32) String(Character.toChars(it)) else return null }
  }
  return "$name," + (if (event.isCtrlPressed) "c" else "") + (if (event.isMetaPressed) "m" else "") + (if (event.isAltPressed) "a" else "") + (if (event.isShiftPressed) "s" else "")
}
