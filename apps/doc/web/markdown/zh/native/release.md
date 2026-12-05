---
title: 发布
---

# 发布

```bash
npx lupine-native bump    --app=my-app                                         # 1.1.0 -> 1.1.1，build 加一
npx lupine-native android --app=my-app --release --bundle --env=.env.mobile    # Google Play 用的 .aab
npx lupine-native android --app=my-app --release --env=.env.mobile             # .apk，用于其他商店
npx lupine-native ios     --app=my-app --release --device --team=ABCDE12345 --env=.env.mobile
npx lupine-native macos   --app=my-app --release --env=.env.mobile
npx lupine-native windows --app=my-app --release --env=.env.mobile
```

- `--release` 会压缩 bundle、带优化地编译，并去掉被 `process.env.NODE_ENV === 'development'` 包住的代码。
- 商店要求每次上传的构建号都更大：`lupine-native bump` 把应用 `package.json` 里 `version` 的最后一位和 `lupineNative.build` 各加一，文件的其他内容不变。`--bump` 在构建之前做同样的事。代码里分别是 `APP_VERSION` 和 `APP_BUILD`。
- 调用你的服务器的应用需要知道服务器地址：写在 `.env.mobile` 的 `WEB.API_BASE_URL` 里（见 [配置参考](config)）；不带 `--env` 时，发布版使用 `.env.production`。
- 各平台的图标和启动画面都由 `lupineNative.icon` 和 `splash` 生成。`lupine-native icons` 用同一张图生成网站的图标。
- 网站（带应用的页面和它的 API）用 lupine-build 发布：`npm run release` 生成一个放到服务器上的文件夹，见 [部署](../lupine.api/deploy)。

## Android 签名

`lupineNative.android.signing` 指向一个属性文件（相对于应用的文件夹）；文件里的路径相对于它自己。它和 keystore 都不要提交到 git：

```ini
storeFile=my-release.keystore
storePassword=...
keyAlias=my-app
keyPassword=...
```

```bash
keytool -genkeypair -v -keystore my-release.keystore -alias my-app -keyalg RSA -keysize 2048 -validity 10000
```

没有设置时，发布版用调试密钥签名，只能自己试用。使用 Google Play 应用签名时，这个密钥就是上传密钥。发布版拒绝明文的 `http://` 和 `ws://`；调试版允许，方便连接你电脑上的服务器。

## iOS、macOS

- `--device --team=<id>` 用这台 Mac 上已有的证书和描述文件签名；`--provision` 让 Xcode 向 Apple 登记应用 id 和设备。
- 上架 App Store：构建文件夹 `<nativeOut>/<应用>/ios/build-device` 里有 CMake 生成的 Xcode 工程，用 Xcode Archive 并上传。
- 隐私用途说明和其他 Info.plist 项写在 `lupineNative.ios.plist`（`macos.plist`）里，能力写在 `entitlements` 里。插件会加上它们自己需要的项。
- macOS 程序在构建后用 `codesign` 和 `notarytool` 签名并公证。`macos.files` 里的可执行文件，构建时会做临时签名（ad hoc）。

## Windows

发布版把字节码和应用的资源（图片、字体、声音、视频、网页）放进 `.exe`，程序直接从自身读取，不解压任何东西；用 `--no-one-file` 时它们留在程序旁边。

库永远不会放进 `.exe`，因为自己写出库再加载的程序在杀毒软件看来像恶意软件。所以 `.exe` 旁边可能有 `hermes.dll`（只在 `--hermes=prebuilt` 时）、`WebView2Loader.dll`（带 `WebView` 的应用）、插件的库（`onnx` 带有 `onnxruntime.dll` 和 VC++ 运行库，全新的 Windows 没有它们）以及 `windows.files` 里的文件夹。把整个文件夹打成 zip 或交给安装程序即可；不需要安装任何运行库。给 `.exe` 签名：里面的资源没有加密，但被人改动后签名就会失效。

## 不同商店的变体

变体里的设置会替换同名的设置；代码里是 `APP_VARIANT`：

```json
"lupineNative": {
  "id": "com.example.myapp",
  "plugins": { "wechat": { "appId": "wx0000000000000000" } },
  "variants": {
    "googleplay": { "plugins": { "purchases": {} } },
    "demo": { "id": "com.example.myapp.demo", "title": "My App Demo" }
  }
}
```

```bash
npx lupine-native android --app=my-app --release --bundle --variant=googleplay
```

```ts
declare const APP_VARIANT: string;
const payBy = APP_VARIANT === 'googleplay' ? 'store' : 'wechat';
```

变体构建到它自己的文件夹（`android-googleplay`）。`--id=com.example.myapp.beta` 生成一个可以和正式版装在一起的应用。

## 上传之前

- 在每个平台上运行 `lupine-native test <平台>`，见 [测试](testing)；Windows 版要在真正的 Windows 上试。
- 在设备上试一下发布版：`npx lupine-native android --app=my-app --release --install --run`。
- 去掉测试用的广告单元和测试密钥；确认 `.env.mobile` 里是你的服务器地址。
