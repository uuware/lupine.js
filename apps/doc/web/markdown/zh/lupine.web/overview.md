---
title: 概览
---

# lupine.web

## 没有虚拟 DOM

组件只运行一次：在浏览器里创建元素，在服务器上生成页面的 html。以后只有读过某个 signal 的那些位置会更新。渲染器是 `lupine.core/render` 的，lupine.native 在每个平台上也用它，所以页面里也可以放 lupine.native 的组件（[网页与 SSR](../native/web-target)）。[🔗](../essentials/signals)

```tsx
import { createMemo, createSignal, For } from 'lupine.web';

const Todo = () => {
  const [items, setItems] = createSignal(['Read', 'Write']);
  const left = createMemo(() => items().length);
  return (
    <section>
      <p>{() => `${left()} 项`}</p>
      <For each={items}>{(text) => <p onClick={() => setItems(items().filter((i) => i !== text))}>{text}</p>}</For>
    </section>
  );
};
```

## 服务端渲染

每个页面都可以由服务器输出完整的 HTML、样式和 meta，不需要另外的框架。[🔗](../essentials/ssr)

## CSS-in-JS

嵌套、伪类、媒体查询、作用域类名，SSR 时一起输出。[🔗](../essentials/css-in-js)

```tsx
import { CssProps, VNode } from 'lupine.web';
import { MediaQueryRange } from 'lupine.web';

const MyButton = (props: { children?: VNode }) => {
  const css: CssProps = {
    backgroundColor: 'var(--primary-accent-color)',
    '&:hover': { opacity: 0.8 },
    [MediaQueryRange.MobileBelow]: { width: '100%' },
  };
  return <button css={css}>{props.children}</button>;
};
```

## 路由

嵌套、参数、过滤器、布局，服务器和浏览器共用。[🔗](../essentials/page-route)

```tsx
import { bindRouter, PageRouter } from 'lupine.web';
import { Redirect } from 'lupine.web';

const Dashboard = async () => <h1>Dashboard</h1>;
const pageRouter = new PageRouter();
pageRouter.setFilter(async (props) => (isLoggedIn() ? null : <Redirect url='/login' />));
pageRouter.use('/dashboard', Dashboard);
bindRouter(pageRouter);
```

## 主题、环境变量、配置

主题是 CSS 变量，随 cookie 保存 [🔗](../essentials/theme)；`webEnv` 和 `WebConfig` 把服务器的设置带到前端 [🔗](../essentials/ssr)。

## 多语言

```tsx
import { bindLang, getCurrentLangText } from 'lupine.web';

bindLang({ en: { hello: 'Hello' }, zh: { hello: '你好' } }); // index.tsx

const Hello = async () => <p>{await getCurrentLangText('hello')}</p>;
```

当前语言是站点语言列表的第一个：`WebConfig` 的 `siteLangs`（如 `zh:中文,en:English`），没有时为英语。
