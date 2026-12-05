package com.uuware.lupine

import android.content.Context
import android.graphics.SurfaceTexture
import android.os.Handler
import android.os.Looper
import android.view.Surface
import android.view.TextureView

/** gl.view: OpenGL ES 3 in a TextureView, see android_gl.cpp. */
internal class GLModule(host: ModuleHost) : Module(host) {
  override val area = "gl"
  override val viewTypes = listOf("gl.view")
  override fun createView(type: String, emit: (event: String, payload: Any?) -> Unit): ModuleView = GLView(host.activity, emit)
}

internal class GLView(private val context: Context, private val emit: (event: String, payload: Any?) -> Unit) : ModuleView, TextureView.SurfaceTextureListener {
  override val view = TextureView(context)
  private var handle = 0L
  private var antialias = true
  private var alpha = false
  private var gone = false
  private var texture: SurfaceTexture? = null
  private var surface: Surface? = null

  init {
    view.surfaceTextureListener = this
  }

  override fun setProp(name: String, value: Any?) {
    if (name == "antialias") antialias = value != false
    else if (name == "alpha") alpha = value == true
  }

  override fun listen(event: String) {
    // with all properties, and in a turn of its own
    if (event == "context") Handler(Looper.getMainLooper()).post(::open)
  }

  private fun open() {
    if (gone) return
    view.isOpaque = !alpha
    handle = nativeOpen(antialias, alpha)
    if (handle == 0L) return emit("error", "OpenGL ES 3 is not available")
    surface?.let { nativeShow(handle, it) }
    emit("context", "${nativeId(handle)},${context.resources.displayMetrics.density}")
  }

  override fun onSurfaceTextureAvailable(available: SurfaceTexture, width: Int, height: Int) {
    // back from the background: the old one still has the picture
    texture?.let { return view.setSurfaceTexture(it) }
    texture = available
    surface = Surface(available).also { if (handle != 0L) nativeShow(handle, it) }
  }

  override fun onSurfaceTextureDestroyed(destroyed: SurfaceTexture) = false
  override fun onSurfaceTextureSizeChanged(changed: SurfaceTexture, width: Int, height: Int) {}
  override fun onSurfaceTextureUpdated(updated: SurfaceTexture) {}

  override fun removed() {
    gone = true
    if (handle != 0L) nativeClose(handle)
    surface?.release()
    texture?.release()
  }

  private external fun nativeOpen(antialias: Boolean, alpha: Boolean): Long
  private external fun nativeId(handle: Long): Int
  private external fun nativeShow(handle: Long, surface: Surface)
  private external fun nativeClose(handle: Long)
}
