---
title: 样式
---

# 样式

样式是网页和应用差别最大的地方：

| | 网页（`lupine.web`） | 应用（`lupine.native.core`） |
| --- | --- | --- |
| 写法 | CSS-in-JS：`css` 属性，一个可以嵌套选择器的对象 | `style`：属性组成的对象，没有选择器 |
| 值 | CSS 文本：`'12px'`、`'1rem'`、`'var(--primary-color)'` | 数字（与像素密度无关的点）、`'50%'`、颜色 |
| 布局 | CSS 的全部能力 | 只有 flexbox，默认 `column` |
| 会变的值 | `class={() => ...}`、`style={() => ...}` | 每个值都可以是函数 |
| 宽屏和窄屏 | `css` 对象里的 `@media` | `media({ base, mobileAbove, ... })` |
| 主题颜色 | CSS 变量：`var(--primary-color)` | `lupine.native.components` 的 `col('text')` |

`lupine.native.components` 的组件在网页里同样使用样式对象。

## 网页：css 属性

```tsx
import { CssProps } from 'lupine.web';

const Card = () => {
  const css: CssProps = {
    padding: '20px',
    backgroundColor: 'var(--secondary-bg-color)', // 驼峰或连字符都可以
    borderRadius: '8px',
    h1: { color: 'var(--primary-accent-color)' }, // 后代元素
    '.note': { fontSize: '12px' },
    '&:hover': { opacity: 0.9 }, // 元素本身
    '&.active': { border: '1px solid currentColor' },
    '.a, .b': { margin: 0 },
  };
  return (
    <div css={css}>
      <h1>你好</h1>
      <p class='note'>...</p>
    </div>
  );
};
```

元素会得到一个唯一的类名和对应的样式表；服务器渲染页面时，样式就在 HTML 里。`css` 只处理一次：会变的样式用 `class={() => ...}` 或 `style={() => ({ ... })}`。

### 自己的类名：&

`&` 代表元素的唯一类名。样式里写 `.&-title`，JSX 里写 `class='&-title'`：两者都会变成类似 `l12-title` 的名字，不会和其他组件冲突。它对所有后代元素都有效，包括没有自己 `css` 的子组件。

```tsx
import { createSignal, CssProps } from 'lupine.web';

const Accordion = (props: { title: string; text: string }) => {
  const [open, setOpen] = createSignal(false);
  const css: CssProps = {
    border: 'var(--primary-border)',
    '.&-title': { padding: '8px', fontWeight: 'bold', cursor: 'pointer' },
    '.&-title.open': { color: 'var(--primary-accent-color)' },
    '.&-body': { padding: '8px' },
  };
  return (
    <section css={css}>
      <div class={() => (open() ? '&-title open' : '&-title')} onClick={() => setOpen(!open())}>
        {props.title}
      </div>
      {() => open() && <div class='&-body'>{props.text}</div>}
    </section>
  );
};
```

`document.querySelector('.&-title')` 什么也找不到：真正的名字是运行时生成的。需要元素时用 `ref`。

### 多个实例共用一份样式表

一个带 `css` 的组件显示 100 次，就有 100 份样式表。会重复出现的组件，在组件里用 `bindGlobalStyle`：同名的样式只放进 `<head>` 一次。

```tsx
import { bindGlobalStyle, CssProps, getGlobalStylesId } from 'lupine.web';

const css: CssProps = {
  display: 'flex',
  gap: '8px',
  '.&-name': { fontWeight: 'bold' },
};
const Tag = (props: { name: string; style?: CssProps }) => {
  const id = getGlobalStylesId(css);
  bindGlobalStyle(id, css);
  return (
    <div css={[id, props.style]}>
      <span class='&-name'>{props.name}</span>
    </div>
  );
};
```

`getGlobalStylesId` 给样式对象起一个名字；`css={id}` 让元素带上这个类，`&` 就代表它。数组可以再加上只属于这个元素的样式，后者优先：`<Tag name='a' style={{ '.&-name': { color: 'red' } }} />`。

