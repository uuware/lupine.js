---
title: "JS 编译成机器码"
description: "lupine-native --aot 用 Static Hermes 把应用的 JavaScript 编译成 iOS、Android、macOS、Windows 的机器码。为什么选 Hermes、怎么用、大小和速度有什么变化。"
---

# JS 编译成机器码（实验性）

lupine.native 的应用是驱动原生 view 的 JavaScript。默认情况下，`lupine-native` 在构建时把这些 JavaScript 编译成 **Hermes 字节码**，由链接在程序里的 Hermes 引擎执行。加上 **`--aot`** 后更进一步：JavaScript 被编译成**该平台的机器码**，和周围的 C++ 一样链接进程序。

```bash
npx lupine-native android --app=my-app --release --aot
```

本文说明为什么加这个选项、为什么基于 Hermes、怎么用，以及在四个平台和真机上测到的结果。简单说：对由 view 和 signal 组成的应用，它不会让应用变快，反而让程序变大；但它是我们能提供的对 JavaScript 代码最强的保护，而且整个应用成为一个二进制。所以它是一个选项，不是默认。

## 为什么要机器码

- **保护代码。** 字节码是 JavaScript 的紧凑形式，已有工具能把 Hermes 字节码反汇编、反编译回可读的代码。机器码则要像任何原生程序一样去逆向：局部变量名和源码结构都没有了（函数名、属性名和字符串会保留，所有程序都一样）。如果 JavaScript 里有不想泄露的逻辑，这是最高级别的保护，也不再需要对 JavaScript 做混淆。
- **一个二进制。** 程序旁边不再有 `app.hbc`，应用就是可执行文件（或 Android 应用里的库）本身。
- **速度？** 这本来是期望之一；下面的数据说明它在哪里有帮助、在哪里没有。

## 为什么选 Hermes

我们看了现在能把 JavaScript 编译成机器码的工具：

| 工具 | 做法 | 能否接我们的 C++ runtime |
|---|---|---|
| **Static Hermes**（`shermes`，Meta） | JavaScript → C → 平台的 C 编译器 → 机器码；运行时就是 Hermes VM（垃圾回收、内置对象、JSI） | **能**：同一个 `HermesRuntime`，用 `evaluateSHUnit()` 代替执行字节码 |
| Porffor | JavaScript / TypeScript → Wasm 或 C，自带一个小运行时 | 不能：没有 JSI 或宿主接口，原生 view、事件、音频都要重新接；pre-alpha |
| Perry、scriptc 等 TypeScript → LLVM 编译器 | 有类型的 TypeScript 子集，自带运行时 | 不能，原因同上；实验项目 |
| QuickJS-ng | 没有机器码（`qjsc` 只是把字节码放进 C 数组） | — |

只有 Static Hermes 能让其他一切保持不变。lupine-native 本来就从源码构建 Hermes（`--hermes=source`，默认），源码里就有 `shermes`；我们链接的 VM 库也已经包含编译后代码要调用的函数。所以 lupine.native 的原生部分完全不用改：view、signal、事件、定时器、fetch 等和字节码时一模一样。

## 原理

1. esbuild 照常把应用打包成 `app.js`。
2. `shermes -emit-c` 把 `app.js` 编译成 C（`app.c`），作为一个名为 `lupine_app` 的单元。
3. CMake 用平台的编译器（Xcode 的 clang、Android NDK、Windows 上的 MinGW）编译 `app.c`，链接进 lupine.native 的核心。
4. 应用启动时，核心用这个单元调用 `evaluateSHUnit()`，不再加载 `app.hbc`。

程序里仍然有 Hermes VM：它管理内存、执行内置对象和正则表达式，并通过 JSI 连接原生部分。只是你的应用代码不再被解释执行。

## 怎么用

在 macOS、iOS、Android 或 Windows 的构建上加 `--aot`，最好和 `--release` 一起用：

```bash
npx lupine-native macos   --app=my-app --release --aot
npx lupine-native ios     --app=my-app --release --aot
npx lupine-native android --app=my-app --release --aot
npx lupine-native windows --app=my-app --release --aot
```

