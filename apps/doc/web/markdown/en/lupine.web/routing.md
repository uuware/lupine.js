---
title: Routing
---

# Routing

`PageRouter` maps addresses to pages. The same router runs on the server (SSR) and in the browser.

```tsx
import { bindRouter, PageProps, PageRouter } from 'lupine.web';

const Home = () => <h1>Home</h1>;
const Note = async (props: PageProps) => {
  const id = props.urlParameters['id'];
  return <h1>Note {id}</h1>;
};
const NotFound = () => <h1>Not found</h1>;

const pageRouter = new PageRouter();
pageRouter.use('/', Home);
pageRouter.use('/note/:id', Note);
pageRouter.use('*', NotFound); // last
bindRouter(pageRouter);
```

`bindRouter` is called once, in the entry file. It also starts the page in the browser and lets the server find the router.

## Paths

Routes are tried in the order of `use`. The first route whose path matches decides.

| Path | Matches |
| --- | --- |
| `/` | `/` only |
| `/about` | `/about` and everything under it (`/about/team`) |
| `/note/:id` | `/note/1`, and `/note` with `id` empty; not `/note/1/2` |
| `/share/:type/?id` | `/share/link` and `/share/link/7`: from the first `?`, the parts are optional |
| `/user/:id/edit` | `/user/1/edit`: a part without `:` or `?` must be the same text |
| `*` | everything |

- A path starts with `/`; a `/` at the end is removed. Put more specific paths first, because `/about` also matches `/about/team`.
- The values are in `props.urlParameters` (decoded), the query string in `props.query`.
- The parameters start at the first `/:` of the path: `/note/:id` works, a path that has a `?` part without a `:` part before it does not.

## Pages

A page is a component that gets `PageProps`. It may be `async`: the server waits for it, so data that it loads is in the HTML.

