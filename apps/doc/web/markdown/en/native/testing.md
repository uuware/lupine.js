---
title: Testing
---

# Testing

## On real controls

`--test` uses `entry.test` and opens `__lupine.test(testID, action, argument)` in the app: it drives real controls and reads them back.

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
  act('', 'screenshot', '/tmp/app.png'); // desktops
})();
```

```bash
npx lupine-native macos --app=apps/my-app --test --run
```

| Action | |
| --- | --- |
| `click` `toggle` `focus` `type` `caret` | do |
| `touch` | a finger: `"start,time,0\|1,x,y,pageX,pageY"` |
| `text` `value` `enabled` `focused` `fits` | read; `fits`: the text is completely visible |
| `x` `y` `width` `height` `screenX` | place and size |
| `screenshot` | desktops: a PNG file |

A name that isn't there gives `'<missing>'`. Give `testID` to what you want to test.

## Tests with one command

`lupine-native test` builds the test entry, runs it and shows the result; its exit code is 1 if something failed:

```bash
npx lupine-native test macos   --app=apps/my-app
npx lupine-native test ios     --app=apps/my-app                     # the booted simulator; --serial=<udid>
npx lupine-native test ios     --app=apps/my-app --device --serial=<device> --team=<team> --id=<an app id that may be signed>
npx lupine-native test android --app=apps/my-app --serial=<adb device>
npx lupine-native test windows --app=apps/my-app                     # in Wine
npx lupine-native test windows --app=apps/my-app --vm="Windows 11"    # in Parallels
```

- The app writes these lines: `TEST ok name`, `TEST FAIL name`, `TEST RESULT PASSED 10 ok`, `SHOT name` (a picture), `TEST RESTART` (it is started once more, to test what was saved).
- The log and the pictures are in `test-run` in the output folder of the app.
- The app id gets `.test`, so the data of the released app isn't touched; `--id` sets another one.
- `--fast`: the native part is built once, then only scripts and files change (for apps with the same plugins). `--size=414x896`: the size of a phone on a desktop. `--seconds=300`: how long it waits.

## Windows in Parallels on a Mac

Wine has no Direct2D, and web views and videos don't work there, so the Windows version needs a real Windows in the end. With Parallels Desktop (an edition with `prlctl`) that works from the Mac:

1. The virtual machine is running, somebody is logged in, Parallels Tools are installed, and the home folder of the Mac is shared with it (Options, Sharing; that is the default). The project is in the home folder.
2. `prlctl list -a` shows the name of the virtual machine, for `--vm`.
3. Nothing has to be installed in Windows: the Mac builds with llvm-mingw, the program is copied to `%TEMP%\lupine-test` and runs there, the log and the pictures come back.

Only the window of the app appears on the desktop of Windows, and closes at the end. A virtual machine that has just been started is slow: wait until it is quiet before you measure.

By hand:

```bash
prlctl list -a                                        # virtual machines
prlctl capture "Windows 11" --file windows.png        # the whole screen
npx lupine-native vm --vm="Windows 11" "tasklist"     # a command and its output
npx lupine-native vm --vm="Windows 11" "taskkill /IM MyApp.exe /F"
```

Don't use `prlctl exec … cmd`: each command opens a window of Windows Terminal, which doesn't always close. `lupine-native vm` runs it hidden; the output comes back through the shared folder (`dist/native/vm`). The home folder of the Mac is `\\Mac\Home` in Windows.

The environment variable `LUPINE_RENDERER=software` makes the program draw without the graphics card, to compare both:

```bash
npx lupine-native vm --vm="Windows 11" "set LUPINE_RENDERER=software& cd /d %TEMP%\lupine-test\MyApp && MyApp.exe"
```

## Logic

Signals and plain functions can be tested in Node.js:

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

## The web build

`testID` becomes `data-testid`, so Playwright and the like work.
