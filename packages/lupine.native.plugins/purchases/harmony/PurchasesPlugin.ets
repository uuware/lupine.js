import { common, Want } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';
import { BusinessError } from '@kit.BasicServicesKit';
import { iap } from '@kit.IAPKit';
import { LupinePlugin } from '../Plugin';

// HarmonyOS has no RevenueCat: the same calls with IAP Kit of AppGallery (products in AppGallery Connect). What
// RevenueCat adds on its server is not there: entitlements are the ids of the products that the user owns now, and
// offerings are not available (products() and purchase() instead). Purchases are finished at once, as RevenueCat does.

class Product {
  id: string = '';
  title: string = '';
  description: string = '';
  price: number = 0;
  priceText: string = '';
  currency: string = '';
}
class Transaction {
  productId: string = '';
  transactionId: string = '';
}
class Customer {
  user: string = '';
  subscriptions: string[] = [];
  entitlements: string[] = [];
  transactions: Transaction[] = [];
}
class Purchase {
  productId: string = '';
  transactionId: string = '';
  customer: Customer = new Customer();
}
// what purchaseData has (JSON), and the payload of its JWS
class PurchaseData {
  jwsPurchaseOrder?: string;
  jwsSubscriptionStatus?: string;
}
class Order {
  purchaseOrderId?: string;
  purchaseToken?: string;
  productId?: string;
}
class SubscriptionState {
  lastPurchaseOrder?: Order;
}
class SubscriptionStatus {
  lastSubscriptionStatus?: SubscriptionState;
}

const CANCELLED = 1001860000;

function payload(jws: string): string {
  const part = (jws.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = part + '==='.slice((part.length + 3) % 4);
  return new util.TextDecoder('utf-8').decodeToString(new util.Base64Helper().decodeSync(padded));
}

function orderOf(purchaseData: string): Order {
  const d = JSON.parse(purchaseData) as PurchaseData;
  if (d.jwsPurchaseOrder) return JSON.parse(payload(d.jwsPurchaseOrder)) as Order;
  if (d.jwsSubscriptionStatus) {
    const s = JSON.parse(payload(d.jwsSubscriptionStatus)) as SubscriptionStatus;
    return s.lastSubscriptionStatus?.lastPurchaseOrder ?? new Order();
  }
  return new Order();
}

export class PurchasesPlugin implements LupinePlugin {
  prefix: string = 'purchases.';
  private context: common.UIAbilityContext;
  private user: string = '';

  constructor(context: common.UIAbilityContext) {
    this.context = context;
  }

  want(want: Want): boolean {
    return false;
  }

  async call(name: string, a: (Object | null)[]): Promise<Object | null> {
    const text = (i: number) => (a[i] === null || a[i] === undefined ? '' : String(a[i]));
    try {
      switch (name) {
        // (apiKey: of RevenueCat, not used; user; debug)
        case 'purchases.configure':
          await iap.queryEnvironmentStatus(this.context);
          this.user = text(1);
          return null;
        case 'purchases.logIn':
          this.user = text(0);
          return JSON.stringify(await this.customer());
        case 'purchases.logOut':
          this.user = '';
          return JSON.stringify(await this.customer());
        case 'purchases.products':
          return JSON.stringify(await this.products(text(0).split(',').filter((s) => s.length > 0), a[1] === true));
        case 'purchases.purchase':
          return JSON.stringify(await this.purchase(text(0), a[1] === true));
        case 'purchases.customerInfo':
        case 'purchases.restore':
          return JSON.stringify(await this.customer());
        default:
          throw new Error(`${name}: RevenueCat is not on harmony, use products() and purchase() (IAP Kit)`);
      }
    } catch (e) {
      const b = e as BusinessError;
      if (b && b.code === CANCELLED) throw new Error('cancelled');
      throw e as Error;
    }
  }

  private async query(ids: string[], type: iap.ProductType): Promise<iap.Product[]> {
    if (ids.length === 0) return [];
    return iap.queryProducts(this.context, { productType: type, productIds: ids });
  }

  private async products(ids: string[], subscriptions: boolean): Promise<Product[]> {
    const types = subscriptions ? [iap.ProductType.AUTORENEWABLE] : [iap.ProductType.NONCONSUMABLE, iap.ProductType.CONSUMABLE];
    const out: Product[] = [];
    for (const t of types)
      for (const p of await this.query(ids, t)) {
        const x = new Product();
        x.id = p.id;
        x.title = p.name;
        x.description = p.description;
        x.price = p.microPrice / 1e6;
        x.priceText = p.localPrice ?? p.price;
        x.currency = p.currency;
        out.push(x);
      }
    return out;
  }

  private async purchase(id: string, subscription: boolean): Promise<Purchase> {
    let type = iap.ProductType.AUTORENEWABLE;
    if (!subscription) {
      const found = await this.query([id], iap.ProductType.NONCONSUMABLE);
      type = found.length > 0 ? iap.ProductType.NONCONSUMABLE : iap.ProductType.CONSUMABLE;
    }
    const result = await iap.createPurchase(this.context, { productId: id, productType: type, applicationUserName: this.user || undefined });
    const order = orderOf(result.purchaseData);
    if (order.purchaseToken && order.purchaseOrderId)
      await iap.finishPurchase(this.context, { productType: type, purchaseToken: order.purchaseToken, purchaseOrderId: order.purchaseOrderId });
    const p = new Purchase();
    p.productId = order.productId ?? id;
    p.transactionId = order.purchaseOrderId ?? '';
    p.customer = await this.customer();
    return p;
  }

  // what the user owns now: products that are not used up, subscriptions that run
  private async customer(): Promise<Customer> {
    const c = new Customer();
    c.user = this.user;
    for (const type of [iap.ProductType.NONCONSUMABLE, iap.ProductType.AUTORENEWABLE]) {
      let token: string | undefined = undefined;
      do {
        const r: iap.QueryPurchaseResult = await iap.queryPurchases(this.context, { productType: type, queryType: iap.PurchaseQueryType.CURRENT_ENTITLEMENT, continuationToken: token });
        const list: string[] = r.purchaseDataList ?? [];
        for (const data of list) {
          const order = orderOf(data);
          if (!order.productId) continue;
          if (!c.entitlements.includes(order.productId)) c.entitlements.push(order.productId);
          if (type === iap.ProductType.AUTORENEWABLE && !c.subscriptions.includes(order.productId)) c.subscriptions.push(order.productId);
          const t = new Transaction();
          t.productId = order.productId;
          t.transactionId = order.purchaseOrderId ?? '';
          c.transactions.push(t);
        }
        token = r.continuationToken;
      } while (token);
    }
    return c;
  }
}
