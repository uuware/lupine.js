---
title: 标准组件
---

# 标准组件

从 `lupine.native.core` 导入，五个平台都有。几乎每个属性都可以是值，也可以是函数（跟随 signal）。建立在它们之上的组件（主题风格的按钮、表单、页面、弹出面板）见 [原生组件](../native-components/overview)。

| 组件 | |
| --- | --- |
| `View` `ScrollView` `List` | 容器、滚动、长列表 |
| `Text` `TextInput` | 文字、输入框和多行文本框 |
| `Button` `Switch` `Slider` `Spinner` | 系统控件 |
| `Image` `Icon` `Svg` `Canvas` `GL` | 图片、路径图标、SVG、2D 绘图、WebGL 2 |
| `Video` `Camera` `WebView` | 媒体和网页 |

## 共有的属性

| | |
| --- | --- |
| `style` | [样式](style) |
| `transition` | 毫秒：透明度、平移、缩放的变化变成动画 |
| `ref` | `focus()` `blur()` `scrollTo()` `measure()` `command()` |
| `onLayout` | `{ x, y, width, height }`，位置或大小改变时调用 |
| `testID` | 测试用的名字（网页上是 `data-testid`） |
| `href` | `View` 和 `Text`：网页上是 `<a href>`（便于搜索引擎收录、在新标签页打开）；点击仍然是 `onPress`。其他平台上没有作用 |

## View

```tsx
import { createSignal, Text, View } from 'lupine.native.core';

const Box = () => {
  const [on, setOn] = createSignal(false);
  return (
    <View
      onPress={() => setOn(!on())}
      onLongPress={() => setOn(false)}
      style={{ padding: 16, borderRadius: 12, backgroundColor: () => (on() ? '#1677ff' : '#eeeeee') }}
    >
      <Text style={{ color: () => (on() ? '#ffffff' : '#222222') }}>{() => (on() ? '开' : '关')}</Text>
    </View>
  );
};
```

| | |
| --- | --- |
| `onPress` `onLongPress` | 点击、长按 |
| `feedback={false}` | 按下时外观不变 |
| `onTouch` `grabTouches` | [手势](touch) |
| `pointerEvents` | `'none'`：连同里面的内容不接收触摸；`'box-none'`：只有自己不接收 |
| `catchTouches` | 触摸不会落到后面的页面 |
| `onHover` | 鼠标进入或离开（桌面、网页） |

## Text

文字必须放在 `Text` 里。见 [文字与输入](text)。

```tsx
import { Text } from 'lupine.native.core';

const Terms = () => (
  <Text style={{ fontSize: 15 }} numberOfLines={2}>
    我同意 <Text style={{ color: '#1677ff', textDecorationLine: 'underline' }} onPress={() => console.log('terms')}>条款</Text>
  </Text>
);
```

## 控件

```tsx
import { Button, createSignal, Icon, Slider, Spinner, Switch, View } from 'lupine.native.core';

const Controls = () => {
  const [on, setOn] = createSignal(true);
  const [volume, setVolume] = createSignal(0.5);
  return (
    <View style={{ gap: 12 }}>
      <Button title={() => (on() ? '停止' : '开始')} onPress={() => setOn(!on())} />
      <Switch value={on} onValueChange={setOn} />
      <Slider value={volume} min={0} max={1} step={0.05} onValueChange={setVolume} />
      <Spinner size='large' style={{ color: '#1677ff' }} />
      <Icon path='M12 2L2 22h20Z' fill style={{ width: 24, height: 24, color: '#e5383b' }} />
    </View>
  );
};
```

`Button` 是系统的按钮；带主题外观的按钮是 `lupine.native.components` 的 `Button`。`Icon` 用自己的 `color` 绘制 24 × 24 的路径数据（`fill`、`strokeWidth`）；按名字使用的图标是 `lupine.native.components` 的 `Icon`，见 [画布、SVG、图标](canvas)。

## ScrollView

```tsx
import { createSignal, ScrollView, Text, View } from 'lupine.native.core';

const Pages = () => {
  const [page, setPage] = createSignal(0);
  const [busy, setBusy] = createSignal(false);
  const refresh = async () => {
    setBusy(true);
    await new Promise((done) => setTimeout(done, 1000));
    setBusy(false);
  };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView horizontal paging page={page} onPage={setPage} style={{ height: 160 }}>
        {['1', '2', '3'].map((n) => (
          <View style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
            <Text>{n}</Text>
          </View>
        ))}
      </ScrollView>
      <ScrollView style={{ flex: 1 }} refreshing={busy} onRefresh={refresh} onScroll={(p) => console.log(p.y)}>
        <Text style={{ height: 2000 }}>...</Text>
      </ScrollView>
    </View>
  );
};
```

- 必须有限定的大小，例如 `flex: 1`。
- `paging` 按页停；`snapInterval` + `onSnap` 按距离停；`scrollEnabled`、`showsIndicator`。
- `ref` 的 `scrollTo({ y: 0, animated: true })`。
- 长列表见 [列表](lists)。

## Image

```tsx
import { Image } from 'lupine.native.core';

const Photo = () => (
  <Image
    src='https://example.com/photo.jpg'
    headers={{ Authorization: 'Bearer ...' }}
    resizeMode='cover'
    onLoad={(p) => console.log(p.width, p.height)}
    onError={(message) => console.log(message)}
    style={{ width: '100%', aspectRatio: 1.5, borderRadius: 12 }}
  />
);
```

`src`：`http(s)`、`data:`、导入的文件或文件路径。要有大小，或宽度加 `aspectRatio`。`tintColor` 用一种颜色绘制。

## 条件与列表

`Show`、`For` 和 JSX 里的函数与网页上相同，见 [组件与渲染](../essentials/rendering)：

```tsx
import { createSignal, For, Show, Text, View } from 'lupine.native.core';

const Todos = () => {
  const [items, setItems] = createSignal([{ text: 'A' }, { text: 'B' }]);
  return (
    <View>
      <For each={items}>
        {(item, index) => <Text onPress={() => setItems(items().filter((i) => i !== item))}>{() => `${index() + 1}. ${item.text}`}</Text>}
      </For>
      <Show when={() => !items().length}>
        <Text>全部完成</Text>
      </Show>
    </View>
  );
};
```

## 其他

| | |
| --- | --- |
| `Canvas` `Svg` `Icon` | [画布与图标](canvas) |
| `GL` | [WebGL 与 three.js](gl) |
| `Video` `WebView` `Camera` | [相机、视频、网页](camera-video) |
| `List` | [长列表](lists) |
| `nativeView` | [插件的视图](write-plugin) |

## 窗口

```tsx
import { insets, View, windowInfo } from 'lupine.native.core';

const Page = () => (
  <View style={{ flex: 1, paddingTop: () => insets().top, paddingBottom: () => insets().bottom, flexDirection: () => (windowInfo().width > 768 ? 'row' : 'column') }} />
);
```

`insets()` 是状态栏、刘海和键盘遮住的部分，`windowInfo()` 有 `width height insets dark`，都跟随变化。
