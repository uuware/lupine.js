---
title: 插件与 SDK
---

# 插件与 SDK

`lupine.native.plugins` 提供其他厂商的 SDK，每个插件一个导入路径。在应用 `package.json` 的 `lupineNative.plugins` 里写上插件名：只有写在那里的插件才会编译进应用，连同它们的原生代码、库、权限、URL scheme 和 entitlements。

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

| 插件 | 功能 | 平台 | 选项 |
| --- | --- | --- | --- |
| `wechat` | 微信：登录、支付、分享、客服 | Android、iOS | `appId`、`linkDomain`（iOS 通用链接） |
| `alipay` | 支付宝 App 支付 | Android、iOS | `scheme`（iOS 上返回应用用） |
| `apple-signin` | 通过 Apple 登录，以及它的按钮 | iOS、macOS | |
| `google-signin` | Google 登录 | Android、iOS、macOS | `iosScheme`（反转的 iOS 客户端 id）、`scheme`（供 `signInWithBrowser` 使用） |
| `purchases` | 应用内购买和订阅（RevenueCat） | Android、iOS | |
| `push` | 推送通知（APNs、Firebase Cloud Messaging、Push Kit） | Android、iOS、鸿蒙 | `firebaseAppId`、`firebaseApiKey`、`firebaseProjectId`、`firebaseSenderId`（Android），`clientId`（鸿蒙） |
| `admob` | AdMob 横幅、插页和激励广告、用户同意 | Android、iOS | `androidAppId`、`iosAppId` |
| `pdf` | 把 PDF 的页面渲染成图片 | Android、iOS、macOS | |
| `onnx` | 在设备上运行 ONNX 模型（ONNX Runtime） | Android、iOS、macOS、Windows、网页 | |

- 没有提供的选项，会把依赖它的部分（URL scheme、manifest 条目）去掉。
- 插件没有编译进来的平台上，`available()` 返回 `false`（AdMob 是 `AdMob.available`），不会出错：显示按钮之前先检查它。
- 不同商店用不同插件：用 `variants` 和 `--variant=<名字>`，见 [发布](release)。
- 支付和登录的结果要由你的服务器验证；密钥只放在服务器上。

## 微信

```ts
import { WX_NO_ANSWER, Wechat } from 'lupine.native.plugins/wechat';

const payWithWechat = async (order: { [name: string]: string }) => {
  if (!Wechat.available() || !(await Wechat.isInstalled())) return;
  await Wechat.register('wx0000000000000000', 'https://example.com/app/'); // 只需一次；第二个参数是通用链接（iOS）

  const login = await Wechat.login('state');
  if (login.errCode === 0) console.log(login.code); // 由服务器去换取用户信息

  const paid = await Wechat.pay(order); // appid partnerid prepayid noncestr timestamp package sign，由服务器签名
  if (paid.errCode === WX_NO_ANSWER) console.log('用户回来了但微信没有回应：去问服务器');

  await Wechat.shareWebpage({ url: 'https://example.com', title: '你好', timeline: true });
};
```

`errCode`：0 成功，-2 取消，-4 拒绝；用户回到应用而微信没有回应时是 `WX_NO_ANSWER`。`openCustomerService(corpId, url)` 打开微信客服。iOS 需要通用链接：选项 `linkDomain`，以及那个域名上的 `apple-app-site-association`。

## 支付宝

```ts
import { Alipay } from 'lupine.native.plugins/alipay';

const pay = async (orderFromServer: string) => {
  const result = await Alipay.pay(orderFromServer, 'myappalipay'); // 选项里的 scheme
  if (result.resultStatus === '9000') console.log('已支付；以服务器的结果为准');
};
```

`resultStatus`：`9000` 已支付，`6001` 取消，`8000` 和 `6004` 结果未知。

## 通过 Apple 登录

```tsx
import { AppleSignIn, AppleSignInButton } from 'lupine.native.plugins/apple-signin';

export const SignIn = () =>
  AppleSignIn.available() ? (
    <AppleSignInButton look='black' radius={10} onPress={async () => console.log((await AppleSignIn.signIn()).token)} />
  ) : null;
```

`signIn({ nonce })` 返回 `{ token, nonce, code, user, name, email }`；`token` 是给服务器的 JWT，`name` 和 `email` 只有第一次才有。用户取消时以消息 `CANCELLED` 拒绝。

## Google 登录

```ts
import { CANCELLED, GoogleSignIn } from 'lupine.native.plugins/google-signin';

const signIn = async () => {
  try {
    const idToken = await GoogleSignIn.signIn({ webClientId: '123.apps.googleusercontent.com', iosClientId: '456.apps.googleusercontent.com' });
    console.log(idToken); // 由服务器验证
  } catch (e: any) {
    if (e.message !== CANCELLED) throw e;
  }
};
```

`signIn({ …, nonce })`：你的服务器为这次登录生成的随机文本，会写进 token，服务器据此拒绝为别的登录生成的 token。`signOut()` 退出。

`signInWithBrowser({ clientId, redirect, scheme, state, nonce })` 用网页客户端通过浏览器登录，在没有 Google 服务的 Android 设备上也能用。这时 token 经过一个链接回到应用，别的应用可能截到它。所以 token 里只有 nonce 的哈希（`s256.` 加上它的 SHA-256，十六进制）：把 nonce 和 token 一起发给服务器，由服务器拒绝哈希对不上的 token。lupine.cms 的会员登录就是这样做的。

## 应用内购买（RevenueCat）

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

还有 `logIn`、`logOut`、`offerings`、`purchasePackage`、`customerInfo`、`restore`。

