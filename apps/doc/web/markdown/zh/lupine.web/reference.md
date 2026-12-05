---
title: 参考
---

# 参考

下面的内容都从 `lupine.web` 导入。它还重新导出了整个 `lupine.core`（见最后一个表），所以网页里一个 import 就够了。

## 路由与页面

| 导出 | |
| --- | --- |
| `PageRouter` | `use(path, ...handlers, options?)`、`setFilter`、`setFramePage`、`setErrorHandler`、`setSubDir`（[路由](routing)） |
| `bindRouter(router)` | 绑定入口的路由；在浏览器中启动页面，并让服务器能渲染它 |
| `initializePage(url?)` | 跳转到本站的一个路径；不带 `url` 时重新渲染当前地址（[路由](routing)） |
| `getRenderPageProps()` | 正在渲染的页面的 `PageProps` |
| `bindRenderPageFunctions({ fetchData, baseUrl })` | 浏览器中使用的 `fetchData`（[服务器端渲染](ssr)） |
| `isSafeRedirectUrl(url)` | 是本站路径时返回它，否则返回 `undefined` |
| `PageProps` `PageRouterOptions` `PageRouterCallback` `IPageRouter` `FramePageProps` `RenderPageFunctionsProps` | 类型 |

## 链接与跳转

| 导出 | |
| --- | --- |
| `bindLinks()` | 本站链接在当前页面中打开；`bindRouter` 会调用它 |
| `refreshPage(url?)` | 把一个地址（或当前页面）作为新文档加载 |
| `isNavigableUrl(url)` | 路径、`http(s):`、`mailto:` 或 `tel:` |
| `Redirect` | `<Redirect url title? delaySeconds? />` |

## 渲染

| 导出 | |
| --- | --- |
| `Show` `For` | 条件和列表（[组件与渲染](../essentials/rendering)、[列表](../essentials/lists)） |
| `mountInnerComponent(selector, vnode)` | 用组件替换元素的内容，并停止原来的内容 |
| `mountOuterComponent(selector, vnode)` | 用组件替换元素本身 |
| `callUnload(el)` `disposeNodes(nodes)` `removeNodes(nodes)` | 停止元素中的组件（并移除元素） |
| `replaceInnerhtml(el, html)` | 先停止元素中的内容，再写入 HTML |
| `rawHtml(html)` | 原样输出 HTML，不转义；不要用于用户输入的文字 |
| `dynamicNode(fn, onUpdate?)` | 把 `{fn}` 变成节点，供库使用 |
| `renderToHtml(vnode)` | 组件的 HTML，与服务器生成的相同 |
| `evaluateComponent(fn, props)` `attachOwner(node, owner)` | 运行一个（异步）组件并管理它自己的 effect；供路由和库使用 |
| `VNode` `CssProps` `CSS` `ComponentChildren` ... | JSX 类型 |

## 页面标题和 meta

| 导出 | |
| --- | --- |
| `setDefaultPageTitle(text)` | 没有设置标题的页面使用的标题 |
| `setPageTitle(text)` `getPageTitle()` | 当前页面的标题 |
| `addMetaDataTags(name, content)` | 与 `setMeta` 相同 |
| `getMetaDataTags()` `getMetaDataObject()` | 当前页面的 meta 标签 |

`setTitle` 和 `setMeta` 来自 lupine.core（[路由](routing)）。

## 样式

| 导出 | |
| --- | --- |
| `bindGlobalStyle(name, css, force?, noTopClassName?)` | 当前页面放进 `<head>` 的样式，在组件中调用 |
| `bindAppGlobalStyle(name, css, force?, noTopClassName?)` | 整个应用的样式，在入口文件中调用 |
| `getGlobalStylesId(css)` | 全局样式的类名 |
| `processStyle(className, css)` | `css` 对象对应的 CSS 文本 |
| `generateAllGlobalStyles()` | 页面的 `<style>` 标签（SSR 使用） |
| `domUniqueId()` `globalStyleUniqueId()` | 唯一 id |
| `sanitizeUrlAttr` `isSafeAttrName` `sanitizeAttr` | 渲染器检查属性所用的函数 |
| `CssStyles` | `css` 属性支持的 CSS 属性 |

