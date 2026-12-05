---
title: Overview
---

# lupine.web

## No virtual DOM

Components run once: in the browser they create the elements, on the server the html of the page. From then on, only the places that have read a signal are updated. The renderer is that of `lupine.core/render`, which lupine.native uses on every platform, so components of lupine.native can be in a page, too ([The web and SSR](../native/web-target)). [🔗](../essentials/signals)

```tsx
import { createMemo, createSignal, For } from 'lupine.web';

const Todo = () => {
  const [items, setItems] = createSignal(['Read', 'Write']);
  const left = createMemo(() => items().length);
  return (
    <section>
      <p>{() => `${left()} items`}</p>
      <For each={items}>{(text) => <p onClick={() => setItems(items().filter((i) => i !== text))}>{text}</p>}</For>
    </section>
  );
};
```

## Server-side rendering

The server can send each page as complete HTML with styles and meta tags, without another framework. [🔗](../essentials/ssr)

## CSS-in-JS

Nesting, pseudo classes, media queries and scoped class names; part of the HTML in SSR. [🔗](../essentials/css-in-js)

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

## Router

Nested routers, parameters, filters and layouts, for server and browser. [🔗](../essentials/page-route)

```tsx
import { bindRouter, PageRouter } from 'lupine.web';
import { Redirect } from 'lupine.web';

const Dashboard = async () => <h1>Dashboard</h1>;
const pageRouter = new PageRouter();
pageRouter.setFilter(async (props) => (isLoggedIn() ? null : <Redirect url='/login' />));
pageRouter.use('/dashboard', Dashboard);
bindRouter(pageRouter);
```

## Themes, environment, settings

Themes are CSS variables that are kept in a cookie [🔗](../essentials/theme); `webEnv` and `WebConfig` bring settings of the server to the front end [🔗](../essentials/ssr).

## Languages

```tsx
import { bindLang, getCurrentLangText } from 'lupine.web';

bindLang({ en: { hello: 'Hello' }, zh: { hello: '你好' } }); // index.tsx

const Hello = async () => <p>{await getCurrentLangText('hello')}</p>;
```

The language is the first one of the site's languages: `siteLangs` of `WebConfig` (such as `en:English,zh:中文`), otherwise English.
