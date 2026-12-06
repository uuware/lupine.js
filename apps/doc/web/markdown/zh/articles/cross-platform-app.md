---
title: Signals、样式与跨平台组件
description: lupine.js 的网页和应用共用什么（signal、样式、100 多个组件），以及一个组件怎样在 iOS、Android、macOS、Windows 和网页上运行。
---

# Signals、样式与跨平台组件

在 lupine.js 里，网站和应用用同一种 TSX 来写。这篇文章讲它们共用的部分：管理状态的 signal、写在 JavaScript 里的样式，以及一套 100 多个组件的组件库，在 iOS、Android、macOS、Windows 和网页上外观和行为都一致。原生端内部怎么实现、体积和实测数据，请看下一篇：[Lupine.js Native 五端实现详解](lupine-native-5-platforms)。

## 从 WebView 到原生控件

lupine.js 的首发版本用的是常见做法：把网页放进一个外壳。桌面端用 Electron，手机端用 Capacitor，两者都在 WebView 里显示页面。这样能用，但每个应用要么自带一个浏览器（Electron），要么依赖系统的 WebView；启动慢，占内存多，控件也只是套在原生窗口里的网页控件。

lupine.js 1.x 用 `lupine.native` 换掉了外壳：同一份 TSX 和 signal 直接驱动各平台自己的控件，iOS 上是 UIKit，macOS 上是 AppKit，Android 上是 Android View，Windows 上是自己用 Direct2D 绘制。不再有 WebView。一个发布版连同 JavaScript 引擎只有 4 到 6 MB，输入和手势在 UI 线程上处理，不经过桥接，性能大大提升；网页版依然保留，给浏览器用。体积、引擎和实测数据见[下一篇文章](lupine-native-5-platforms)。一个走过这条路、从 Capacitor 和 Electron 换成原生的应用：[Lupine Notes & Tools](lupine-notes-and-tools)。

## Signals

```tsx
import { createMemo, createSignal } from 'lupine.web';

export const Counter = () => {
  const [count, setCount] = createSignal(0);
  const double = createMemo(() => count() * 2);
  return (
    <div>
      <p>count: {count}, double: {double}</p>
      <button onClick={() => setCount(count() + 1)}>加一</button>
    </div>
  );
};
```

组件函数只运行一次。`{count}` 传的是 signal 本身，显示它的那段文字就和它连在一起：点一下按钮，只改那一段文字，不重新渲染，也不做比较。写成 `{count()}` 则是开始时的值，只显示一次。没有改写代码的编译器；规则只有一条：哪里要跟着 signal 变，哪里就写成函数。

Signal 在 `lupine.core` 里，`lupine.web` 和 `lupine.native.core` 都重新导出了它。同样的 `createSignal`、`createMemo`、`createEffect`、`For` 和 `Show` 在网页和应用里都能用，一个由 signal 组成的 store 也可以两边共用。详见 [Signals](../essentials/signals)、[组件与渲染](../essentials/rendering)。

## 样式

网页用 CSS，应用用样式对象。lupine.js 把两者都写在 JavaScript 里，放在组件旁边。

在网页上，`css` 属性就是支持嵌套选择器的 CSS-in-JS。元素会得到一个唯一的类名；服务器渲染页面时，样式直接写进 HTML：

```tsx
import { CssProps } from 'lupine.web';

const Card = (p: { title: string }) => {
  const css: CssProps = {
    padding: '20px',
    borderRadius: '8px',
    backgroundColor: 'var(--secondary-bg-color)',
    '.&-title': { color: 'var(--primary-accent-color)' }, // & ：唯一的类名
    '&:hover': { opacity: 0.9 },
    '@media (max-width: 480px)': { padding: '12px' },
  };
  return (
    <div css={css}>
      <h2 class='&-title'>{p.title}</h2>
    </div>
  );
};
```

在应用里，`style` 是一个属性对象（flexbox 布局，数值是与密度无关的像素）。任何值都可以是函数，样式就能跟着 signal 变；`media()` 给窄窗口和宽窗口不同的值；`col()` 取主题里的颜色：

```tsx
import { media, Text, View } from 'lupine.native.core';
import { col } from 'lupine.native.components';

const Card = (p: { title: string }) => (
  <View style={{ padding: 20, borderRadius: 8, backgroundColor: col('bgElevated'), flexDirection: media({ base: 'column', mobileAbove: 'row' }) }}>
    <Text style={{ fontSize: 18, color: col('primary') }}>{p.title}</Text>
  </View>
);
```

| | 网页（`lupine.web`） | 应用（`lupine.native.core`） |
| --- | --- | --- |
| 写法 | `css` 属性，嵌套选择器 | `style`，属性对象 |
| 会变的值 | `class={() => ...}`、`style={() => ...}` | 任何值都可以是函数 |
| 宽屏与窄屏 | `css` 对象里的 `@media` | `media({ base, mobileAbove, ... })` |
| 主题颜色 | CSS 变量：`var(--primary-color)` | `col('text')` |

