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
  purchase: (id: string, subscription = false) => json<Purchase>('purchase', id, subscription),
  offerings: async (): Promise<{ current: Offering | null; all: Offering[] }> => {
    const { current, all } = await json<{ current: string; all: Offering[] }>('offerings');
    return { current: all.find((o) => o.id === current) || null, all };
  },
  purchasePackage: (offering: string, id: string) => json<Purchase>('purchasePackage', offering, id),
  customerInfo: () => json<CustomerInfo>('customerInfo'),
  restore: () => json<CustomerInfo>('restore'),
};
