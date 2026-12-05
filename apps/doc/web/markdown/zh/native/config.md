---
title: 配置参考
---

# 配置参考

## package.json

应用的设置都在 `package.json` 的 `lupineNative` 里；版本号取自 `version`。

```json
{
  "name": "my-app",
  "version": "1.2.0",
  "lupineNative": {
    "name": "MyApp",
    "title": "My App",
    "id": "com.example.myapp",
    "build": 12,
    "scheme": "myapp",
    "icon": "assets/icon.png",
    "splash": { "image": "assets/logo.png", "backgroundColor": "#1677ff" },
    "permissions": ["camera", "microphone", "location", "notifications"],
    "entry": { "native": "src/index.native.tsx", "test": "src/index.test.tsx", "web": "src/index.web.tsx" },
    "plugins": { "wechat": { "appId": "..." } },
    "modules": "native",
    "window": "1200x800",
    "variants": { "store": { "id": "com.example.myapp.store" } },
    "android": { "signing": "keys/signing.properties" },
    "ios": { "plist": { "UIRequiresFullScreen": true }, "entitlements": {} },
    "macos": { "plist": {}, "files": { "tools": "bin/macos" } },
    "windows": { "files": { "tools": "bin/windows" } }
  }
}
```

| | |
| --- | --- |
| `name` | 程序的文件名，只用字母和数字 |
| `title` | 显示的名字，默认同 `name` |
| `id` | 应用 id（bundle id、applicationId） |
| `build` | 构建号（versionCode、CFBundleVersion），默认 1 |
| `scheme` | 打开应用的链接 `scheme://...`，默认由 `id` 得出 |
| `icon` | 一张正方形 PNG，最好 1024 像素；各平台需要的都由它生成 |
| `splash` | 启动画面：`image`、`backgroundColor` |
| `permissions` | 见下 |
| `entry` | 原生、测试、网页的入口文件 |
| `plugins` | [插件](plugins) 和它们的选项 |
| `modules` | 应用自己的 [C++ 代码](cpp-modules) 文件夹 |
| `window` | 桌面窗口的初始大小 |
| `variants` | 商店或渠道的变体，见 [发布](release) |
| `android.signing` | 签名文件，见 [发布](release) |
| `ios` `macos`：`plist` `entitlements` | 写进 Info.plist 和 entitlements 的值 |
| `macos` `windows`：`files` | 随程序带上的文件夹，见 [桌面](desktop) |
| `windows.webp` | `true`：Windows 上能读网络来的 WebP。应用自带 `.webp` 图片时自动加入解码器（libwebp），别的应用和别的平台不受影响 |

### permissions

`microphone` `camera` `location` `notifications` `biometrics` `motion` `photos`。其他名字当作 Android 权限（如 `BLUETOOTH_CONNECT`）。iOS 和 macOS 的用途说明有默认文字，用 `ios.plist` 换成自己的：

```json
"ios": { "plist": { "NSCameraUsageDescription": "扫描二维码" } }
```

## 命令行

```text
lupine-native <web|macos|ios|android|windows> [options]
```

