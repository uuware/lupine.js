---
title: 开始
---

# 开始

## 每个平台需要什么

先问问这台电脑缺什么、怎么装：

```bash
npx lupine-native doctor            # 所有平台
npx lupine-native doctor android    # 只看一个
```

构建前也会自动检查，缺什么就列出来。不用手动设路径：Android SDK、Android Studio 自带的 JDK、Visual Studio 装在哪里都会自动找到。

| | |
| --- | --- |
| 网页 | Node.js 20+ |
| macOS | Mac，Xcode 命令行工具，CMake 3.22+，git |
| iOS | Mac，Xcode，CMake 3.22+，git |
| Android（任何电脑） | Android SDK 和 NDK 27.1.12297006，JDK 17+，git；CMake 和 Ninja 用 SDK 自带的就够 |
| Windows 程序，在 Mac 或 Linux 上 | CMake 3.22+，git；编译器（llvm-mingw，本机程序）第一次构建时自动下载。在 Mac 上这是最方便的方式：不用虚拟机，也不用 Docker；`--run` 用 Wine 直接打开 `.exe` |
| Android 和 Windows，用 Docker | 只要 Node.js 和 Docker（[Docker Desktop](https://www.docker.com/products/docker-desktop)，或 OrbStack、Colima 等兼容的）：`npx lupine-native docker android --app=...`（或 `windows`）在容器里编译，SDK、NDK、JDK、CMake 都在容器里。镜像只做一次（约 4 GB），编好的引擎留在卷 `lupine-native-cache` 里：第一次约 20 分钟，以后和不用 Docker 差不多（一个应用 20 秒）。容器没有屏幕：apk 用 `adb install` 安装，`.exe` 用 Wine 打开 |
| Windows 程序，在 Windows 上 | Visual Studio 的 C++（只装 Build Tools 也行），CMake 3.22+，git |

实测过：Mac 上五个平台都能编；Windows 11 上从零安装 Node、git、CMake、Visual Studio Build Tools 2022、JDK 17 和 Android SDK 后，能编 Windows 版和 Android 版。Linux（Docker、Debian 12）上能编 Android 和 Windows。不需要 Python。

## 创建应用

`create-lupine` 用模板创建项目。每个模板都是 iOS、Android、macOS、Windows 和 web 的应用，并带着它的网站：

```bash
npx create-lupine@latest my-app     # fullstack-note、responsive-starter、fullstack-starter、doc-starter 或 cv-starter
cd my-app
npm install
npx lupine-native doctor            # 缺什么、怎么装
npm run native -- macos --app=my-app --run
```

或者在仓库里复制一个模板（其他所有功能见 `apps/native-demo`）：

```bash
git clone https://github.com/uuware/lupine.js.git
cd lupine.js
npm install
cp -R apps/lupine-template-fullstack-note apps/my-app     # 或者没有后端的 apps/lupine-template-responsive-starter
```

项目和仓库里的其他应用一样，应用本身在 `app/`，服务器需要的部分在它旁边：

| 文件夹 | |
| --- | --- |
| `app/` | 应用：带 `lupineNative` 的 `package.json`、`src/`、`tsconfig.json` |
| `web/` | 网站的页面；`web/src/index.tsx` import 应用的 web 版，两者编译成一个 bundle |
| `api/` | 应用在服务器上的 API（路由在 `/api` 下）；没有它时用 lupine-build 默认的服务器（网站文件和服务器渲染的页面） |
| `lupine.json` | `npm run dev` 编译的内容：带应用的页面、API。`"nativeApp": "app"` 让编译用上 lupine.native 需要的设置：`.web.tsx` 优先、文件的 loader、常量 |

复制的话，修改 `lupine.json` 里的名字（`"name"`）以及 `apps/my-app/app/package.json`（create-lupine 会自己改；全部设置见 [配置](config)）：

```json
{
  "name": "my-app",
  "version": "1.0.0",
  "private": true,
  "lupineNative": {
    "name": "MyApp",
    "title": "My App",
    "id": "com.example.myapp",
    "entry": {
      "native": "src/index.native.tsx",
      "test": "src/index.test.tsx",
      "web": "src/index.web.tsx"
    }
  },
  "dependencies": {
    "lupine.native.components": "^1.0.0",
    "lupine.native.core": "^1.0.0"
  }
}
```

应用本身在 `app/src/app.tsx`，入口负责启动它：

```tsx
// src/index.native.tsx
import { runApp } from 'lupine.native.core/native';
import { App } from './app';

runApp(App);
```

```tsx dom
// src/index.web.tsx：AppPage 是网站的页面（web/src/index.tsx）；lupine-native web 调用 start
import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/web';
import { App } from './app';

export const followAddress = () => router.followUrl(); // 地址栏跟着应用的页面走

export const AppPage = () => {
  if (!serverRequest()) onCleanup(followAddress());
  return (
    <View style={{ height: '100%' }}>
      <App />
    </View>
  );
};

export const start = (container: HTMLElement) => {
  const stop = followAddress();
  const dispose = runApp(App, container);
  return () => (dispose(), stop());
};
```

`tsconfig.json` 里没有 `dom`，误用浏览器接口时编辑器就会提示：

```json
{
  "compilerOptions": {
    "target": "es2020",
    "lib": ["es2020"],
    "types": [],
    "jsx": "react-jsx",
    "jsxImportSource": "lupine.native.core",
    "module": "esnext",
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true
  },
  "include": ["src"],
  "exclude": ["src/index.web.tsx"]
}
```

## 运行

在仓库根目录用 `npm run native -- ...`，在自己的项目里用 `npx lupine-native ...`，参数相同：

```bash
npm run native -- web     --app=apps/my-app --watch
npm run native -- macos   --app=apps/my-app --run
npm run native -- ios     --app=apps/my-app --run
npm run native -- android --app=apps/my-app --run
npm run native -- windows --app=apps/my-app --run
```

结果在 `dist/native/<应用>/<平台>`。

网站和应用一起（页面、API）：在 `.env` 的 `APPS` 里加上 `my-app`，写上 `DOMAINS:my-app=my-app.app.localhost`，然后 `npm run dev`，打开 http://my-app.app.localhost:11080/。地址栏跟着应用的页面走（`/me`），服务器渲染 `web/src/index.tsx` 里的页面。上面的 `web` 只生成应用自己的静态页面，地址栏不跟着变。

### JS 引擎

第一次构建某个平台时，会从源码编译 Hermes（四核电脑约 10 分钟，小虚拟机里要半小时，只有这一次，需要的就是上面列的那些），当前用户的所有项目共用：Mac 在 `~/Library/Caches/lupine-native`，Windows 在 `%LOCALAPPDATA%\lupine-native`，Linux 在 `~/.cache/lupine-native`（`LUPINE_DEPS` 可以换目录；在本仓库里是 `lupine.native.core/.deps`）。它静态链接在程序里，以后打包只要链接，几秒钟。程序里没有脚本编译器，只运行字节码，所以调试版也先编成字节码；没有 `eval` 和 `Intl`（日期、排序、大小写按系统的语言）。

`--hermes=prebuilt` 用 Meta 和微软编好的动态库，不用等，程序大一些。

编译器 `hermesc` 和引擎必须是同一个版本，所以它们一起选定：新环境用**最新的稳定版**（所有平台都有的 `hermes-v…` 标签，不是分支），记在上面目录的 `hermes.json`，以后不会自己变。构建时会显示现在是哪个版本、这里完整测试过的是哪个。别人用什么版本没有关系，字节码和引擎在同一个程序里。

```bash
npx lupine-native hermes                           # 现在的、测试过的、最新的版本
npx lupine-native hermes --update                  # 换成最新的稳定版
npx lupine-native hermes --update=tested           # 换成测试过的：最新的编译不过时用
npx lupine-native hermes --update=260318099.0.9    # 换成指定的；团队统一版本可以用环境变量 LUPINE_HERMES
```

| 用于 | 来源 |
| --- | --- |
| 源码（四个平台） | GitHub `facebook/hermes` 的标签 `hermes-v…`，按提交的哈希核对 |
| `hermesc`（macOS、Linux、Windows） | npm `hermes-compiler`，sha512 |
| llvm-mingw（在 Mac 或 Linux 上编译 Windows 程序） | GitHub `mstorsjo/llvm-mingw`，sha256 |
| `prebuilt`：iOS、macOS / Android | Maven `hermes-ios`，sha256 / `hermes-android` |
| `prebuilt`：Windows | NuGet `Microsoft.JavaScript.Hermes`：微软的版本号不同，按字节码的版本挑选，见 `bin/deps.js` |

## 用 Wine 运行 Windows 程序

在 Mac 或 Linux 上，`--run` 会用 Wine 启动。第一次会建一个单独的环境 `~/.wine-lupine`，并把 Windows 的字体（Segoe UI、微软雅黑）换成本机有的字体，所以中文能正常显示；设了 `WINEPREFIX` 就用你指定的。在真 Windows 上不需要这些。

## 真机

```bash
# iPhone: 设备的 udid 或名字，Apple 开发团队
npm run native -- ios --app=apps/my-app --run --device --team=ABCDE12345 --serial=<udid>
# 第一次：让 Xcode 登记应用 id 和设备
npm run native -- ios --app=apps/my-app --device --team=ABCDE12345 --provision
# Android: adb devices 里的名字
npm run native -- android --app=apps/my-app --run --serial=<id> --abis=arm64-v8a
```

`console.log` 的输出在终端里（Android 用 `adb logcat -s lupine`）。

## 平台专用的文件

`name.ios.tsx` 优先于 `name.native.tsx`，再优先于 `name.tsx`；网页是 `name.web.tsx`。少量差异用 `Platform`：

```tsx
import { Platform } from 'lupine.native.core';

const padding = Platform.OS === 'web' ? 0 : 8;
const text = Platform.select({ ios: 'iPhone', android: 'Android', default: '其他' });
```
