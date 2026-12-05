---
title: 发布
---

# 发布

```bash
npx lupine-native android --app=apps/my-app --release --bundle      # .aab, Google Play
npx lupine-native android --app=apps/my-app --release --abis=arm64-v8a # .apk
npx lupine-native ios     --app=apps/my-app --release --device --team=ABCDE12345
npx lupine-native macos   --app=apps/my-app --release
npx lupine-native windows --app=apps/my-app --release
npx lupine-native web     --app=apps/my-app --release
```

每次发布增加 `lupineNative.build`，并修改 `version`。

## Android 签名

`lupineNative.android.signing` 指向一个属性文件，路径相对于它自己。**不要提交到仓库**：

```ini
storeFile=my-release.keystore
storePassword=...
keyAlias=my-app
keyPassword=...
```

```bash
keytool -genkeypair -v -keystore my-release.keystore -alias my-app -keyalg RSA -keysize 2048 -validity 10000
```

没有设置时用调试密钥签名，只能自己试用。

## iOS, macOS

- `--device --team=<id>` 用这台 Mac 上已有的证书和描述文件签名；`--provision` 让 Xcode 向 Apple 登记。
- App Store：在 `dist/native/<应用>/ios/build-device` 里有生成的 Xcode 工程，用它 Archive 并上传。
- 隐私说明和其他 Info.plist 项写在 `lupineNative.ios.plist`，能力写在 `entitlements`。
- macOS 的程序在构建后用 `codesign` 和 `notarytool` 签名、公证。

## Windows

`--release` 把字节码和应用的资源（图片、字体、音视频、网页）放进 exe，运行时直接从 exe 里读，不解压到磁盘；`--no-one-file` 则放在 exe 旁边。

动态库不放进 exe：把库写到磁盘再加载，杀毒软件会当成恶意程序。所以 exe 旁边可能还有 `hermes.dll`（只在 `--hermes=prebuilt` 时；默认 Hermes 链接在 exe 里）、`WebView2Loader.dll`（有 `<WebView>` 的应用）、插件的 dll 和 `windows.files` 的文件。一起压缩分发，或交给安装程序制作工具。不需要运行库。

插件 `onnx` 会带上 VC++ 运行库的 4 个 dll（微软官方的包，允许随程序分发）：干净的 Windows 里没有它们，`onnxruntime.dll` 就加载不了。

放进 exe 能防止随手替换，不是加密；给 exe 签名，改动后签名就会失效。

## 商店与渠道的变体

`variants` 里的设置替换同名的设置；代码里用 `APP_VARIANT` 区分：

```json
"lupineNative": {
  "id": "com.example.myapp",
  "plugins": { "wechat": { "appId": "..." } },
  "variants": {
    "googleplay": { "plugins": { "purchases": {} } },
    "demo": { "id": "com.example.myapp.demo", "title": "My App Demo" }
  }
}
```

```bash
npx lupine-native android --app=apps/my-app --release --bundle --variant=googleplay
```

```ts
const payBy = APP_VARIANT === 'googleplay' ? 'store' : 'wechat';
if (process.env.NODE_ENV === 'development') console.log(payBy); // 不是发布版时
```

`--id=com.example.myapp.test` 得到可以和正式版并存的测试版。
