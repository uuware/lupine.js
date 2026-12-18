# Endless animations: what they cost, and what was tried (2026-12)

What was measured about decorations that move for ever (lines that light up, shimmer, spinners, a marquee), what helped, and what isn't worth doing again. 中文在下面。

## The question

The home page of a music app of ours took 66 % of a core on a Huawei (JEF-AN00), all the time: about 32 frames a second, 14 ms each, for a neon line, lines that light up, a news ticker and a carousel. Where do the 14 ms go, and can every animation of that kind cost less?

## Where a frame goes on Android

- JavaScript is not the cost: the main thread had 12 %, RenderThread 43–47 %.
- Any view that moves makes HWUI redraw the whole window. The damaged areas are joined into one rectangle, but every frame still walks every RenderNode (`prepareTree`) and replays the drawing of everything on screen (`flush commands`), then waits for the GPU (`eglSwapBuffers`).
- Trace of the home page, ms a second on RenderThread: `flush commands` ~103, `eglSwapBuffers` ~82, `prepareTree` 101 before culling and 62 after.
- What was in the display list was more than what you see: a Box drew all its children, also those thousands of pixels outside a scroll view.
- A JavaScript loop costs about twice as much as a native animation on Android (60 % against 34 %): both redraw the window, but the JavaScript loop also costs the main thread a frame each time.

## What was done

| Change | Where | Result |
| --- | --- | --- |
| Culling: a Box leaves out children more than one screen away from the viewport of its nearest scroll view or pager; the scroll view redraws it again after half a screen of scrolling | Android `Box.kt`, `Culls` in `Views.kt` | bench "+300 cards below" 59.4 → 34.3 %; the music app 66 → 60.6 %, `prepareTree` 101 → 62 ms a second |
| Shadows: an opaque view without a gradient draws its shape with the shadow in one `drawPath` | Android `Look.kt` | not measured on its own |
| `repeat` on any view: the platform runs the animation for ever (iOS Core Animation, Android `Moves`, Web Animations on the web, `onFrame` elsewhere) | core `animation.ts`, `render.ts`; shells | iOS app CPU 0; Android 30.4 % instead of 34.1 % for a transition restarted by a timer |
| Components that moved through JavaScript frames now use `repeat`: `Pulse`, `Spin`, `TextWave`, `Shimmer`, the stripes and skeleton of the controls, `LoadingSpinner`, animated icons, `Marquee` | lupine.native.components | all of them on one page: Huawei 99–110 → 49–55 %, iPhone XR 35 → 0 % |
| `decorationRate(n)`: Android draws long transitions (500 ms and more) and repeats `n` times a second (default 30) | core `api.ts`, Android `Moves.kt`, `Services.kt` | bench 34.1 % at 30, 22.2 % at 20, 18.8 % at 15; the music app 60 % at 30, 48 % at 20 |

The music app itself is unchanged. It could call `decorationRate(20)` once (−12 points). What remains is the cost of redrawing a whole screen 30 times a second while anything moves on it.

## The bench, 2026-12-18 (% of one core)

