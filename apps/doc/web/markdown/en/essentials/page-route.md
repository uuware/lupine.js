---
title: Page router
---

# Page router

`PageRouter` maps URLs to components. It does the same on the server and in the browser, and is used like `ApiRouter` of the back end.

## Basics

```tsx
import { bindRouter, PageProps, PageRouter } from 'lupine.web';

const HomePage = async () => <h1>Home</h1>;
const AboutPage = async (props: PageProps) => <p>{props.query['tab']}</p>;
const NotFoundPage = async () => <h1>404</h1>;

const pageRouter = new PageRouter();
pageRouter.use('/', HomePage);
pageRouter.use('/about', AboutPage);
pageRouter.use('*', NotFoundPage); // last
bindRouter(pageRouter);
```

- Routes are tried in the order in which they were added. `/about` matches `/about/...` too, so more specific paths come first.
- A handler is a component: it gets `PageProps` (`url`, `query`, `urlParameters`, `renderPageFunctions`), may be async and may use signals and `onMount`. If it returns `null`, the next handler is asked.

## Parameters

- `/:id` is required, `/?id` optional (and so is everything after it). The first parameter of a path has to be a `/:` one.
- The query string is in `props.query`.

```tsx
import { PageProps } from 'lupine.web';

const SharePage = async (props: PageProps) => {
  const { type, id } = props.urlParameters;
  return (
    <p>
      {type} {id || '-'}
    </p>
  );
};
pageRouter.use('/share/:type/?id', SharePage);
```

## Going to a page

Links inside of the site (`<a href="/about">`) don't reload the page. In code, use `initializePage`:

```tsx
import { initializePage } from 'lupine.web';

const Go = () => <button onClick={() => initializePage('/about?tab=1')}>About</button>;
```

## Nested routers

```tsx
const ProfilePage = async () => <h1>Profile</h1>;
const SettingsPage = async () => <h1>Settings</h1>;

const userRouter = new PageRouter();
userRouter.use('/profile', ProfilePage);
userRouter.use('/settings', SettingsPage);

pageRouter.use('/user', userRouter); // /user/profile, /user/settings
```

## Filters (is the user signed in?)

```tsx
import { PageProps } from 'lupine.web';

const LoginPage = async () => <h1>Please sign in</h1>;
// a node: it is shown; null: go on
const checkAuth = async (props: PageProps) => (isLoggedIn() ? null : <LoginPage />);

userRouter.use('/orders', checkAuth, ProfilePage); // one route
userRouter.setFilter(checkAuth); // the whole router
```

> Checks in the front end only decide what is shown. Access to data has to be checked by the API.

## Frames (layout)

`setFramePage` puts all pages of a router into a layout. Later on, only what is inside the placeholder is replaced; the layout keeps its state.

```tsx
import { VNode } from 'lupine.web';

const MainFrame = async (placeholderClassname: string, vnode: VNode<any>) => (
  <div class='app'>
    <header>My App</header>
    <main class={placeholderClassname}>{vnode}</main>
  </div>
);

pageRouter.setFramePage({ component: MainFrame, placeholderClassname: 'app-content' });
```

## Pages that stay (keep)

A page with `keep: true` is made once and stays: the next time its route is taken (a link, the back button of the browser) it is shown again as it was, not rendered again. While another page is shown, it is hidden. Each time it is shown again, `window` gets the event `lupine-kept` (`detail.pushed`: a link, not the back button), so that the page can follow the address. This is for a page that follows the address itself, such as an app ([The app as the page of a site](../native/web-target)).

```tsx
pageRouter.use('/note/:id', NotePage);
pageRouter.use('*', AppPage, { keep: true }); // the options come last
```

## Errors, subfolders

```tsx
pageRouter.setErrorHandler(async (error, path) => <p>{`${path}: ${error.message}`}</p>);
pageRouter.setSubDir('/my-app'); // deployed to example.com/my-app/
```
