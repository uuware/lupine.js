package com.uuware.lupine

import android.annotation.SuppressLint
import android.graphics.ImageFormat
import android.graphics.Matrix
import android.graphics.RectF
import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureFailure
import android.hardware.camera2.CaptureRequest
import android.media.ImageReader
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.util.Size
import android.view.Surface
import android.view.TextureView
import java.io.File
import kotlin.math.abs
import kotlin.math.max

// they stay: a camera that is still being opened has to be closed on its thread
private val cameraHandler by lazy { Handler(HandlerThread("lupine.camera").apply { start() }.looper) }
private val scanHandler by lazy { Handler(HandlerThread("lupine.barcodes").apply { start() }.looper) }

/** The view 'camera.view' of device.ts. */
class CameraModule(host: ModuleHost) : Module(host) {
  override val area = "camera"
  override val viewTypes = listOf("camera.view")
  private val views = HashSet<CameraPreview>()

  override fun createView(type: String, emit: (String, Any?) -> Unit): ModuleView = CameraPreview(host, emit) { views.remove(it) }.also { views.add(it) }
  override fun onPause() = views.forEach { it.setPaused(true) }
  override fun onResume() = views.forEach { it.setPaused(false) }
}

@SuppressLint("MissingPermission")
internal class CameraPreview(private val host: ModuleHost, private val emit: (String, Any?) -> Unit, private val gone: (CameraPreview) -> Unit) : ModuleView, TextureView.SurfaceTextureListener {
  private val context = host.activity
  private val manager = context.getSystemService(CameraManager::class.java)
  private val picture = TextureView(context)
  override val view = Box(context)
  private val main = Handler(Looper.getMainLooper())
  private val handler = cameraHandler

  // when it may be open
  @Volatile private var texture: SurfaceTexture? = null
  @Volatile private var allowed = false
  @Volatile private var paused = false
  @Volatile private var size = Size(4, 3)
  @Volatile private var sensor = 90

  // the rest is up to the thread
  private var front = false
  private var torch = false
  private var scan = false
  private var mirrored = false
  private var flash = false
  private var ready = false
  private var attempt = 0
  private var videoSize = size
  private var device: CameraDevice? = null
  private var session: CameraCaptureSession? = null
  private var request: CaptureRequest.Builder? = null
  private var photo: ImageReader? = null
  private var frames: ImageReader? = null
  private var recorder: MediaRecorder? = null
  private var movie: File? = null
  private val photos = ArrayDeque<String>()

  init {
    view.clip = true
    view.addView(picture)
    view.onSize = { w, h -> view.post { picture.layoutParams = Box.Frame(0, 0, w, h) } }
    picture.surfaceTextureListener = this
    host.permission("camera") {
      allowed = it
      if (it) reopen() else emit("error", "camera: denied")
    }
  }

  private fun send(event: String, payload: Any?) = main.post { emit(event, payload) }
  private fun answer(call: String, path: String) = send("answer", "$call\n1\n$path")
  private fun refuse(call: String, message: String?) = send("answer", "$call\n0\n$message")
  private fun guard(call: String? = null, work: () -> Unit) = handler.post {
    try {
      work()
    } catch (e: Exception) {
      if (call != null) refuse(call, e.message ?: e.toString()) else send("error", e.message ?: e.toString())
    }
  }

  // ---- open, close

  private fun reopen() = guard {
    close()
    if (texture != null && allowed && !paused) open()
  }

  private fun close() {
    attempt++
    recorder?.release()
    recorder = null
    device?.close()
    device = null
    session = null
    photo?.close()
    frames?.let { scanHandler.post(it::close) }
    photos.forEach { refuse(it, "the camera is closed") }
    photos.clear()
  }

