---
title: 快速上手
---

# 快速上手

## 创建应用

`create-lupine` 的每个模板都是一个可以在 iOS、Android、macOS、Windows 和网页上运行的应用，并带有它的网站：

```bash
npx create-lupine@latest my-app     # 选择模板：fullstack-note、responsive-starter、fullstack-starter、doc-starter、cv-starter
cd my-app
npm install
npx lupine-native doctor            # 这台电脑还缺什么，以及怎么安装
npm run run-mac                     # 在这台 Mac 上运行应用；还有 run-ios、run-android、run-exe
npm run dev                         # 带有应用的网站
```

项目里为应用准备了这些脚本（`--app=my-app` 会找到 `apps/my-app/app`）：

| 脚本 | 命令 |
| --- | --- |
| `run-mac` | `lupine-native macos --run --app=my-app` |
| `run-exe` | `lupine-native windows --run --app=my-app`（在 Mac 或 Linux 上用 Wine 运行） |
| `run-ios` | `lupine-native ios --install --run --app=my-app`：安装到连接的 iPhone |
| `run-android` | `lupine-native android --install --run --app=my-app`：安装到连接的手机或正在运行的模拟器 |
| `build-android` | `lupine-native android --release --app=my-app` |
| `bump` | `lupine-native bump --app=my-app`：下一个版本号，见 [发布](release) |
| `icons` | `lupine-native icons --app=my-app`：用应用图标生成网站的图标 |
| `native` | `lupine-native` 本身：`npm run native -- ios --app=my-app --run`（模拟器） |

在 lupine.js 仓库里，对应的写法是 `npm run native -- <平台> --app=<apps/ 下的名字> ...`，例如 `npm run native -- macos --app=native-demo --run`。

## 各平台需要什么

```bash
npx lupine-native doctor            # 所有平台
npx lupine-native doctor android    # 只看一个平台
```

构建开始前也会先检查，并说明缺少什么。不需要手动设置 PATH：Android SDK、Android Studio 自带的 JDK 和 Visual Studio 都会在它们的安装位置被找到。

| 平台 | 需要 |
| --- | --- |
| 网页 | Node.js 20+ |
| macOS | Mac、Xcode 命令行工具、CMake 3.22+、git |
| iOS | Mac、Xcode（带 iOS 模拟器）、CMake 3.22+、git |
| Android（任何电脑） | 带 NDK 27.1.12297006 的 Android SDK、JDK 17+（Android Studio 自带）、git。SDK 里的 CMake 和 Ninja 就够了 |
| Windows，在 Mac 或 Linux 上 | CMake 3.22+、git；编译器（llvm-mingw）在第一次构建时自动下载。`--run` 用 Wine 打开 `.exe`（`brew install --cask wine-stable`、`sudo apt install wine`） |
| Windows，在 Windows 上 | 带“使用 C++ 的桌面开发”的 Visual Studio（Build Tools 即可）、CMake 3.22+、git |
| Android 和 Windows，用 Docker | 只需要 Node.js 和 Docker：`npx lupine-native docker android --app=my-app`（或 `windows`、`web`）在一个装有 SDK、NDK、JDK 和 CMake 的容器里构建。镜像只做一次（约 4 GB）；构建产物保存在卷 `lupine-native-cache` 里。容器没有屏幕：用 `adb install` 安装 apk，用 Wine 打开 `.exe` |

不需要 Python。iOS 和 macOS 只能在 Mac 上构建。

## 项目结构

```text
apps/my-app/
  app/            应用：package.json（含 "lupineNative"）、tsconfig.json、src/
  web/            网站：web/src/index.tsx 导入应用的网页版（同一个 bundle）
  api/            服务器的 API（/api 下的路由）；只有 fullstack 模板才有
  lupine.json     lupine-build 构建什么；"nativeApp": "app" 和 "nativeOut": "dist/native" 供 lupine-native 使用
```

`app/package.json`（全部设置见 [配置参考](config)）：

```json
{
  "name": "my-app-app",
  "version": "0.1.0",
  "private": true,
  "lupineNative": {
    "name": "MyApp",
    "id": "com.example.myapp",
    "entry": {
      "native": "src/index.native.tsx",
      "test": "src/index.test.tsx",
      "web": "src/index.web.tsx"
    }
  },
  "dependencies": {
    "lupine.native.components": "^1.1.0",
    "lupine.native.core": "^1.1.0"
  }
}
```

create-lupine 会设置 `name` 和 `id`（`com.example.<项目名>`）；第一次发布前把 id 改成你自己的。

应用本身在 `app/src/app.tsx`；入口文件负责启动它：

```tsx
// src/index.native.tsx：iOS、Android、macOS、Windows
import { runApp } from 'lupine.native.core/native';
import { App } from './app';

runApp(App);
```

```tsx dom
// src/index.web.tsx：AppPage 是网站的页面（web/src/index.tsx）；start 供 `lupine-native web` 使用
import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/web';
import { App } from './app';

// 地址栏显示应用当前的页面（/me），浏览器的前进后退在应用里移动
export const followAddress = () => router.followUrl();

export const AppPage = () => {
  if (!serverRequest()) onCleanup(followAddress());
  return (
    <View style={{ height: '100%' }}>
      <App />
    </View>
  );
};

// 不带网站的应用：lupine-native web 把它放进 document.body
export const start = (container: HTMLElement) => runApp(AppPage, container);
```