两边的主题颜色是同一套：网站里是 CSS 变量，应用里是 `col()`，在一边选的主题就是另一边的主题。详见[样式](../essentials/styles)、[主题](../essentials/themes)。

## 组件

`lupine.native.components` 提供了组成一个应用所需的部件，五个平台都能用：

| 分类 | 例如 |
| --- | --- |
| [布局](../native-components/layout) | `Screen`、`Header`、`Section`、`Card`、`Grid`、`Columns`、`Splitter`、`DrawerLayout` |
| [按钮与展示](../native-components/basics) | `Button`、`IconButton`、`Badge`、`Avatar`、`Statistic`、`Progress`、`Steps`、`EmptyView` |
| [表单](../native-components/forms) | `TextField`、`PasswordField`、`Select`、`Checkbox`、`RadioGroup`、`SegmentedControl`、`RangeSlider`、`TagInput`、`createForm` |
| [选择器](../native-components/pickers) | `DatePicker`、`TimePicker`、`Calendar`、`Wheels`、`ColorPicker`、`Cascader` |
| [导航](../native-components/navigation) | `Pages` 与 `router`、`NavBar`（手机上是标签栏，宽窗口里是侧栏）、`Tabs`、`SideMenu`、`MenuBar`、`Tree` |
| [浮层](../native-components/overlays) | `ActionSheet`、`MessageBox`、`Dialog`、`BottomSheet`、`Toast`、`Tooltip`、`PopupMenu` |
| [数据](../native-components/data) | `SortList`、`VirtualList`、`InfiniteList`、`Swipeable`、`DataTable`、`Accordion`、`Timeline` |
| [图表](../native-components/charts) | 折线、面积、条形、柱状、饼图、环形、雷达、散点、热力图、仪表盘 |
| [媒体](../native-components/media) | `Markdown`、`Html`、可缩放的图片、视频、地图、`QRCode`、`Barcode` |
| [动效](../native-components/motion) | `FadeIn`、`Presence`、`Shake`、`Pulse`、`Particles`、`Carousel` |
| [游戏](../native-components/game) | 游戏循环、计分、音效、棋盘、摇杆和方向键 |

<img src="/lupine.js/assets/doc/demo/buttons.png" width="200" alt="按钮"> <img src="/lupine.js/assets/doc/demo/form.png" width="200" alt="表单"> <img src="/lupine.js/assets/doc/demo/calendar.png" width="200" alt="日历">

<img src="/lupine.js/assets/doc/demo/sheet-actionsheet.png" width="160" alt="ActionSheet"> <img src="/lupine.js/assets/doc/demo/column.png" width="200" alt="柱状图"> <img src="/lupine.js/assets/doc/demo/gauge.png" width="200" alt="仪表盘">

每个组件都可以在本站的 [/demo](/lupine.js/demo) 页面上试用，这个页面本身就是示例应用的网页版。

## 一个组件怎样跑在五个平台上

- **只用基础元素搭建。** 组件都是基于 `lupine.native.core` 的基础元素写的：`View`、`Text`、`TextInput`、`Image`、`ScrollView`、`Canvas` 等少数几个。每个平台有一层很薄的外壳，用自己的控件实现这些基础元素：iOS 上是 `UIView` 和 `UILabel`，macOS 上是 `NSView`，Android 上是 Android View，Windows 上是 Direct2D 绘制，浏览器里是 DOM 元素。组件只写一次；在所有文件里，只有 7 个会查询 `Platform.OS` 来处理细小差异（比如 iOS 的键盘、macOS 的菜单栏）。
- **同一种布局模型。** 样式是带 flexbox 的对象：应用里由 Yoga 布局，网页上由浏览器的 CSS flexbox 布局。同样的数值得到同样的页面。
- **颜色和文字都是函数。** `col('text')` 和 `tr('nav.home', '首页')` 在使用的地方读取，所以换主题或换语言时只改这些属性，什么都不用重新渲染。
- **同一个渲染器。** `lupine.web` 和 `lupine.native.core` 共用 `lupine.core` 的渲染器，所以这些组件也是网页里的普通组件，可以和 HTML 混在一起，也能由服务器渲染：

```tsx
import 'lupine.native.core/web';
import { Button, Toast } from 'lupine.native.components';

export const ContactPage = () => (
  <div class='contact'>
    <h1>联系我们</h1>
    <Button title='发送' kind='primary' onPress={() => Toast.success('已发送')} />
  </div>
);
```

- **在每个平台上测试。** 用 `testID` 给控件命名；应用的测试会在 iOS、Android、macOS、Windows 和浏览器的真实控件上点击、输入，并拍下你在这些文档里看到的截图。

## 试一试

```bash
npx create-lupine@latest my-app     # 选一个模板
cd my-app
npm install
npm run dev                         # 网站
npm run run-mac                     # 或 run-ios、run-android、run-exe
```

参见[模板](../guide/templates)和[原生：快速开始](../native/started)。下一篇：[Lupine.js Native 五端实现详解](lupine-native-5-platforms)。