The `anim` suite has three sections, each with a moving line and four cards with shadows. Huawei JEF-AN00 (total / main / RenderThread) and iPhone XR (the app's process; Core Animation runs in another process):

| Scene | Huawei | XR |
| --- | --- | --- |
| still | 0.2 | 0 |
| transition, started again by a timer (as the music app) | 34.1 / 9.6 / 17.5 | 0.5 |
| js: a signal changed in every frame (as `Shimmer` was) | 60.0 / 15.6 / 32.7 | 9.4 |
| native: `repeat` | 30.4 / 8.1 / 16.0 | 0 |
| neon: two colours that fade with a glow | 37.1 / 8.5 / 21.6 | 0.3 |
| transition without shadows | 31.4 | 0.6 |
| transition + 300 cards below, out of sight | 34.3 (59.4 before culling) | 0.6 |
| transition + 300 cards with `display: none` | 33.3 | 0.5 |
| transition, 20 / 15 a second | 22.2 / 18.8 | 0.5 |
| native, 20 a second | 22.6 | 0 |

Calls from JavaScript to the native side (`calls` suite), Huawei / XR:

- A bare call takes 152 / 277 ns, and a string argument adds about 50 ns.
- Several styles in one call would save 145 / 94 ns per style.
- Making and removing a node takes 28 / 4 µs.
- Making 1000 rows is 17 000 calls, 252 / 176 ms; the calls are 1–3 % of that.

## Not worth doing again

| Idea | Why not |
| --- | --- |
| Several styles in one call, or numbers instead of names | It would save at most about 1 % when making a list, because the calls are 1–3 % of the time |
| A native driver for endless animations, apart from transitions, on Android | It costs the same as a transition: both are stepped by `Moves`, and redrawing the window is the cost. `repeat` exists to spare JavaScript, and it is native on iOS and the web |
| Endless animations in JavaScript frames (`onFrame`, `animate({ loop })`) | They cost twice as much on Android and are the only cost on iOS. Use `repeat` |
| Taffy instead of Yoga; drawing every control ourselves; Rune | From a survey of the UI frameworks written in Rust (GPUI, Dioxus, Slint, Xilem and others): no gain, and the native controls are why lupine's apps are small |
| Templates and batches as in Dioxus | Calls aren't the cost (see above) |

Worth keeping from that survey:

- signals, as they are;
- components split into behaviour and style;
- for size, measure with bloaty, then try `-Os`, ThinLTO, `--gc-sections`, `--icf` and hidden visibility.

## How it was measured

| What | How |
| --- | --- |
| the bench | `node bin/lupine-native.js test android --serial=<s> --abis=arm64-v8a --release --app=apps/native-bench --define=BENCH=anim,calls --seconds=400 --out=dist/bench-anim/android`; iOS: `test ios --device --serial=<udid> --team=<id> ...`. The lines are in `<out>/test-run/log.txt`. Suites: `anim`, `calls`, `components` (CPU); `cull`, `repeat` (they check pixels on the screen) |
| CPU of the bench | the test action `cpu`: `/proc` on Android (app, main, RenderThread), `getrusage` on iOS |
| CPU of a real app on Android | `apps/native-bench/scripts/app-cpu.sh <package> [seconds] [serial]` |
| where RenderThread's time goes | `adb shell atrace -o /data/local/tmp/t.txt -t 6 -a <package> gfx view sched`, pull it, `python3 apps/native-bench/scripts/trace-parse.py t.txt RenderThread` (or the pid for the main thread) |
| which drawing operations | `adb shell setprop debug.hwui.skia_atrace_enabled true`, start the app again, trace. Use it only to count operations: it slows drawing to about 7 frames a second. Set it back to `false` |
| what is redrawn | `adb shell setprop debug.hwui.show_dirty_regions true`, then `adb shell service call activity 1599295570` so that apps see it. Set it back to `false` |
| where things are on the screen | the test action `pixel` (Android, iOS): the colour at a point of the screen |
| the web | Headless Chrome with virtual time doesn't move Web Animations, so drive a headless Chrome in real time over CDP: on 127.0.0.1, with a port of its own and a new profile directory |

## Traps

- `lupine-native android --install` installs the build that is there if there is one. After a change to the shell, use `--rebuild`, or you measure the old one (it happened twice).
- iOS:
  - xctrace saw the XR as offline.
  - Core Animation works in another process, so the app's CPU doesn't show it.
- Additive scale in Core Animation adds the values (1 and 1.01 gave 2.01), so the shell sends `v − 1`.
- What `repeat` does with the style's own value:
  - translation and rotation are added to it;
  - scale is multiplied;
  - opacity replaces it.

---

# 无限循环动画：开销和试过的办法（2026-12）

记录对"一直在动的装饰"（发光的线、闪光、加载转圈、跑马灯）测了什么、什么有用、什么不值得再做。

## 问题

我们一个音乐应用的首页在 Huawei（JEF-AN00）上一直占一个核的 66 %：每秒约 32 帧，每帧 14 ms。页面上动的是霓虹线、发光的线、新闻滚动条和轮播图。这 14 ms 花在哪里？这一类动画能不能都便宜一些？

## Android 上一帧花在哪里

- 不是 JavaScript：主线程 12 %，RenderThread 43–47 %。
- 只要有一个视图在动，HWUI 就重画整个窗口。变化的区域会合并成一个矩形，但每帧仍要：
  - 遍历所有 RenderNode（`prepareTree`）；
  - 重放屏幕上所有东西的绘制（`flush commands`）；
  - 然后等 GPU（`eglSwapBuffers`）。
- 首页的 trace，RenderThread 每秒的毫秒数：`flush commands` 约 103，`eglSwapBuffers` 约 82，`prepareTree` 裁剪前 101、裁剪后 62。
- 显示列表里的东西比看得见的多：Box 会画它所有的子视图，滚动视图外几千像素的也画。
- 在 Android 上，JavaScript 逐帧的动画约是原生动画的两倍（60 % 对 34 %）。两者都要重画窗口，JavaScript 还要每帧占用主线程。

## 做了什么

| 改动 | 位置 | 效果 |
| --- | --- | --- |
| 裁剪：Box 不画离最近的滚动视图或 Pager 可视区一屏以外的子视图；滚动半屏后重画 | Android `Box.kt`、`Views.kt` 的 `Culls` | 基准"下面 300 张卡片" 59.4 → 34.3 %；音乐应用首页 66 → 60.6 %，`prepareTree` 每秒 101 → 62 ms |
| 阴影：不透明、无渐变的视图用一次 `drawPath` 连阴影一起画 | Android `Look.kt` | 没有单独测 |
| 任何视图的 `repeat`：平台自己无限循环（iOS Core Animation、Android `Moves`、网页 Web Animations，其他平台 `onFrame`） | core `animation.ts`、`render.ts`；各 shell | iOS 应用 CPU 为 0；Android 30.4 %，而用定时器重启 transition 是 34.1 % |
| 原来用 JavaScript 逐帧动的组件改用 `repeat`：`Pulse`、`Spin`、`TextWave`、`Shimmer`、控件里的条纹和骨架屏、`LoadingSpinner`、动画图标、`Marquee` | lupine.native.components | 全部放在一页：Huawei 99–110 → 49–55 %，iPhone XR 35 → 0 % |
| `decorationRate(n)`：Android 上长的过渡（500 ms 以上）和 repeat 每秒画 `n` 次（默认 30） | core `api.ts`、Android `Moves.kt`、`Services.kt` | 基准：30 次 34.1 %，20 次 22.2 %，15 次 18.8 %；音乐应用首页：30 次 60 %，20 次 48 % |

那个音乐应用本身没改。它可以调用一次 `decorationRate(20)`，能再降 12 个百分点。剩下的开销是：只要屏幕上有东西在动，就要每秒重画 30 次整个屏幕。

## 基准结果，2026-12-18（一个核的 %）

`anim` 套件有三段，每段一条动的线加四张带阴影的卡片。

- Huawei JEF-AN00：总计 / 主线程 / RenderThread。
- iPhone XR：只算应用进程，Core Animation 在另一个进程里。

| 场景 | Huawei | XR |
| --- | --- | --- |
| 静止 | 0.2 | 0 |
| transition，定时器重启（同那个音乐应用） | 34.1 / 9.6 / 17.5 | 0.5 |
| js：每帧改信号（`Shimmer` 原来的做法） | 60.0 / 15.6 / 32.7 | 9.4 |
| native：`repeat` | 30.4 / 8.1 / 16.0 | 0 |
| neon：两种颜色带光晕淡入淡出 | 37.1 / 8.5 / 21.6 | 0.3 |
| transition，无阴影 | 31.4 | 0.6 |
| transition + 下面 300 张看不见的卡片 | 34.3（裁剪前 59.4） | 0.6 |
| transition + 300 张 `display: none` 的卡片 | 33.3 | 0.5 |
| transition，每秒 20 / 15 次 | 22.2 / 18.8 | 0.5 |
| native，每秒 20 次 | 22.6 | 0 |

JavaScript 调原生（`calls` 套件），Huawei / XR：

- 一次空调用 152 / 277 ns，一个字符串参数约加 50 ns。
- 把几个样式合成一次调用，每个样式省 145 / 94 ns。
- 创建并删除一个节点 28 / 4 µs。
- 创建 1000 行是 17 000 次调用，耗时 252 / 176 ms，其中调用本身只占 1–3 %。

## 不值得再做

| 想法 | 原因 |
| --- | --- |
| 几个样式合成一次调用，或用数字代替名字 | 调用只占 1–3 %，创建列表时最多省约 1 % |
| Android 上在 transition 之外另做一个原生驱动 | 和 transition 一样贵：两者都由 `Moves` 分步驱动，开销在重画窗口。`repeat` 是为了省掉 JavaScript，而且在 iOS 和网页上是真正的原生 |
| 用 JavaScript 逐帧做无限动画（`onFrame`、`animate({ loop })`） | Android 上贵一倍，iOS 上是唯一的开销。请用 `repeat` |
| 用 Taffy 代替 Yoga；所有控件自己画；Rune | 来自对 Rust UI 框架（GPUI、Dioxus、Slint、Xilem 等）的调研：没有收益，而且 lupine 的应用小正是因为用原生控件 |
| 学 Dioxus 的模板和批量调用 | 调用不是开销所在（见上） |

那次调研里值得保留的：

- 信号，保持现在的做法；
- 组件把行为和样式分开；
- 体积：先用 bloaty 量，再试 `-Os`、ThinLTO、`--gc-sections`、`--icf` 和隐藏符号。

## 怎么测的

| 测什么 | 方法 |
| --- | --- |
| 基准 | `node bin/lupine-native.js test android --serial=<s> --abis=arm64-v8a --release --app=apps/native-bench --define=BENCH=anim,calls --seconds=400 --out=dist/bench-anim/android`；iOS 用 `test ios --device --serial=<udid> --team=<id> ...`。结果在 `<out>/test-run/log.txt`。套件：`anim`、`calls`、`components` 测 CPU；`cull`、`repeat` 检查屏幕上的像素 |
| 基准的 CPU | 测试动作 `cpu`：Android 读 `/proc`（应用、主线程、RenderThread），iOS 用 `getrusage` |
| Android 上真实应用的 CPU | `apps/native-bench/scripts/app-cpu.sh <包名> [秒] [serial]` |
| RenderThread 的时间花在哪 | `adb shell atrace -o /data/local/tmp/t.txt -t 6 -a <包名> gfx view sched`，拉回来后运行 `python3 apps/native-bench/scripts/trace-parse.py t.txt RenderThread`（主线程用 pid） |
| 有哪些绘制操作 | `adb shell setprop debug.hwui.skia_atrace_enabled true`，重启应用再 trace。只用来数操作：它会把绘制拖慢到每秒约 7 帧。用完设回 `false` |
| 哪些区域被重画 | `adb shell setprop debug.hwui.show_dirty_regions true`，再运行 `adb shell service call activity 1599295570` 让应用生效。用完设回 `false` |
| 东西在屏幕上的位置 | 测试动作 `pixel`（Android、iOS）：屏幕上某一点的颜色 |
| 网页 | 带虚拟时间的无界面 Chrome 不会推进 Web Animations，所以要用真实时间通过 CDP 控制无界面 Chrome：用 127.0.0.1、自己的端口、新的 profile 目录 |

## 陷阱

- `lupine-native android --install` 有现成的构建就直接装。改了 shell 之后要用 `--rebuild`，否则测的是旧版（发生过两次）。
- iOS：
  - xctrace 把 XR 当成离线；
  - Core Animation 在另一个进程里工作，所以应用自己的 CPU 看不到它。
- Core Animation 的叠加 scale 是把值相加（1 加 1.01 得 2.01），所以 shell 发送 `v − 1`。
- `repeat` 如何对待样式本来的值：
  - 平移和旋转加到上面；
  - 缩放相乘；
  - 透明度直接替换。
