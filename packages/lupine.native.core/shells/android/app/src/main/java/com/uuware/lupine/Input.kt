package com.uuware.lupine

import android.content.Context
import android.graphics.Rect
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.MotionEvent
import android.view.inputmethod.BaseInputConnection
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputConnectionWrapper
import android.widget.EditText

/** Keeps the caret where the user is, never writes the same text, waits while an input method is composing. */
class Input(context: Context, val multiline: Boolean = false) : EditText(context) {
  var onText: ((String) -> Unit)? = null
  var onSubmit: ((String) -> Unit)? = null
  val plain get() = InputType.TYPE_CLASS_TEXT or if (multiline) InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES else InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
  private var writing = false
  private var pending: String? = null

  init {
    isSingleLine = !multiline
    inputType = plain
    imeOptions = if (multiline) EditorInfo.IME_FLAG_NO_ENTER_ACTION else EditorInfo.IME_ACTION_DONE
    if (multiline) gravity = Gravity.TOP
    addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
      override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
      override fun afterTextChanged(s: Editable) {
        if (writing) return
        pending = null
        onText?.invoke(s.toString())
      }
    })
    if (!multiline) setOnEditorActionListener { _, _, _ ->
      onSubmit?.invoke(text.toString())
      onSubmit != null
    }
  }

  /** at the end, as elsewhere (a touch moves the caret afterwards) */
  override fun onFocusChanged(focused: Boolean, direction: Int, previous: Rect?) {
    super.onFocusChanged(focused, direction, previous)
    if (focused) setSelection(text.length)
  }

  /** a text that scrolls, in something that scrolls */
  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (multiline && event.actionMasked == MotionEvent.ACTION_DOWN && (canScrollVertically(1) || canScrollVertically(-1))) parent.requestDisallowInterceptTouchEvent(true)
    return super.onTouchEvent(event)
  }

  fun write(value: String) {
    if (BaseInputConnection.getComposingSpanStart(text) >= 0) {
      pending = value
      return
    }
    pending = null
    if (text.toString() == value) return
    val fromEnd = text.length - selectionEnd
    writing = true
    setText(value)
    writing = false
    if (isFocused) setSelection((value.length - fromEnd).coerceIn(0, text.length))
  }

  private fun composed() {
    val value = pending ?: return
    if (BaseInputConnection.getComposingSpanStart(text) < 0) write(value)
  }

  override fun onCreateInputConnection(info: EditorInfo): InputConnection? {
    val base = super.onCreateInputConnection(info) ?: return null
    return object : InputConnectionWrapper(base, true) {
      override fun finishComposingText(): Boolean {
        val result = super.finishComposingText()
        composed()
        return result
      }
    }
  }
}
