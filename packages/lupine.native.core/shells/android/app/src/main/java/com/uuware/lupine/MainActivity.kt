package com.uuware.lupine

import android.app.Activity
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.Window
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.inputmethod.InputMethodManager
import android.webkit.WebView
import android.widget.CompoundButton
import android.widget.EditText
import android.widget.SeekBar
import android.window.OnBackInvokedDispatcher

/** Dark icons (for a light ground) in the status bar, or dark buttons in the navigation bar (Android 8). */
@Suppress("DEPRECATION")
internal fun Window.darkIcons(on: Boolean, navigation: Boolean = false) {
  if (Build.VERSION.SDK_INT >= 30) {
    val bar = if (navigation) WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS else WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
    insetsController?.setSystemBarsAppearance(if (on) bar else 0, bar)
    return
  }
  val flag = if (navigation) View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR else View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
  decorView.systemUiVisibility = decorView.systemUiVisibility.let { if (on) it or flag else it and flag.inv() }
}

class MainActivity : Activity() {
  private lateinit var host: LupineHost

  @Suppress("DEPRECATION")
  override fun onCreate(state: Bundle?) {
    setTheme(R.style.App) // until now the splash screen
    super.onCreate(state)
    val root = Box(this)
    // the app draws behind the system bars and gets their sizes
    window.statusBarColor = Color.TRANSPARENT
    window.navigationBarColor = Color.TRANSPARENT
    if (Build.VERSION.SDK_INT >= 30) window.setDecorFitsSystemWindows(false)
    else window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
    // its buttons are always white there
    if (Build.VERSION.SDK_INT < 26) window.navigationBarColor = 0x66000000
    root.isFocusableInTouchMode = true // takes the focus from a field
    setContentView(root)
    // no veil behind its buttons (making the content above sets this to the theme's value)
    if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false

    host = LupineHost(this, root)
    // the splash screen stays until the app has been laid out
    root.viewTreeObserver.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
      override fun onPreDraw(): Boolean {
        if (host.ready) root.viewTreeObserver.removeOnPreDrawListener(this)
        return host.ready
      }
    })
    root.setOnApplyWindowInsetsListener { _, insets ->
      if (Build.VERSION.SDK_INT >= 30) {
        val i = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
        host.setInsets(i.top, i.right, i.bottom, i.left)
        WindowInsets.CONSUMED
      } else {
        host.setInsets(insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom, insets.systemWindowInsetLeft)
        insets.consumeSystemWindowInsets()
      }
    }
    host.onAppearance = { dark ->
      window.darkIcons(!dark)
      if (Build.VERSION.SDK_INT >= 26) window.darkIcons(!dark, navigation = true)
    }
    if (Build.VERSION.SDK_INT >= 33)
      onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { host.back() }

    val name = listOf("app.hbc", "app.qbc", "app.js").first { it in assets.list("")!! }
    host.expectWindow()
    host.run(assets.open(name).use { it.readBytes() }, name)
    intent?.dataString?.let { host.app("url", it) }
    host.modules.forEach { it.start() }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    host.modules.forEach { it.onNewIntent(intent) }
    intent.dataString?.let { host.app("url", it) }
  }

  override fun onResume() {
    super.onResume()
    host.modules.forEach { it.onResume() }
    host.app("appState", "active")
  }

  override fun onPause() {
    super.onPause()
    host.modules.forEach { it.onPause() }
  }

  override fun onStop() {
    super.onStop()
    host.app("appState", "background")
  }

  override fun onConfigurationChanged(config: Configuration) {
    super.onConfigurationChanged(config)
    host.updateWindow()
  }

  private var downX = 0f
  private var downY = 0f

  // a tap beside the field closes the keyboard
  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) {
      downX = event.rawX
      downY = event.rawY
    }
    val field = currentFocus as? EditText
    val slop = ViewConfiguration.get(this).scaledTouchSlop
    val tap = field != null && event.actionMasked == MotionEvent.ACTION_UP && Math.abs(event.rawX - downX) < slop && Math.abs(event.rawY - downY) < slop &&
      !reacts(event.rawX, event.rawY)
    return super.dispatchTouchEvent(event).also {
      if (!tap || currentFocus !== field) return@also
      field!!.clearFocus()
      (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(field.windowToken, 0)
    }
  }

  // what the tap is for, null if it is for nothing
  private fun target(view: View, x: Float, y: Float): View? {
    if (view.visibility != View.VISIBLE) return null
    val at = IntArray(2).also { view.getLocationOnScreen(it) }
    if (x < at[0] || y < at[1] || x >= at[0] + view.width || y >= at[1] + view.height) return null
    if (view is ViewGroup) for (i in view.childCount - 1 downTo 0) target(view.getChildAt(i), x, y)?.let { return it }
    return if (view.isClickable) view else null
  }

  // not for example a button that sends the text; a view that only catches touches doesn't count
  private fun reacts(x: Float, y: Float): Boolean {
    val view = target(window.decorView, x, y) ?: return false
    return view.hasOnClickListeners() || view is EditText || view is CompoundButton || view is SeekBar || view is WebView
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    host.key(event)
    return super.dispatchKeyEvent(event)
  }

  @Deprecated("")
  override fun onActivityResult(request: Int, result: Int, data: Intent?) {
    host.services.onActivityResult(request, result, data)
  }

  override fun onRequestPermissionsResult(request: Int, names: Array<String>, results: IntArray) {
    host.services.onPermission(request)
  }

  @Deprecated("for Android 12 and older")
  override fun onBackPressed() = host.back()
}