  private fun open() {
    val ids = manager.cameraIdList.associateWith { manager.getCameraCharacteristics(it) }
    val facing = if (front) CameraCharacteristics.LENS_FACING_FRONT else CameraCharacteristics.LENS_FACING_BACK
    val (id, info) = ids.entries.firstOrNull { it.value[CameraCharacteristics.LENS_FACING] == facing } ?: ids.entries.firstOrNull() ?: throw Exception("no camera")
    val sizes = info[CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP]!!
    val photoSize = sizes.getOutputSizes(ImageFormat.JPEG).maxBy { it.width * it.height }
    // full HD is the limit of what every device can show and record besides
    val small = { list: Array<Size> -> list.filter { it.width <= 1920 && it.height <= 1080 } }
    val shape = { s: Size -> s.width.toFloat() / s.height }
    size = small(sizes.getOutputSizes(SurfaceTexture::class.java)).let { all -> all.filter { abs(shape(it) - shape(photoSize)) < 0.05f }.ifEmpty { all } }.maxBy { it.width * it.height }
    videoSize = small(sizes.getOutputSizes(MediaRecorder::class.java)).maxBy { it.width * it.height }
    sensor = info[CameraCharacteristics.SENSOR_ORIENTATION] ?: 90
    mirrored = info[CameraCharacteristics.LENS_FACING] == CameraCharacteristics.LENS_FACING_FRONT
    flash = info[CameraCharacteristics.FLASH_INFO_AVAILABLE] == true
    photo = ImageReader.newInstance(photoSize.width, photoSize.height, ImageFormat.JPEG, 2).apply { setOnImageAvailableListener(::save, handler) }
    frames = if (scan) scanner(small(sizes.getOutputSizes(ImageFormat.YUV_420_888)).filter { it.width <= 1280 }.maxBy { it.width * it.height }) else null
    main.post { turn() }
    val mine = attempt
    manager.openCamera(id, object : CameraDevice.StateCallback() {
      override fun onOpened(camera: CameraDevice) {
        if (mine != attempt) return camera.close()
        device = camera
        guard { show() }
      }
      override fun onDisconnected(camera: CameraDevice) = camera.close()
      override fun onError(camera: CameraDevice, error: Int) {
        camera.close()
        if (mine == attempt) send("error", "camera error $error")
      }
    }, handler)
  }

  /** (Re)starts the stream of pictures, also into the recorder if there is one. */
  @Suppress("DEPRECATION")
  private fun show(call: String? = null, started: () -> Unit = {}) {
    val camera = device ?: throw Exception("the camera isn't ready")
    val surface = Surface(texture?.apply { setDefaultBufferSize(size.width, size.height) } ?: return)
    val targets = listOfNotNull(surface, recorder?.surface ?: frames?.surface)
    val mine = attempt
    camera.createCaptureSession(if (recorder != null) targets else targets + photo!!.surface, object : CameraCaptureSession.StateCallback() {
      override fun onConfigured(s: CameraCaptureSession) {
        if (mine == attempt) guard(call) {
          session = s
          request = camera.createCaptureRequest(if (recorder != null) CameraDevice.TEMPLATE_RECORD else CameraDevice.TEMPLATE_PREVIEW).apply { targets.forEach { addTarget(it) } }
          stream()
          started()
          if (!ready) send("ready", null)
          ready = true
        }
      }
      override fun onConfigureFailed(s: CameraCaptureSession) {
        guard(call) { throw Exception("the camera can't be used like this") }
      }
    }, handler)
  }

