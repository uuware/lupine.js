package com.uuware.lupine

import android.media.Image
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.MultiFormatReader
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.HybridBinarizer

/** ZXing only comes along in apps with a <Camera>; nothing else uses it. */
internal class Barcodes {
  private val formats = mapOf(
    BarcodeFormat.QR_CODE to "qr", BarcodeFormat.EAN_13 to "ean13", BarcodeFormat.EAN_8 to "ean8", BarcodeFormat.UPC_A to "upca", BarcodeFormat.UPC_E to "upce", BarcodeFormat.CODE_128 to "code128",
    BarcodeFormat.CODE_39 to "code39", BarcodeFormat.ITF to "itf", BarcodeFormat.PDF_417 to "pdf417", BarcodeFormat.AZTEC to "aztec", BarcodeFormat.DATA_MATRIX to "datamatrix"
  )
  private val reader = MultiFormatReader().apply { setHints(mapOf(DecodeHintType.POSSIBLE_FORMATS to formats.keys.toList())) }

  /** "format \n text", null if there is none. turned: degrees */
  fun read(image: Image, turned: Int) = image.planes[0].run { read(ByteArray(buffer.remaining()).also { buffer.get(it) }, rowStride, image.width, image.height, turned) }

  private fun read(from: ByteArray, stride: Int, w: Int, h: Int, turned: Int): String? {
    // bars have to be upright
    val lying = turned % 180 == 90
    val (cols, rows) = if (lying) h to w else w to h
    val grey = ByteArray(w * h)
    for (y in 0 until h) for (x in 0 until w) grey[when (turned) {
      90 -> x * cols + h - 1 - y
      180 -> (h - 1 - y) * cols + w - 1 - x
      270 -> (w - 1 - x) * cols + y
      else -> y * cols + x
    }] = from[y * stride + x]
    return try {
      val found = reader.decodeWithState(BinaryBitmap(HybridBinarizer(PlanarYUVLuminanceSource(grey, cols, rows, 0, 0, cols, rows, false))))
      "${formats[found.barcodeFormat]}\n${found.text}"
    } catch (e: ReaderException) {
      null
    } finally {
      reader.reset()
    }
  }
}
