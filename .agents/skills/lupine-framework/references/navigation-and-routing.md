# Router, SSR and settings (web)

Documentation: https://uuware.github.io/lupine.js/en/essentials/page-route, https://uuware.github.io/lupine.js/en/essentials/ssr.

## PageRouter

```tsx
import { bindRouter, PageProps, PageRouter } from 'lupine.web';

const HomePage = async () => <h1>Home</h1>;
const PlayPage = async (props: PageProps) => <p>{props.urlParameters['id']} {props.query['tab']}</p>;
const NotFoundPage = async () => <h1>404</h1>;

const pageRouter = new PageRouter();
pageRouter.use('/', HomePage);
pageRouter.use('/play/:id', PlayPage);
pageRouter.use('*', NotFoundPage); // last
bindRouter(pageRouter); // in index.tsx
```

- Routes are tried in order; `/about` also matches `/about/...`, so specific paths come first.
- `/:id` required, `/?id` optional (and everything after it); the first parameter of a path is a `/:` one; fixed segments may follow (`/page/:id/detail`).
- A page gets `PageProps`: `url`, `query`, `urlParameters`, `renderPageFunctions`. It may be async; `null` passes to the next route.
- Nested routers: `pageRouter.use('/user', userRouter)`. Filters: `userRouter.setFilter(checkAuth)` or `use(path, checkAuth, Page)`; a filter returns a node to show instead, or `null`. They only decide what is shown: the API checks access to data.
- Layout: `pageRouter.setFramePage({ component: MainFrame, placeholderClassname: 'app-content' })`; only the placeholder is replaced, the frame keeps its state.
- A page that stays: `pageRouter.use('*', AppPage, { keep: true })` (options last) is made once; its route shows it again as it was, other pages hide it. For a page that follows the address itself (an app; web only): each time it is shown again `window` gets `lupine-kept` (`detail.pushed`: by a link); `router.followUrl()` listens to it.
- `setErrorHandler`, `setSubDir('/my-app')` for a site in a subfolder.

## Going to a page

Links inside the site are `<a href='/play/1'>` and don't reload the page. From code:

```tsx
import { initializePage } from 'lupine.web';

const Next = () => <button onClick={() => initializePage('/play/2')}>Next</button>;
```

Not `location.href = ...` (that reloads everything).

## SSR

For every URL that isn't an API or a file the server runs the router and sends complete HTML (with theme, styles, title and meta tags). The browser then renders the same route again and **replaces** the content; there is no hydration.

- Data that belongs in the HTML: load it in the async page with `props.renderPageFunctions.fetchData(url)` (on the server it calls the API inside the process, with the request's cookies). Title and meta: `PageTitle`, `MetaData` of `lupine.web.components`.
- Only the browser: `localStorage`, window sizes, `document`, data of the signed-in user. Put it in `onMount`, or check `isFrontEnd()`. Code that runs while rendering must not touch them.
- `createEffect` and `onMount` don't run on the server; signals are read once.
- Module variables and signals are shared by all users on the server.
- Styles at the top of a module: `bindAppGlobalStyle`; `bindGlobalStyle` belongs inside a component (references/styling-and-themes.md).
- Where there are no props: `getRenderPageProps()` gives `url` and `query`.

## Settings

- `.env` variables that start with `WEB.` reach the front end: `webEnv('API_BASE_URL', '')` (synchronous; the type follows the default). All others stay on the server.
- Settings that change without a release: `await WebConfig.get('siteLogo', '')`. The server puts them into the first page; written by the back end (`apiStorage.setWeb`).