见 [样式](../essentials/styles)。

## 主题

| 导出 | |
| --- | --- |
| `bindTheme(defaultName, themes)` | 网站的主题（[主题](../essentials/themes)） |
| `getCurrentTheme()` | `{ themeName, themes }` |
| `updateTheme(name, save?)` | 显示一个主题；`save`（默认 true）把它保存到 Cookie |
| `baseThemes` `lightThemes` `darkThemes` `sharedThemes` | 内置主题的 CSS 变量 |
| `webThemeVars(theme)` `deriveWebTheme(name, { bg, text?, primary? })` | 由 lupine.core 的主题生成 CSS 变量 |
| `computeThemeVars(mode, bg, text)` | 由背景色和文字色推导出的颜色 |
| `themeCookieName` `themeAttributeName` `updateThemeEventName` | `'theme'`、`'data-theme'`、`'updateTheme'`（`window` 上的事件） |
| `ThemeProps` `ThemesProps` | 类型 |

## 多语言（简单版）

| 导出 | |
| --- | --- |
| `bindLang({ en: {...}, zh: {...} })` | 每种语言的文字 |
| `getCurrentLang()` `getCurrentLangText(key)` | 网站第一种语言的文字（异步） |
| `getSiteLangs()` `getDefaultSiteLang()` | 网页设置 `siteLangs` 中的语言（`en:English,zh:中文`） |

需要跟随用户语言的文字时，用 lupine.core 的 `t`、`setLanguages`、`setLang`（[多语言](../essentials/languages)）。

## 服务器、请求与环境

| 导出 | |
| --- | --- |
| `isFrontEnd()` | 在浏览器中为 true |
| `getRequestContext()` | 本次请求的数据（标题、meta、主题、`statusCode`、`devData`）（[服务器端渲染](ssr)） |
| `bindRequestContext(getter)` | `getRequestContext` 从哪里取数据（由 lupine.web 设置） |
| `getEitherCookie(name)` | 在服务器或浏览器中读取 Cookie |
| `getServerCookie(name)` | 读取请求的 Cookie |
| `setCookie(name, value, days?, path?, domain?, secure?, sameSite?)` `getCookie` `clearCookie` `cookie` | 浏览器中的 Cookie |
| `webEnv(name, default)` `initWebEnv(values)` | `.env` 中的 `WEB.` 变量 |
| `WebConfig.get(name, default)` `bindWebConfigApi(url)` | 服务器运行时可修改的网页设置 |
| `bindDomLoadedEvent(fn)` | 在浏览器中、第一个页面之前运行一次 |
| `debugWatch()` | 开发时构建变化就重新加载页面；`NODE_ENV` 为 `development` 时自动启动 |
| `appData` `defaultLang` `defaultTheme` | `bindTheme` 和 `bindLang` 填写的共享设置 |
| `IRequestContextProps` `IToClientDelivery` `PageResultProps` | lupine.api 使用的类型 |

## 表单与图标

| 导出 | |
| --- | --- |
| `createField(initial)` | 带 `input` 和 `check` 属性的 signal（[表单](forms)） |
| `Icon` | `<Icon name={icons.close} size? fill? />`，`lupine.core/icons` 中的图标（[图标](../essentials/icons)） |

## 来自 lupine.core

| 分组 | 导出 |
| --- | --- |
| signal | `createSignal` `createMemo` `createEffect` `onMount` `onCleanup` `untrack` `flush` `createRoot`（[Signal](../essentials/signals)） |
| 页面 meta | `setTitle` `setMeta` |
| 主题、颜色 | `defaultThemes` `deriveTheme` `blendColor` `hexToRgb` `rgbToHex` `withAlpha` `contrastText`（[主题](../essentials/themes)） |
| 多语言 | `t` `tr` `addTexts` `setLanguages` `lang` `setLang`（[多语言](../essentials/languages)） |
| 断点 | `MediaQueryMaxWidth` `MediaQueryRange` `adjustedMediaQueryRange`（[响应式页面](responsive)） |
| 工具 | `DateUtils` `formatBytes` `uploadFile` `downloadFile` `SimpleStorage` `pathUtils` `deepMerge` `encodeHtml` `Logger` ...（[工具](../lupine.web.components/utilities)） |
