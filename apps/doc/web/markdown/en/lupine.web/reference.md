---
title: Reference
---

# Reference

Everything below is imported from `lupine.web`. It also re-exports all of `lupine.core` (last table), so one import is enough in a web page.

## Router and pages

| Export | |
| --- | --- |
| `PageRouter` | `use(path, ...handlers, options?)`, `setFilter`, `setFramePage`, `setErrorHandler`, `setSubDir` ([Routing](routing)) |
| `bindRouter(router)` | binds the router of the entry; starts the page in the browser, lets the server render it |
| `initializePage(url?)` | goes to a path of the site; without `url` renders the address again ([Routing](routing#links-and-going-to-a-page)) |
| `getRenderPageProps()` | `PageProps` of the page that is being rendered |
| `bindRenderPageFunctions({ fetchData, baseUrl })` | `fetchData` of the browser ([SSR](ssr#data)) |
| `isSafeRedirectUrl(url)` | the url if it is a path of this site, else `undefined` |
| `PageProps` `PageRouterOptions` `PageRouterCallback` `IPageRouter` `FramePageProps` `RenderPageFunctionsProps` | types |

## Links and navigation

| Export | |
| --- | --- |
| `bindLinks()` | links of the site open in the page; `bindRouter` calls it |
| `refreshPage(url?)` | loads a url (or this page) as a new document |
| `isNavigableUrl(url)` | a path, `http(s):`, `mailto:` or `tel:` |
| `Redirect` | `<Redirect url title? delaySeconds? />` |

## Rendering

| Export | |
| --- | --- |
| `Show` `For` | conditions and lists ([Rendering](../essentials/rendering), [Lists](../essentials/lists)) |
| `mountInnerComponent(selector, vnode)` | replaces the content of an element with a component; stops what was there |
| `mountOuterComponent(selector, vnode)` | replaces an element with a component |
| `callUnload(el)` `disposeNodes(nodes)` `removeNodes(nodes)` | stop the components in elements (and remove them) |
| `replaceInnerhtml(el, html)` | HTML into an element, after stopping what was in it |
| `rawHtml(html)` | HTML as it is, not escaped; never for text from users |
| `dynamicNode(fn, onUpdate?)` | `{fn}` as a node, for libraries |
| `renderToHtml(vnode)` | the HTML of a component, as the server makes it |
| `evaluateComponent(fn, props)` `attachOwner(node, owner)` | run a (async) component with its own effects; for routers and libraries |
| `VNode` `CssProps` `CSS` `ComponentChildren` ... | JSX types |

## Page title and meta

| Export | |
| --- | --- |
| `setDefaultPageTitle(text)` | the title of pages that set none |
| `setPageTitle(text)` `getPageTitle()` | the title of this page |
| `addMetaDataTags(name, content)` | the same as `setMeta` |
| `getMetaDataTags()` `getMetaDataObject()` | the meta tags of this page |

`setTitle` and `setMeta` come from lupine.core ([Routing](routing#title-and-meta-tags)).

## Styles

| Export | |
| --- | --- |
| `bindGlobalStyle(name, css, force?, noTopClassName?)` | a style in `<head>` for this page, called in a component |
| `bindAppGlobalStyle(name, css, force?, noTopClassName?)` | a style for the whole app, called in the entry file |
| `getGlobalStylesId(css)` | the class name of a global style |
| `processStyle(className, css)` | the CSS text of a `css` object |
| `generateAllGlobalStyles()` | the `<style>` tags of the page (used by SSR) |
| `domUniqueId()` `globalStyleUniqueId()` | unique ids |
| `sanitizeUrlAttr` `isSafeAttrName` `sanitizeAttr` | the checks of attributes that the renderer uses |
| `CssStyles` | the CSS properties of the `css` prop |

See [Styles](../essentials/styles).

## Themes

| Export | |
| --- | --- |
| `bindTheme(defaultName, themes)` | the themes of the site ([Themes](../essentials/themes)) |
| `getCurrentTheme()` | `{ themeName, themes }` |
| `updateTheme(name, save?)` | shows a theme; `save` (default true) keeps it in the cookie |
| `baseThemes` `lightThemes` `darkThemes` `sharedThemes` | the CSS variables of the built-in themes |
| `webThemeVars(theme)` `deriveWebTheme(name, { bg, text?, primary? })` | CSS variables from a theme of lupine.core |
| `computeThemeVars(mode, bg, text)` | derived colors of a background and a text |
| `themeCookieName` `themeAttributeName` `updateThemeEventName` | `'theme'`, `'data-theme'`, `'updateTheme'` (event on `window`) |
| `ThemeProps` `ThemesProps` | types |

## Languages (simple)

| Export | |
| --- | --- |
| `bindLang({ en: {...}, zh: {...} })` | texts per language |
| `getCurrentLang()` `getCurrentLangText(key)` | the texts of the site's first language (async) |
| `getSiteLangs()` `getDefaultSiteLang()` | the languages of the web setting `siteLangs` (`en:English,zh:中文`) |

For texts that follow the user's language, use `t`, `setLanguages`, `setLang` of lupine.core ([Languages](../essentials/languages)).

## Server, request and environment

| Export | |
| --- | --- |
| `isFrontEnd()` | true in the browser |
| `getRequestContext()` | the data of this request (title, meta, theme, `statusCode`, `devData`) ([SSR](ssr#cookies-and-the-request)) |
| `bindRequestContext(getter)` | where `getRequestContext` gets it (lupine.web sets it) |
| `getEitherCookie(name)` | a cookie on the server or in the browser |
| `getServerCookie(name)` | a cookie of the request |
| `setCookie(name, value, days?, path?, domain?, secure?, sameSite?)` `getCookie` `clearCookie` `cookie` | cookies in the browser |
| `webEnv(name, default)` `initWebEnv(values)` | the `WEB.` variables of `.env` ([SSR](ssr#environment-and-settings)) |
| `WebConfig.get(name, default)` `bindWebConfigApi(url)` | web settings that can change while the server runs |
| `bindDomLoadedEvent(fn)` | runs once in the browser before the first page |
| `debugWatch()` | development: reload when the build changes; started by itself when `NODE_ENV` is `development` |
| `appData` `defaultLang` `defaultTheme` | the shared settings that `bindTheme` and `bindLang` fill |
| `IRequestContextProps` `IToClientDelivery` `PageResultProps` | types used by lupine.api |

## Forms and icons

| Export | |
| --- | --- |
| `createField(initial)` | a signal with `input` and `check` attributes ([Forms](forms)) |
| `Icon` | `<Icon name={icons.close} size? fill? />`, an icon of `lupine.core/icons` ([Icons](../essentials/icons)) |

## From lupine.core

| Group | Exports |
| --- | --- |
| signals | `createSignal` `createMemo` `createEffect` `onMount` `onCleanup` `untrack` `flush` `createRoot` ([Signals](../essentials/signals)) |
| page meta | `setTitle` `setMeta` |
| themes, colors | `defaultThemes` `deriveTheme` `blendColor` `hexToRgb` `rgbToHex` `withAlpha` `contrastText` ([Themes](../essentials/themes)) |
| languages | `t` `tr` `addTexts` `setLanguages` `lang` `setLang` ([Languages](../essentials/languages)) |
| breakpoints | `MediaQueryMaxWidth` `MediaQueryRange` `adjustedMediaQueryRange` ([Responsive pages](responsive)) |
| helpers | `DateUtils` `formatBytes` `uploadFile` `downloadFile` `SimpleStorage` `pathUtils` `deepMerge` `encodeHtml` `Logger` ... ([Utilities](../lupine.web.components/utilities)) |
