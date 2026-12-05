package com.uuware.lupine.wechat

import android.content.Intent
import com.tencent.mm.opensdk.modelbase.BaseReq
import com.tencent.mm.opensdk.modelbase.BaseResp
import com.tencent.mm.opensdk.modelbiz.WXOpenCustomerServiceChat
import com.tencent.mm.opensdk.modelmsg.SendAuth
import com.tencent.mm.opensdk.modelmsg.SendMessageToWX
import com.tencent.mm.opensdk.modelmsg.WXMediaMessage
import com.tencent.mm.opensdk.modelmsg.WXWebpageObject
import com.tencent.mm.opensdk.modelpay.PayReq
import com.tencent.mm.opensdk.modelpay.PayResp
import com.tencent.mm.opensdk.openapi.IWXAPI
import com.tencent.mm.opensdk.openapi.IWXAPIEventHandler
import com.tencent.mm.opensdk.openapi.WXAPIFactory
import com.uuware.lupine.Module
import com.uuware.lupine.ModuleHost
import com.uuware.lupine.text
import org.json.JSONObject

/** Answers are JSON: { errCode, errStr, code?, state? }. */
class WechatModule(host: ModuleHost) : Module(host) {
  override val area get() = "wechat"

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    when (name) {
      // (appId, universalLink: iOS)
      "register" -> {
        // true: only answers that are signed by WeChat
        val a = WXAPIFactory.createWXAPI(host.activity.applicationContext, args.text(0), true)
        api = a
        answer(true, a.registerApp(args.text(0)))
      }
      "isInstalled" -> answer(true, api?.isWXAppInstalled ?: false)
      "login" -> send("auth", answer) {
        SendAuth.Req().apply {
          scope = args.text(0)
          state = args.text(1)
        }
      }
      "pay" -> send("pay", answer) {
        val p = JSONObject(args.text(0))
        PayReq().apply {
          appId = p.optString("appid")
          partnerId = p.optString("partnerid")
          prepayId = p.optString("prepayid")
          nonceStr = p.optString("noncestr")
          timeStamp = p.optString("timestamp")
          packageValue = p.optString("package", "Sign=WXPay")
          sign = p.optString("sign")
        }
      }
      // (url, title, description, thumb: bytes up to 32 KB or null, scene: 0 chat, 1 moments)
      "shareWebpage" -> send("share", answer) {
        val page = WXWebpageObject().apply { webpageUrl = args.text(0) }
        SendMessageToWX.Req().apply {
          transaction = "webpage" + System.currentTimeMillis()
          message = WXMediaMessage(page).apply {
            title = args.text(1).take(512)
            description = args.text(2).take(1024)
            (args.getOrNull(3) as? ByteArray)?.takeIf { it.size <= 32 * 1024 }?.let { thumbData = it }
          }
          scene = if (args.getOrNull(4) == 1.0) SendMessageToWX.Req.WXSceneTimeline else SendMessageToWX.Req.WXSceneSession
        }
      }
      "openCustomerService" -> answer(true, api?.sendReq(WXOpenCustomerServiceChat.Req().apply {
        corpId = args.text(0)
        url = args.text(1)
      }) ?: false)
      else -> return false
    }
    return true
  }

  private fun send(kind: String, answer: (Boolean, Any?) -> Unit, request: () -> BaseReq) {
    val a = api ?: return answer(false, "WeChat is not registered")
    // an older request of this kind will not be answered any more
    waiting.put(kind, answer)?.invoke(true, json(BaseResp.ErrCode.ERR_USER_CANCEL, "superseded"))
    if (!a.sendReq(request())) {
      waiting.remove(kind)
      answer(false, "WeChat did not accept the request")
    }
  }

  companion object {
    private var api: IWXAPI? = null
    private val waiting = HashMap<String, (Boolean, Any?) -> Unit>()
    private fun json(code: Int, text: String?) = JSONObject().put("errCode", code).put("errStr", text ?: "").toString()

    private val handler = object : IWXAPIEventHandler {
      override fun onReq(request: BaseReq?) {}
      override fun onResp(r: BaseResp?) {
        when (r) {
          null -> {}
          is SendAuth.Resp -> waiting.remove("auth")?.invoke(true, JSONObject().put("errCode", r.errCode).put("errStr", r.errStr ?: "").put("code", r.code ?: "").put("state", r.state ?: "").toString())
          is PayResp -> waiting.remove("pay")?.invoke(true, json(r.errCode, r.errStr))
          else -> waiting.remove("share")?.invoke(true, json(r.errCode, r.errStr))
        }
      }
    }

    /** from WXEntryActivity; false: nobody waits (the app was started again) */
    fun handleIntent(intent: Intent?): Boolean = try {
      api?.handleIntent(intent, handler) ?: false
    } catch (e: Exception) {
      false
    }
  }
}
