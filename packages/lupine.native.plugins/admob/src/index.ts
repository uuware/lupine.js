import { native, nativeView, Platform, Style, View, ViewStyle, VNode } from 'lupine.native.core';
import { createSignal } from 'lupine.core';

const available = Platform.OS === 'ios' || Platform.OS === 'android';
const call = (name: string, ...args: any[]): Promise<any> => (available ? native.call(`admob.${name}`, ...args) : Promise.reject(new Error(`ads are not available on ${Platform.OS}`)));

let started: Promise<void> | null = null;

/** The ids that Google has for tests. */
const ios = Platform.OS === 'ios';
export const testUnits = {
  banner: ios ? 'ca-app-pub-3940256099942544/2435281174' : 'ca-app-pub-3940256099942544/9214589741',
  interstitial: ios ? 'ca-app-pub-3940256099942544/4411468910' : 'ca-app-pub-3940256099942544/1033173712',
  rewarded: ios ? 'ca-app-pub-3940256099942544/1712485313' : 'ca-app-pub-3940256099942544/5224354917',
};

export const AdMob = {
  available,
  /** The consent form comes first, where the law wants one. */
  requestConsent: (): Promise<'obtained' | 'notRequired' | 'required' | 'unknown'> => call('consent'),
  initialize: (): Promise<void> => (started = started || call('initialize')),
  /** Loads it beforehand, so that show doesn't have to wait. */
  load: async (kind: 'interstitial' | 'rewarded', unitId: string): Promise<void> => {
    await AdMob.initialize();
    await call('load', kind, unitId);
  },
  /** Ends when the ad is closed. */
  showInterstitial: async (unitId: string): Promise<void> => {
    await AdMob.initialize();
    await call('show', 'interstitial', unitId);
  },
  /** The reward, or null if it was closed too early. */
  showRewarded: async (unitId: string): Promise<{ type: string; amount: number } | null> => {
    await AdMob.initialize();
    const [type, amount] = ((await call('show', 'rewarded', unitId)) || '').split(',');
    return type ? { type, amount: Number(amount) } : null;
  },
};

const NativeBanner = nativeView<any>('admob.banner');

/** As wide as it can be; its height is 0 until there is an ad. */
export const BannerAd = (p: { unitId: string; style?: Style<ViewStyle>; onLoad?: (size: { width: number; height: number }) => void; onError?: (message: string) => void; testID?: string }): VNode => {
  if (!available) return View({});
  const [ready, setReady] = createSignal(false);
  const [height, setHeight] = createSignal(0);
  AdMob.initialize().then(() => setReady(true), (e) => p.onError?.(String(e.message || e)));
  return View({
    testID: p.testID,
    style: { alignSelf: 'stretch', height, overflow: 'hidden', ...p.style },
    children: () =>
      ready()
        ? NativeBanner({
            unitId: p.unitId,
            // as high as the ad once there is one: Android puts it in the middle of its view, so its end was cut off
            style: { position: 'absolute', top: 0, left: 0, right: 0, height: () => height() || 100 },
            onLoad: (size: { width: number; height: number }) => {
              setHeight(size.height);
              p.onLoad?.(size);
            },
            onError: p.onError,
          })
        : null,
  });
};
