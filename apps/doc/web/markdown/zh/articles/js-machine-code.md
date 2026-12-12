---
title: "保护应用里的 JavaScript"
description: "手机和桌面应用的 JavaScript 就放在应用里。压缩、混淆、加密、字节码、原生模块、服务器、机器码：拆开应用的人分别能拿到什么，以及 lupine-native --aot 怎样把整个应用编译成机器码。"
---

# 保护手机和桌面应用里的 JavaScript：混淆、字节码，还是机器码？

如果你用 JavaScript 或 TypeScript 做了手机或桌面应用（React Native、Electron、Capacitor，或者其他嵌入 JavaScript 引擎的方案），你的代码就放在应用里。APK 和 IPA 都是 zip 文件，Electron 应用的代码在 `app.asar` 里，用对工具，几分钟就能把它们还原成可读的东西。

大部分代码被看到也无所谓。但有些代码就是产品本身：授权校验、应用给服务器请求签名的方式、游戏规则、付费功能、你花了几个月的算法。对这些代码，问题是：**我发布出去的东西，有多难被还原？**

这篇文章比较保护应用里 JavaScript 的几种常见手段，给出同一个函数在每种形式下的样子，然后介绍 [Lupine.js](https://github.com/uuware/lupine.js) 怎样用一个参数把应用的全部 JavaScript 编译成机器码。

## 同一个函数，四种发布形式

这是一个小函数，就是那种你可能不想让别人看到的逻辑：

```js
function checkLicense(key) {
  let sum = 0;
  for (let i = 0; i < key.length; i++) sum = (sum * 31 + key.charCodeAt(i)) % 1000003;
  return sum === 424242;
}
```

拆开应用的人看到的是什么，取决于它是怎么构建的：

![同一个函数的压缩、混淆、字节码和机器码形式](/lupine.js/assets/doc/aot/ways-zh.png)

1. **压缩**，大多数打包工具的默认输出：只少了局部变量名，别的都在。用代码格式化工具一处理，又能读了。
2. **混淆**（这里用 javascript-obfuscator）：名字被替换，字符串挪进编码过的表里，数字变成表达式，控制流被打散。看起来没法读，但它仍是 JavaScript：能在任何引擎里运行，能用调试器单步执行。反混淆工具能自动还原大半。而且有代价：198 字节变成了 4454 字节，运行也更慢。
3. **字节码**（React Native 的 Hermes `.hbc`，Electron 用 bytenode 生成的 V8 字节码）：没有源码文本，但函数名、属性名、每个常量和循环的结构都在，每个操作一条指令。两者都有反汇编和反编译工具，比如 Hermes 的 hermes-dec、V8 的 View8。
4. **机器码**：寄存器操作、类型检查和对引擎的调用。`1000003` 只剩一个 double 的位模式（`0x412E8486…`），还被拆成两条指令。已经没有 JavaScript 可以还原，要像拆任何原生程序一样去拆。

## 所有手段放在一起比较

| 手段 | 应用里有什么 | 怎样还原 | 代价 |
|---|---|---|---|
| 压缩的 bundle | 没有局部变量名的 JavaScript | 格式化工具 | 没有 |
| 混淆 | 名字、字符串、控制流都被编码的 JavaScript | 反混淆工具、调试器，几个小时 | 代码更大、更慢 |
| 加密的 bundle | 加密的 JavaScript，以及解密用的密钥 | 应用运行前必须解密：从内存里导出 | 启动时间 |
| 字节码 | 引擎的指令：名字、常量、结构 | 反汇编和反编译工具 | 没有（启动往往更快） |
| 原生模块 | 用 C、C++ 或 Rust 重写的部分是机器码 | 原生程序的逆向工程 | 两种语言、一层桥接，只保护重写的部分 |
| 服务器 | 什么都没有 | 无法还原 | 网络、延迟、服务器 |
| **把 JavaScript 编译成机器码** | 全部 JavaScript 都是机器码 | 原生程序的逆向工程 | 应用变大、构建变慢 |

前四种让代码保持为 JavaScript，或者离 JavaScript 只差一步。后三种是另一个级别。

**服务器**是唯一能真正保住秘密的地方，能把逻辑放在服务器上，就放在服务器上。但不是所有东西都能放过去：离线应用、游戏、任何需要立刻响应的东西。

**原生模块**能得到机器码，但要用另一种语言重写，两边保持同步，而且只保护重写过的部分。

**直接把 JavaScript 编译成机器码**，所有代码都得到同样级别的保护，你继续写 TypeScript。

继续之前说一句实话：在别人设备上运行的东西，没有永远的秘密。机器码把还原的成本从几分钟提高到熟练的人几天的工作量，这已经是客户端能做到的极限。API 密钥和密码，无论编译与否，都不该放进应用。

## Lupine.js 只要一个参数

Lupine.js 的原生应用是 TypeScript，通过一个嵌入了 JavaScript 引擎的小型 C++ 运行时，驱动真正的原生视图（UIKit、Android Views、AppKit、Win32）。默认情况下，`lupine-native` 在构建时把 JavaScript 编译成 Hermes 字节码。加上 `--aot`，JavaScript 就变成**该平台的机器码**，和周围的 C++ 一样链接进程序：

```bash
npx lupine-native android --app=my-app --release --aot
```

iOS、Android、macOS、Windows 都支持。源码不用改，构建的其他部分也不变。

上面那个函数在真实构建里的样子，字节码和机器码：

![同一个函数的 Hermes 字节码和机器码](/lupine.js/assets/doc/aot/decompile-zh.png)

没有了的：源码、局部变量名、作为数字的常量、循环的结构。还在的（所有程序都一样）：函数名、属性名和字符串，因为引擎运行时要用到它们。

另一个效果：程序旁边不再有 `app.hbc`，应用就是**一个程序文件**。

## 怎么实现的

![字节码和机器码两种构建](/lupine.js/assets/doc/aot/pipeline-zh.png)

1. esbuild 照常把应用打包成 `app.js`。
2. `shermes -emit-c` 把 `app.js` 编译成 C（`app.c`），作为一个名为 `lupine_app` 的单元。
3. CMake 用平台的编译器（Xcode 的 clang、Android NDK、Windows 上的 MinGW）编译 `app.c`，链接进 lupine.native 的核心。
4. 应用启动时，核心用这个单元调用 `evaluateSHUnit()`，不再加载 `app.hbc`。

Hermes VM 仍在程序里：它管理内存、运行内置对象和正则表达式，并通过 JSI 连接原生部分。只是你的应用代码不再被解释执行。

### 为什么选 Static Hermes

我们看了目前能把 JavaScript 编译成机器码的工具：

| 工具 | 做法 | 能否接我们的 C++ 运行时 |
|---|---|---|
| **Static Hermes**（`shermes`，Meta） | JavaScript → C → 平台的 C 编译器；运行时就是 Hermes VM（垃圾回收、内置对象、JSI） | **能**：同一个 `HermesRuntime`，用 `evaluateSHUnit()` 代替执行字节码 |
| Porffor | JavaScript / TypeScript → Wasm 或 C，自带一个小运行时 | 不能：没有 JSI 或宿主接口，原生视图、事件、音频都要重新接；pre-alpha |
| Perry、scriptc 等 TypeScript → LLVM 编译器 | 有类型的 TypeScript 子集，自带运行时 | 不能，原因同上；实验项目 |
| QuickJS-ng | 没有机器码（`qjsc` 只是把字节码放进 C 数组） | — |

只有 Static Hermes 能让其他一切保持不变。lupine-native 本来就从源码构建 Hermes（`--hermes=source`，默认），源码里就有 `shermes`；我们链接的 VM 库也已经包含编译后代码要调用的函数。所以原生部分完全不用改：视图、signal、事件、计时器、fetch 等和字节码时一模一样。`fullstack-note` 模板的全部测试（约 160 项对真实视图的检查）在 macOS、iOS 模拟器、Windows 和 Android 手机上用机器码都通过。

## 代价

**大小**：机器码约是字节码的六倍。同一个小应用（`fullstack-note` 模板，133 KB JavaScript）在每个平台上都多 1.2 MB；有 630 KB JavaScript 的大应用，字节码 1.3 MB，机器码 8.2 MB。

![字节码和机器码的正式版大小](/lupine.js/assets/doc/aot/size-zh.png)

**速度**：整个应用差不多。用 [native-bench](https://github.com/uuware/lupine.js/tree/main/apps/native-bench) 应用测试，设备是 2020 年的 MacBook Pro（Intel i7）、它上面虚拟机里的 Windows 11、华为 nova 7（2020，麒麟 985）和 iPhone XR（2018，A12）：

![机器码比字节码的时间变化](/lupine.js/assets/doc/aot/speed-zh.png)

- 循环和普通的对象代码变快：华为上最多快 2.4 倍（-58%）。
- 正则表达式变慢（+28% 到 +44%）：字节码时 hermesc 在构建时编译它们，机器码时要在运行时编译。
- 两者在整个 JavaScript 基准测试里互相抵消（-4% 到 +3%）；lupine.native 应用的时间主要花在原生视图上，这部分只变化几个百分点。

为什么没有 Meta 说的那种大幅提升？那来自**有类型的**代码：有 Flow 或 TypeScript 类型时，`shermes -typed` 能直接编译数字和对象。esbuild 打包后类型已经没了，无类型的代码大部分操作仍要经过 VM（上面图里的 `bl __sh_ljs_call`）。

其他代价：

- **构建时间**：编译 C 从小应用约 20 秒到大应用一分钟以上，每种处理器架构各一次。
- **调用栈**保留函数名，但文件、行、列显示为 `(native)`。调试请用字节码构建。
- **实验性**：Meta 仍把 Static Hermes 标为实验性，lupine-native 的 `--aot` 也是。

## 怎么用

在 macOS、iOS、Android 或 Windows 的构建上加 `--aot`，最好和 `--release` 一起：

```bash
npx lupine-native macos   --app=my-app --release --aot
npx lupine-native ios     --app=my-app --release --aot
npx lupine-native android --app=my-app --release --aot
npx lupine-native windows --app=my-app --release --aot
```

- 需要从源码构建的 Hermes（默认就是）。不能和 `--engine=quickjs` 或 `--hermes=prebuilt` 一起用。
- 第一次用 `--aot` 时会为你的电脑构建一次 `shermes` 编译器（几分钟）。
- 网页构建不受影响；浏览器有自己的 JIT 编译器。

## 那么，要不要用？

字节码仍是默认：体积小、构建快。当 JavaScript 里有值得保护的逻辑时，`--aot` 是客户端能有的最强保护，覆盖全部代码，而且不用离开 TypeScript。真正的秘密放在服务器上，其余的交给机器码。

- **GitHub**：[https://github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)
- **文档**：[https://uuware.github.io/lupine.js/zh/](https://uuware.github.io/lupine.js/zh/)

你现在怎样保护应用里的 JavaScript：混淆、字节码，还是服务器？很想听听哪些有用、哪些没用。
