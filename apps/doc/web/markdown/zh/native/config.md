---
title: 配置参考
---

# 配置参考

## 应用的 package.json

应用的所有设置都在它的 `package.json` 的 `lupineNative` 里；版本号是 `version`。

```json
{
  "name": "my-app-app",
  "version": "1.2.0",
  "lupineNative": {
    "name": "MyApp",
    "title": "My App",
    "id": "com.example.myapp",
    "build": 12,
    "entry": { "native": "src/index.native.tsx", "test": "src/index.test.tsx", "web": "src/index.web.tsx" },
    "scheme": "myapp",
    "icon": "assets/icon.png",
    "splash": { "image": "assets/logo.png", "backgroundColor": "#1677ff" },
    "orientation": "portrait",
    "window": "1200x800",
    "permissions": ["camera", "microphone", "location", "notifications"],
    "plugins": { "wechat": { "appId": "wx0000000000000000" } },
    "modules": "native",
    "variants": { "demo": { "id": "com.example.myapp.demo", "title": "My App Demo" } },
    "android": { "signing": "../keys/android.properties" },
    "ios": { "plist": { "NSCameraUsageDescription": "用来扫码" }, "entitlements": {} },
    "macos": { "plist": {}, "entitlements": {}, "files": { "tools": "bin/macos" } },
    "windows": { "files": { "tools": "bin/windows" }, "webp": true }
  }
}
```

| 键 | 默认值 | 含义 |
| --- | --- | --- |
| `name` | `LupineApp` | 程序的文件名：只用字母和数字 |
| `title` | `name` | 图标下方和标题栏里显示的名字 |
| `id` | `com.example.lupine` | bundle id（Apple）、applicationId（Android） |
| `build` | 1 | 构建号：versionCode、CFBundleVersion；`lupine-native bump` 会把它加一 |
| `entry` | | 入口文件：`native`（iOS、Android、macOS、Windows）、`test`（供 `--test` 使用）、`web` |
| `scheme` | 由 `id` 生成 | `scheme://...` 链接会打开应用，见 [导航](navigation) 里的 `onURL` |
| `icon` | | 一张正方形 PNG，最好 1024 像素；各平台需要的图标都由它生成 |
| `splash` | | 应用启动时显示：`image`、`backgroundColor` |
| `orientation` | 横竖都可以 | 手机上固定为 `portrait` 或 `landscape`；iPad 总是可以旋转 |
| `window` | | 桌面上窗口的初始大小，例如 `"1200x800"` |
| `permissions` | | 见下文 |
| `httpHosts` | | 没有 `https` 的域名（包括子域名），例如 `["old.example.com"]`；除此之外，发布版应用只能访问 `https`（Android、iOS、macOS） |
| `plugins` | | [插件](plugins) 和它们的选项 |
| `modules` | | 应用自己的 [C++ 代码](cpp-modules) 所在的文件夹 |
| `engine` | `hermes` | `quickjs`：改用 QuickJS（iOS、macOS、Windows） |
| `hermes` | `source` | `prebuilt`：使用 Meta 和 Microsoft 预编译的库，见 [快速上手](started) |
| `variants` | | 某个商店或某个版本专用的设置，用 `--variant` 选择，见 [发布](release) |
| `env` | | env 文件里不以 `WEB.` 开头、应用也要有的键，比如 `["CMS_PACK_KEY"]`（见下文） |
| `android.signing` | | 存放发布密钥信息的属性文件，见 [发布](release) |
| `harmony.signing` | `dist/cert/harmony/sign-release.json5` | DevEco Studio 的 `sign-config.json5`，见 [发布](release) |
| `ios`、`macos`：`plist`、`entitlements` | | 加到 Info.plist 和 entitlements 里 |
| `ios.privacy` | | 隐私清单里再加的理由：`{ "<类别>": ["<理由>"] }`（见 [发布](release)） |
| `macos`、`windows`：`files` | | `{ "文件夹": "源文件夹" }`：随程序一起发布的文件夹，见 [桌面](desktop) |
| `windows.webp` | | `true`：Windows 上可以显示来自网络的 WebP 图片。应用里有 `.webp` 文件时会自动加入解码器 |

### permissions

