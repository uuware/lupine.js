---
title: Plugins and SDKs
---

# Plugins and SDKs

`lupine.native.plugins` brings the SDKs of other makers, one import path each. Name a plugin in `lupineNative.plugins` of the app's `package.json`: only the plugins named there are built into the app, with their native code, libraries, permissions, URL schemes and entitlements.

```bash
npm install lupine.native.plugins
```

```json
"lupineNative": {
  "plugins": {
    "wechat": { "appId": "wx0000000000000000", "linkDomain": "example.com" },
    "alipay": { "scheme": "myappalipay" },
    "google-signin": { "iosScheme": "com.googleusercontent.apps.123-abc", "scheme": "myapp" },
    "apple-signin": {},
    "purchases": {},
    "push": { "firebaseAppId": "1:...:android:...", "firebaseApiKey": "...", "firebaseProjectId": "...", "firebaseSenderId": "...", "clientId": "..." },
    "admob": { "androidAppId": "ca-app-pub-...~...", "iosAppId": "ca-app-pub-...~..." },
    "pdf": {},
    "onnx": {}
  }
}
```

| Plugin | What | Platforms | Options |
| --- | --- | --- | --- |
| `wechat` | WeChat: sign-in, payment, sharing, customer service | Android, iOS | `appId`, `linkDomain` (iOS universal link) |
| `alipay` | Alipay app payment | Android, iOS | `scheme` (the way back on iOS) |
| `apple-signin` | Sign in with Apple, and its button | iOS, macOS | |
| `google-signin` | Sign in with Google | Android, iOS, macOS | `iosScheme` (the reversed iOS client id), `scheme` (for `signInWithBrowser`) |
| `purchases` | in-app purchases and subscriptions (RevenueCat) | Android, iOS | |
| `push` | push notifications (APNs, Firebase Cloud Messaging, Push Kit) | Android, iOS, HarmonyOS | `firebaseAppId`, `firebaseApiKey`, `firebaseProjectId`, `firebaseSenderId` (Android), `clientId` (HarmonyOS) |
| `admob` | AdMob banners, interstitial and rewarded ads, consent | Android, iOS | `androidAppId`, `iosAppId` |
| `pdf` | pages of PDF files as pictures | Android, iOS, macOS | |
| `onnx` | ONNX models on the device (ONNX Runtime) | Android, iOS, macOS, Windows, web | |

- An option that isn't given leaves out what needs it (a URL scheme, a manifest entry).
- Where a plugin isn't built in, `available()` is `false` (AdMob: `AdMob.available`) and nothing breaks: check it before you show the button.
- Different plugins for different stores: `variants` and `--variant=<name>`, see [Release](release).
- Results of payments and sign-ins are checked by your server; keys and secrets belong on the server only.

## WeChat

```ts
import { WX_NO_ANSWER, Wechat } from 'lupine.native.plugins/wechat';

const payWithWechat = async (order: { [name: string]: string }) => {
  if (!Wechat.available() || !(await Wechat.isInstalled())) return;
  await Wechat.register('wx0000000000000000', 'https://example.com/app/'); // once; the second argument: the universal link (iOS)

  const login = await Wechat.login('state');
  if (login.errCode === 0) console.log(login.code); // the server exchanges it

  const paid = await Wechat.pay(order); // appid partnerid prepayid noncestr timestamp package sign, signed by the server
  if (paid.errCode === WX_NO_ANSWER) console.log('came back without an answer: ask the server');

  await Wechat.shareWebpage({ url: 'https://example.com', title: 'Hello', timeline: true });
};
```

`errCode`: 0 ok, -2 cancelled, -4 denied; `WX_NO_ANSWER` when the user comes back to the app without an answer of WeChat. `openCustomerService(corpId, url)` opens WeChat customer service. iOS needs the universal link: the option `linkDomain`, and `apple-app-site-association` on that domain.

## Alipay

```ts
import { Alipay } from 'lupine.native.plugins/alipay';

const pay = async (orderFromServer: string) => {
  const result = await Alipay.pay(orderFromServer, 'myappalipay'); // the scheme of the option
  if (result.resultStatus === '9000') console.log('paid; the server has the last word');
};
```

`resultStatus`: `9000` paid, `6001` cancelled, `8000` and `6004` not known yet.

## Sign in with Apple

```tsx
import { AppleSignIn, AppleSignInButton } from 'lupine.native.plugins/apple-signin';

export const SignIn = () =>
  AppleSignIn.available() ? (
    <AppleSignInButton look='black' radius={10} onPress={async () => console.log((await AppleSignIn.signIn()).token)} />
  ) : null;
```

`signIn({ nonce })` (a random text of your server for this sign-in; without it one of the device) gives `{ token, nonce, code, user, name, email }`; `token` is a JWT for the server, `name` and `email` come only the first time. A cancelled sign-in rejects with the message `CANCELLED`.

## Sign in with Google

```ts
import { CANCELLED, GoogleSignIn } from 'lupine.native.plugins/google-signin';

const signIn = async () => {
  try {
    const idToken = await GoogleSignIn.signIn({ webClientId: '123.apps.googleusercontent.com', iosClientId: '456.apps.googleusercontent.com' });
    console.log(idToken); // the server checks it
  } catch (e: any) {
    if (e.message !== CANCELLED) throw e;
  }
};
```

`signIn({ …, nonce })`: a random text of your server for this sign-in, which the token has then, so the server can refuse one made for another. `signOut()`.