HarmonyOS 没有 RevenueCat，那里只有你的服务器能核对购买。`purchase` 返回 `signed`（应用市场签名的订单，JWS）和 `purchaseToken`。购买时用 `finish: 'manual'`，由服务器检查签名，并用 IAP Kit 的服务端接口确认订单，然后再完成：

```ts
import { Purchases } from 'lupine.native.plugins/purchases';

const checked = (p: { signed?: string; purchaseToken?: string }) =>
  fetch('https://example.com/api/huawei-order', { method: 'POST', body: JSON.stringify(p) }).then((r) => r.ok);

const buyOnHarmony = async () => {
  const p = await Purchases.purchase('pro', false, { finish: 'manual' });
  if (await checked(p)) await Purchases.finish(p);
};
// 每次启动时：已付款，但应用被关掉了，或者当时连不上服务器
const again = async () => {
  for (const p of await Purchases.unfinished()) if (await checked(p)) await Purchases.finish(p);
};
```

在其他平台上 `finish` 和 `unfinished` 什么也不做：由 RevenueCat 核对并完成。

## 推送通知

```ts
import { onNotification } from 'lupine.native.core';
import { Push } from 'lupine.native.plugins/push';

// 应用启动时注册：点开的推送（包括启动应用的那条）带着服务器发的数据
// （Android 上别的应用可以伪造这样的点击：只接受应用自己的地址，不要直接执行操作）
onNotification(({ data }) => /^\/(orders|news)\/\w+$/.test(data?.link || '') && router.push(data.link));
const device = await Push.device(); // 第一次会请求权限；{ platform, token } 或 null
```

服务器用这个 token 发送：`lupine.api/push`（[实时](../lupine.api/realtime)）；CMS 站点只要应用里写 `setPushDevice(() => Push.device())`（lupine.cms，[应用](../cms/apps)），就会记住会员的设备。另外还有 `Push.token()`（被拒绝时抛错）、`Push.onToken(fn)`（应用运行中 token 变了：再交给服务器）、`Push.stop()`。

| | 需要什么 |
| --- | --- |
| iOS | 在 Apple 开发者账号里给应用的 App ID 打开 Push Notifications；插件加上 `aps-environment` `development`。上架 App Store 时在 `lupineNative.ios.entitlements` 写 `{ "aps-environment": "production" }`（服务器这时不要 `APNS_SANDBOX`）。 |
| Android | 一个包含这个 Android 应用的 Firebase 项目：选项 `firebaseAppId`（`google-services.json` 里的 `mobilesdk_app_id`）、`firebaseApiKey`（`api_key[0].current_key`）、`firebaseProjectId`（`project_id`）、`firebaseSenderId`（`project_number`）。不需要 Google 的 Gradle 插件。没有这些选项就不带推送。 |
| 鸿蒙 | 在 AppGallery Connect 里给应用开通推送服务，选项 `clientId`（应用在那里的 Client ID，会写进 `module.json5`）。 |

应用在前台时收到的推送也会显示（和应用自己的通知一样）。

## 广告（AdMob）

```tsx
import { AdMob, BannerAd, testUnits } from 'lupine.native.plugins/admob';
import { Button } from 'lupine.native.components';

export const Ads = () => (
  <>
    <BannerAd unitId={testUnits.banner} />
    <Button
      title='看广告换提示'
      onPress={async () => {
        await AdMob.requestConsent();
        const reward = await AdMob.showRewarded(testUnits.rewarded);
        console.log(reward?.amount ?? '关得太早');
      }}
    />
  </>
);
```

`testUnits` 是 Google 提供的测试广告单元；正式版里换成你自己的。`AdMob.showInterstitial(unitId)` 显示插页广告；`AdMob.load(kind, unitId)` 预先加载。`BannerAd` 在有广告之前高度为 0。

## PDF

```ts
import { files } from 'lupine.native.core';
import { Pdf } from 'lupine.native.plugins/pdf';

const firstPage = async (path: string) => {
  const pages = await Pdf.pages(path); // [{ width, height }]，单位是点
  const png = `${files.cache}/page-1.png`;
  await Pdf.render(path, 0, 1080, png); // 第 0 页，宽 1080 像素，保存为 PNG 文件
  return { count: pages.length, png };
};
```

Apple 上用 PDFKit，Android 上用 PdfRenderer。

## ONNX

```ts
import { createSession, tensor } from 'lupine.native.plugins/onnx';
import model from './model.onnx';

const classify = async (pixels: Float32Array) => {
  const session = await createSession(model, { accelerator: 'auto' }); // Apple 上用 Core ML，Android 上用 NNAPI，其他用 CPU
  const input = session.inputs[0];
  const out = await session.run({ [input.name]: tensor('float32', pixels, [1, 3, 224, 224]) });
  await session.close();
  return out[session.outputs[0].name].data;
};
```

每次调用都在单独的线程上依次执行。Windows 上，插件会把 `onnxruntime.dll` 和 VC++ 运行库放在程序旁边。网页上它在 worker 里用 `onnxruntime-web`（peer dependency）运行：worker 调用 `serveFunctions(onnxFunctions(ort, wasm))`（`serveFunctions` 来自 `lupine.native.core/web/worker`，`onnxFunctions` 来自 `lupine.native.plugins/onnx/worker`），应用调用 `lupine.native.core/web` 的 `addWorker(url, onnxNames)`，见 [写一个插件](write-plugin)。

`session.cancel()` 中止已经发起的运行（它们的 promise 会失败），比如一次较长的运行还没完，用户已经往下走了；网页上正在运行的那次会做完。
