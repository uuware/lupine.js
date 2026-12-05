---
title: 弹层与提示
---

# 弹层与提示

应用最外层的最后要有 `<OverlayHost />`。

## 提示与询问

```tsx
import { ActionSheet, Banner, Button, Loading, MessageBox, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const run = async () => {
  Toast.success('已保存');
  Banner.show({ title: '新消息', text: 'Hello', icon: icons.chat, onPress: () => {} });

  if (await MessageBox.confirm({ title: '删除', message: '不能撤销', destructive: true })) {
    await Loading.during(new Promise((done) => setTimeout(done, 1000)), '请稍候…');
  }
  const choice = await ActionSheet.select({
    title: '排序',
    selected: 'date',
    options: [{ label: '日期', value: 'date' }, { label: '名称', value: 'name' }],
  }); // 取消时是 null
  await MessageBox.alert({ message: String(choice) });
};
const Page = () => <Button title='运行' onPress={run} />;
```

`options` 是文字时，结果是下标（取消是 `-1`）；带输入框的问题用 `MessageBox.prompt`：

```tsx
const index = await ActionSheet.select({ title: '照片', options: ['拍照', '从相册选择', '删除'], destructive: 2 });
const name = await MessageBox.prompt({ title: '名字', value: '小明', placeholder: '你的名字', required: true }); // 取消是 null
```

需要一些时间的事（比如上传）可以用 `showProgress`：底部显示一个进度框，页面照样能用：

```tsx
const box = showProgress('photo.jpg');
await uploadFile(file, '/api/upload', { onProgress: (part) => box.set(part) }); // 0..1
box.close();
```

在 lupine.web 的页面里（没有 `OverlayHost`），它们会在页面上面自己建一个，所以网站也能用。

## 面板

由 signal 打开和关闭：

```tsx
import { createSignal, View } from 'lupine.native.core';
import { BottomSheet, Button, Dialog, DragSheet, SideMenu, SlidePanel, T } from 'lupine.native.components';

const Page = () => {
  const [open, setOpen] = createSignal('');
  const close = () => setOpen('');
  return (
    <View style={{ flex: 1 }}>
      <Button title='Sheet' onPress={() => setOpen('sheet')} />
      <BottomSheet visible={() => open() === 'sheet'} onClose={close}>
        <View style={{ padding: 20 }}><T>...</T></View>
      </BottomSheet>
      <SlidePanel visible={() => open() === 'panel'} onClose={close} title='设置'><T>...</T></SlidePanel>
      <SideMenu visible={() => open() === 'menu'} onClose={close}><T>...</T></SideMenu>
      <Dialog visible={() => open() === 'dialog'} onClose={close} title='评分' buttons={[{ title: 'OK', kind: 'primary', onPress: close }]}>
        <T>...</T>
      </Dialog>
      <DragSheet heights={[0.15, 0.5, 0.9]} at={0} onChange={(index) => console.log(index)}><T>拖到不同的高度</T></DragSheet>
    </View>
  );
};
```

## 菜单、说明、引导

```tsx
import { View } from 'lupine.native.core';
import { Button, PopupMenu, startTour, T, Tooltip, TourTarget } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Page = () => (
  <View>
    <PopupMenu items={[{ label: '编辑', value: 'edit', icon: icons.edit }, { label: '删除', value: 'delete', destructive: true }]} onSelect={(value) => console.log(value)}>
      <T>⋯</T>
    </PopupMenu>
    <Tooltip text='长按显示' placement='top'><T>?</T></Tooltip>
    <TourTarget id='save'><Button title='保存' /></TourTarget>
    <Button title='引导' onPress={() => startTour([{ target: 'save', title: '保存', text: '在这里保存' }, { text: '完成' }])} />
  </View>
);
```

## 浮动窗口

```tsx
import { Button, openWindow, T } from 'lupine.native.components';

const Page = () => <Button title='窗口' onPress={() => openWindow({ title: '工具', x: 40, y: 80, width: 300, height: 200, resizable: true, content: (close) => <T>...</T> })} />;
```

## 自己的弹层

```tsx
import { View } from 'lupine.native.core';
import { openOverlay } from 'lupine.native.components';

const show = () =>
  openOverlay((remove) => <View onPress={remove} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)' }} />);
```
