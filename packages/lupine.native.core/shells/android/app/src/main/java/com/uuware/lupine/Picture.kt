package com.uuware.lupine

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.os.Build
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.concurrent.thread
import kotlin.math.max
import kotlin.math.roundToInt

/** picture.decode, picture.encode (src/picture.ts) */
class Picture(host: ModuleHost) : Module(host) {
  override val area = "picture"

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    fun number(i: Int) = (args[i] as Number).toDouble()
    val work: () -> ByteArray = when (name) {
      "decode" -> { -> decode(args[0] as ByteArray, number(1).toInt()) }
      "encode" -> { -> encode(args[0] as ByteArray, number(1).toInt(), number(2).toInt(), args[3] as String, number(4)) }
      else -> return false
    }
    thread {
      var error = ""
      val out = try {
        work()
      } catch (e: Throwable) { // also when there is no memory
        error = e.message ?: e.toString()
        null
      }
      host.activity.runOnUiThread { if (out != null) answer(true, out) else answer(false, error) }
    }
    return true
  }

  private fun decode(data: ByteArray, limit: Int): ByteArray {
    val bitmap = (if (Build.VERSION.SDK_INT >= 28) modern(data, limit) else old(data, limit)) ?: throw Exception("not an image")
    val (w, h) = listOf(bitmap.width, bitmap.height)
    val out = ByteArray(8 + w * h * 4)
    ByteBuffer.wrap(out).order(ByteOrder.LITTLE_ENDIAN).putInt(w).putInt(h)
    val row = IntArray(w)
    var at = 8
    val done = LupineHost.nativePixels(bitmap, out, at)
    if (!done) for (y in 0 until h) {
      bitmap.getPixels(row, 0, w, 0, y, w, 1) // not premultiplied
      for (c in row) {
        out[at] = (c shr 16).toByte()
        out[at + 1] = (c shr 8).toByte()
        out[at + 2] = c.toByte()
        out[at + 3] = (c ushr 24).toByte()
        at += 4
      }
    }
    bitmap.recycle()
    return out
  }

  private fun modern(data: ByteArray, limit: Int): Bitmap =
    ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(data))) { decoder, info, _ ->
      decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      decoder.setTargetColorSpace(android.graphics.ColorSpace.get(android.graphics.ColorSpace.Named.SRGB))
      val k = limit.toDouble() / max(info.size.width, info.size.height)
      if (limit > 0 && k < 1) decoder.setTargetSize(max(1, (info.size.width * k).roundToInt()), max(1, (info.size.height * k).roundToInt()))
    }

  private fun old(data: ByteArray, limit: Int): Bitmap? {
    val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(data, 0, data.size, o)
    val largest = max(o.outWidth, o.outHeight)
    if (largest <= 0) return null
    val read = BitmapFactory.Options()
    read.inSampleSize = 1
    while (limit > 0 && largest / (read.inSampleSize * 2) >= limit) read.inSampleSize *= 2
    val raw = BitmapFactory.decodeByteArray(data, 0, data.size, read) ?: return null
    val m = Matrix()
    when (ExifInterface(ByteArrayInputStream(data)).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)) {
      2 -> m.setScale(-1f, 1f)
      3 -> m.setRotate(180f)
      4 -> m.setScale(1f, -1f)
      5 -> { m.setRotate(90f); m.postScale(-1f, 1f) }
      6 -> m.setRotate(90f)
      7 -> { m.setRotate(-90f); m.postScale(-1f, 1f) }
      8 -> m.setRotate(-90f)
    }
    val k = limit.toFloat() / max(raw.width, raw.height)
    if (limit > 0 && k < 1) m.postScale(k, k)
    if (m.isIdentity) return raw
    return Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, m, true).also { if (it !== raw) raw.recycle() }
  }

  @Suppress("DEPRECATION")
  private fun encode(pixels: ByteArray, w: Int, h: Int, type: String, quality: Double): ByteArray {
    if (w < 1 || h < 1 || pixels.size < w.toLong() * h * 4) throw Exception("the pixels don't fit the size")
    val format = when (type) {
      "image/jpeg" -> Bitmap.CompressFormat.JPEG
      "image/png" -> Bitmap.CompressFormat.PNG
      "image/webp" -> if (Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP
      else -> throw Exception("can't write $type")
    }
    val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val row = IntArray(w)
    var at = 0
    for (y in 0 until h) {
      for (x in 0 until w) {
        row[x] = ((pixels[at + 3].toInt() and 255) shl 24) or ((pixels[at].toInt() and 255) shl 16) or ((pixels[at + 1].toInt() and 255) shl 8) or (pixels[at + 2].toInt() and 255)
        at += 4
      }
      bitmap.setPixels(row, 0, w, 0, y, w, 1)
    }
    val out = ByteArrayOutputStream()
    val ok = bitmap.compress(format, (quality * 100).roundToInt().coerceIn(0, 100), out)
    bitmap.recycle()
    return if (ok) out.toByteArray() else throw Exception("can't write $type")
  }
}
