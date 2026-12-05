---
title: 按钮与显示
---

# 按钮与显示

## 按钮

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Button, Fab, FloatingIconMenu, IconButton } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Buttons = () => {
  const [busy, setBusy] = createSignal(false);
  return (
    <View style={{ gap: 8, flex: 1 }}>
      <Button title='保存' kind='primary' icon={icons.check} loading={busy} onPress={() => setBusy(true)} />
      <Button title='取消' kind='outline' size='small' />
      <Button title='删除' kind='destructive' block disabled={busy} />
      <IconButton name={icons.settings} onPress={() => {}} />
      <Fab icon={icons.plus} label='新建' onPress={() => {}} />
      <FloatingIconMenu at={{ left: 20, bottom: 20 }} items={[{ key: 'photo', icon: icons.camera, label: '拍照', onPress: () => {} }]} />
    </View>
  );
};
```

`kind`：`primary secondary outline ghost destructive`；`size`：`small medium large`。`Fab` 和 `FloatingIconMenu` 是页面的最后一个子元素。

`selected` 让按钮保持按下的样子，用作开关：`<Button title='播放' selected={playing} icon={() => (playing() ? icons.pause : icons.play)} onPress={() => setPlaying(!playing())} />`（`IconButton` 也有）。`href` 让它成为链接：应用里的路径打开那一页（`router.push`），带协议的地址用浏览器打开（`openURL`）；在 web 上它是 `<a href>`，按着修饰键点击会在新标签页打开。`Row` 和 `T` 也有 `href`。

## 文字与图标

```tsx
import { Icon, T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Texts = () => (
  <>
    <T kind='title'>标题</T>
    <T kind='secondary' numberOfLines={2}>说明</T>
    <Icon name={icons.star} size={20} fill color='#f2a600' />
  </>
);
```

`kind`：`title subtitle body secondary caption`。图标来自 `lupine.core/icons`（见[图标](../native/canvas)）。

## 卡片、徽标、空白

```tsx
import { Avatar, Badge, Card, EmptyView, Skeleton, Stars, T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Show = () => (
  <>
    <Card onPress={() => {}} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <Avatar name='Ada Lovelace' size={44} />
      <T kind='subtitle'>Ada</T>
      <Badge count={3} />
    </Card>
    <Skeleton width='60%' height={16} />
    <Stars value={3.5} />
    <EmptyView icon={icons.folder} title='没有文件' action='新建' onAction={() => {}} />
  </>
);
```

## 进度

```tsx
import { createSignal, Spinner } from 'lupine.native.core';
import { Progress, ProgressRing, T } from 'lupine.native.components';

const Loading = () => {
  const [value] = createSignal(0.4); // 0 到 1
  return (
    <>
      <Progress value={value} height={6} />
      <ProgressRing value={value} size={64}>
        <T kind='caption'>{() => `${Math.round(value() * 100)}%`}</T>
      </ProgressRing>
      <Spinner />
    </>
  );
};
```

## 复制

```tsx
import { CopyButton } from 'lupine.native.components';

const Code = () => <CopyButton text='ABC-123' label='复制' />;
```
