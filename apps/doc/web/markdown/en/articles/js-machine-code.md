---
title: "JavaScript as machine code"
description: "lupine-native --aot compiles the JavaScript of an app to machine code with Static Hermes, on iOS, Android, macOS and Windows. Why Hermes, how to use it, and what it changes in size and speed."
---

# JavaScript as machine code (experimental)

A lupine.native app is JavaScript that drives native views. By default `lupine-native` compiles that JavaScript to **Hermes bytecode** at build time, and the Hermes engine linked into the program runs it. With **`--aot`** it goes one step further: the JavaScript is compiled to **machine code of the platform** and linked into the program, like the C++ around it.

```bash
npx lupine-native android --app=my-app --release --aot
```

This article explains why we added it, why it is built on Hermes, how to use it, and what we measured on four platforms and real phones. In short: it does not make an app of views and signals faster, and it makes it larger, but it is the strongest protection of the JavaScript code that we can offer, and the app becomes one binary. So it is an option, not the default.

## Why machine code

- **Protecting the code.** Bytecode is a compact form of the JavaScript; there are tools that disassemble and decompile Hermes bytecode back into readable code. Machine code has to be taken apart like any native program: the names of local variables and the structure of the source are gone (names of functions and properties, and strings, stay, as in every program). When the JavaScript holds logic you do not want to give away, this is the highest level of protection, and obfuscating the JavaScript is no longer needed.
- **One binary.** There is no `app.hbc` next to the program any more; the app is the executable (or the library of the Android app) alone.
- **Speed?** That was the hope; the numbers below show where it helps and where it does not.

## Why Hermes

We looked at the tools that compile JavaScript to machine code today:

| Tool | How | Works with our C++ runtime? |
|---|---|---|
| **Static Hermes** (`shermes`, Meta) | JavaScript → C → the C compiler of the platform → machine code; the runtime is the Hermes VM (garbage collector, built-in objects, JSI) | **Yes**: the same `HermesRuntime`; `evaluateSHUnit()` takes the place of running bytecode |
| Porffor | JavaScript / TypeScript → Wasm or C, with its own small runtime | No: no JSI or host interface, native views, events and audio would all need new bindings; pre-alpha |
| Perry, scriptc and other TypeScript → LLVM compilers | a typed subset of TypeScript, their own runtime | No, the same reason; experimental |
| QuickJS-ng | no machine code (`qjsc` puts bytecode into a C array) | — |

Only Static Hermes keeps everything else as it is. The Hermes source that lupine-native already builds (`--hermes=source`, the default) contains `shermes`, and the VM library we link already has the functions that compiled code calls. So nothing changes in the native side of lupine.native: views, signals, events, timers, fetch and the rest work exactly as with bytecode.

## How it works

1. esbuild bundles the app into `app.js`, as always.
2. `shermes -emit-c` compiles `app.js` to C (`app.c`), as one unit named `lupine_app`.
3. CMake compiles `app.c` with the compiler of the platform (Xcode's clang, the Android NDK, MinGW on Windows) and links it into the lupine.native core.
4. When the app starts, the core calls `evaluateSHUnit()` with that unit instead of loading `app.hbc`.

The Hermes VM is still in the program: it manages memory, runs the built-in objects and regular expressions, and connects to the native side through JSI. Only the code of your app is no longer interpreted.

## How to use it

Add `--aot` to a build of macOS, iOS, Android or Windows, best together with `--release`:

```bash
npx lupine-native macos   --app=my-app --release --aot
npx lupine-native ios     --app=my-app --release --aot
npx lupine-native android --app=my-app --release --aot
npx lupine-native windows --app=my-app --release --aot
```

- It needs Hermes built from source, the default. It does not go with `--engine=quickjs` or `--hermes=prebuilt`.
- The first build with `--aot` builds the `shermes` compiler for your computer once (a few minutes), and keeps the headers of the VM for each platform.
- Every build compiles the C of the app: from about 20 seconds for a small app to a minute or more for a large one, for each processor architecture.
- The web build is not affected; browsers have their own JIT compilers.

## Results

The same small app (the `fullstack-note` template, 133 KB of JavaScript) in release builds, and the [native-bench](https://github.com/uuware/lupine.js/tree/main/apps/native-bench) app on devices: a MacBook Pro of 2020 (Intel i7), Windows 11 in a virtual machine on it, a Huawei nova 7 (2020, Kirin 985) and an iPhone XR (2018, A12).

### Size

<picture><source media="(prefers-color-scheme: dark)" srcset="/lupine.js/bench/aot-size-dark.svg"><img alt="A small app, release build (MB)" src="/lupine.js/bench/aot-size-light.svg" width="820"></picture>

| | Bytecode | Machine code | More |
|---|---:|---:|---:|
| iOS (simulator) | 3.90 MB | 5.18 MB | +1.28 MB |
| Android arm64 (apk) | 5.42 MB | 6.60 MB | +1.18 MB |
| macOS | 4.95 MB | 6.20 MB | +1.25 MB |
| Windows x64 | 4.84 MB | 6.03 MB | +1.19 MB |

Machine code is about six times the bytecode. For a large app with 630 KB of JavaScript, the bytecode is 1.3 MB and the machine code 8.2 MB.

### Speed

<picture><source media="(prefers-color-scheme: dark)" srcset="/lupine.js/bench/aot-speed-dark.svg"><img alt="Huawei nova 7, ms (less is better)" src="/lupine.js/bench/aot-speed-light.svg" width="820"></picture>

Time with machine code against bytecode (less is better):

| | macOS | Windows (VM) | Huawei nova 7 | iPhone XR |
| --- | ---: | ---: | ---: | ---: |
| js: loops | -34 % | -33 % | -58 % | -39 % |
| js: strings (regular expressions) | +44 % | +34 % | +28 % | +32 % |
| js: all of the benchmark | +3 % | -2 % | -1 % | -4 % |
| ui: create 1000 rows | -3 % | -11 % | -6 % | -4 % |
| ui: remove 1000 rows | 0 % | -2 % | +7 % | +5 % |

- **Loops and plain object code** become faster, up to 2.4 times on the phone.
- **Regular expressions** become slower: with bytecode they are compiled at build time, with machine code at run time.
- **All of the JavaScript benchmark together** stays about the same.
- **The framework itself** (creating, changing and removing 1000 rows of native views) changes by a few percent, at most about 10: the time goes into the native views and the layout, not into JavaScript.
- **Drawing** (six animated scenes) runs at the same frames per second.

The large gains Meta reports for Static Hermes come from **typed** code: with Flow or TypeScript types, `shermes -typed` can compile numbers and objects directly. An esbuild bundle has no types left, so lupine-native compiles untyped JavaScript.

### Tests

All tests of the `fullstack-note` template (about 160 checks of the real views) pass with machine code on macOS, on the iOS simulator, on Windows and on the Huawei phone.

## Limits

- **Size**: see above; a large app grows by several MB.
- **Build time**: compiling the C takes time for every architecture.
- **Error messages**: stack traces keep the names of the functions, but show `(native)` instead of file, line and column. Debug with bytecode builds.
- **Experimental**: Static Hermes is still marked experimental by Meta, and `--aot` in lupine-native too.

## Conclusion

Bytecode stays the default: it is small, fast to build, and the speed of a lupine.native app is in its native views. Choose `--aot` when the JavaScript must be protected as well as possible, and you want the app as one binary.
