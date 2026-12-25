package com.uuware.lupine

import android.annotation.TargetApi
import android.content.Context
import android.os.PerformanceHintManager
import android.os.Process

/**
 * Tells the system (Android 12) how long a picture may take on this screen and how long the app needed for it: it chooses
 * the clock of the processor for that. Without it some phones run games at half of the speed they are able to. A class of
 * its own: older systems never load it. To be made and used on the UI thread, where the pictures are made.
 */
@TargetApi(31)
internal class FrameHints(private val context: Context) {
  private var count = 0
  private val session = runCatching { context.getSystemService(PerformanceHintManager::class.java)?.createHintSession(intArrayOf(Process.myTid()), target()) }.getOrNull()

  // a part of the time is left for what the system does itself with the picture
  private fun target() = (0.8e9 / (context.display?.refreshRate ?: 60f).coerceIn(30f, 240f)).toLong()

  fun took(nanos: Long) {
    if (session == null || nanos <= 0) return
    // the rate of the screen may change
    if (++count % 120 == 0) session.updateTargetWorkDuration(target())
    session.reportActualWorkDuration(nanos)
  }
}
