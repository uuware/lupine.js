package {{id}}.wxapi

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import com.uuware.lupine.wechat.WechatModule

/** WeChat returns results here: the names of the package and the classes are prescribed. */
open class WXEntryActivity : Activity() {
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    handle(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    handle(intent)
  }

  private fun handle(intent: Intent?) {
    // the app was started again while WeChat was open: just bring it back
    if (!WechatModule.handleIntent(intent)) packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    finish()
  }
}

class WXPayEntryActivity : WXEntryActivity()
