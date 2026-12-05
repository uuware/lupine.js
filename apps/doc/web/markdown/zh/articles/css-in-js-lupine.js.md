---
title: 'lupine.web 的 CSS-in-JS'
description: 'lupine.web 自带的样式引擎：嵌套、媒体查询、关键帧、全局样式，不需要额外的库。'
---

# lupine.web 的 CSS-in-JS：不需要额外的库

网页的样式通常写在单独的 CSS 文件里，或者交给 styled-components、Emotion 这类 CSS-in-JS 库，后者会让打包体积变大。lupine.web 自带一个小巧的 CSS-in-JS 引擎：在元素的 `css` 属性里写一个普通对象，支持嵌套、媒体查询和关键帧，并且和页面一起在服务器上渲染。

![lupine.web 的 CSS-in-JS](/lupine.js/assets/css-in-js.png)

## 1. css 属性里的对象

```tsx
import { CssProps } from 'lupine.web';

export const LaunchButton = () => {
  const css: CssProps = {
    backgroundColor: '#0070f3',
    color: 'white',
    padding: '10px 20px',
    borderRadius: '5px',
    border: 'none',
    cursor: 'pointer',
    '&:hover': { backgroundColor: '#0051a2' },
    '&::before': { content: '"> "' },
  };
  return <button css={css}>发射</button>;
};
```

元素会得到一个专属的 class，规则都写在这个 class 上。驼峰写法的键会变成 CSS 名称（`backgroundColor` 即 `background-color`）。两个组件不会意外共用同一个 class。

## 2. 嵌套

`&` 表示元素本身。不带 `&` 的键是元素内部的选择器。

```tsx
const cardCss: CssProps = {
  padding: '20px',
  boxShadow: '0 4px 14px rgba(0,0,0,0.1)',
  h3: { marginTop: 0 },                       // 卡片里的 h3
  '.description': { color: '#666' },          // 卡片里的 .description
  '&.active': { borderColor: '#0070f3' },     // 卡片带有 active 这个 class 时
  '.item': { '&:hover': { color: 'red' } },   // 卡片里的 .item:hover
};

<div css={cardCss} class='active'>
  <h3>标题</h3>
  <p class='description'>说明文字</p>
</div>;
```

内部元素的 class 名里的 `&` 代表最近一个 `css` 属性的 class。像 `&-title` 这样的名字不会和其他组件冲突：

```tsx
const css: CssProps = {
  '.&-title': { fontWeight: 'bold' },
  '.&-text': { color: 'var(--secondary-color)' },
};

<div css={css}>
  <div class='&-title'>标题</div>
  <div class='&-text'>正文</div>
</div>;
```

## 3. 媒体查询就写在属性旁边

```tsx
import { CssProps, MediaQueryRange } from 'lupine.web';

const boxCss: CssProps = {
  width: '100%',
  '@media (min-width: 768px)': {
    width: '50%',
    '&:hover': { backgroundColor: 'lightgreen' },
  },
  [MediaQueryRange.MobileBelow]: { padding: '8px' },
};
```

`MediaQueryRange` 提供常用宽度的查询：`ExtraSmallBelow`、`MobileBelow`、`MobileAbove`、`TabletBelow`、`TabletAbove`、`DesktopBelow`、`DesktopAbove` 等。

## 4. 关键帧

```tsx
const spinnerCss: CssProps = {
  width: '40px',
  height: '40px',
  border: '4px solid #f3f3f3',
  borderTop: '4px solid #3498db',
  borderRadius: '50%',
  '@keyframes my-spin': {
    '0%': { transform: 'rotate(0deg)' },
    '100%': { transform: 'rotate(360deg)' },
  },
  animation: 'my-spin 1s linear infinite',
};
```

CSS 里关键帧的名字是全局的：请加上前缀。

## 5. 会变化的样式

`css` 对象只应用一次。变化的部分交给 signal：切换 class，或者在 `style` 里设置 CSS 变量。悬停颜色也会跟着变，因为它读取的是变量：

```tsx
import { createSignal, CssProps } from 'lupine.web';

export const ColorBox = () => {
  const [color, setColor] = createSignal('blue');
  const css: CssProps = {
    color: 'var(--my-color)',
    '&:hover': { borderColor: 'var(--my-color)' },
    '&.large': { fontSize: '24px' },
  };
  return (
    <div
      css={css}
      class={() => (color() === 'red' ? 'large' : '')}
      style={() => `--my-color: ${color()}`}
      onClick={() => setColor(color() === 'red' ? 'blue' : 'red')}
    >
      点击切换颜色
    </div>
  );
};
```

要让颜色跟随浅色/深色模式，请使用主题变量（`var(--primary-color)`、`var(--primary-bg-color)`……），见 [主题](../essentials/themes)。

## 6. 全局样式

对整个页面有效的规则，例如工具类：

```tsx
import { bindAppGlobalStyle } from 'lupine.web';

bindAppGlobalStyle(
  'global-utils',
  {
    '.text-center': { textAlign: 'center' },
    '.flex-center': { display: 'flex', justifyContent: 'center' },
  },
  false, // forceUpdate
  true,  // noTopClassName：选择器原样输出，不放在 .global-utils 之下
);
```

| 函数 | 在哪里调用 | |
| --- | --- | --- |
| `bindAppGlobalStyle(id, css, forceUpdate?, noTopClassName?)` | 模块顶层 | 对所有页面、所有访问者有效 |
| `bindGlobalStyle(id, css, forceUpdate?, noTopClassName?)` | 组件里 | 对正在渲染的页面有效；同一个 `id` 只写入一次 |

服务器会把这些样式放进它渲染的页面的 `<head>` 里。

## 7. CSS 文件

普通的 `.css` 文件同样可以用，在 TSX 文件里导入即可：

```tsx
// web/src/index.tsx
import './styles/global.css';
import './styles/app.css';
```

构建会把导入的 CSS 合并成一个文件 `index.css`，放在 `index.js` 旁边，页面用 `<link>` 加载它。导入的顺序就是文件里的顺序。

## 小结

- 不用再装包，引擎是 lupine.web（和 lupine.core）的一部分。
- 服务器把页面的样式渲染进 HTML，第一次绘制就带着样式。
- 嵌套、媒体查询和关键帧写在同一个对象里，紧挨着它所修饰的元素。
- `CssProps` 是 TypeScript 类型，编辑器可以补全键名。

更多内容见 [样式](../essentials/styles)。