`signInWithBrowser({ clientId, redirect, scheme, state, nonce })` signs in through the browser with a web client, also on Android devices without Google services. There the token comes back through a link, which another app could catch. So the token has only the hash of the nonce (`s256.` and the SHA-256 of it in hex): send the nonce along with the token, and let your server refuse a token whose hash doesn't fit. The members of lupine.cms do this.

## Purchases (RevenueCat)

```ts
import { Purchases } from 'lupine.native.plugins/purchases';

const buyPro = async () => {
  await Purchases.configure({ apiKey: 'appl_...' });
  const [product] = await Purchases.products(['pro_month'], true);
  console.log(product.title, product.priceText);
  const { customer } = await Purchases.purchase('pro_month', true);
  if (customer.entitlements.includes('pro')) console.log('pro');
};
```

Also `logIn`, `logOut`, `offerings`, `purchasePackage`, `customerInfo`, `restore`.

HarmonyOS has no RevenueCat, so nobody but your server checks a purchase there. `purchase` gives `signed` (the order signed by AppGallery, a JWS) and `purchaseToken`. Buy with `finish: 'manual'`, let the server check the signature and the order with the server interfaces of IAP Kit, then finish:

```ts
import { Purchases } from 'lupine.native.plugins/purchases';

const checked = (p: { signed?: string; purchaseToken?: string }) =>
  fetch('https://example.com/api/huawei-order', { method: 'POST', body: JSON.stringify(p) }).then((r) => r.ok);

const buyOnHarmony = async () => {
  const p = await Purchases.purchase('pro', false, { finish: 'manual' });
  if (await checked(p)) await Purchases.finish(p);
};
// at each start: paid, but the app was closed or the server could not be reached
const again = async () => {
  for (const p of await Purchases.unfinished()) if (await checked(p)) await Purchases.finish(p);
};
```

On the other platforms `finish` and `unfinished` do nothing: RevenueCat checks and finishes.

## Push notifications

```ts
import { onNotification } from 'lupine.native.core';
import { Push } from 'lupine.native.plugins/push';

// when the app starts: a tapped push (also one that started the app) gives the data the server sent
// (on Android another app can make up such a tap: only addresses of the app, and nothing that acts by itself)
onNotification(({ data }) => /^\/(orders|news)\/\w+$/.test(data?.link || '') && router.push(data.link));
const device = await Push.device(); // asks for the permission once; { platform, token } or null
```

The server sends with the token: `lupine.api/push` ([Realtime](../lupine.api/realtime)); a CMS site keeps the devices of its members when the app says `setPushDevice(() => Push.device())` (lupine.cms, [Apps](../cms/apps)). Also `Push.token()` (throws when denied), `Push.onToken(fn)` (a new token while the app runs: give it to the server again), `Push.stop()`.

| | What it needs |
| --- | --- |
| iOS | the capability Push Notifications of the app id (Apple developer account); the plugin adds `aps-environment` `development`. For the App Store, `lupineNative.ios.entitlements` `{ "aps-environment": "production" }` (the server then without `APNS_SANDBOX`). |
| Android | a Firebase project with this Android app: the options `firebaseAppId` (`mobilesdk_app_id` of `google-services.json`), `firebaseApiKey` (`api_key[0].current_key`), `firebaseProjectId` (`project_id`), `firebaseSenderId` (`project_number`). No Gradle plugin of Google. Without them push is left out. |
| HarmonyOS | Push Kit turned on for the app in AppGallery Connect, the option `clientId` (the app's Client ID there, written into `module.json5`). |

A push that comes while the app is in front is shown too (as the notifications of the app itself).

## Ads (AdMob)

```tsx
import { AdMob, BannerAd, testUnits } from 'lupine.native.plugins/admob';
import { Button } from 'lupine.native.components';

export const Ads = () => (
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

`testUnits` are Google's units for tests; use your own in the released app. `AdMob.showInterstitial(unitId)`; `AdMob.load(kind, unitId)` loads one beforehand. A `BannerAd` is 0 high until there is an ad.

## PDF

```ts
import { files } from 'lupine.native.core';
import { Pdf } from 'lupine.native.plugins/pdf';

const firstPage = async (path: string) => {
  const pages = await Pdf.pages(path); // [{ width, height }] in points
  const png = `${files.cache}/page-1.png`;
  await Pdf.render(path, 0, 1080, png); // page 0, 1080 pixels wide, as a PNG file
  return { count: pages.length, png };
};
```

PDFKit on Apple, PdfRenderer on Android.

## ONNX

```ts
import { createSession, tensor } from 'lupine.native.plugins/onnx';
import model from './model.onnx';

const classify = async (pixels: Float32Array) => {
  const session = await createSession(model, { accelerator: 'auto' }); // Core ML on Apple, NNAPI on Android, else the CPU
  const input = session.inputs[0];
  const out = await session.run({ [input.name]: tensor('float32', pixels, [1, 3, 224, 224]) });
  await session.close();
  return out[session.outputs[0].name].data;
};
```

Every call runs on a thread of its own, one after the other. On Windows the plugin brings `onnxruntime.dll` and the VC++ runtime next to the program. On the web it runs in a worker with `onnxruntime-web` (a peer dependency): the worker calls `serveFunctions(onnxFunctions(ort, wasm))` (`serveFunctions` of `lupine.native.core/web/worker`, `onnxFunctions` of `lupine.native.plugins/onnx/worker`), the app `addWorker(url, onnxNames)` of `lupine.native.core/web`, see [Writing a plugin](write-plugin).

`session.cancel()` ends the runs that were asked for (their promises fail), for example when the user goes on before a long one is done; on the web what is running is finished.
