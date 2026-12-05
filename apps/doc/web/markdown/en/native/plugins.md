---
title: Plugins and SDKs
---

# Plugins and SDKs

A plugin is an npm package with native code and SDKs for the platforms. Install it and name it in `package.json`: the build adds permissions, links, libraries and entitlements.

```json
"lupineNative": {
  "plugins": {
    "wechat": { "appId": "wx0000000000000000", "linkDomain": "example.com" },
    "alipay": { "scheme": "myappalipay" },
    "google-signin": { "iosScheme": "com.googleusercontent.apps.123-abc" },
    "apple-signin": {},
    "purchases": {},
    "admob": { "androidAppId": "ca-app-pub-...", "iosAppId": "ca-app-pub-..." }
  }
}
```

Without an option, what needs it is left out. Each plugin has `available()` (AdMob: `available`), which is `false` where there is no SDK.

## WeChat

```ts
import { WX_NO_ANSWER, Wechat } from 'lupine.native.plugins/wechat';

if (Wechat.available() && (await Wechat.isInstalled())) {
  await Wechat.register('wx0000000000000000', 'https://example.com/app/');
  const login = await Wechat.login('state');
  if (login.errCode === 0) console.log(login.code); // for the server

  // signed by the server
  const paid = await Wechat.pay({ appid: '', partnerid: '', prepayid: '', noncestr: '', timestamp: '', package: 'Sign=WXPay', sign: '' });
  if (paid.errCode === WX_NO_ANSWER) console.log('the user came back without an answer: ask the server');

  await Wechat.shareWebpage({ url: 'https://example.com', title: 'Hello', timeline: true });
}
```

iOS needs a universal link: the option `linkDomain`, and `apple-app-site-association` on that domain.

## Alipay

```ts
import { Alipay } from 'lupine.native.plugins/alipay';

const result = await Alipay.pay(orderFromServer, 'myappalipay');
if (result.resultStatus === '9000') console.log('paid; the server has the last word');
```

## Sign in with Google

```ts
import { CANCELLED, GoogleSignIn } from 'lupine.native.plugins/google-signin';

try {
  const idToken = await GoogleSignIn.signIn({ webClientId: '123.apps.googleusercontent.com', iosClientId: '456.apps.googleusercontent.com' });
  console.log(idToken); // the server checks it
} catch (e: any) {
  if (e.message !== CANCELLED) throw e;
}
```

Devices without Google services: `signInWithBrowser`.

## Sign in with Apple

```tsx
import { AppleSignIn, AppleSignInButton } from 'lupine.native.plugins/apple-signin';

const SignIn = () =>
  AppleSignIn.available() ? (
    <AppleSignInButton look='black' radius={10} onPress={async () => console.log((await AppleSignIn.signIn()).token)} />
  ) : null;
```

## Purchases (RevenueCat)

```ts
import { Purchases } from 'lupine.native.plugins/purchases';

await Purchases.configure({ apiKey: 'appl_...' });
const [product] = await Purchases.products(['pro_month'], true);
console.log(product.title, product.priceText);
const { customer } = await Purchases.purchase('pro_month', true);
if (customer.entitlements.includes('pro')) console.log('pro');
await Purchases.restore();
```

## Ads (AdMob)

```tsx
import { AdMob, BannerAd, testUnits } from 'lupine.native.plugins/admob';
import { Button } from 'lupine.native.components';

const Ads = () => (
  <>
    <BannerAd unitId={testUnits.banner} />
    <Button
      title='A hint for an ad'
      onPress={async () => {
        await AdMob.requestConsent();
        const reward = await AdMob.showRewarded(testUnits.rewarded);
        console.log(reward?.amount ?? 'closed too early');
      }}
    />
  </>
);
```

Use your own units in the released app; interstitials are `AdMob.showInterstitial`, and `AdMob.load` loads beforehand.

> Results of payments and sign-in have to be checked by the server, and keys belong on the server only.
