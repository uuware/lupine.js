---
title: 按钮和展示
---

# 按钮和展示

## 按钮

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Button, IconButton } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Buttons = () => {
  const [busy, setBusy] = createSignal(false);
  const [playing, setPlaying] = createSignal(false);
  return (
    <View style={{ gap: 8 }}>
      <Button title='保存' kind='primary' icon={icons.check} loading={busy} onPress={() => setBusy(true)} />
      <Button title='取消' kind='outline' size='small' />
      <Button title='删除' kind='destructive' block disabled={busy} />
      <Button title='播放' selected={playing} icon={() => (playing() ? icons.pause : icons.play)} onPress={() => setPlaying(!playing())} />
      <Button title='帮助' kind='ghost' href='/help' />
      <IconButton name={icons.settings} onPress={() => {}} />
    </View>
  );
};
```

| `Button` 属性 | 说明 |
| --- | --- |
| `title` `icon` | 文字和图标（都可以是函数） |
| `kind` | `'primary'`、`'secondary'`（默认）、`'outline'`、`'ghost'`、`'destructive'` |
| `size` | `'small'`、`'medium'`（默认）、`'large'` |
| `onPress` `href` | 点击时做什么；`href` 让它变成链接（应用内路径，或在外部打开的地址） |
| `loading` `disabled` | 不能点击，并变淡 |
| `selected` | 保持按下状态：开关按钮 |
| `block` | 和父元素一样宽 |

`IconButton`：`name`、`onPress`、`size`（图标大小，默认 22）、`color`、`selected`。

<img src="/lupine.js/assets/doc/demo/buttons.png" width="320" alt="Button, IconButton">

## 悬浮按钮

```tsx
import { View } from 'lupine.native.core';
import { Fab, FloatingIconMenu } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Photos = () => (
  <View style={{ flex: 1 }}>
    {/* ……页面内容…… */}
    <Fab icon={icons.plus} label='新建' onPress={() => {}} />
    <FloatingIconMenu
      at={{ left: 20, bottom: 20 }}
      items={[
        { key: 'photo', icon: icons.camera, label: '照片', onPress: () => {} },
        { key: 'file', icon: icons.file, label: '文件', onPress: () => {} },
      ]}
    />
  </View>
);
```

两者都放在页面的最后，这样会盖在页面上面。`Fab`：`icon`、`label`（变成宽按钮）、`onPress`、`at`（`{ top, left, right, bottom }`，默认右下角）、`size`（56）、`color`、`visible`。`FloatingIconMenu` 朝 `direction`（默认 `'up'`，还有 `'down'`、`'left'`、`'right'`）展开它的 `items`（`key`、`icon`、`label`、`onPress`、`color`）；`icon` 是主按钮的图标。

## 文字和图标

```tsx
import { Icon, T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Texts = () => (
  <>
    <T kind='title'>标题</T>
    <T kind='secondary' numberOfLines={2}>一段描述，超过两行会被截断。</T>
    <T href='https://example.com'>一个链接</T>
    <Icon name={icons.star} size={20} fill color='#f2a600' />
  </>
);
```

`T` 是使用主题颜色的 `Text`：`kind` 可以是 `'title'`、`'subtitle'`、`'body'`（默认）、`'secondary'` 或 `'caption'`；另有 `style`、`numberOfLines`、`href`、`onPress`。`Icon`：`name`（`lupine.core/icons` 的图标，见[图标](../essentials/icons)）、`size`（22）、`color`（默认文字颜色）、`fill`。

## 卡片、徽标、空页面

```tsx
import { Avatar, Badge, Card, EmptyView, Skeleton, T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const People = () => (
  <>
    <Card onPress={() => {}} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <Avatar name='Ada Lovelace' size={44} />
      <T kind='subtitle' style={{ flex: 1 }}>Ada</T>
      <Badge count={3} />
    </Card>
    <Skeleton width='60%' height={16} />
    <EmptyView icon={icons.folder} title='没有文件' action='新建' onAction={() => {}} />
  </>
);
```

| 名称 | 属性 |
| --- | --- |
| `Card` | `onPress`、`style`：带内边距的浮起方块 |
| `Avatar` | `name`（显示首字母）、`size`（40） |
| `Badge` | `count`（超过 99 显示 99+）、`style` |
| `Skeleton` | `width`、`height`、`radius`：加载数据时闪烁的占位块 |
| `EmptyView` | `icon`、`title`（默认“Nothing here”，中文为“暂无内容”）、`action` 和 `onAction` |

## 进度和评分

```tsx
import { createSignal, Spinner } from 'lupine.native.core';
import { Progress, ProgressRing, Stars, T } from 'lupine.native.components';

export const Loading = () => {
  const [value] = createSignal(0.4); // 0 到 1
  return (
    <>
      <Progress value={value} height={6} />
      <ProgressRing value={value} size={64}>
        <T kind='caption'>{() => `${Math.round(value() * 100)}%`}</T>
      </ProgressRing>
      <Stars value={3.5} />
      <Spinner />
    </>
  );
};
```

`Progress`：`value`（0 到 1）、`color`、`height`（6）。`ProgressRing`：`value`、`size`（64）、`width`（6）、`color`、`trackColor`，子元素显示在中间。`Stars` 能显示部分星（`value`、`max` 5、`size`、`color`）；加上 `onChange` 就成了输入控件，见[表单](forms)。`Spinner` 是 lupine.native.core 的基础组件。

## 复制

```tsx
import { CopyButton } from 'lupine.native.components';

export const Code = () => <CopyButton text='ABC-123' label='复制' />;
```

`CopyButton` 把 `text` 放进剪贴板，并短暂显示“已复制”；没有 `label` 时只显示图标（`size`、`color`）。
