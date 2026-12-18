---
title: 测试
---

# 测试

## 在真实控件上测试

应用的 `test` 入口（`lupineNative.entry.test`）启动应用，并通过 `__lupine.test(testID, action, argument)` 操作它：按下真实的视图，在真实的输入框里打字，再把结果读回来。每个模板都有一个（`app/src/index.test.tsx`）。

```tsx
// src/index.test.tsx
import { Platform } from 'lupine.native.core';
import { runApp } from 'lupine.native.core/native';
import { App } from './app';

const act = (id: string, action: string, arg?: unknown) => __lupine.test!(id, action, arg);
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
let failed = 0;
const check = (name: string, ok: boolean) => {
  if (!ok) failed++;
  console.log(`TEST ${ok ? 'ok  ' : 'FAIL'} ${name}`);
};
const shot = async (name: string) => {
  if (Platform.OS === 'macos' || Platform.OS === 'windows') act('', 'screenshot', `shot-${name}.png`); // 桌面上自己截图
  console.log(`SHOT ${name}`); // 手机上由运行脚本截图
  await sleep(Platform.OS === 'macos' || Platform.OS === 'windows' ? 50 : 2500);
};

runApp(App);

(async () => {
  await sleep(1000);
  act('name', 'focus');
  act('name', 'type', 'Ada');
  check('input', act('name', 'text') === 'Ada');
  act('save', 'click');
  await sleep(300);
  check('saved', act('message', 'text') === '已保存');
  await shot('saved');
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'}`);
})();
```

```bash
npx lupine-native test macos   --app=my-app
npx lupine-native test ios     --app=my-app                       # 已启动的模拟器；--serial=<udid>
npx lupine-native test ios     --app=my-app --device --serial=<设备> --team=<团队>
npx lupine-native test android --app=my-app --serial=<adb 设备>
npx lupine-native test windows --app=my-app                       # 在 Mac 或 Linux 上用 Wine
npx lupine-native test windows --app=my-app --vm="Windows 11"      # 在 Parallels 里，见下文
```

`lupine-native test` 用测试入口构建应用，安装并启动它，收集它的输出；有失败时以退出码 1 结束。应用输出这些行：

| 行 | |
| --- | --- |
| `TEST ok <名字>`、`TEST FAIL <名字>` | 一项检查 |
| `TEST RESULT PASSED ...`、`TEST RESULT FAILED ...` | 结束；没有它的话，超过 `--seconds` 后判为失败 |
| `SHOT <名字>` | 截图：手机和模拟器上由运行脚本截取（`shot-<名字>.png`） |
| `TEST RESTART` | 再启动一次应用，用来测试保存下来的数据 |

- 日志（`log.txt`）和截图在应用输出文件夹的 `test-run` 里。
- 应用 id 会加上 `.test`，所以不会碰到正式版和它的数据；在手机和模拟器上，每次运行前会清除测试应用的数据。`--id` 可以指定别的 id（不能是正式版的）。
- `--fast`：原生部分只构建一次，之后只替换应用的脚本和文件（适用于插件和权限相同的应用）。
- `--seconds=300`：等待 `TEST RESULT` 的时间。`--size=414x896`：macOS 和 Windows 上窗口的大小。`--slow-shots`：应用里有 `__SLOW_SHOTS__`，截图后像在手机上一样多等一会儿。
- `--define=SUITE=components` 给测试入口一个常量，`native-demo` 用它选择要测试的部分。

### 操作

| 操作 | |
| --- | --- |
| `click` `toggle` `focus` `type`（文字） `caret` | 执行操作 |
| `touch` | 一根手指：`"start,time,0\|1,x,y,pageX,pageY"` |
| `text` `value` `enabled` `focused` `fits` | 读取；`fits`：文字完全可见 |
| `x` `y` `width` `height` `screenX` | 位置和大小 |
| `shown` | 它和外面的视图都显示着、都有大小（`display: 'none'` 的视图保留原来的大小；收起的 `Collapse` 里面也是） |
| `screenshot`（文件） | macOS、Windows：窗口的 PNG |

id 是 `testID`；有多个视图用同一个 id 时，以最新的为准。不存在的名字返回 `'<missing>'`。`testID` 为 `''` 时指根视图。

## 在 Mac 上用 Parallels 测试 Windows

Wine 没有 Direct2D，WebView 和视频也不能用，所以 Windows 版最终需要在真正的 Windows 上测试。用 Parallels Desktop（带 `prlctl` 的版本）可以在 Mac 上完成：

1. 虚拟机正在运行，有用户登录，装了 Parallels Tools，并且共享了 Mac 的主文件夹（默认如此）。项目在主文件夹里。
2. `prlctl list -a` 显示虚拟机的名字，用于 `--vm`。
3. Windows 里什么都不用装：Mac 用 llvm-mingw 构建，程序复制到 `%TEMP%\lupine-test` 运行，日志和截图会传回来。

```bash
prlctl list -a                                        # 虚拟机列表
npx lupine-native vm --vm="Windows 11" "tasklist"     # 在 Windows 里执行命令并取回输出
npx lupine-native vm --vm="Windows 11" "taskkill /IM MyApp.exe /F"
```

`lupine-native vm` 在后台隐藏执行命令（每个 `prlctl exec … cmd` 都会打开一个 Windows Terminal 窗口），输出通过共享文件夹 `dist/native/vm` 传回。环境变量 `LUPINE_RENDERER=software` 让程序不用显卡绘制，方便对比：

```bash
npx lupine-native vm --vm="Windows 11" "set LUPINE_RENDERER=software& cd /d %TEMP%\lupine-test\MyApp && MyApp.exe"
```

## 在浏览器里

网页上 `testID` 变成 `data-testid`，Playwright 之类的工具可以找到视图。`lupine.native.core/web` 的 `webTest(id, action, arg)` 在浏览器里提供上面的操作，同样的测试步骤也能在页面里运行。

## 逻辑

signal 和普通函数可以在 Node.js 里测试：

```ts web
import test from 'node:test';
import assert from 'node:assert';
import { createMemo, createSignal } from 'lupine.native.core';

test('total', () => {
  const [items, setItems] = createSignal([1, 2]);
  const total = createMemo(() => items().reduce((a, b) => a + b, 0));
  setItems([1, 2, 3]);
  assert.equal(total(), 6);
});
```
