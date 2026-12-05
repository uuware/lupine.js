---
title: CSS-in-JS
---

# CSS-in-JS

元素的 `css` 属性接收一个对象。框架生成唯一的类名并输出对应的样式，SSR 时随 HTML 一起发送。

## 基本用法

```tsx
import { CssProps } from 'lupine.web';

const Card = () => {
  const css: CssProps = {
    padding: '20px',
    backgroundColor: 'var(--secondary-bg-color)', // 驼峰或连字符都可以
    borderRadius: '8px',
    h1: { color: 'var(--primary-accent-color)' }, // 后代
    '.note': { fontSize: '12px' },
    '&:hover': { opacity: 0.9 }, // 元素自身
    '&.active': { border: '1px solid currentColor' },
    '.a, .b': { margin: 0 },
  };
  return (
    <div css={css}>
      <h1>Hello</h1>
      <p class='note'>...</p>
    </div>
  );
};
```

会变的样式用 `class={() => ...}` 或 `style={() => ({ ... })}`；`css` 只在创建时处理一次。

## 不冲突的类名：&

`&` 代表这个元素的唯一类名。样式里写 `.&-title`，JSX 里写 `class='&-title'`，两边都会替换成 `l12-title` 这样的名字，不会和别的组件冲突。它对所有后代有效，包括没有自己 `css` 的子组件。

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

## 一份样式，很多实例

带 `css` 的组件出现 100 次就有 100 份样式。会重复很多次的组件用 `bindGlobalStyle`：同名样式只放进 `<head>` 一次。

```tsx
import { bindGlobalStyle, CssProps } from 'lupine.web';

const css: CssProps = {
  display: 'flex',
  gap: '8px',
  '.my-tag-name': { fontWeight: 'bold' }, // .my-tag .my-tag-name
  '&.small': { fontSize: '12px' }, // .my-tag.small
};
const Tag = (props: { name: string; small?: boolean }) => {
  bindGlobalStyle('my-tag', css);
  return (
    <div class={props.small ? 'my-tag small' : 'my-tag'}>
      <span class='my-tag-name'>{props.name}</span>
    </div>
  );
};
```

- 第一个参数是名字，也是最外层的类名；样式必须是静态的。
- 第四个参数 `true` 表示不加最外层类名，用于 `:root`、`body`、`[data-theme="dark" i]` 这样的选择器。
- 整个应用的样式在 `index.tsx` 里用 `bindAppGlobalStyle('app', css, false, true)`，它可以在组件之外调用。

```tsx
import { bindAppGlobalStyle } from 'lupine.web';

bindAppGlobalStyle('app-css', { body: { margin: 0 }, '.warning': { color: 'var(--warning-color)' } }, false, true);
```

这里也可以用 `&`：名字用 `getGlobalStylesId` 取得，并作为元素的 `css`。写成数组还能加上这一个元素自己的样式，它们优先：

```tsx
import { bindGlobalStyle, CssProps, getGlobalStylesId } from 'lupine.web';

const css: CssProps = {
  padding: '8px',
  '.&-title': { fontWeight: 'bold' },
};
const Card = (props: { title: string; style?: CssProps }) => {
  const id = getGlobalStylesId(css);
  bindGlobalStyle(id, css);
  return (
    <div css={[id, props.style]}>
      <div class='&-title'>{props.title}</div>
    </div>
  );
};

const App = () => <Card title='Hello' style={{ '.&-title': { color: 'red' } }} />;
```

## 媒体查询

```tsx
import { CssProps } from 'lupine.web';
import { MediaQueryRange } from 'lupine.web';

const css: CssProps = {
  width: '50%',
  [MediaQueryRange.MobileBelow]: {
    width: '100%',
    '&:hover': { opacity: 1 },
  },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
};
```

## 动画

```tsx
const css: CssProps = {
  '@keyframes my-slide-in': {
    '0%': { transform: 'translateX(-100%)' },
    '100%': { transform: 'translateX(0)' },
  },
  animation: 'my-slide-in 0.5s ease-out',
};
```

关键帧的名字是全局的，请加前缀。

## CSS 文件

也可以导入 `.css`，构建时合并成一个文件：

```tsx
import './styles/global.css';
import './styles/app.css';
```
