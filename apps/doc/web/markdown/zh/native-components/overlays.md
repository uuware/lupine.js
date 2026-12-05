---
title: 弹层
---

# 弹层

底部面板、对话框、消息和菜单都显示在页面上方。在应用里，它们由根组件最后一个子元素 `<OverlayHost />` 显示（见[概览](overview)）。在没有 `OverlayHost` 的 lupine.web 页面里，第一个弹层会自己在页面上方建一层。

## 询问

```tsx
import { ActionSheet, Button, MessageBox, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const run = async () => {
  if (await MessageBox.confirm({ title: '删除', message: '删除后无法恢复', okText: '删除', destructive: true })) Toast.success('已删除');

  const sort = await ActionSheet.select({
    title: '排序方式',
    selected: 'date',
    options: [{ label: '日期', value: 'date', icon: icons.calendar }, { label: '名称', value: 'name' }],
  }); // 所选的值，或 null

  const index = await ActionSheet.select({ title: '照片', options: ['拍照', '从相册选择', '删除'], destructive: 2 }); // 序号，或 -1

  const name = await MessageBox.prompt({ title: '名字', value: '小明', placeholder: '你的名字', required: true }); // 文字，或 null
  await MessageBox.alert({ message: `${sort} ${index} ${name}` });
};

export const Page = () => <Button title='询问' onPress={run} />;
```

它们都是从底部弹出的面板，在所有平台上样式相同。

| 名称 | 返回 |
| --- | --- |
| `MessageBox.alert({ message, okText? })` | 关闭时 |
| `MessageBox.confirm({ title?, message, okText?, cancelText?, destructive? })` | 点“确定”时为 `true` |
| `MessageBox.prompt({ title?, message?, value?, placeholder?, okText?, cancelText?, secure?, multiline?, required?, maxLength? })` | 输入的文字，或 `null` |
| `ActionSheet.select({ title?, options: string[], selected?, destructive?, cancelText? })` | 序号，或 `-1` |
| `ActionSheet.select({ title?, options: { label, value, icon? }[], selected?, destructive?, cancelText? })` | 值，或 `null` |

`selected` 的选项打勾，`destructive` 的选项显示为红色（序号或值）。没有给出的文字（确定、取消）使用当前语言。

<img src="/lupine.js/assets/doc/demo/sheet-actionsheet.png" width="220" alt="ActionSheet.select"> <img src="/lupine.js/assets/doc/demo/sheet-confirm.png" width="220" alt="MessageBox.confirm">

## 消息

```tsx
import { Banner, Loading, showProgress, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const save = async (upload: (onProgress: (part: number) => void) => Promise<void>) => {
  Toast.success('已保存');
  Banner.show({ title: '新消息', text: '你好', icon: icons.chat, onPress: () => {} });

  await Loading.during(new Promise((done) => setTimeout(done, 1000)), '请稍候…');

  const box = showProgress('photo.jpg');
  await upload((part) => box.set(part)); // 0..1
  box.close();
};
```

| 名称 | 说明 |
| --- | --- |
| `Toast.info/success/warning/error(text, ms?)` | 顶部的简短消息；同时只显示一个，显示时长随文字长度变化 |
| `Banner.show({ title?, text, icon?, ms?, onPress? })` | 顶部的通知，自己消失或向上推走；返回隐藏它的函数 |
| `Loading.show(text?)` / `Loading.hide()` | 屏幕中间的加载框，期间不能触摸；`show` 返回隐藏它的函数 |
| `Loading.during(promise, text?)` | promise 运行期间显示加载框；返回它的结果 |
| `showProgress(title?)` | 底部带百分比的进度框，页面仍可使用：`set(fraction, title?)`、`close()` |

## 面板

面板由 signal 控制打开和关闭：

```tsx
import { createSignal, View } from 'lupine.native.core';
import { BottomSheet, Button, Dialog, SideMenu, SlidePanel, T } from 'lupine.native.components';

export const Panels = () => {
  const [open, setOpen] = createSignal('');
  const close = () => setOpen('');
  return (
    <View style={{ flex: 1, gap: 8 }}>
      <Button title='面板' onPress={() => setOpen('sheet')} />
      <Button title='对话框' onPress={() => setOpen('dialog')} />
      <BottomSheet visible={() => open() === 'sheet'} onClose={close}>
        <View style={{ padding: 20 }}><T>向下拖动关闭</T></View>
      </BottomSheet>
      <SlidePanel visible={() => open() === 'panel'} onClose={close} title='设置'><T>...</T></SlidePanel>
      <SideMenu visible={() => open() === 'menu'} onClose={close}><T>...</T></SideMenu>
      <Dialog visible={() => open() === 'dialog'} onClose={close} title='评分' buttons={[{ title: '好', kind: 'primary', onPress: close }, { title: '以后再说', onPress: close }]}>
        <T>你喜欢这个应用吗？</T>
      </Dialog>
    </View>
  );
};
```

