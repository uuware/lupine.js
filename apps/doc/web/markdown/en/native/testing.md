---
title: Testing
---

# Testing

## Tests on the real controls

The `test` entry of an app (`lupineNative.entry.test`) starts the app and drives it through `__lupine.test(testID, action, argument)`: it presses the real views, types into the real fields and reads them back. Every template has one (`app/src/index.test.tsx`).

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
  if (Platform.OS === 'macos' || Platform.OS === 'windows') act('', 'screenshot', `shot-${name}.png`); // desktops take it themselves
  console.log(`SHOT ${name}`); // on phones the runner takes it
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
  check('saved', act('message', 'text') === 'Saved');
  await shot('saved');
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'}`);
})();
```

```bash
npx lupine-native test macos   --app=my-app
npx lupine-native test ios     --app=my-app                       # the booted simulator; --serial=<udid>
npx lupine-native test ios     --app=my-app --device --serial=<device> --team=<team>
npx lupine-native test android --app=my-app --serial=<adb device>
npx lupine-native test windows --app=my-app                       # in Wine on a Mac or Linux
npx lupine-native test windows --app=my-app --vm="Windows 11"      # in Parallels, see below
```

`lupine-native test` builds the app with its test entry, installs and starts it, collects what it writes and ends with exit code 1 if something failed. The app writes these lines:

| Line | |
| --- | --- |
| `TEST ok <name>`, `TEST FAIL <name>` | a check |
| `TEST RESULT PASSED ...`, `TEST RESULT FAILED ...` | the end; without it the run fails after `--seconds` |
| `SHOT <name>` | a picture: the runner takes it on phones and simulators (`shot-<name>.png`) |
| `TEST RESTART` | the app is started once more, to test what it has stored |

- The log (`log.txt`) and the pictures are in `test-run` in the output folder of the app.
- The app id gets `.test`, so the released app and its data are never touched; on phones and simulators the test app's data is removed before each run. `--id` sets another id (never the released one).
- `--fast`: the native part is built once, then only the scripts and files of the app change (for apps with the same plugins and permissions).
- `--seconds=300`: how long it waits for `TEST RESULT`. `--size=414x896`: the size of the window on macOS and Windows. `--slow-shots`: the app sees `__SLOW_SHOTS__` and waits after a picture as long as on phones.
- `--define=SUITE=components` gives the test entry a constant, as `native-demo` does to choose a part.

### Actions

| Action | |
| --- | --- |
| `click` `toggle` `focus` `type` (text) `caret` | do something |
| `touch` | a finger: `"start,time,0\|1,x,y,pageX,pageY"` |
| `text` `value` `enabled` `focused` `fits` | read; `fits`: the text is completely visible |
| `x` `y` `width` `height` `screenX` | place and size |
| `shown` | it and the views around it are displayed and have a size (a view with `display: 'none'` keeps its size; so does the inside of a closed `Collapse`) |
| `screenshot` (file) | macOS, Windows: a PNG of the window |

The id is a `testID`; when several views have it, the newest one counts. A name that isn't there gives `'<missing>'`. `testID` `''` is the root.

## Windows in Parallels on a Mac

Wine has no Direct2D, and web views and videos don't work there, so the Windows version needs a real Windows in the end. With Parallels Desktop (an edition with `prlctl`) that works from the Mac:

1. The virtual machine is running, somebody is logged in, Parallels Tools are installed, and the home folder of the Mac is shared with it (the default). The project is in the home folder.
2. `prlctl list -a` shows the name of the virtual machine, for `--vm`.
3. Nothing has to be installed in Windows: the Mac builds with llvm-mingw, the program is copied to `%TEMP%\lupine-test` and runs there, the log and the pictures come back.

```bash
prlctl list -a                                        # virtual machines
npx lupine-native vm --vm="Windows 11" "tasklist"     # a command in Windows, and its output
npx lupine-native vm --vm="Windows 11" "taskkill /IM MyApp.exe /F"
```

`lupine-native vm` runs the command hidden (each `prlctl exec … cmd` would open a window of Windows Terminal) and brings the output back through the shared folder `dist/native/vm`. The variable `LUPINE_RENDERER=software` makes the program draw without the graphics card, to compare both:

```bash
npx lupine-native vm --vm="Windows 11" "set LUPINE_RENDERER=software& cd /d %TEMP%\lupine-test\MyApp && MyApp.exe"
```

## In a browser

On the web `testID` becomes `data-testid`, so Playwright and the like find the views. `webTest(id, action, arg)` of `lupine.native.core/web` has the actions above in a browser, so the same test steps can run in a page.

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