  private fun stream() {
    val r = request ?: return
    light(r)
    session?.setRepeatingRequest(r.build(), null, handler)
  }
  private fun light(r: CaptureRequest.Builder) {
    r.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE)
    if (flash) r.set(CaptureRequest.FLASH_MODE, if (torch) CaptureRequest.FLASH_MODE_TORCH else CaptureRequest.FLASH_MODE_OFF)
  }

  // ---- what the app asks for

  override fun setProp(name: String, value: Any?) {
    when (name) {
      "facing" -> guard {
        val on = value == "front"
        if (on != front) {
          front = on
          close()
          if (texture != null && allowed && !paused) open()
        }
      }
      "torch" -> guard {
        torch = value == true
        stream()
      }
    }
  }

  override fun listen(event: String) {
    if (event == "barcode") guard { scan = true }
  }

  override fun command(name: String, value: Any?) {
    val call = value as String
    when (name) {
      "photo" -> guard(call) { takePhoto(call) }
      "startVideo" -> host.permission("microphone") { sound -> guard(call) { record(call, sound) } }
      "stopVideo" -> guard(call) { stop(call) }
    }
  }

  private fun takePhoto(call: String) {
    if (recorder != null) throw Exception("not while recording")
    val camera = device ?: throw Exception("the camera isn't ready")
    val current = session ?: throw Exception("the camera isn't ready")
    val r = camera.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE)
    r.addTarget(photo!!.surface)
    r.set(CaptureRequest.JPEG_ORIENTATION, turned())
    light(r)
    photos.add(call)
    current.capture(r.build(), object : CameraCaptureSession.CaptureCallback() {
      override fun onCaptureFailed(s: CameraCaptureSession, r: CaptureRequest, failure: CaptureFailure) {
        if (photos.remove(call)) refuse(call, "no photo")
      }
    }, handler)
  }

  private fun save(reader: ImageReader) {
    val data = reader.acquireNextImage().use { image -> image.planes[0].buffer.let { b -> ByteArray(b.remaining()).also { b.get(it) } } }
    val call = photos.removeFirstOrNull() ?: return
    guard(call) { answer(call, newFile("jpg").apply { writeBytes(data) }.path) }
  }

  private fun newFile(type: String) = File(context.cacheDir, "camera-${System.nanoTime()}.$type")

  @Suppress("DEPRECATION")
  private fun record(call: String, sound: Boolean) {
    if (recorder != null) throw Exception("already recording")
    val file = newFile("mp4")
    val r = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else MediaRecorder()
    if (sound) r.setAudioSource(MediaRecorder.AudioSource.CAMCORDER)
    r.setVideoSource(MediaRecorder.VideoSource.SURFACE)
    r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
    r.setOutputFile(file.path)
    r.setVideoEncoder(MediaRecorder.VideoEncoder.H264)
    r.setVideoSize(videoSize.width, videoSize.height)
    r.setVideoFrameRate(30)
    r.setVideoEncodingBitRate(videoSize.width * videoSize.height * 4)
    if (sound) {
      r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      r.setAudioSamplingRate(44100)
      r.setAudioEncodingBitRate(128000)
    }
    r.setOrientationHint(turned())
    r.prepare()
    recorder = r
    movie = file
    show(call) {
      r.start()
      answer(call, "")
    }
  }

  private fun stop(call: String) {
    val r = recorder ?: throw Exception("not recording")
    recorder = null
    session?.stopRepeating()
    val ok = try {
      r.stop()
      true
    } catch (e: RuntimeException) {
      false // nothing has been recorded yet
    }
    r.release()
    if (ok) answer(call, movie!!.path) else refuse(call, "nothing was recorded")
    guard { show() }
  }

  private fun scanner(size: Size): ImageReader {
    val codes = Barcodes()
    var last = 0L
    return ImageReader.newInstance(size.width, size.height, ImageFormat.YUV_420_888, 2).apply {
      setOnImageAvailableListener({ reader ->
        val image = reader.acquireLatestImage()
        val now = System.nanoTime()
        val text = if (image != null && now - last > 120_000_000) codes.read(image, turned()).also { last = now } else null
        image?.close()
        if (text != null) send("barcode", text)
      }, scanHandler)
    }
  }

  // ---- which way is up

  @Suppress("DEPRECATION")
  private fun rotation() = (view.display?.rotation ?: Surface.ROTATION_0) * 90
  /** degrees that a picture has to be turned by */
  private fun turned() = (sensor + (if (mirrored) rotation() else -rotation()) + 360) % 360

  /** The texture is upright in the natural position of the device, and stretched to the view: fill it instead. */
  private fun turn() {
    val w = picture.width.toFloat()
    val h = picture.height.toFloat()
    if (w == 0f || h == 0f) return
    val across = sensor % 180 == 90
    val cw = (if (across) size.height else size.width).toFloat()
    val ch = (if (across) size.width else size.height).toFloat()
    val matrix = Matrix()
    matrix.setRectToRect(RectF(0f, 0f, w, h), RectF((w - cw) / 2, (h - ch) / 2, (w + cw) / 2, (h + ch) / 2), Matrix.ScaleToFit.FILL)
    matrix.postRotate(-rotation().toFloat(), w / 2, h / 2)
    val lying = rotation() % 180 == 90
    val scale = if (lying) max(w / ch, h / cw) else max(w / cw, h / ch)
    matrix.postScale(scale, scale, w / 2, h / 2)
    picture.setTransform(matrix)
  }

  override fun onSurfaceTextureAvailable(t: SurfaceTexture, width: Int, height: Int) {
    texture = t
    reopen()
  }
  override fun onSurfaceTextureSizeChanged(t: SurfaceTexture, width: Int, height: Int) = turn()
  override fun onSurfaceTextureUpdated(t: SurfaceTexture) {}
  override fun onSurfaceTextureDestroyed(t: SurfaceTexture): Boolean {
    texture = null
    reopen()
    return true
  }

  fun setPaused(on: Boolean) {
    paused = on
    reopen()
  }

  override fun removed() {
    gone(this)
    allowed = false
    reopen()
  }
}