| 名称 | 说明 |
| --- | --- |
| `BottomSheet` | 从底部弹出的面板，内容随意；向下拖动顶部或点变暗的页面关闭。另有 `head`、`color`、`maxWidth`、`maxHeight` |
| `Dialog` | 带 `title`、任意内容和 `buttons`（`title`、`kind`、`disabled`、`onPress`）的面板 |
| `SlidePanel` | 从右边滑入的页面，带标题栏（`title`）和可滚动的内容 |
| `SideMenu` | 从左边滑出的抽屉 |

它们都接受 `visible`（函数）、`onClose` 和 `testID`；Android 的返回键会关闭它们。需要返回值的面板用 `openSheet`（见[选择器](pickers)）。

```tsx
import { createSignal, View } from 'lupine.native.core';
import { DragSheet, T } from 'lupine.native.components';

export const MapPage = () => {
  const [at, setAt] = createSignal(0);
  return (
    <View style={{ flex: 1 }}>
      {/* ……地图…… */}
      <DragSheet heights={[0.15, 0.5, 0.9]} at={at} onChange={setAt}>
        <T>拖到三个高度之一</T>
      </DragSheet>
    </View>
  );
};
```

`DragSheet` 是放在页面前面（页面的最后一个子元素）的面板，停在 `heights` 中的某个高度（页面高度的比例）；`at` 是序号，`mask` 让页面变暗，`head` 替换拖动把手，内容可以滚动。

<img src="/lupine.js/assets/doc/demo/sheet-dragsheet.png" width="220" alt="DragSheet"> <img src="/lupine.js/assets/doc/demo/sheet-dialog.png" width="220" alt="Dialog">

## 菜单、提示、引导

```tsx
import { View } from 'lupine.native.core';
import { Button, Icon, PopupMenu, startTour, T, Tooltip, TourTarget } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Toolbar = () => (
  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
    <PopupMenu items={[{ label: '编辑', value: 'edit', icon: icons.edit }, { label: '删除', value: 'delete', destructive: true }]} onSelect={(value) => console.log(value)}>
      <Icon name={icons.more} />
    </PopupMenu>
    <Tooltip text='长按时显示' placement='bottom'>
      <Icon name={icons.help} />
    </Tooltip>
    <TourTarget id='save'>
      <Button title='保存' />
    </TourTarget>
    <Button title='引导' onPress={() => startTour([{ target: 'save', title: '保存', text: '保存你的工作' }, { text: '就这些' }])} />
  </View>
);
```

| 名称 | 说明 |
| --- | --- |
| `PopupMenu` | 点击子元素时在旁边弹出菜单：`items`（`label`、`value`、`icon`、`destructive`、`disabled`、`selected`）、`onSelect`、`placement`（`'top'`、`'bottom'`、`'left'`、`'right'`）、`align`、`width` |
| `showPopup(rect, items, options?)` | 在窗口的某个矩形旁弹出同样的菜单；返回值或 `null` |
| `Tooltip` | 长按子元素时显示提示（`trigger='press'`：点击时），鼠标停在上面时也会显示；`text`、`placement`、`ms` |
| `TourTarget` / `startTour(steps)` | 依次指向各个目标的卡片：`target`（`TourTarget` 的 `id`；没有时卡片显示在中间）、`title`、`text`、`placement`、`before`（例如先滚动到那里）；走完全程时返回 `true` |

## 窗口

```tsx
import { Button, openWindow, T } from 'lupine.native.components';

export const Tools = () => (
  <Button title='窗口' onPress={() => openWindow({ title: '工具', x: 40, y: 80, width: 300, height: 200, content: (close) => <T onPress={close}>关闭我</T> })} />
);
```

`openWindow` 在页面上方打开一个窗口，拖标题栏移动，拖右下角改变大小；最后触摸的窗口在最前面。选项：`title`、`content(close)`、`footer`、`x`、`y`、`width`、`height`、`minWidth`、`minHeight`、`resizable`（默认 true）、`onClose`。它返回关闭窗口的函数。`FloatingWindow`（`visible` 加同样的选项，子元素作为内容）在 signal 为真时显示窗口。

## 自己做弹层

```tsx
import { View } from 'lupine.native.core';
import { col, openOverlay } from 'lupine.native.components';

export const dim = () =>
  openOverlay((remove) => <View onPress={remove} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: col('mask') }} />);
```

`openOverlay(render)` 把任意内容放在最上层，返回移除它的函数。`openSoft((shown, close) => ...)` 作用相同，另外提供 `shown()` signal 用于淡入淡出。`placeNear(anchor, size, area, placement)` 计算一个方块放在某个矩形旁边的位置。
