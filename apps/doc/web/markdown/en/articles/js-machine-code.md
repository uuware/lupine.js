---
title: "Protecting your app's JavaScript"
description: "The JavaScript of a mobile or desktop app ships inside the app. Minified, obfuscated, encrypted, bytecode, native modules, the server, machine code: what each leaves for someone who takes the app apart, and how lupine-native --aot compiles the whole app to machine code."
---

# Protecting the JavaScript in your mobile or desktop app: obfuscation, bytecode, or machine code?

If you built a mobile or desktop app with JavaScript or TypeScript (React Native, Electron, Capacitor, or anything else that embeds a JavaScript engine), your code ships inside the app. An APK or an IPA is a zip file, an Electron app keeps its code in `app.asar`, and a few minutes with the right tool turn any of them back into something you can read.

For most code that is fine. But some code is the product: a license check, how the app signs its requests to your server, the rules of a game, a paid feature, an algorithm you spent months on. For that code the question is: **how hard is it to read back what I ship?**

This article compares the usual ways to protect JavaScript in an app, with the same function in each form, and then shows how [Lupine.js](https://github.com/uuware/lupine.js) compiles all of an app's JavaScript to machine code, with one flag.

## The same function, four ways to ship it

Here is a small function, the kind of logic you may not want to give away:

```js
function checkLicense(key) {
  let sum = 0;
  for (let i = 0; i < key.length; i++) sum = (sum * 31 + key.charCodeAt(i)) % 1000003;
  return sum === 424242;
}
```

And here is what someone who unpacks the app finds, depending on how it was built:

![The same function minified, obfuscated, as bytecode and as machine code](/lupine.js/assets/doc/aot/ways.png)

1. **Minified**, as most bundlers ship it: the local names are gone, nothing else. A code formatter makes it readable again.
2. **Obfuscated** (here with javascript-obfuscator): names are replaced, strings move into an encoded table, numbers become expressions, the control flow is flattened. It looks hopeless, but it is still JavaScript: it runs in any engine, and a debugger can step through it. Deobfuscators undo much of it automatically. And it costs: the 198 bytes became 4454, and the code runs slower.
3. **Bytecode** (Hermes `.hbc` in React Native, V8 bytecode with bytenode in Electron): there is no source text, but the function name, the property names, every constant and the shape of the loop are there, one instruction per operation. Disassemblers and decompilers exist for both, such as hermes-dec for Hermes and View8 for V8.
4. **Machine code**: register moves, type checks and calls into the engine. `1000003` is left only as the bits of a double (`0x412E8486…`), split across two instructions. There is no JavaScript to recover; it has to be taken apart like any native program.

## All the options, side by side

| Way | What is in the app | To read it back | What it costs |
|---|---|---|---|
| Minified bundle | JavaScript without local names | a formatter | nothing |
| Obfuscation | JavaScript with encoded names, strings and control flow | deobfuscators, a debugger, some hours | bigger, slower code |
| Encrypted bundle | encrypted JavaScript, and the key to decrypt it | the app decrypts it to run it: dump it from memory | start-up time |
| Bytecode | the instructions of the engine: names, constants, structure | disassemblers and decompilers | nothing (often a faster start) |
| Native module | machine code, for the parts rewritten in C, C++ or Rust | reverse engineering of a native program | two languages, a bridge, only the rewritten parts |
| Server | nothing | not possible | network, latency, servers |
| **JavaScript compiled to machine code** | machine code, for all of your JavaScript | reverse engineering of a native program | a bigger app, longer builds |

The first four keep your code as JavaScript, or one step away from it. The last three are in a different league.

**The server** is the only place where a secret is really safe, and if you can keep the logic there, do. But not everything can live on a server: offline apps, games, anything that must answer at once.

**A native module** gives you machine code, but you rewrite the code in another language, keep the two in sync, and protect only what you rewrote.

**Compiling the JavaScript itself to machine code** gives the same level of protection to all of your code, and you keep writing TypeScript.

One honest note before we go on: nothing that runs on someone else's device is secret forever. Machine code raises the cost from minutes to days of work by a skilled person, and that is the most a client can do. API keys and passwords don't belong in any app, compiled or not.

## Lupine.js does it with one flag

A Lupine.js native app is TypeScript that drives real native views (UIKit, Android Views, AppKit, Win32) through a small C++ runtime with an embedded JavaScript engine. By default, `lupine-native` compiles the JavaScript to Hermes bytecode at build time. Add `--aot`, and the JavaScript becomes **machine code of the platform**, linked into the program like the C++ around it:

```bash
npx lupine-native android --app=my-app --release --aot
```

It works for iOS, Android, macOS and Windows. Your source doesn't change, and nothing else in the build changes.

Here is the function from above in a real build, as bytecode and as machine code:

![Hermes bytecode and machine code of the same function](/lupine.js/assets/doc/aot/decompile.png)

What is gone: the source, the names of local variables, the constants as numbers, the structure of the loop. What stays, as in every program: the names of functions and properties, and strings, because the engine needs them at run time.

A second effect: there is no `app.hbc` next to the program any more. The app is **one binary**.

## How it works

![Bytecode and machine code builds](/lupine.js/assets/doc/aot/pipeline.png)

1. esbuild bundles the app into `app.js`, as always.
2. `shermes -emit-c` compiles `app.js` to C (`app.c`), as one unit named `lupine_app`.
3. CMake compiles `app.c` with the compiler of the platform (Xcode's clang, the Android NDK, MinGW on Windows) and links it into the lupine.native core.
4. When the app starts, the core calls `evaluateSHUnit()` with that unit instead of loading `app.hbc`.

The Hermes VM is still in the program: it manages memory, runs the built-in objects and regular expressions, and connects to the native side through JSI. Only the code of your app is no longer interpreted.

### Why Static Hermes

We looked at the tools that compile JavaScript to machine code today:

| Tool | How | Works with our C++ runtime? |
|---|---|---|
| **Static Hermes** (`shermes`, Meta) | JavaScript → C → the C compiler of the platform; the runtime is the Hermes VM (garbage collector, built-in objects, JSI) | **Yes**: the same `HermesRuntime`; `evaluateSHUnit()` takes the place of running bytecode |
| Porffor | JavaScript / TypeScript → Wasm or C, with its own small runtime | No: no JSI or host interface, native views, events and audio would all need new bindings; pre-alpha |
| Perry, scriptc and other TypeScript → LLVM compilers | a typed subset of TypeScript, their own runtime | No, the same reason; experimental |
| QuickJS-ng | no machine code (`qjsc` puts bytecode into a C array) | — |

Only Static Hermes keeps everything else as it is. The Hermes source that lupine-native already builds (`--hermes=source`, the default) contains `shermes`, and the VM library we link already has the functions that compiled code calls. So nothing changes on the native side: views, signals, events, timers, fetch and the rest work exactly as with bytecode. All tests of the `fullstack-note` template (about 160 checks of the real views) pass with machine code on macOS, the iOS simulator, Windows and an Android phone.

## The price

**Size**: machine code is about six times the bytecode. The same small app (the `fullstack-note` template, 133 KB of JavaScript) grows by 1.2 MB on every platform; a large app with 630 KB of JavaScript goes from 1.3 MB of bytecode to 8.2 MB.

![Release size with bytecode and with machine code](/lupine.js/assets/doc/aot/size.png)

**Speed**: about the same for the app as a whole. Measured with the [native-bench](https://github.com/uuware/lupine.js/tree/main/apps/native-bench) app on a MacBook Pro of 2020 (Intel i7), Windows 11 in a virtual machine on it, a Huawei nova 7 (2020, Kirin 985) and an iPhone XR (2018, A12):

![Machine code against bytecode, time in percent](/lupine.js/assets/doc/aot/speed.png)

- Loops and plain object code get faster: up to 2.4 times on the Huawei (-58 %).
- Regular expressions get slower (+28 to +44 %): with bytecode, hermesc compiles them at build time; with machine code they are compiled when the app runs.
- The two cancel out in the whole JavaScript benchmark (-4 to +3 %), and the native views, where a lupine.native app spends its time, change by a few percent.

Why not the big gains Meta reports for Static Hermes? They come from **typed** code: with Flow or TypeScript types, `shermes -typed` can compile numbers and objects directly. An esbuild bundle has no types left, so untyped code still goes through the VM for most operations (the `bl __sh_ljs_call` in the pictures above).

And the rest:

- **Build time**: compiling the C takes from about 20 seconds for a small app to a minute or more for a large one, for each processor architecture.
- **Stack traces** keep the names of the functions, but show `(native)` instead of file, line and column. Debug with bytecode builds.
- **Experimental**: Static Hermes is still marked experimental by Meta, and `--aot` in lupine-native too.

## How to use it

Add `--aot` to a build of macOS, iOS, Android or Windows, best together with `--release`:

```bash
npx lupine-native macos   --app=my-app --release --aot
npx lupine-native ios     --app=my-app --release --aot
npx lupine-native android --app=my-app --release --aot
npx lupine-native windows --app=my-app --release --aot
```

- It needs Hermes built from source, the default. It does not go with `--engine=quickjs` or `--hermes=prebuilt`.
- The first build with `--aot` builds the `shermes` compiler for your computer once (a few minutes).
- The web build is not affected; browsers have their own JIT compilers.

## So, should you?

Bytecode stays the default: it is small and fast to build. When the JavaScript holds logic that is worth protecting, `--aot` is the strongest protection a client can have, for all of your code, without leaving TypeScript. Keep real secrets on the server, and let the machine code guard the rest.

- **GitHub**: [https://github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)
- **Docs**: [https://uuware.github.io/lupine.js/](https://uuware.github.io/lupine.js/)

How do you protect the JavaScript in your app today: obfuscation, bytecode, the server? I would like to hear what has worked for you, and what hasn't.
