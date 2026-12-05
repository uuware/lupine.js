package com.uuware.lupine.pdf

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import com.uuware.lupine.Module
import com.uuware.lupine.ModuleHost
import com.uuware.lupine.number
import com.uuware.lupine.text
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.roundToInt

/** Pages of PDF files as pictures. Files only, no assets. */
class PdfModule(host: ModuleHost) : Module(host) {
  override val area get() = "pdf"
  private val thread = Executors.newSingleThreadExecutor()
  private val main = Handler(Looper.getMainLooper())

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    val work: (PdfRenderer) -> Any? = when (name) {
      "pages" -> { pdf -> (0 until pdf.pageCount).joinToString("\n") { i -> pdf.openPage(i).use { "${it.width},${it.height}" } } }
      "render" -> { pdf -> render(pdf, args.number(1).toInt(), max(1, args.number(2).toInt()), args.text(3)) }
      else -> return false
    }
    thread.execute {
      val result = runCatching { PdfRenderer(ParcelFileDescriptor.open(File(args.text(0)), ParcelFileDescriptor.MODE_READ_ONLY)).use(work) }
      main.post { answer(result.isSuccess, result.getOrElse { it.message ?: it.toString() }) }
    }
    return true
  }

  private fun render(pdf: PdfRenderer, index: Int, width: Int, path: String): Any? {
    pdf.openPage(index).use { page ->
      val height = max(1, (page.height.toFloat() * width / page.width).roundToInt())
      val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
      bitmap.eraseColor(Color.WHITE)
      page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
      File(path).outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
      bitmap.recycle()
    }
    return null
  }
}