- 需要从源码构建的 Hermes（默认）。不能和 `--engine=quickjs` 或 `--hermes=prebuilt` 一起用。
- 第一次用 `--aot` 构建时，会为你的电脑编译一次 `shermes` 编译器（几分钟），并为每个平台保存 VM 的头文件。
- 每次构建都要编译应用的 C：小应用约 20 秒，大应用一分钟以上，每个处理器架构各一次。
- Web 构建不受影响，浏览器有自己的 JIT 编译器。

## 结果

同一个小应用（`fullstack-note` 模板，133 KB 的 JavaScript）的 release 构建，以及 [native-bench](https://github.com/uuware/lupine.js/tree/main/apps/native-bench) 应用在这些设备上：2020 年的 MacBook Pro（Intel i7）、上面的 Windows 11 虚拟机、华为 nova 7（2020，麒麟 985）、iPhone XR（2018，A12）。

### 大小

<picture><source media="(prefers-color-scheme: dark)" srcset="/lupine.js/bench/aot-size-dark.svg"><img alt="一个小应用，release 构建（MB）" src="/lupine.js/bench/aot-size-light.svg" width="820"></picture>

| | 字节码 | 机器码 | 增加 |
|---|---:|---:|---:|
| iOS（模拟器） | 3.90 MB | 5.18 MB | +1.28 MB |
| Android arm64（apk） | 5.42 MB | 6.60 MB | +1.18 MB |
| macOS | 4.95 MB | 6.20 MB | +1.25 MB |
| Windows x64 | 4.84 MB | 6.03 MB | +1.19 MB |

机器码大约是字节码的六倍。一个有 630 KB JavaScript 的大应用，字节码 1.3 MB，机器码 8.2 MB。

### 速度

<picture><source media="(prefers-color-scheme: dark)" srcset="/lupine.js/bench/aot-speed-dark.svg"><img alt="华为 nova 7，毫秒（越少越好）" src="/lupine.js/bench/aot-speed-light.svg" width="820"></picture>

机器码相对字节码的时间（越少越好）：

| | macOS | Windows（虚拟机） | 华为 nova 7 | iPhone XR |
| --- | ---: | ---: | ---: | ---: |
| js：循环 | -34 % | -33 % | -58 % | -39 % |
| js：字符串（正则表达式） | +44 % | +34 % | +28 % | +32 % |
| js：整个基准合计 | +3 % | -2 % | -1 % | -4 % |
| ui：创建 1000 行 | -3 % | -11 % | -6 % | -4 % |
| ui：删除 1000 行 | 0 % | -2 % | +7 % | +5 % |

- **循环和普通的对象代码**变快，手机上最多快 2.4 倍。
- **正则表达式**变慢：字节码在构建时就编译好了正则，机器码要在运行时编译。
- **整个 JavaScript 基准合计**差不多。
- **框架本身**（创建、修改、删除 1000 行原生 view）只差几个百分点，最多约 10%：时间花在原生 view 和布局上，不在 JavaScript。
- **绘制**（六个动画场景）帧率相同。

Meta 公布的 Static Hermes 的大幅提升来自**有类型**的代码：有 Flow 或 TypeScript 类型时，`shermes -typed` 可以直接编译数字和对象。esbuild 打包后已经没有类型，所以 lupine-native 编译的是无类型的 JavaScript。

### 测试

`fullstack-note` 模板的全部测试（约 160 项，操作真实的原生 view），用机器码在 macOS、iOS 模拟器、Windows 和华为手机上全部通过。

## 限制

- **大小**：见上，大应用会增加好几 MB。
- **构建时间**：每个架构都要花时间编译 C。
- **错误信息**：错误栈保留函数名，但显示 `(native)`，没有文件、行和列。调试请用字节码构建。
- **实验性**：Meta 仍把 Static Hermes 标为实验性，lupine-native 的 `--aot` 也是。

## 结论

默认仍然是字节码：体积小、构建快，而 lupine.native 应用的速度在于原生 view。如果需要最大程度地保护 JavaScript 代码，并希望应用是一个整体的二进制，就选 `--aot`。
