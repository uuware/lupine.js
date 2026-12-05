package com.uuware.lupine

import android.annotation.SuppressLint
import android.os.Handler
import android.os.Looper
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONTokener
import java.io.File

/** webStorage.read: the localStorage of an address of the WebView (src/web-storage.ts). */
class WebStorage(host: ModuleHost) : Module(host) {
  override val area = "webStorage"

  @SuppressLint("SetJavaScriptEnabled")
  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    if (name != "read") return false
    // a WebView that has been used left this folder
    if (!File(host.activity.dataDir, "app_webview").exists()) {
      answer(true, "{}")
      return true
    }
    val view = WebView(host.activity)
    view.settings.javaScriptEnabled = true
    view.settings.domStorageEnabled = true
    var over = false
    val end = { ok: Boolean, value: String ->
      if (!over) {
        over = true
        view.destroy()
        answer(ok, value)
      }
    }
    view.webViewClient = object : WebViewClient() {
      // nothing is asked for
      override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = WebResourceResponse("text/html", "utf-8", "".byteInputStream())
      override fun onPageFinished(view: WebView, url: String) {
        // the answer is JSON, here of a text
        view.evaluateJavascript("JSON.stringify(Object.assign({}, localStorage))") { end(true, JSONTokener(it).nextValue() as? String ?: "{}") }
      }
    }
    view.loadDataWithBaseURL(args.text(0) + "/", "<html></html>", "text/html", "utf-8", null)
    Handler(Looper.getMainLooper()).postDelayed({ end(false, "the WebView doesn't answer") }, 8000)
    return true
  }
}
