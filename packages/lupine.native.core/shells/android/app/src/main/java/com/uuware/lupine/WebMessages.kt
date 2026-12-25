package com.uuware.lupine

import android.annotation.SuppressLint
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/**
 * window.lupine.postMessage of the pages of a WebView, with the place it comes from. In a file of its own: only apps with
 * a <WebView> have androidx.webkit (lupine-native adds it).
 */
internal object WebMessages {
  /** false: the WebView of this device is too old for it */
  @SuppressLint("RequiresFeature")
  fun listen(view: WebView, got: (String) -> Unit): Boolean {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return false
    WebViewCompat.addWebMessageListener(view, "lupine", setOf("*")) { _, message, origin, main, _ ->
      message.data?.let { got("\u0001${if (main) 1 else 0}$origin\n$it") }
    }
    return true
  }
}
