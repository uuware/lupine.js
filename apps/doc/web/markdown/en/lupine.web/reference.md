---
title: Reference
---

# Reference

Everything below can be imported from `lupine.web` or `lupine.web.components`.

## Signal

| | |
| --- | --- |
| `createSignal(value, { equals })` | `[get, set]` |
| `createMemo(fn)` | cached derived value |
| `createEffect(fn)` | runs after the page is updated and after changes; not in SSR |
| `onMount(fn)` | once, when it is in the page; not in SSR |
| `onCleanup(fn)` | when it is removed, or before an effect runs again |
| `untrack(fn)` | read without following |
| `flush()` | update the page now |
| `createRoot((dispose) => ...)` | a scope of your own |

## JSX

| | |
| --- | --- |
| `<Show when fallback>` | condition |
| `<For each fallback>` | list; rows are kept by identity |
| `rawHtml(html)` | HTML as it is |
| `dynamicNode(fn)` | what `{fn}` becomes, for libraries |
| `mountInnerComponent(selector, jsx)` | put a component into an element |

## Pages and router

| | |
| --- | --- |
| `PageRouter` `bindRouter(router)` | [router](../essentials/page-route) |
| `initializePage(url?)` | go to a page; without an address the current one is rendered again |
| `getRenderPageProps()` | `PageProps` of the current page |
| `bindRenderPageFunctions({ fetchData, baseUrl })` | how the browser gets data |
| `isFrontEnd()` | in the browser? |
| `setDefaultPageTitle(text)` `addMetaDataTags(name, text)` | default title, meta tags (`addMetaDataTags` is `setMeta`: the text is escaped) |
| `setTitle(text)` `setMeta(name, content)` | the title and meta tags of this page (`og:title`, `description` ...) |
| `<Redirect url title? delaySeconds? />` `refreshPage(url?)` | goes to another page: a path, http(s), mailto: or tel: (`isNavigableUrl`; a `javascript:` url is refused). A url from a query goes through `isSafeRedirectUrl` (paths of this site) |

## Styles and themes

| | |
| --- | --- |
| `bindGlobalStyle(name, css, force?, noTopClassName?)` | once into `<head>`, called in components |
| `getGlobalStylesId(css)` | the name of a global style; `css={id}` or `css={[id, own]}` on an element |
| `bindAppGlobalStyle(...)` | the same for the whole app |
| `domUniqueId()` | an id that is unique in the page |
| `bindTheme` `getCurrentTheme` `updateTheme` | [themes](../essentials/theme) |
| `baseThemes` `lightThemes` `darkThemes` `webThemeVars(theme)` `deriveWebTheme(name, colors)` | the CSS variables of the themes, from the colors of lupine.core |
| `<Icon name size? fill? />` | an icon of `lupine.core/icons` ([icons](../essentials/icons)) |
| `blendColor(a, b, weight, alpha?)` `hexToRgb` `rgbToHex` | colors |

## Environment

| | |
| --- | --- |
| `webEnv(name, default)` | `WEB.` variables of `.env` |
| `WebConfig.get(name, default)` | settings that can be changed at any time (async) |
| `getEitherCookie(name)` `setCookie(name, value)` | read a cookie (both sides), write one (browser) |
| `bindLang` `getCurrentLangText` | texts in several languages |
| `Logger` | log with levels |

## lupine.core

Signals and plain helpers, without DOM, for any JavaScript environment; `lupine.web` passes all of it on:

```ts
import { createEffect, createSignal, flush } from 'lupine.web';

const [n, setN] = createSignal(1);
createEffect(() => console.log(n()));
flush(); // 1
setN(2);
flush(); // 2
```
