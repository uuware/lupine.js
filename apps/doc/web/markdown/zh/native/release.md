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

## HarmonyOS 签名

HarmonyOS 只安装签过名的包。在 DevEco Studio 里给一个项目签名（Project Structure → Signing Configs），或者在 AppGallery Connect 里申请这些文件，然后一起放在 `dist/cert/harmony`，不要提交到 git：

| | |
| --- | --- |
| `harmony.p12`、`material/` | 密钥，以及 DevEco Studio 加密密码用的材料（必须和密钥放在一起）：所有应用共用 |
| `debug.cer`、`release.cer` | 两张证书：所有应用共用 |
| `<包名>-debug.p7b` | 装到自己手机上用的 Profile，里面登记了手机的 id |
| `<包名>-release.p7b` | 上架 AppGallery 和云手机用的 Profile；这样签名的包不能直接装到手机上（9568322） |
| `sign-debug.json5`、`sign-release.json5` | DevEco Studio 的 `sign-config.json5`；路径可以相对于这个文件，`{id}` 代表包名：`"profile": "{id}-debug.p7b"` |

```bash
npx lupine-native harmony --app=my-app --signing=debug --id=com.example.test   # 装到自己的手机上
npx lupine-native harmony --app=my-app --release --bundle                      # 上传 AppGallery Connect 的 .app，用 sign-release.json5
```

和 Android 的 keystore 不同，一个 Profile 只属于一个包名。试用多个应用时，一个测试包名就够了：用 `--id` 让每个应用都以它构建（在手机上后装的会替换先装的）。只有要上架的应用才需要自己的发布 Profile。`--signing` 和 `lupineNative.harmony.signing` 也接受任何 `sign-config.json5` 的路径。

## iOS、macOS

- `--device --team=<id>` 用这台 Mac 上已有的证书和描述文件签名；`--provision` 让 Xcode 向 Apple 登记应用 id 和设备。team 也可以用环境变量 `LUPINE_TEAM` 给。
- 隐私用途说明和其他 Info.plist 项写在 `lupineNative.ios.plist`（`macos.plist`）里，能力写在 `entitlements` 里。插件会加上它们自己需要的项。
- Info.plist 里 `ITSAppUsesNonExemptEncryption` 是 false（HTTPS 和系统自带的加密属于豁免），所以每次上传时 App Store Connect 不再问出口合规的问题。自己实现了加密的应用在 `ios.plist` 里把它设成 `true`。
- iOS 应用自动带上 App Store 要求的隐私清单 `PrivacyInfo.xcprivacy`，写明 lupine.native.core 用到的 API 的理由（`localStorage` 用的 UserDefaults、文件时间戳、启动以来的时间）。插件会加上自己的；应用用 `lupineNative.ios.privacy` 再加：`{ "NSPrivacyAccessedAPICategoryDiskSpace": ["E174.1"] }`。
- macOS 程序在构建后用 `codesign` 和 `notarytool` 签名并公证。`macos.files` 里的可执行文件，构建时会做临时签名（ad hoc）。

## App Store 和 TestFlight

```bash
npx lupine-native ios --app=my-app --ipa --release --device --team=ABCDE12345 --env=.env.mobile   # archive，.ipa
npx lupine-native ios --app=my-app --upload                                                        # 上传到 App Store Connect
```

- `--ipa` 会 archive 并导出给 App Store Connect 的 `<nativeOut>/<应用>/ios/<名字>-<版本>-<build>.ipa`。第一次加上 `--provision`：Xcode 会用 Xcode → Settings → Accounts 里的账号生成发布证书和 App Store 的描述文件。
- `--upload` 上传文件夹里最新的 `.ipa`（有 `--variant` 时是这个变体的文件夹）。处理几分钟后就出现在 TestFlight 里。
- 上传需要 App Store Connect 的 API key，放在项目的 `dist/cert` 里（别的文件夹：`--cert=<文件夹>`；`dist` 不进 git）：

```
dist/cert/AuthKey_<KEY_ID>.p8   App Store Connect → 用户和访问 → 集成 → App Store Connect API → 团队密钥：
                                +，权限选 App 管理；key 只能下载一次
dist/cert/appstore.json         { "keyId": "<KEY_ID>", "issuerId": "<密钥列表上方的 Issuer ID>" }
```

没有 key 时，用 Transporter（Mac App Store 里免费）上传 `.ipa`，或者在 Xcode 里（见下）：Product → Archive，然后 Distribute App。

## Xcode 和 Android Studio

```bash
npx lupine-native ios     --app=my-app --open --release --device --team=ABCDE12345
npx lupine-native android --app=my-app --open --release
```

- 第一次 `--open` 会生成项目（iOS 是 CMake 生成的 Xcode 项目，只配置不编译；Android 是 `<nativeOut>/<应用>/android/studio` 里的 Android Studio 项目）然后打开；以后直接打开。`--rebuild` 重新生成：`lupineNative` 改了（id、名字、版本、图标、权限、插件），或者要换 `--env`、`--variant` 时（项目里记着这些）。
- 在 Xcode 或 Android Studio 里每次编译之前，都会用同样的参数重新打包 JavaScript，所以 Run 和 Archive 用的总是最新的代码和资源；改了代码，在那边重新编译就行。
- Xcode 项目是 CMake 生成的：在 Xcode 里改的东西重新生成时会丢掉，设置要写在 `lupineNative` 里。Android Studio 里的 app 模块就是 lupine.native.core 里的 shell：改它的 Kotlin 或 C++ 就是改这个包本身。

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