| `PageProps` | |
| --- | --- |
| `url` | the path, without the query |
| `query` | `{ name: value }` of the query string |
| `urlParameters` | the `:` and `?` parts of the path |
| `renderPageFunctions` | `fetchData` and `baseUrl` ([SSR](ssr#data)) |

`getRenderPageProps()` returns the same object anywhere, for components that are not given props.

A route can have several handlers. They are asked in order; one that returns `null` passes to the next. When all of them return `null`, the address is "not found" (the routes after it are not tried):

```tsx
import { getEitherCookie, Redirect } from 'lupine.web';

// getEitherCookie reads the cookie on the server and in the browser
const needLogin = () => (getEitherCookie('user') ? null : <Redirect url='/login' />);

pageRouter.use('/orders', needLogin, OrdersPage);
```

> A check in the page only decides what is shown. The API must check access to data again.

## Nested routers

A router can be a handler. It gets the rest of the path:

```tsx
const userRouter = new PageRouter();
userRouter.use('/profile', ProfilePage); // /user/profile
userRouter.use('/settings', SettingsPage); // /user/settings

pageRouter.use('/user', userRouter);
```

## Filters

`setFilter(fn)` runs before the routes of a router. It returns a node to show it in place of the page, or `null` to go on. The admin pages of the fullstack template check the sign-in this way:

```tsx
import { PageProps, PageRouter, Redirect } from 'lupine.web';

const adminRouter = new PageRouter();
const checkAuth = async (props: PageProps) => {
  if (typeof document === 'undefined') return <div></div>; // no SSR for these pages
  const data = await props.renderPageFunctions.fetchData('/api/admin/auth');
  if (data?.json?.devLogin) return null;
  return props.url === '/admin/login' ? null : <Redirect url='/admin/login' />;
};
adminRouter.setFilter(checkAuth);
```

## Frame pages

`setFramePage` puts every page of a router into a layout. After the first page, only the content of the placeholder is replaced; the header, menus and their signals stay.

```tsx
import { VNode } from 'lupine.web';

const Frame = async (placeholderClassname: string, vnode: VNode<any>) => (
  <div class='app'>
    <header>
      <a href='/'>Home</a> <a href='/about'>About</a>
    </header>
    <main class={placeholderClassname}>{vnode}</main>
  </div>
);

pageRouter.setFramePage({ component: Frame, placeholderClassname: 'app-content' });
```

## Pages that stay

The last argument of `use` can be options. With `keep: true` the page is made once and stays: another route hides it, and coming back (a link, the back button) shows it again as it was, without rendering it again. Each time, `window` gets the event `lupine-kept` (`detail.pushed`: true for a link, false for the back / forward buttons).

```tsx
pageRouter.use('/note/:id', NotePage); // a page of the site, rendered on the server
pageRouter.use('*', AppPage, { keep: true }); // the app of lupine.native.components follows the address itself
```

This is for a page that follows the address with its own router, such as the app of the templates (`router.followUrl()` of lupine.native.components, see [The web and SSR](../native/web-target)). `keep` is for the routes of the router of `bindRouter`, not inside a frame page.

## Not found

An address without a route shows a short error, and the server answers with status 404. A `*` route at the end shows your own page; set the status there:

```tsx
import { getRequestContext, isFrontEnd } from 'lupine.web';

const NotFound = () => {
  if (!isFrontEnd()) getRequestContext().statusCode = 404;
  return <h1>Page not found</h1>;
};
pageRouter.use('*', NotFound);
```

## Links and going to a page

A click on `<a href>` to a page of the same site runs the router in the page; the document is not loaded again. One listener on the document does it for all links, also for those of `rawHtml`. These are left to the browser:

- `target="_blank"`, `download`, `rel="external"`, `data-bypass`
- other sites, `mailto:`, `javascript:`
- clicks with Ctrl, Cmd, Shift or Alt (a new tab or window)

`href="#id"` scrolls to the element with that id.

| Function | Does |
| --- | --- |
| `initializePage(url?)` | goes to a path of the site and adds it to the history; without `url` it renders the current address again |
| `refreshPage(url?)` | loads `url` (or this page) in the browser, as a new document |
| `<Redirect url title? delaySeconds? />` | shows `title` (default `redirect...`), then `refreshPage(url)` after `delaySeconds` (default 0) |
| `isNavigableUrl(url)` | true for a path, `http(s):`, `mailto:`, `tel:`; `refreshPage` refuses other schemes |
| `isSafeRedirectUrl(url)` | the url if it is a path of this site, else `undefined`; for addresses from a query |

```tsx
import { initializePage } from 'lupine.web';

const Search = () => {
  let input!: HTMLInputElement;
  const go = () => initializePage(`/search?q=${encodeURIComponent(input.value)}`);
  return (
    <div>
      <input ref={(el) => (input = el)} />
      <button onClick={go}>Search</button>
    </div>
  );
};
```

When the first page is opened with `?redirect=/path` (or `#redirect=/path`), the browser goes to that path of the site. The `404.html` of the templates for static hosting uses this.

## Title and meta tags

| Function | |
| --- | --- |
| `setDefaultPageTitle(text)` | the title of pages that set none; call it in the entry file |
| `setTitle(text)` | the title of this page (lupine.core; also the window title of a desktop app) |
| `setPageTitle(text)` | the same for lupine.web pages only |
| `setMeta(name, content)` | a meta tag: `description`, `og:title` (a property), `http-equiv:refresh`; `undefined` removes it |

```tsx
import { PageProps, setMeta, setTitle } from 'lupine.web';

const Product = async (props: PageProps) => {
  const { json } = await props.renderPageFunctions.fetchData(`/api/products/${props.urlParameters['id']}`);
  setTitle(json.name);
  setMeta('description', json.summary);
  setMeta('og:image', json.image);
  return <h1>{json.name}</h1>;
};
```

On the server they go into the HTML of the page; in the browser they change the document. Each new page starts with the default title.

## Errors and sub folders

```tsx
pageRouter.setErrorHandler(async (error, path) => <p>{`${path}: ${error.message}`}</p>);
pageRouter.setSubDir('/my-app'); // the site is under example.com/my-app/
```

A page that throws is logged; the error handler shows something in its place. `setSubDir` removes the folder from the address before the routes are compared.

See also: [SSR](ssr), [Overview](overview).
