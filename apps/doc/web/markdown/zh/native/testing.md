---
title: 测试
---

# 测试

## 在真实控件上

`--test` 使用 `entry.test`，并在应用里打开 `__lupine.test(testID, 动作, 参数)`：它操作真实的控件，再读回结果。

```tsx
// src/index.test.tsx
import { runApp } from 'lupine.native.core/native';
import { App } from './app';

const act = (id: string, action: string, arg?: unknown) => __lupine.test!(id, action, arg);
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const check = (name: string, ok: boolean) => console.log(`TEST ${ok ? 'ok  ' : 'FAIL'} ${name}`);

runApp(App);

(async () => {
  await sleep(1000);
  act('name', 'focus');
  act('name', 'type', 'Ada');
  check('input', act('name', 'text') === 'Ada');
  act('save', 'click');
  await sleep(300);
  check('saved', act('message', 'text') === 'Saved');
  act('', 'screenshot', '/tmp/app.png'); // 桌面
})();
```

```bash
npx lupine-native macos --app=apps/my-app --test --run
```

| 动作 | |
| --- | --- |
| `click` `toggle` `focus` `type` `caret` | 操作 |
| `touch` | 手指：`"start,时间,0\|1,x,y,pageX,pageY"` |
| `text` `value` `enabled` `focused` `fits` | 读取；`fits`：文字完整可见 |
| `x` `y` `width` `height` `screenX` | 位置和大小 |
| `screenshot` | 桌面：存成 PNG |

没有这个名字的控件返回 `'<missing>'`。给要测试的控件写 `testID`。

## 一条命令测试

`lupine-native test` 编译测试入口、运行、显示结果，失败时退出码是 1：

```bash
npx lupine-native test macos   --app=apps/my-app
npx lupine-native test ios     --app=apps/my-app                     # 已启动的模拟器；--serial=<udid>
npx lupine-native test ios     --app=apps/my-app --device --serial=<设备> --team=<团队> --id=<可签名的包名>
npx lupine-native test android --app=apps/my-app --serial=<adb 设备>
npx lupine-native test windows --app=apps/my-app                     # 在 Wine 里
npx lupine-native test windows --app=apps/my-app --vm="Windows 11"    # 在 Parallels 里
```

- 应用输出这些行：`TEST ok 名字`、`TEST FAIL 名字`、`TEST RESULT PASSED 10 ok`、`SHOT 名字`（截图）、`TEST RESTART`（再启动一次，用来测保存的数据）。
- 日志和截图在应用输出目录的 `test-run` 里。
- 包名自动加 `.test`，不会碰正式应用的数据；`--id` 可以指定别的。
- `--fast`：原生部分只编一次，之后每个应用只换脚本和资源（插件相同的应用）。`--size=414x896`：桌面上用手机的尺寸。`--seconds=300`：最多等多久。

## 在 Mac 上用 Parallels 的 Windows

Wine 没有 Direct2D，网页视图和视频也跑不起来，所以 Windows 版最后要在真 Windows 上测。有 Parallels Desktop（带 `prlctl` 的版本）就不用离开 Mac：

1. 虚拟机已启动并登录，装了 Parallels Tools；选项 → 共享里共享了 Mac 的个人文件夹（默认就是）。项目要在个人文件夹里。
2. 虚拟机的名字用 `prlctl list -a` 查看，传给 `--vm`。
3. 不需要在 Windows 里装任何开发工具：在 Mac 上用 llvm-mingw 编译，程序复制到 `%TEMP%\lupine-test` 里运行，日志和截图传回 Mac。

测试时 Windows 桌面上只出现应用窗口，结束后自己关闭。刚开机的虚拟机很慢，等它安静下来再测速度。

手动操作：

```bash
prlctl list -a                                        # 虚拟机和状态
prlctl capture "Windows 11" --file windows.png        # 整个屏幕
npx lupine-native vm --vm="Windows 11" "tasklist"     # 运行一条命令，显示输出
npx lupine-native vm --vm="Windows 11" "taskkill /IM MyApp.exe /F"
```

不要用 `prlctl exec … cmd`：每条命令都会打开一个 Windows 终端窗口，有时不会自己关掉。`lupine-native vm` 隐藏运行命令，输出经共享文件夹传回（`dist/native/vm`）。Mac 的个人文件夹在 Windows 里是 `\\Mac\Home`。

环境变量 `LUPINE_RENDERER=software` 让程序不用显卡绘制，用来对比两种画法：

```bash
npx lupine-native vm --vm="Windows 11" "set LUPINE_RENDERER=software& cd /d %TEMP%\lupine-test\MyApp && MyApp.exe"
```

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

## 网页版

`testID` 变成 `data-testid`，用 Playwright 之类的工具即可。
