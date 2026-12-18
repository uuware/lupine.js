# Benchmarks

Scripts that measure and compare, their results, and the pictures of the [README](../README.md). 说明的中文版在下面。

| Script | What it measures |
| --- | --- |
| `node apps/native-bench/scripts/run.js <target ...>` | `apps/native-bench` on a target: the engine alone (`js`), the framework (`ui`), drawing (`draw`). Three times each, the median counts |
| `node apps/native-bench/scripts/size.js [kind ...]` | the release build of a small app: every platform, every engine |
| `node apps/native-bench/scripts/web.mjs` | JavaScript of web pages |
| `node apps/native-bench/engines/windows.js` | one app with every engine on Windows: size, start, memory, its own tests. See [engines](engines/README.md) |
| `engines/gc` | the garbage collector of QuickJS: pauses with many objects, checks with ASan |
| `node apps/native-bench/scripts/charts.js` | makes the pictures (`docs/bench`) and the tables of the README out of `apps/native-bench/results` |
| `--define=BENCH=anim,calls,components,cull,repeat` | endless animations, calls to the native side, culling, `repeat`: see [animation.md](animation.md), with what was measured and what isn't worth doing again |
| `scripts/app-cpu.sh`, `scripts/trace-parse.py` | the CPU of an Android app and its threads; where RenderThread's time goes, from an atrace. See [animation.md](animation.md) |

## Targets of run.js

| Target | |
| --- | --- |
| `macos-hermes` `macos-hermes-prebuilt` `macos-quickjs` | the engines on a Mac |
| `windows-hermes` `windows-hermes-prebuilt` `windows-quickjs` | the engines on Windows (Parallels, `--vm="Windows 11"`), drawn with Direct2D |
| `windows-software` | Windows without Direct2D: DirectWrite for text, our own rasterizer, shown with GDI |
| `wine` | the same program on a Mac, with Wine (which has no Direct2D) |
| `web` | the same app in Chromium without a window: V8 with its JIT, frames at most 60 a second, no time of painting. Needs `playwright-core` and its browser (`npx playwright install chromium-headless-shell`) |
| `ios-simulator`, `iphone` (`--iphone=<udid> --team=<id>`), `android` (`--android=<serial>`) | devices |

`--times=3`, `--tag=<name>` (another file of results), `--llvm-mingw=<dir>`.

## What is measured

- **js**: ten pieces of work, milliseconds of the best of five. `garbage` also has the longest step while 400 000 objects live: the pause of the collector.
- **ui**: 1000 rows of three views are made, changed, swapped, removed: the time of the JavaScript with everything that it makes the platform do (controls, layout), without the painting.
- **draw**, 6 seconds each, what is drawn changes in every frame. `list`: a page of 120 cards with shadows and text scrolls; `fade`: ten cards become transparent together; `move`: ten cards move; `canvas`: 400 circles, 400 lines, 20 texts on a canvas; `still`: something small moves over such a canvas; `gl`: OpenGL clears. On Windows also how long it takes to paint a frame.

Frames per second end at what the screen has (60, or 120). Let the computer be quiet (`uptime` below 5); what differs by less than 20 % is noise, above all in a virtual machine.

---

# 基准测试

测量和比较用的脚本、结果，以及 README 里的图片。

1. `node apps/native-bench/scripts/run.js <目标...>`：在某个目标上运行 `apps/native-bench`，每个 3 次取中位数。`js` 只测引擎，`ui` 测框架，`draw` 测绘制。
2. `node apps/native-bench/scripts/size.js`：小应用的发布版大小，各平台、各引擎。`node apps/native-bench/scripts/web.mjs`：网页的 JS 大小。
3. `node apps/native-bench/engines/windows.js`：同一个应用用各引擎在 Windows 上的大小、启动、内存和它自己的测试，见 [engines](engines/README.md)。
4. `node apps/native-bench/scripts/charts.js`：用 `apps/native-bench/results` 生成图片（`docs/bench`）和 README 里的表格。
5. `--define=BENCH=anim,calls,components,cull,repeat`：无限循环动画、JS 调原生、裁剪、`repeat`；`scripts/app-cpu.sh` 和 `scripts/trace-parse.py` 测 Android 应用的 CPU 和 RenderThread 的时间。测了什么、结论、不值得再做的事，见 [animation.md](animation.md)。

目标：`macos-*`、`windows-*` 比较引擎；`web` 是同一个应用在无界面的 Chromium 里（V8 有即时编译，帧数最多 60，没有绘制时间，需要 playwright-core）；`windows-hermes`（Direct2D）、`windows-software`（DirectWrite + 自写光栅化，用 GDI 显示）、`wine`（同一个程序在 Mac 的 Wine 上，没有 Direct2D）比较绘制；`iphone`、`android` 是真机。

测之前让电脑安静下来；差别在 20 % 以内的都不能算数，虚拟机里尤其如此。