`bindGlobalStyle(name, css, forceUpdate?, noTopClassName?)`：用固定名字时（`bindGlobalStyle('my-tag', css)`），规则都在 `.my-tag` 之下；第四个参数为 `true` 时不加这个类，用于 `body`、`[data-theme="dark" i]` 这样的选择器。

### 整个应用的样式

`bindAppGlobalStyle` 可以在模块顶层或 `index.tsx` 里调用。它属于整个应用，而不是某个页面或某个请求：

```tsx
import { bindAppGlobalStyle } from 'lupine.web';

bindAppGlobalStyle('app-css', { body: { margin: 0 }, '.warning': { color: 'var(--warning-color)' } }, false, true);
```

> 页面由服务器渲染时，模块顶层要用 `bindAppGlobalStyle`，不要用 `bindGlobalStyle`：后者属于某个页面的请求。

### 媒体查询和关键帧

```tsx
import { CssProps, MediaQueryRange } from 'lupine.web';

const css: CssProps = {
  width: '50%',
  [MediaQueryRange.MobileBelow]: { width: '100%' }, // @media only screen and (max-width: 767px)
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
  '@keyframes my-slide-in': {
    '0%': { transform: 'translateX(-100%)' },
    '100%': { transform: 'translateX(0)' },
  },
  animation: 'my-slide-in 0.5s ease-out',
};
```

`MediaQueryRange` 有 `ExtraSmallBelow/Above`（480px）、`MobileBelow/Above`（767px）、`TabletBelow/Above`（991px）和 `DesktopBelow/Above`（1399px）；宽度保存在 `MediaQueryMaxWidth` 里。关键帧的名字是全局的：加上前缀。

### CSS 文件

可以导入 `.css` 文件；构建时会合并成一个文件：

```tsx
import './styles/global.css';
```

## 应用：样式对象

```tsx
import { createSignal, Text, View } from 'lupine.native.core';
import { col } from 'lupine.native.components';

const Badge = (props: { count: () => number }) => {
  const [pressed, setPressed] = createSignal(false);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 12,
        backgroundColor: () => (props.count() > 0 ? col('primary')() : col('bgSecondary')()),
        opacity: () => (pressed() ? 0.6 : 1),
      }}
      onPress={() => setPressed(!pressed())}
    >
      <Text style={{ fontSize: 13, color: col('text') }}>{props.count}</Text>
    </View>
  );
};
```

- 只有所有平台都支持的属性才存在，写别的会有类型错误。它们是 flexbox 布局的属性（`flex`、`flexDirection`、`justifyContent`、`alignItems`、`gap`、`padding...`、`margin...`、`position`、`width` …）、视图的属性（`backgroundColor`、线性渐变的 `backgroundImage`、`boxShadow`、`borderRadius`、`border...`、`opacity`、`translateX`、`translateY`、`scale`、`rotate`、`zIndex`、`overflow`）和文字的属性（`color`、`fontSize`、`fontWeight`、`fontStyle`、`fontFamily`、`lineHeight`、`letterSpacing`、`textAlign`、`textDecorationLine`）。
- 数字是与像素密度无关的点；尺寸也可以是 `'50%'` 或 `'auto'`。
- 每个值都可以是读取 signal 的函数：只更新那一个属性。整个 `style` 也可以是函数。
- `style` 可以是数组；其中的 `false`、`null`、`undefined` 会被忽略：`style={[base, big && large]}`。
- 视图上加 `transition={200}`，`opacity`、`translateX`、`translateY` 和 `scale` 的变化会有动画。

### 宽屏和窄屏

`media()` 按窗口宽度选值，断点和网页相同：

```tsx
import { media, View } from 'lupine.native.core';

<View style={{ flexDirection: media({ base: 'column', mobileAbove: 'row' }), gap: 12 }}>...</View>;
```

`base` 用于手机；`mobileAbove`（宽于 767px）、`tabletAbove`（991px）和 `desktopAbove`（1399px）用于更宽的窗口。服务器渲染应用的网页版时，`media()` 会变成 `@media` 规则，所以脚本运行之前页面就是对的。

详见[原生应用：样式](../native/style)。

## 另见

- [主题](themes)：随浅色、深色变化的颜色
- [lupine.web：响应式页面](../lupine.web/responsive)
