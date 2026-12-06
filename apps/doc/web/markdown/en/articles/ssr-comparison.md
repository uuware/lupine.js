---
title: 'SSR: React, Angular and lupine.js'
description: How React (Next.js), Angular and lupine.js render pages on the server.
---

# Server-side rendering: React, Angular and lupine.js

Server-side rendering (SSR) sends a finished HTML page instead of an empty one that a script fills. Search engines and link previews see the text, and the visitor sees the page before the script has loaded. React (usually through Next.js) and Angular do it with a framework on top of a client library. lupine.js was written with SSR from the start: lupine.api renders the pages of lupine.web.

![SSR of lupine.js](/lupine.js/assets/ssr.png)

## 1. How the page is made

### React (Next.js, Remix)

- The server renders the component tree to HTML.
- The browser downloads the JavaScript of the page, runs the components again to build the virtual DOM, and "hydrates" the HTML: it compares and attaches the event handlers.
- React Server Components keep a part of the code on the server and make the bundle smaller, at the price of a split into server and client components, streaming and suspense boundaries.

### Angular

- Angular renders on the server and transfers the state (`TransferState`), so that the browser doesn't fetch the data again.
- Older versions threw the server HTML away and rendered again (a visible flicker); newer ones hydrate without destroying it. The framework itself (dependency injection, change detection) still has to start in the browser.

### lupine.js

- `serverSideRenderPage` of lupine.api runs the page component of the address on the server and writes HTML strings. There is no virtual DOM on either side.
- It collects what the page needs in the `<head>`: the title, the meta tags, the CSS of the `css` props and of the global styles, the theme.
- In the browser the script renders the page of the address once more, puts it in place of the server HTML and connects the signals to the real elements. After that, only the places that read a signal change.

## 2. Unstyled content

SSR HTML can arrive before its styles. If the styles come late, the visitor briefly sees an unstyled page.

- **Next.js** collects the styles of CSS modules or Tailwind into the page. Runtime CSS-in-JS libraries have to compute their styles again during hydration.
- **lupine.js** collects the styles of every `css` prop and of `bindGlobalStyle` while it renders, and writes them into the `<head>` of the response. The first paint is styled, without JavaScript.

## 3. Data

### Next.js (App Router)

```tsx nocheck
// a server component
async function Page() {
  const data = await db.query();
  return <ClientComponent data={data} />;
}
```

The data and the UI are together, but a server component can't have state or effects; those need a client component.

### lupine.js

A page may be `async`. The same function runs on the server for the first page and in the browser when the visitor goes to another page:

```tsx
import { PageProps, setMeta, setPageTitle } from 'lupine.web';

export const ProductPage = async (props: PageProps) => {
  // on the server for the first page, in the browser afterwards
  const { json: product } = await props.renderPageFunctions.fetchData(`/api/products/${props.urlParameters['id']}`);
  setPageTitle(product.name);
  setMeta('og:title', product.name);
  setMeta('og:description', product.description);
  return (
    <div>
      <h1>{product.name}</h1>
      <p>{product.description}</p>
    </div>
  );
};
```

```tsx
import { bindRouter, PageRouter } from 'lupine.web';

const pageRouter = new PageRouter();
pageRouter.use('/product/:id', ProductPage);
bindRouter(pageRouter);
```

A crawler or a link preview that opens `/product/42` gets the title and the meta tags in the HTML. One function, no boundary between server and client code.

## 4. Size and parts

| | Next.js / React | Angular | lupine.js |
| --- | --- | --- | --- |
| Smallest page | tens of KB and more | about 100 KB and more | 7.1 KB compressed |
| In the browser after SSR | hydration of the virtual DOM | hydration, change detection | renders the page once, then signals |
| Concepts | server and client components, server actions | modules, dependency injection | functions, signals |

The figure of lupine.js is measured by `apps/native-bench` of the repository (a counter with signals, rendering and CSS-in-JS); the others depend much on the version and the setup.

## When to use which

- **React / Next.js**: a large team that knows React, many third-party React libraries, hosting on Vercel.
- **Angular**: large enterprise applications that want its structure (modules, dependency injection) and its tools.
- **lupine.js**:
  - the first page should be fast and small;
  - SEO and link previews matter, and the meta tags should be set in the page itself;
  - one framework for the front end and the back end, and the same TSX for native apps;
  - few dependencies and a simple build.

More about SSR in lupine.js: [SSR](../lupine.web/ssr).
