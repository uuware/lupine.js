import { native, Platform } from 'lupine.native.core';

// RevenueCat (https://www.revenuecat.com): one API for the App Store and Google Play. HarmonyOS has no RevenueCat: there
// the same calls go to IAP Kit of AppGallery; entitlements are the ids of the products owned, offerings are not available.

export interface Product {
  id: string;
  title: string;
  description: string;
  price: number;
  /** with the currency, as the store writes it */
  priceText: string;
  currency: string;
}
export interface CustomerInfo {
  user: string;
  subscriptions: string[];
  /** what is active */
  entitlements: string[];
  transactions: { productId: string; transactionId: string }[];
}
export interface Purchase {
  productId: string;
  transactionId: string;
  customer: CustomerInfo;
  /** HarmonyOS: the token for the interfaces of IAP Kit on your server */
  purchaseToken?: string;
  /** HarmonyOS: the order (or the subscription) signed by AppGallery, a JWS. Only a server that has checked it knows that it was paid. */
  signed?: string;
}
export interface Offering {
  id: string;
  packages: { id: string; type: string; product: Product }[];
}
/** e.message of a purchase that the user has cancelled */
export const CANCELLED = 'cancelled';

const call = (name: string, ...args: any[]): Promise<any> => native.call(`purchases.${name}`, ...args);
const json = async <T>(name: string, ...args: any[]): Promise<T> => JSON.parse(await call(name, ...args));

export const Purchases = {
  /** is the SDK part of this platform? */
  available: () => Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'harmony',
  configure: (p: { apiKey: string; user?: string; debug?: boolean }): Promise<void> => call('configure', p.apiKey, p.user || '', !!p.debug),
  logIn: (user: string) => json<CustomerInfo>('logIn', user),
  logOut: () => json<CustomerInfo>('logOut'),
  products: (ids: string[], subscriptions = false) => json<Product[]>('products', ids.join(','), subscriptions),
  /**
   * finish 'manual' (HarmonyOS): AppGallery keeps the purchase as unfinished until your server has checked `signed` and
   * the app calls finish(); without it the purchase is finished at once. On iOS and Android RevenueCat checks and finishes.
   */
  purchase: (id: string, subscription = false, o: { finish?: 'auto' | 'manual' } = {}) => json<Purchase>('purchase', id, subscription, ...(Platform.OS === 'harmony' ? [o.finish || 'auto'] : [])),
  /** HarmonyOS: paid but not finished (the app was closed, the server could not be reached): for your server when the app starts. Others: none. */
  unfinished: (): Promise<Omit<Purchase, 'customer'>[]> => (Platform.OS === 'harmony' ? json('unfinished') : Promise.resolve([])),
  /** HarmonyOS: your server has the purchase. Others: nothing to do. */
  finish: (p: { productId: string; transactionId: string; purchaseToken?: string }): Promise<void> => (Platform.OS === 'harmony' ? call('finish', p.productId, p.transactionId, p.purchaseToken || '') : Promise.resolve()),
  offerings: async (): Promise<{ current: Offering | null; all: Offering[] }> => {
    const { current, all } = await json<{ current: string; all: Offering[] }>('offerings');
    return { current: all.find((o) => o.id === current) || null, all };
  },
  purchasePackage: (offering: string, id: string) => json<Purchase>('purchasePackage', offering, id),
  customerInfo: () => json<CustomerInfo>('customerInfo'),
  restore: () => json<CustomerInfo>('restore'),
};
