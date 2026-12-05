package com.uuware.lupine.alipay

import android.os.Handler
import android.os.Looper
import com.alipay.sdk.app.PayTask
import com.uuware.lupine.Module
import com.uuware.lupine.ModuleHost
import com.uuware.lupine.text
import org.json.JSONObject

class AlipayModule(host: ModuleHost) : Module(host) {
  override val area get() = "alipay"

  // pay(order, scheme: iOS) -> JSON { resultStatus, result, memo }
  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    if (name != "pay") return false
    val main = Handler(Looper.getMainLooper())
    Thread {
      try {
        val result = JSONObject(PayTask(host.activity).payV2(args.text(0), true) as Map<*, *>).toString()
        main.post { answer(true, result) }
      } catch (e: Exception) {
        main.post { answer(false, e.message ?: "Alipay failed") }
      }
    }.start()
    return true
  }
}
