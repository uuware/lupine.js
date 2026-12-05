---
title: 桌面
---

# 桌面 (macOS、Windows)

这一页的功能只有桌面有，其他平台会抛出错误：先判断 `Platform.OS`。

## 文件夹与对话框

```tsx
import { createSignal, desktop, files, pickFiles, Text, View } from 'lupine.native.core';

const Convert = () => {
  const [paths, setPaths] = createSignal<string[]>([]);
  desktop.onDrop((dropped) => setPaths([...paths(), ...dropped])); // 拖到窗口上的文件
  const save = async () => {
    const path = await desktop.saveFile('result.txt'); // 取消时是 ''
    if (path) {
      await files.write(path, paths().join('\n'));
      await desktop.reveal(path); // 在访达或资源管理器中显示
    }
  };
  return (
    <View style={{ flex: 1 }}>
      <Text onPress={async () => setPaths(await pickFiles({ types: 'video/*', multiple: true }))}>选择</Text>
      <Text onPress={save}>{() => `${paths().length}`}</Text>
    </View>
  );
};
```

| | |
| --- | --- |
| `desktop.folder(kind)` | `'program' 'home' 'videos' 'downloads' 'temp'` |
| `desktop.pickFolder()` `saveFile(name)` | 对话框 |
| `desktop.open(path)` `reveal(path)` | 用默认程序打开；在文件夹中显示 |
| `desktop.onDrop(fn)` | 路径和位置 |

## 运行其他程序

例如随应用带上的 ffmpeg：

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

// 读取输出
const version = async () => {
  const process = startProcess(ffmpeg, ['-version'], { output: true });
  let text = '';
  for (let data; (data = await process.read(4096)); ) text += new TextDecoder().decode(data);
  await process.exit;
  return text;
};
```

`write(data)` 写入它的输入（等它读取，不会堆积），`closeInput()` 结束，`kill()` 终止。程序随应用一起结束。

## 导出视频帧

`paintPixels` 返回一帧的 RGBA，直接写给编码程序；声音用离线音频上下文渲染：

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

## 窗口

- 初始大小：`lupineNative.window`，如 `"1200x800"`；标题是 `title`，用 lupine.native.core 的 `setTitle('...')` 修改（lupine.native.components 的路由会设置路由的 `title`）。
- `launchArgs()` 返回程序的启动参数（例如用它打开的文件）。
- 布局跟随 `windowInfo()`；菜单栏用 `MenuBar`，快捷键用 `onShortcut`（见 [手势](touch)）。
- 可移动的浮动窗口：`openWindow`（`lupine.native.components`）。
