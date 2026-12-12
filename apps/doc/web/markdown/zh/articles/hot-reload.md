---
title: "原生应用的热重载：时间都花在哪了"
description: "lupine-native dev 在保存文件后，让真机 iPhone 或 Android 手机上的原生应用重新加载：QuickJS 0.6 - 0.9 秒，Hermes 约 2 秒。原理、在运行中的应用里要清掉什么、一台连不上的 iPhone，以及每一步的实测。"
---

# 真机热重载：我测了每一步，慢的不是网络

![保存文件，真机上的应用就运行新代码](/lupine.js/assets/doc/hot-reload/hot-reload.gif)

这是一台插着 USB 线的真 Android 手机。每次保存文件，手机上的应用就丢掉旧代码、运行新代码，**不到一秒**。语法错误直接显示在手机上，改好后自动消失。

[Lupine.js](https://github.com/uuware/lupine.js) 的原生应用用 TypeScript、signals 和 TSX 写，通过一个嵌入了 JavaScript 引擎（Hermes 或 QuickJS）的小型 C++ 运行时，驱动**真正的原生视图**（UIKit、Android Views、AppKit、Win32）。一份代码，跑在 iOS、Android、macOS 和 Windows 上（详见[五个平台](https://uuware.github.io/lupine.js/zh/articles/lupine-native-5-platforms)）。以前每次改代码都要重新原生构建、重新安装，最快也要半分钟。现在只要一个命令：

```bash
npx lupine-native dev ios --device --team=<team> --app=my-app   # 也可以：android、macos、windows
```

这篇文章讲它怎么工作、哪些地方比预想的难，以及测量每一步之后的发现：慢的地方并不在我以为的地方。

## 整体重载，而不是 HMR

「热重载」有两种。**热模块替换**（HMR）只换一个模块，保留应用的状态。**整体重载**用新代码把应用重新启动一遍。我们（至少现在）选了后者：

- **永远正确**。没有还拿着旧函数的闭包，没有指向已不存在组件的 signal，也没有 HMR 常见的「重启一下就好了」的问题。
- **简单到可以放心**：JavaScript 引擎和所有视图都重新创建；应用保存的东西（文件、设置）还在，内存里的东西没了。
- **足够快**：重载远不到一秒时，保留状态就没那么重要了。

## 一次重载怎样走完

![一次重载怎样走完](/lupine.js/assets/doc/hot-reload/flow-zh.png)

我们没有加新的服务器、端口或中转。Lupine.js 项目本来就为网站跑着一个开发服务器（`lupine-build --dev=1`），它有一个用来刷新网页的 WebSocket。`lupine-native dev` 直接用它：

1. 系统通知 CLI 有文件改了。esbuild 重新打包，Hermes 把它编译成字节码。
2. CLI 把构建发给开发服务器：`POST /debug/native`，只接受本机，并且要带项目的 `DEV_TOKEN`。
3. 服务器通过 `/debug` WebSocket 通知所有连着的应用：`{ message: "native", version }`。版本号是打包结果的哈希，同样的代码不会发第二次。
4. 应用下载构建（`GET /debug/native`，gzip），交给 C++ 运行时重载。

一个附带的好处：**服务器或 API 的改动只刷新网页**。原生应用只认一种消息，而且只在它自己的包变了时才有动作。

这些都不在正式版里。加载新代码的部分只在 `lupine-native dev` 时编译进去（C++ 里的 `LUPINE_DEV`，包里应用前面多一个模块）。dev 构建有自己的 id（`com.example.app.dev`），能和正式版同时装在手机上。

## 在不结束进程的情况下丢掉一个正在运行的应用

重启进程最省事，但慢，而且在手机上开发工具会断开。所以 C++ 运行时只丢掉 JavaScript 的世界，其他都保留。意外最多的就是这部分：

- **视图。** 全部删掉，包括 JavaScript 创建了、放在一边、从没显示过的。
- **声音、录音、子进程。** 每个原生模块有一个 `atReload` 钩子：音源停止并断开、录音结束、子进程结束。在华为上可以看到 AAudio 播放器从 `started` 变成 `stopped`。
- **引擎。** 销毁它会运行 finalizer，JavaScript 持有的原生句柄都会释放。
- **已经在路上的东西。** 这个最隐蔽。旧代码的计时器可能在重载**之后**才触发：它已经在平台的消息队列里了。旧代码发起的异步调用（读文件、网络请求）的回答也一样。

解决最后这个问题用了一个小技巧。运行时交给平台的每个编号（计时器、异步调用）都加一个偏移，每次重载换一个范围：

```cpp
// 每次重载，计时器和调用的编号换到一个新范围
constexpr int kSpan = 10000000;
base_ = base_ + kSpan < 2000000000 ? base_ + kSpan : kSpan;

host_.setTimer(base_ + id, ms);   // 平台看到的编号

void Runtime::fireTimer(int timer) {
  if (timer < base_) return;      // 重载之前那个应用的
  engine_->call("__lupineTimer", {double(timer - base_)});
}
```

新的 JavaScript 照样从 1 开始数计时器，平台永远不会看到重复的编号，旧应用留下的东西直接丢掉。运行时对象本身从不销毁，所以等待中的平台回调里捕获的 `this` 一直有效。

## 出错时，手机会告诉你

构建失败（esbuild 或 Hermes 编译器）和应用抛出的错误（包括启动时）都**显示在应用屏幕上**，盖在原来的内容上面。这个页面由 C++ 运行时画，不靠 JavaScript，所以 JavaScript 本身坏了时也能显示。点一下关闭，下一次构建成功后自动消失。

<img src="/lupine.js/assets/doc/hot-reload/error-macos.png" width="480" alt="macOS 上应用的错误，带调用栈">

行号目前对应构建目录里的 `app.js`，还不是你的 `.tsx` 文件；source map 已经在计划里。

## 一台连不上的 iPhone

Android 很简单：`adb reverse` 让电脑的端口变成手机自己的 `127.0.0.1`。iPhone 我用的是电脑在局域网里的地址。iOS 会问一次是否允许使用本地网络。点了**允许**，然后……什么都没有。应用的 WebSocket 卡了大约一分钟才失败。

- Mac 的防火墙是关的。
- 在 Mac 上 `curl` 同一个地址没问题。
- 服务器日志里根本没有来自手机的请求。

连接卡一分钟而不是被拒绝，说明数据包根本没送到。原来这台 iPhone **不在 Mac 的 Wi-Fi 上**。可它插着线，而线本身就是一个网络：为了开发工具，Mac 和用 USB 连接的 iPhone 会在一个小的 USB 以太网接口上拿到链路本地地址（这里是 `169.254.171.123` 和 `169.254.96.62`）。

所以现在 CLI 把电脑的所有地址都交给 iPhone 的 dev 构建（Wi-Fi 在前，USB 线在后），应用**同时连所有地址，用第一个连上的**：

```ts
const tries = servers.map((url) => new WebSocket(`${url.replace(/^http/, 'ws')}/debug/client`));
tries.forEach((ws, i) => {
  ws.onopen = () => {
    if (!trying) return;
    stop(ws); // 关掉其他的
    server = servers[i];
    ws.send(JSON.stringify({ message: 'native-version', key }));
  };
});
// 完全不回应的地址可能要一分钟才失败
const timer = setTimeout(() => trying && (stop(), retry()), 8000);
```

```text
[lupine-native] dev: com.example.app.dev loads new code from http://192.168.1.80:11080 or http://169.254.171.123:11080
[lupine] lupine-native dev: connected to http://169.254.171.123:11080
```

插着线或在同一个 Wi-Fi 下，现在都不用加参数。

## 两秒钟花在哪了？

都能用之后，iPhone 上一次重载大约 2 秒。还行，但我想知道时间去了哪里，所以现在每一步都会在日志里写出自己的耗时：

```text
[lupine-native] dev: version 59bc4df46605 (4638 KB; esbuild 203 ms, hermesc 1594 ms; sent in 81 ms) is on the server
[lupine] lupine-native dev: version 59bc4df46605, 4638 KB in 86 ms
[lupine] lupine-native dev: the app is loaded again (the old one gone in 5 ms, the new one started in 42 ms)
```

我用演示应用（3.5 MB JavaScript，包括 three.js）在一台 Intel Mac 上测了 Mac 应用、iPhone XR 和一台华为 Android 手机，两台手机都用 USB：

![一次重载的每一步](/lupine.js/assets/doc/hot-reload/chart-zh.png)

发现了这些：

**慢的不是网络。** 把 4.6 MB 字节码传到开发服务器、再传到手机，只要 0.01 - 0.2 秒。现在开发服务器把每个构建 gzip 一次（3.5 MB JavaScript 只要 30 ms，压到四分之一），各平台的 HTTP 客户端（NSURLSession、HttpURLConnection、WinHTTP）会自动解压。USB 上省 50 - 70 ms，Wi-Fi 上更多。不错，但不多。

**esbuild 的 watch 模式藏了最多 0.7 秒。** 它靠轮询文件系统而不是问系统，最近没改过的文件要保存后 0.4 - 0.7 秒才被发现。现在 CLI 用 `fs.watch`（FSEvents、inotify）监视源码目录，自己调用 `rebuild()`：每次都在 **45 - 100 ms** 内。打包结果没变时（你保存的文件应用没用到），编译器根本不运行。

**编译器占了四分之三。** 在这台 Mac 上，`hermesc` 编译 3.5 MB 要 1.5 - 1.6 秒，什么选项都改变不了：

| hermesc 选项 | 时间 |
|---|---|
| `-Og -g`（dev 原来用的） | 1.49 秒 |
| `-O0 -g` | 1.45 秒 |
| `-O0 -g0` | 1.42 秒 |
| `-Og -g -lazy` | 1.49 秒 |

它要单线程地解析整个包并生成代码。而且这一步没法挪到手机上：应用里的 Hermes 是 *lean* 版，只运行字节码，没有编译器。

**QuickJS 能直接读 JavaScript。** lupine.native 也可以嵌入 QuickJS 代替 Hermes。加上 `--engine=quickjs`，dev 构建直接发送 JavaScript 源码，由 QuickJS 在设备上解析：Mac 和 iPhone 上 0.2 秒，华为上 0.3 秒。这是最快的方式：

| | Hermes（默认） | `--engine=quickjs` |
|---|---|---|
| macOS | 1.9 - 2.2 秒 | 0.6 - 0.7 秒 |
| iPhone XR（USB） | 2.0 - 2.1 秒 | 0.6 - 0.7 秒 |
| Android 手机（USB） | 2.1 - 2.3 秒 | 0.8 - 1.0 秒 |

（先在 Mac 上编译成 QuickJS 字节码不划算：`qjsbc` 要 0.25 秒，比手机上省下的还多。）

代价是：正式版运行的是 Hermes。白天用 QuickJS 调布局、样式和逻辑没问题，但发布前要用 Hermes 试一遍。

## Node.js 的一个小意外

测量过程中还发现一个 bug。开发服务器重启后会丢掉内存里的构建，所以 CLI 监视着服务器，发现后会重新发送最新的构建。但这只是有时候管用。原因在 Node 22：

```js
const ws = new WebSocket('ws://127.0.0.1:11999'); // 那里没有服务
ws.onerror = () => console.log('error'); // 会打印
ws.onclose = () => console.log('close'); // 永远不会打印
```

连接被拒绝时只有 `error`，没有 `close`。所以在 `onclose` 里重连的监视器，第一次碰到服务器还没起来，就永远停了。现在两个事件都会触发（只一次）重连。

## 试一试

```bash
npm run dev                                            # 项目的开发服务器
npx lupine-native dev macos --app=my-app               # Mac 应用；也可以 windows（Mac 上用 wine）、ios（模拟器）
npx lupine-native dev android --app=my-app             # USB 连接的手机或模拟器
npx lupine-native dev ios --device --team=<team> --app=my-app --engine=quickjs   # 最快
```

新的图片或声音、新插件、C++ 的改动，仍然需要重新运行 `lupine-native dev`（资源变了时它会提示）。详见[热重载文档](https://uuware.github.io/lupine.js/zh/native/dev)。

接下来：错误页的 source map、保留状态的热模块替换，也许还有一个能在设备上编译的 dev 版 Hermes（React Native 就是这样做的），让 Hermes 也有 QuickJS 的速度。

- **GitHub**：[https://github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)
- **文档**：[https://uuware.github.io/lupine.js/zh/](https://uuware.github.io/lupine.js/zh/)

如果你也给原生的东西做过热重载，很想听听你遇到的难点。