| | |
| --- | --- |
| `--app=<目录>` | 应用，默认当前目录；也可以是 `apps/` 下的名字：`apps/<名字>/<nativeApp>`（其 `lupine.json` 的 `nativeApp`，默认 `app`），或 `apps/<名字>` |
| `--out=<目录>` | 输出，默认 `<nativeOut>/<应用>/<平台>[-<变体>]`；`nativeOut` 取自应用目录或其上层的 `lupine.json`（lupine-build 的配置），相对项目目录，默认 `dist/native` |
| `--run` | 构建后运行（手机：安装并运行） |
| `--install` | Android、iOS：装到连接的手机上。已有构建时可直接用（会询问，源码更新过会提示）；`--rebuild` / `--no-build` 不询问。只有一台设备就装到这台，多台会询问，或用 `--serial`。加 `--run` 同时启动 |
| `--in=<目录或文件>` | 配合 `--install`：另一个输出目录（`--out` 用过的），或 `.apk` / `.app`，不构建（也可写 `--install=<…>`） |
| `--bump` | 构建前先升级版本，见 `lupine-native bump` |
| `--release` | 发布版：压缩、字节码；用 `.env.production` 代替 `.env.development` |
| `--test` | 用 `entry.test`，并打开测试接口，见 [测试](testing) |
| `--variant=<名字>` | 用 `variants` 里的设置，代码里是 `APP_VARIANT` |
| `--env=<文件>` | lupine-build 的 env 文件，其中的 `NODE_ENV` 和 `WEB.*` 编进 bundle；默认 `--release` 时是 `.env.production`，否则 `.env.development`，在应用的文件夹或上层文件夹里找 |
| `--define=NAME=value` | 代码里的常量（字符串），例如 `apps/native-demo` 测试用的 `SUITE` |
| `--id=<id>` | 换一个应用 id，和正式版并存 |
| `--watch` | 网页：源码变化时重新打包 |
| `--device` `--team=<id>` `--provision` | iOS 真机、签名团队、让 Xcode 登记 |
| `--simulator=<名字>` | iOS 模拟器，默认已启动的 |
| `--serial=<id>` | 真机：设备 id（adb、udid）或名字的一部分 |
| `--abis=<列表>` | Android：默认 `arm64-v8a,x86_64` |
| `--bundle` | Android：生成 `.aab`（Google Play） |
| `--llvm-mingw=<目录>` | 在 Mac 或 Linux 上编译 Windows 程序时，不用自动下载的 llvm-mingw，用这里的（或环境变量 `LLVM_MINGW`） |
| `--engine=quickjs` | 用 QuickJS 代替 Hermes（iOS、macOS、Windows）：更小，JS 较慢；也可写在 `lupineNative.engine` |
| `--hermes=source` `--hermes=prebuilt` | Hermes 从源码编译、链接进程序（默认），或用编好的动态库，见[开始](started)；也可写在 `lupineNative.hermes` |
| `--one-file` `--no-one-file` | Windows：字节码和资源放不放进 exe；发布版默认放 |
| `--jobs=<n>` | 同时编译的数量，默认 8 |

其他命令：

```bash
npx lupine-native devices                    # 连接的手机和平板：Android 和（Mac 上的）iOS，显示 id、名字、状态
npx lupine-native bump --app=my-site         # 上架用：版本 1.1.0 -> 1.1.1，lupineNative.build + 1
npx lupine-native android --app=my-site --release --install   # 装到连接的手机上
```

代码里可以用这些常量（lupine-build 编译的页面里也一样）：

| | |
| --- | --- |
| `process.env.NODE_ENV` | env 文件的 `NODE_ENV`；没有 env 文件时 `--release` 是 `production`，否则 `development` |
| `APP_VARIANT` | `--variant`，没有时是 `''` |
| `APP_VERSION` | 应用 package.json 的 `version` |
| `APP_BUILD` | `lupineNative.build` |

```ts
if (process.env.NODE_ENV === 'development') console.log('调试版'); // production 编译时不在 bundle 里
```

`lupine.native.core` 的 `webEnv('API_BASE_URL', '')` 读取 env 文件里的 `WEB.*`（和 `<应用>.WEB.*`），和 `lupine.web` 的 `webEnv` 一样：这些是公开的，bundle 里有它们。在网站的页面里用服务器给的较新的值。

调用你服务器 API 的应用需要知道服务器地址，网站不需要（它调用自己所在的服务器）。create-lupine 的项目为此准备了 `.env.mobile`：它导入 `.env`，并设置 `WEB.API_BASE_URL=https://your-server/`。上架用的应用用它来编译：`npm run native -- android --app=my-app --release --env=.env.mobile`。

## 导入文件

图片、字体、音频、视频导入后是地址（原生 `asset:/...`，网页 URL）；`.svg` `.txt` 是文字。

```tsx
import { Image, Svg } from 'lupine.native.core';
import photo from './photo.jpg';
import logo from './logo.svg';

const Pictures = () => (
  <>
    <Image src={photo} style={{ width: 120, height: 80 }} />
    <Svg markup={logo} style={{ width: 40, height: 40 }} />
  </>
);
```

格式：`png jpg webp gif mp3 m4a aac ogg wav mp4 ttf otf bin`。