| 名字 | Android | iOS、macOS |
| --- | --- | --- |
| `microphone` | `RECORD_AUDIO` | 用途说明（总是有） |
| `camera` | `CAMERA` | 用途说明（总是有） |
| `photos` | | 保存到相册（总是有） |
| `location` | `ACCESS_FINE_LOCATION`、`ACCESS_COARSE_LOCATION` | 用途说明 |
| `notifications` | `POST_NOTIFICATIONS`、`RECEIVE_BOOT_COMPLETED` | |
| `backgroundAudio` | `FOREGROUND_SERVICE`、`FOREGROUND_SERVICE_MEDIA_PLAYBACK`、`WAKE_LOCK` 和一个服务 | `UIBackgroundModes`：`audio` |
| `biometrics` | `USE_BIOMETRIC` | Face ID 用途说明 |
| `motion` | | 用途说明 |

其他名字都当作 Android 权限，例如 `BLUETOOTH_CONNECT`。用途说明默认是英文（"MyApp uses your location."）；在 `ios.plist` / `macos.plist` 里写上你自己的文字。运行时用 `requestPermission` 申请权限（见 [设备功能](device)）。

## 项目的 lupine.json

`lupine-native` 会读取应用所在文件夹或其上级文件夹里的 `lupine.json`（lupine-build 的配置文件）中的三个键：

| 键 | 含义 |
| --- | --- |
| `nativeApp` | 项目里应用所在的文件夹，默认 `app`：`--app=my-app` 会找到 `apps/my-app/app` |
| `nativeOut` | 构建结果放在哪里，默认 `dist/native` |
| `markdownEntryPoints` | `{ indir, outdir }`：打包前先构建 lupine.press 网站的 Markdown（`doc-starter` 模板，`lupine.press/native`） |

## 命令

```text
lupine-native <web|macos|ios|android|windows> [选项]
```

| 选项 | 含义 |
| --- | --- |
| `--app=<文件夹或名字>` | 应用：一个 `package.json` 里有 `lupineNative` 的文件夹，或一个项目（`apps/<名字>` 和它的 `nativeApp`）；默认是当前文件夹 |
| `--out=<文件夹>` | 默认 `<nativeOut>/<package.json 的 name>/<平台>[-<variant>]` |
| `--run` | 构建后运行；iOS：在模拟器里；Android、iOS `--device`：安装并启动 |
| `--release` | 压缩并优化；用 `.env.production` 代替 `.env.development` |
| `--env=<文件>` | 把这个 env 文件的 `NODE_ENV` 和 `WEB.*` 放进 bundle（见下文） |
| `--variant=<名字>` | 使用 `lupineNative.variants.<名字>` 的设置；代码里是 `APP_VARIANT` |
| `--define=NAME=value` | bundle 里的一个常量（字符串），例如 `native-demo` 测试用的 `SUITE` |
| `--id=<id>` | 换一个应用 id，可以和正式版装在一起 |
| `--bump` | 构建前先升级版本号，和 `lupine-native bump` 一样 |
| `--install` | Android、iOS：安装到连接的设备；`--rebuild`、`--no-build`（没有构建时才构建）、`--in=<文件夹、.apk 或 .app>`（不构建） |
| `--serial=<id>` | 设备：它的 id（adb、udid）或名字的一部分 |
| `--device` `--team=<id>` `--provision` | iOS：为真机构建、负责签名的团队、让 Xcode 登记应用 id 和设备 |
| `--simulator=<名字或 udid>` | iOS：默认是已启动的那个 |
| `--abis=<列表>` | Android，默认 `arm64-v8a,x86_64` |
| `--bundle` | Android：生成供 Google Play 使用的 `.aab`，而不是 `.apk` |
| `--one-file`、`--no-one-file` | Windows：把字节码和资源放进 `.exe`；发布版默认这样做 |
| `--llvm-mingw=<文件夹>` | 在 Mac 或 Linux 上构建 Windows 程序时，使用另一个 llvm-mingw（或环境变量 `LLVM_MINGW`） |
| `--engine=quickjs` | 用 QuickJS-ng 代替 Hermes |
| `--hermes=source\|prebuilt` | 在本机编译 Hermes 并链接进程序（默认），或使用预编译的库 |
| `--aot` | 实验性：把 JavaScript 编译成机器码（Static Hermes）代替字节码，见 [JS 编译成机器码](../articles/js-machine-code) |
| `--watch` | 网页：源码改动后重新打包 |
| `--test` | 使用 `test` 入口并打开外壳的测试接口，见 [测试](testing) |
| `--jobs=<n>` | 并行编译数，默认 8 |

