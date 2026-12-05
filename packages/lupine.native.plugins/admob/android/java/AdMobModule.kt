package com.uuware.lupine.admob

import com.google.android.gms.ads.AdError
import com.google.android.gms.ads.AdListener
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.AdView
import com.google.android.gms.ads.FullScreenContentCallback
import com.google.android.gms.ads.LoadAdError
import com.google.android.gms.ads.MobileAds
import com.google.android.gms.ads.interstitial.InterstitialAd
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback
import com.google.android.gms.ads.rewarded.RewardedAd
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback
import com.google.android.ump.ConsentInformation
import com.google.android.ump.ConsentRequestParameters
import com.google.android.ump.UserMessagingPlatform
import com.uuware.lupine.Module
import com.uuware.lupine.ModuleHost
import com.uuware.lupine.ModuleView
import com.uuware.lupine.text

class AdMobModule(host: ModuleHost) : Module(host) {
  override val area get() = "admob"
  override val viewTypes get() = listOf("admob.banner")

  private val interstitials = HashMap<String, InterstitialAd>()
  private val rewarded = HashMap<String, RewardedAd>()

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    when (name) {
      "initialize" -> MobileAds.initialize(host.activity) { host.activity.runOnUiThread { answer(true, null) } }
      "consent" -> consent(answer)
      // (kind: interstitial | rewarded, unit)
      "load" -> load(args.text(0), args.text(1)) { error -> answer(error == null, error) }
      "show" -> {
        val (kind, unit) = args.text(0) to args.text(1)
        if (kind == "rewarded" && unit !in rewarded || kind != "rewarded" && unit !in interstitials) load(kind, unit) { error -> if (error != null) answer(false, error) else show(kind, unit, answer) }
        else show(kind, unit, answer)
      }
      else -> return false
    }
    return true
  }

  private fun load(kind: String, unit: String, done: (String?) -> Unit) {
    val request = AdRequest.Builder().build()
    if (kind == "rewarded") RewardedAd.load(host.activity, unit, request, object : RewardedAdLoadCallback() {
      override fun onAdLoaded(ad: RewardedAd) {
        rewarded[unit] = ad
        done(null)
      }
      override fun onAdFailedToLoad(error: LoadAdError) = done(error.message)
    })
    else InterstitialAd.load(host.activity, unit, request, object : InterstitialAdLoadCallback() {
      override fun onAdLoaded(ad: InterstitialAd) {
        interstitials[unit] = ad
        done(null)
      }
      override fun onAdFailedToLoad(error: LoadAdError) = done(error.message)
    })
  }

  // answers when it is closed: "type,amount" of the reward, or ""
  private fun show(kind: String, unit: String, answer: (Boolean, Any?) -> Unit) {
    var reward = ""
    val callback = object : FullScreenContentCallback() {
      override fun onAdDismissedFullScreenContent() = answer(true, reward)
      override fun onAdFailedToShowFullScreenContent(error: AdError) = answer(false, error.message)
    }
    if (kind == "rewarded") rewarded.remove(unit)!!.let {
      it.fullScreenContentCallback = callback
      it.show(host.activity) { r -> reward = "${r.type},${r.amount}" }
    } else interstitials.remove(unit)!!.let {
      it.fullScreenContentCallback = callback
      it.show(host.activity)
    }
  }

  private fun consent(answer: (Boolean, Any?) -> Unit) {
    val info = UserMessagingPlatform.getConsentInformation(host.activity)
    info.requestConsentInfoUpdate(host.activity, ConsentRequestParameters.Builder().build(), {
      UserMessagingPlatform.loadAndShowConsentFormIfRequired(host.activity) {
        answer(true, when (info.consentStatus) {
          ConsentInformation.ConsentStatus.OBTAINED -> "obtained"
          ConsentInformation.ConsentStatus.NOT_REQUIRED -> "notRequired"
          ConsentInformation.ConsentStatus.REQUIRED -> "required"
          else -> "unknown"
        })
      }
    }, { answer(false, it.message) })
  }

  override fun createView(type: String, emit: (String, Any?) -> Unit): ModuleView = object : ModuleView {
    override val view = AdView(host.activity)
    private var unit = ""
    private var width = 0

    init {
      view.adListener = object : AdListener() {
        override fun onAdLoaded() = emit("load", view.adSize?.let { "${it.width},${it.height}" } ?: "0,0")
        override fun onAdFailedToLoad(error: LoadAdError) = emit("error", error.message)
      }
      view.addOnLayoutChangeListener { v, l, _, r, _, _, _, _, _ ->
        val now = ((r - l) / v.resources.displayMetrics.density).toInt()
        if (now > 0 && width == 0) v.post {
          width = now
          start()
        }
      }
    }

    private fun start() {
      if (unit.isEmpty() || width == 0) return
      view.setAdSize(AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(host.activity, width))
      view.adUnitId = unit
      view.loadAd(AdRequest.Builder().build())
    }

    override fun setProp(name: String, value: Any?) {
      if (name != "unitId" || unit.isNotEmpty()) return
      unit = value as? String ?: ""
      start()
    }
    override fun removed() = view.destroy()
  }
}
