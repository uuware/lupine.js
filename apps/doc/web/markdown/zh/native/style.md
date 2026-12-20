---
title: 样式与布局
---

# 样式与布局

样式是对象，每个值都可以是函数。没有样式表文件，没有继承：公共样式写成常量，用 `...` 合并。

```tsx
import { createSignal, Text, TextStyle, View, ViewStyle } from 'lupine.native.core';

const card: ViewStyle = { padding: 12, borderRadius: 12, backgroundColor: '#ffffff', boxShadow: '0 2px 8px rgba(0,0,0,0.15)' };
const title: TextStyle = { fontSize: 18, fontWeight: '700' };

const Card = () => {
  const [on, setOn] = createSignal(false);
  return (
    <View style={{ ...card, opacity: () => (on() ? 1 : 0.6) }} onPress={() => setOn(!on())}>
      <Text style={[title, { color: '#333333' }]}>标题</Text>
    </View>
  );
};
```

## 布局

flexbox，默认**从上到下**。数字是与密度无关的像素。

- 尺寸：`width height minWidth maxWidth minHeight maxHeight`，可以是数字、`'50%'`、`'auto'`；`aspectRatio`。
- 方向：`flexDirection flexWrap justifyContent alignItems alignSelf gap`。
- 伸缩：`flex flexGrow flexShrink flexBasis`。`flex: 1` 占满剩余空间。
- 默认不收缩（`flexShrink: 0`），但没有自己宽度的子元素最多和所在的行一样宽：行里只有一段文字时，它在行宽处换行，各平台一样。旁边还有别的子元素时，给文字 `flex: 1`，它就在剩下的空间里换行。
- 间距：`margin padding`，以及 `Top Right Bottom Left Horizontal Vertical`。
- `position: 'absolute'` 加 `top right bottom left`；`display: 'none'` 隐藏。

```tsx
import { Text, View } from 'lupine.native.core';

const Row = () => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#1677ff' }} />
    <Text style={{ flex: 1 }} numberOfLines={1}>占满中间</Text>
    <Text>12:30</Text>
    <View style={{ position: 'absolute', right: 8, top: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: 'red' }} />
  </View>
);
```

## 外观

| | |
| --- | --- |
| `backgroundColor` | `#rgb #rrggbb #rrggbbaa rgb() rgba()` 和一些名字 |
| `backgroundImage` | `linear-gradient(135deg, #fff 0%, #000 100%)` |
| `borderWidth borderColor borderRadius` | 每个角、每条边可以不同 |
| `boxShadow` | `0 2px 6px rgba(0,0,0,0.3)` |
| `opacity` `overflow: 'hidden'` `zIndex` | |
| `translateX translateY scale rotate` | 不影响布局；平移可以是 `'100%'`，旋转是度 |
| `scaleX scaleY rotateX rotateY` | 沿一个轴缩放（`scaleX: -1` 是镜像），以及带一点透视的 3D 旋转（翻转的卡片） |

只有一边的边框（`borderBottomWidth`、`borderBottomColor`）画成视图内部的一条线，不影响布局。不支持的写法（`borderStyle`、`filter`、`perspective`）在 TypeScript 里就是错误。

## 响应式

```tsx
import { media, View } from 'lupine.native.core';
import { Columns, Grid, screenSize, ShowWhen } from 'lupine.native.components';

const Page = () => (
  <View style={{ padding: media({ base: 12, mobileAbove: 24 }) }}>
    <Grid minWidth={160} gap={12}>
      <View />
      <View />
      <View />
    </Grid>
    <Columns flex={[2, 1]} gap={16}>
      <View />
      <View />
    </Columns>
    <ShowWhen wide>
      <View />
    </ShowWhen>
    {() => (screenSize() === 'phone' ? <View /> : null)}
  </View>
);
```

`media({ base, mobileAbove, tabletAbove, desktopAbove })` 是按窗口宽度的样式值，断点和网页一样（lupine.core 的 `MediaQueryMaxWidth`：宽于 767、991、1399 像素）；值也可以是函数，例如 `col('text')`。它跟着窗口变，在服务器渲染的页面里是 css（`@media`），脚本运行之前就是对的。尽量用它代替 `windowInfo().width`、`isWide()`、`screenSize()` 和 `ShowWhen`，这些服务器只能猜（见 [SSR](web-target)）。`Columns` 没有 `wide` 时用它；`Grid` 要量自己的宽度，所以服务器页面的列数可能不同。

## 主题

颜色不要写死，用 `lupine.native.components` 的主题：`col('text')` 是一个函数，换主题时自动更新。见 [主题](../native-components/overview)。

```tsx
import { Text, View } from 'lupine.native.core';
import { col } from 'lupine.native.components';

const Panel = () => (
  <View style={{ backgroundColor: col('bgElevated') }}>
    <Text style={{ color: col('text') }}>...</Text>
  </View>
);
```