`tsconfig.json` 里没有 `dom`，所以编辑器会把浏览器函数标为错误；只有网页入口可以使用它们：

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

```bash
npx lupine-native macos   --app=my-app --run
npx lupine-native windows --app=my-app --run
npx lupine-native ios     --app=my-app --run       # 已启动的模拟器（没有就启动一个）；--simulator=<名字>
npx lupine-native android --app=my-app --run       # 连接的手机或模拟器；有多个时用 --serial=<id>
npx lupine-native web     --app=my-app --watch     # 只有应用的静态页面
```

结果在 `<nativeOut>/<app/package.json 的 name>/<平台>`，例如 `dist/native/my-app-app/macos`。`console.log` 的输出显示在终端里（Android 上也可以用 `adb logcat -s lupine`）。

带有应用的网站（服务器渲染的页面和 API）用 `npm run dev`，见 [网页与 SSR](web-target)。

## 在真机上

```bash
npx lupine-native devices                                    # 连接的手机和平板，带 id 和名字
npx lupine-native android --app=my-app --install --run       # 构建（或使用上次的构建）并安装
npx lupine-native ios --app=my-app --install --run --team=ABCDE12345
npx lupine-native ios --app=my-app --device --team=ABCDE12345 --provision   # 第一次：让 Xcode 登记应用 id 和设备
```

- `--install` 在构建之前选择设备：只有一台就用它，或用 `--serial=<id 或名字的一部分>` 指定，否则会询问。已有构建时会问是否直接使用（源码更新过会提示）；`--rebuild` 和 `--no-build` 可以事先回答（`--no-build` 只在还没有构建时才构建）。
- iOS 用这台 Mac 上已有的证书和描述文件签名（`--team`）；不带 `--team` 时，真机构建不签名。
- Android：`--abis=arm64-v8a` 只为手机构建（默认 `arm64-v8a,x86_64`，后者用于模拟器）。如果安装时报 `INSTALL_FAILED_UPDATE_INCOMPATIBLE`，说明手机上的应用用了另一个密钥签名：先卸载它。

## 只给某个平台的文件

`name.ios.tsx` 优先于 `name.native.tsx`（四个原生平台共用），后者又优先于 `name.tsx`；网页用 `name.web.tsx`。小的差别用 `Platform`：

```tsx
import { Platform } from 'lupine.native.core';

const padding = Platform.OS === 'web' ? 0 : 8; // 'ios' | 'android' | 'macos' | 'windows' | 'web'
const text = Platform.select({ ios: 'iPhone', android: 'Android', default: '其他' });
```

## JavaScript 引擎

每个平台的第一次构建会从源码编译 Hermes：在四个快核上大约 10 分钟，只需一次。编译结果供这个用户的所有项目共用，Mac 上在 `~/Library/Caches/lupine-native`，Windows 上在 `%LOCALAPPDATA%\lupine-native`，Linux 上在 `~/.cache/lupine-native`（环境变量 `LUPINE_DEPS` 可以指定别的文件夹）。之后的构建只做链接，几秒钟就好。程序只运行字节码，所以调试版也会编译成字节码；没有 `eval`，也没有 `Intl`（日期、排序和大小写跟随系统语言）。

`--hermes=prebuilt`（或在 `lupineNative` 里写 `"hermes": "prebuilt"`）改用 Meta 和 Microsoft 预编译的库：不用等待，但程序更大。

编译器 `hermesc` 和引擎必须是同一个版本，所以它们一起选定：新环境会选用在所有平台上通过了测试的版本（它的校验值写在 lupine.native.core 里），并写进那个文件夹里的 `hermes.json`；之后不会自己改变。

```bash
npx lupine-native hermes                           # 当前版本、测试过的版本和最新版本
npx lupine-native hermes --update                  # 最新的稳定版本
npx lupine-native hermes --update=tested           # 在所有平台上通过了测试的版本
npx lupine-native hermes --update=260318099.0.9    # 指定版本；团队里也可以用环境变量 LUPINE_HERMES
```

所有下载都会校验哈希：Hermes 来自 GitHub（`facebook/hermes`），`hermesc` 来自 npm（`hermes-compiler`），llvm-mingw 来自 GitHub（`mstorsjo/llvm-mingw`），预编译库来自 Maven 和 NuGet（见 `bin/deps.js`）。

## 用 Wine 运行 Windows 程序

在 Mac 或 Linux 上，`--run` 用 Wine 启动 `.exe`。第一次会建立一个专用环境 `~/.wine-lupine`，并用这台电脑上的字体代替 Windows 的字体（Segoe UI、Microsoft YaHei），这样中文才能正常显示；`WINEPREFIX` 可以指定别的环境。Wine 没有 Direct2D，WebView 和视频也不能用：发布前请在真正的 Windows 上试一试（见 [测试](testing)）。
