---
title: Desktops
---

# Desktops (macOS, Windows)

What is on this page exists on desktops only and throws elsewhere: look at `Platform.OS` first.

## Folders and dialogs

```tsx
import { createSignal, desktop, files, pickFiles, Text, View } from 'lupine.native.core';

const Convert = () => {
  const [paths, setPaths] = createSignal<string[]>([]);
  desktop.onDrop((dropped) => setPaths([...paths(), ...dropped])); // files that are dropped on the window
  const save = async () => {
    const path = await desktop.saveFile('result.txt'); // '' if cancelled
    if (path) {
      await files.write(path, paths().join('\n'));
      await desktop.reveal(path); // in the Finder or the Explorer
    }
  };
  return (
    <View style={{ flex: 1 }}>
      <Text onPress={async () => setPaths(await pickFiles({ types: 'video/*', multiple: true }))}>Choose</Text>
      <Text onPress={save}>{() => `${paths().length}`}</Text>
    </View>
  );
};
```

| | |
| --- | --- |
| `desktop.folder(kind)` | `'program' 'home' 'videos' 'downloads' 'temp'` |
| `desktop.pickFolder()` `saveFile(name)` | dialogs |
| `desktop.open(path)` `reveal(path)` | open with its program; show in its folder |
| `desktop.onDrop(fn)` | paths, and where |

## Other programs

Such as an ffmpeg that comes with the app:

```json
"lupineNative": {
  "macos": { "files": { "tools": "bin/macos" } },
  "windows": { "files": { "tools": "bin/windows" } }
}
```

```ts
import { desktop, Platform, startProcess } from 'lupine.native.core';

const ffmpeg = `${desktop.folder('program')}/tools/ffmpeg${Platform.OS === 'windows' ? '.exe' : ''}`;
const convert = async (from: string, to: string) => {
  const process = startProcess(ffmpeg, ['-y', '-i', from, to], { onLine: (line) => console.log(line) });
  if ((await process.exit) !== 0) throw new Error('failed');
};

// reading its output
const version = async () => {
  const process = startProcess(ffmpeg, ['-version'], { output: true });
  let text = '';
  for (let data; (data = await process.read(4096)); ) text += new TextDecoder().decode(data);
  await process.exit;
  return text;
};
```

`write(data)` feeds its input (it waits until the program has taken it), `closeInput()` ends that, `kill()` ends the program. It ends with the app.

## Frames of a film

`paintPixels` gives the RGBA of a frame, ready for an encoder; sound comes from an offline audio context:

```ts
import { paintPixels, Process } from 'lupine.native.core';

const writeFrames = async (encoder: Process, count: number) => {
  for (let i = 0; i < count; i++) {
    const pixels = await paintPixels(1280, 720, (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 1280, 720);
      ctx.fillStyle = '#1677ff';
      ctx.fillRect(i * 4, 300, 100, 100);
    });
    await encoder.write(pixels);
  }
  await encoder.closeInput();
};
```

## The window

- Its first size is `lupineNative.window`, such as `"1200x800"`; its title is `title`, and `setTitle('...')` of lupine.native.core changes it (the router of lupine.native.components sets the `title` of a route).
- `launchArgs()` gives the arguments of the program (a file that was opened with it, for example).
- The layout follows `windowInfo()`; for a menu there is `MenuBar`, for shortcuts `onShortcut` (see [Touch](touch)).
- Floating windows that can be moved: `openWindow` (`lupine.native.components`).
