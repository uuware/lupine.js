---
title: 插件与 SDK
---

# 插件与 SDK

插件是 npm 包，带有各平台的原生代码和 SDK。安装后在 `package.json` 里写上，构建时自动加入权限、链接、库和签名项。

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

没有写出的选项会去掉需要它的部分。每个插件都有 `available()`（AdMob 是 `available`），在没有 SDK 的平台上为 `false`。

## 微信

```ts
import { WX_NO_ANSWER, Wechat } from 'lupine.native.plugins/wechat';

if (Wechat.available() && (await Wechat.isInstalled())) {
  await Wechat.register('wx0000000000000000', 'https://example.com/app/');
  const login = await Wechat.login('state');
  if (login.errCode === 0) console.log(login.code); // 交给服务器换取用户

  // 参数由服务器签名
  const paid = await Wechat.pay({ appid: '', partnerid: '', prepayid: '', noncestr: '', timestamp: '', package: 'Sign=WXPay', sign: '' });
  if (paid.errCode === WX_NO_ANSWER) console.log('用户自己回来了：向服务器查询');

  await Wechat.shareWebpage({ url: 'https://example.com', title: 'Hello', timeline: true });
}
```

iOS 需要通用链接：选项 `linkDomain`，并在域名下放 `apple-app-site-association`。

## 支付宝

```ts
import { Alipay } from 'lupine.native.plugins/alipay';

const result = await Alipay.pay(orderFromServer, 'myappalipay');
if (result.resultStatus === '9000') console.log('已支付，仍以服务器的通知为准');
```

## Google 登录

```ts
import { CANCELLED, GoogleSignIn } from 'lupine.native.plugins/google-signin';

try {
  const idToken = await GoogleSignIn.signIn({ webClientId: '123.apps.googleusercontent.com', iosClientId: '456.apps.googleusercontent.com' });
  console.log(idToken); // 服务器验证
} catch (e: any) {
  if (e.message !== CANCELLED) throw e;
}
```

没有 Google 服务的设备用 `signInWithBrowser`。

## Apple 登录

```tsx
import { AppleSignIn, AppleSignInButton } from 'lupine.native.plugins/apple-signin';

const SignIn = () =>
  AppleSignIn.available() ? (
    <AppleSignInButton look='black' radius={10} onPress={async () => console.log((await AppleSignIn.signIn()).token)} />
  ) : null;
```

## 内购（RevenueCat）

```ts
import { Purchases } from 'lupine.native.plugins/purchases';

await Purchases.configure({ apiKey: 'appl_...' });
const [product] = await Purchases.products(['pro_month'], true);
console.log(product.title, product.priceText);
const { customer } = await Purchases.purchase('pro_month', true);
if (customer.entitlements.includes('pro')) console.log('pro');
await Purchases.restore();
```

## 广告（AdMob）

```tsx
import { AdMob, BannerAd, testUnits } from 'lupine.native.plugins/admob';
import { Button } from 'lupine.native.components';

const Ads = () => (
  <>
    <BannerAd unitId={testUnits.banner} />
    <Button
      title='看广告得提示'
      onPress={async () => {
        await AdMob.requestConsent();
        const reward = await AdMob.showRewarded(testUnits.rewarded);
        console.log(reward?.amount ?? '没有看完');
      }}
    />
  </>
);
```

发布前换成自己的广告单元；插屏是 `AdMob.showInterstitial`，`AdMob.load` 提前加载。

> 支付和登录的结果都要由服务器验证，密钥只放在服务器上。