其他命令：

| 命令 | |
| --- | --- |
| `lupine-native test <macos\|ios\|android\|windows> --app=...` | 构建测试入口、运行并显示结果，见 [测试](testing) |
| `lupine-native bump --app=...` | `version` 1.1.0 → 1.1.1，`lupineNative.build` 加一 |
| `lupine-native icons --app=... [--out=<文件夹>]` | 用 `lupineNative.icon` 生成网站的 favicon、触屏图标和 `site.webmanifest`，放进 `web/assets`；并打印要加进 `web/src/index.html` 的 `<link>` 标签 |
| `lupine-native devices` | 连接的手机和平板（Android；在 Mac 上还有 iOS） |
| `lupine-native doctor [平台]` | 这台电脑还缺什么 |
| `lupine-native docker <android\|windows\|web> ...` | 在容器里做同样的构建 |
| `lupine-native hermes [--update[=版本\|tested]]` | Hermes 的版本，见 [快速上手](started) |

## env 文件和常量

bundle 里有这些常量（lupine-build 也给页面同样的常量）：

| 常量 | 值 |
| --- | --- |
| `process.env.NODE_ENV` | env 文件里的 `NODE_ENV`；没有时 `--release` 为 `production`，否则为 `development` |
| `APP_VARIANT` | `--variant`，没有时为 `''` |
| `APP_VERSION` | 应用 `package.json` 的 `version` |
| `APP_BUILD` | `lupineNative.build`（数字） |

```ts
declare const APP_VERSION: string;
if (process.env.NODE_ENV === 'development') console.log('调试版', APP_VERSION); // 生产版的 bundle 里没有这行
```

env 文件由 `--env=<文件>` 指定，否则 `--release` 时用 `.env.production`，不带时用 `.env.development`，在应用所在的文件夹及其上级中查找。格式和 lupine-build 相同（`KEY=value`、`#!import .env`）。以 `WEB.` 开头的键（以及只给某个应用的 `<lupine.json 的 name>.WEB.`）会放进 bundle，用 `webEnv` 读取：

```ts
import { webEnv } from 'lupine.native.core';

const base = webEnv('API_BASE_URL', ''); // WEB.API_BASE_URL；webEnv('API_PORT', 80) 返回数字
```

这些值是公开的：拿到应用的人都能读到。密钥要放在服务器的 `.env` 里，不要加 `WEB.`。在网站的页面里，服务器会发送它自己的 `WEB.*` 值，代替 bundle 里的值。

`lupineNative.env` 列出应用需要、但服务器不给浏览器的键，比如 `CMS_PACK_KEY`（lupine.cms 页面包的密钥）：原生应用的构建里有它们，用 `webEnv('CMS_PACK_KEY')` 读（`KEY:<lupine.json 里的名字>` 优先于 `KEY`），网页和小程序里永远没有。它们终究在应用里：把应用拆开的人能找到。

调用你的服务器 API 的应用需要知道服务器地址；网站不需要（它调用自己所在的服务器）。create-lupine 的项目为此准备了 `.env.mobile`：它导入 `.env`，并设置 `WEB.API_BASE_URL=https://your-server/`。用它构建商店版本：

```bash
npx lupine-native android --app=my-app --release --env=.env.mobile
```

## 导入文件

图片、声音、视频、字体和其他二进制文件导入后是一个地址（原生平台上是 `asset:/...`，网页上是页面旁边的 URL）；文本文件导入后是字符串。

```tsx
import { Image, Svg } from 'lupine.native.core';
import photo from './photo.jpg';
import logo from './logo.svg';

export const Pictures = () => (
  <>
    <Image src={photo} style={{ width: 120, height: 80 }} />
    <Svg markup={logo} style={{ width: 40, height: 40 }} />
  </>
);
```

| 导入为 | 扩展名 |
| --- | --- |
| 地址 | `png jpg jpeg webp gif mp3 m4a aac ogg wav mp4 ttf otf wasm bin onnx` |
| 文本 | `svg txt vjs html md` |

打包进应用的文件可以读取（`files.read('asset:/...')`），但不能写入。
