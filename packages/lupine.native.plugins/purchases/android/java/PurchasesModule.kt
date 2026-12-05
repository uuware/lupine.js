package com.uuware.lupine.purchases

import com.revenuecat.purchases.CustomerInfo
import com.revenuecat.purchases.LogLevel
import com.revenuecat.purchases.Offering
import com.revenuecat.purchases.Offerings
import com.revenuecat.purchases.ProductType
import com.revenuecat.purchases.PurchaseParams
import com.revenuecat.purchases.Purchases
import com.revenuecat.purchases.PurchasesConfiguration
import com.revenuecat.purchases.PurchasesError
import com.revenuecat.purchases.getCustomerInfoWith
import com.revenuecat.purchases.getOfferingsWith
import com.revenuecat.purchases.getProductsWith
import com.revenuecat.purchases.logInWith
import com.revenuecat.purchases.logOutWith
import com.revenuecat.purchases.models.StoreProduct
import com.revenuecat.purchases.purchaseWith
import com.revenuecat.purchases.restorePurchasesWith
import com.uuware.lupine.Module
import com.uuware.lupine.ModuleHost
import com.uuware.lupine.bool
import com.uuware.lupine.text
import org.json.JSONArray
import org.json.JSONObject

/** Answers are JSON, see src/index.ts. */
class PurchasesModule(host: ModuleHost) : Module(host) {
  override val area get() = "purchases"

  private var offerings: Offerings? = null

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    val failed = { e: PurchasesError -> answer(false, e.message) }
    if (name != "configure" && !Purchases.isConfigured) return answer(false, "Purchases.configure comes first").let { true }
    when (name) {
      // (key, user, debug)
      "configure" -> {
        Purchases.logLevel = if (args.bool(2)) LogLevel.DEBUG else LogLevel.WARN
        Purchases.configure(PurchasesConfiguration.Builder(host.activity, args.text(0)).appUserID(args.text(1).ifEmpty { null }).build())
        answer(true, null)
      }
      "logIn" -> Purchases.sharedInstance.logInWith(args.text(0), failed) { info, _ -> answer(true, json(info)) }
      "logOut" -> Purchases.sharedInstance.logOutWith(failed) { answer(true, json(it)) }
      // (ids separated by commas, subscriptions?)
      "products" -> Purchases.sharedInstance.getProductsWith(args.text(0).split(','), if (args.bool(1)) ProductType.SUBS else ProductType.INAPP, failed) { list ->
        answer(true, JSONArray(list.map { json(it) }).toString())
      }
      // (id, subscription?)
      "purchase" -> Purchases.sharedInstance.getProductsWith(listOf(args.text(0)), if (args.bool(1)) ProductType.SUBS else ProductType.INAPP, failed) { list ->
        val product = list.firstOrNull() ?: return@getProductsWith answer(false, "no such product: ${args.text(0)}")
        buy(PurchaseParams.Builder(host.activity, product), answer)
      }
      "offerings" -> Purchases.sharedInstance.getOfferingsWith(failed) {
        offerings = it
        answer(true, JSONObject().put("current", it.current?.identifier ?: "").put("all", JSONArray(it.all.values.map { o -> json(o) })).toString())
      }
      // (offering, package)
      "purchasePackage" -> {
        val p = offerings?.all?.get(args.text(0))?.availablePackages?.firstOrNull { it.identifier == args.text(1) }
        if (p == null) answer(false, "no such package") else buy(PurchaseParams.Builder(host.activity, p), answer)
      }
      "customerInfo" -> Purchases.sharedInstance.getCustomerInfoWith(failed) { answer(true, json(it)) }
      "restore" -> Purchases.sharedInstance.restorePurchasesWith(failed) { answer(true, json(it)) }
      else -> return false
    }
    return true
  }

  private fun buy(params: PurchaseParams.Builder, answer: (Boolean, Any?) -> Unit) = Purchases.sharedInstance.purchaseWith(
    params.build(),
    { error, cancelled -> answer(false, if (cancelled) "cancelled" else error.message) },
    { transaction, info -> answer(true, JSONObject().put("productId", transaction?.productIds?.firstOrNull() ?: "").put("transactionId", transaction?.orderId ?: "").put("customer", JSONObject(json(info))).toString()) }
  )

  private fun json(p: StoreProduct) = JSONObject().put("id", p.id).put("title", p.title).put("description", p.description)
    .put("price", p.price.amountMicros / 1e6).put("priceText", p.price.formatted).put("currency", p.price.currencyCode)

  private fun json(o: Offering) = JSONObject().put("id", o.identifier).put("packages", JSONArray(o.availablePackages.map {
    JSONObject().put("id", it.identifier).put("type", it.packageType.name).put("product", json(it.product))
  }))

  private fun json(i: CustomerInfo): String = JSONObject().put("user", i.originalAppUserId).put("subscriptions", JSONArray(i.activeSubscriptions))
    .put("entitlements", JSONArray(i.entitlements.active.keys))
    .put("transactions", JSONArray(i.nonSubscriptionTransactions.map { JSONObject().put("productId", it.productIdentifier).put("transactionId", it.transactionIdentifier) }))
    .toString()
}
