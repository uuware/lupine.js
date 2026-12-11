---
title: 热重载
---

# 热重载

`lupine-native dev` 先把应用构建一次，安装并启动。之后每当源文件改变，它就重新打包，手机、模拟器或桌面上的应用会自己加载新代码。整个应用用新代码重新启动：JS 引擎和所有视图都重新创建，应用在内存里的东西会丢失（已保存的数据还在）。

```bash
npm run dev                                                   # 网站的开发服务器（lupine-build --dev=1）
npx lupine-native dev macos --app=my-app                      # 也可以：windows（Mac 上用 wine）、ios（模拟器）
npx lupine-native dev ios --device --team=<team> --app=my-app # USB 连接或同一 Wi-Fi 下的 iPhone
npx lupine-native dev android --app=my-app                    # USB 连接的手机或模拟器
```

## 原理

- **网站的开发服务器。** `lupine-native dev` 把每个新构建发给 `lupine-build --dev=1` 运行的服务器（env 文件里的 `HTTP_PORT`，`/debug/native`），带着 `DEV_TOKEN`，并且只从本机发送。服务器通过它的 `/debug` WebSocket 通知应用，并把构建交给它们。env 文件里没有 `DEV_TOKEN` 时什么都不会发送。服务器或 API 的改动只会刷新网页，不会让原生应用重载：只有它们自己的包变了，它们才会拿到新构建。
- **应用怎样找到服务器。** Android：通过 `adb reverse`，手机把这个端口当作自己的 `127.0.0.1`。iOS 模拟器、macOS、wine 下的 Windows：`127.0.0.1`。iPhone：这台电脑的所有地址，包括局域网里的和 USB 线上的（`169.254.x.x`），应用用第一个能连上的（iOS 会询问一次是否允许使用本地网络）。其他地址：`--host=`（多个用逗号分开）。其他端口：`--port=`。
- **单独的构建。** 它的 id 是 `<id>.dev`，名字是 `<name> Dev`，所以能和正式版并存。有些功能只能用正式 id（用平台账号登录、内购、推送通知）：`--id=<正式 id>` 会在那台设备上替换掉正式版。
- **只在开发构建里。** 加载新代码的部分只在 `lupine-native dev` 时编译进去（C++ 里的 `LUPINE_DEV`，包里应用前面多一个模块）。其他构建里完全没有这些代码。

## 速度

从保存文件到应用运行新代码的时间，用演示应用（3.5 MB JavaScript）在一台 Intel Mac 上测得：

| | Hermes（默认） | `--engine=quickjs` |
| --- | --- | --- |
| macOS | 1.8 - 2.2 秒 | 0.5 - 0.7 秒 |
| iPhone XR（USB） | 2.0 - 2.1 秒 | 0.6 - 0.7 秒 |
| Android 手机（USB） | 2.1 - 2.3 秒 | 0.8 - 1.0 秒 |

用 Hermes 时，大部分时间花在电脑上的 Hermes 编译器（3.5 MB 约 1.5 秒，换编译选项也没用）：应用里的引擎只能运行字节码。esbuild 约 0.2 秒，传到应用 0.05 - 0.2 秒（gzip），应用重新启动 0.05 - 0.3 秒。文件一改马上就会发现（由系统通知）。

`--engine=quickjs` 最快：应用直接拿到 JavaScript，由 QuickJS 读取（手机上 0.2 - 0.3 秒）。但正式版运行的是 Hermes：发布前要用 Hermes 试一遍。两种引擎各有自己的原生构建，切换时会重新构建。

## 错误

构建失败（esbuild、Hermes 编译器）时，错误会显示在应用屏幕上，盖在原来的内容上面，直到下一次构建成功。应用抛出的错误（包括启动时）也一样显示；点一下就关闭。行号对应构建目录（`dist/native/<app>/<platform>-dev`）里的 `app.js`，路径在错误信息里。

## 需要重新安装的情况

运行期间原生部分不会改变：改了 `package.json` 里的 `lupineNative`、插件、C++，或者应用当作资源导入的文件（图片、声音），需要重新运行 `lupine-native dev`。资源变了时它会提示。

## 选项

| 选项 | |
| --- | --- |
| `--device` | iOS：真机而不是模拟器（需要 `--team=<id>`）；用 `--serial=<udid 或名字>` 选择 |
| `--serial=` | Android：哪台手机或模拟器 |
| `--id=` | 其他应用 id；用正式 id 时会替换正式版 |
| `--engine=quickjs` | 最快的重载（见「速度」） |
| `--host=`、`--port=` | 应用在哪里找开发服务器 |
| `--env=` | 其他 env 文件（默认是应用目录或上级目录里的 `.env.development`） |
