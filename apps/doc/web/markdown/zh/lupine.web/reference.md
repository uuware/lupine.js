---
title: 接口一览
---

# 接口一览

下面的内容都可以从 `lupine.web` 或 `lupine.web.components` 导入。

## Signal

| | |
| --- | --- |
| `createSignal(value, { equals })` | `[读, 写]` |
| `createMemo(fn)` | 缓存的派生值 |
| `createEffect(fn)` | 页面更新后运行，变化后再运行；SSR 不运行 |
| `onMount(fn)` | 进入页面后运行一次；SSR 不运行 |
| `onCleanup(fn)` | 移除时，或 effect 再次运行前 |
| `untrack(fn)` | 读，但不跟随 |
| `flush()` | 立即更新页面 |
| `createRoot((dispose) => ...)` | 自己管理的作用域 |

## JSX

| | |
| --- | --- |
| `<Show when fallback>` | 条件 |
| `<For each fallback>` | 按身份保留行的列表 |
| `rawHtml(html)` | 不转义的 HTML |
| `dynamicNode(fn)` | `{fn}` 背后的函数，写库时用 |
| `mountInnerComponent(selector, jsx)` | 把组件放进元素 |

## 页面与路由

| | |
| --- | --- |
| `PageRouter` `bindRouter(router)` | [路由](../essentials/page-route) |
| `initializePage(url?)` | 页内跳转；没有参数时重新渲染当前页 |
| `getRenderPageProps()` | 当前页面的 `PageProps` |
| `bindRenderPageFunctions({ fetchData, baseUrl })` | 浏览器里的请求函数 |
| `isFrontEnd()` | 在浏览器里？ |
| `setDefaultPageTitle(text)` `addMetaDataTags(name, text)` | 默认标题、meta（`addMetaDataTags` 就是 `setMeta`：文本会被转义） |
| `setTitle(text)` `setMeta(name, content)` | 这个页面的标题和 meta（`og:title`、`description` ...） |
| `<Redirect url title? delaySeconds? />` `refreshPage(url?)` | 跳转到别的页面：路径、http(s)、mailto: 或 tel:（`isNavigableUrl`；`javascript:` 地址会被拒绝）。来自查询参数的地址先用 `isSafeRedirectUrl` 检查（只允许本站路径） |

## 样式与主题

| | |
| --- | --- |
| `bindGlobalStyle(name, css, force?, noTopClassName?)` | 一次写入 `<head>`，在组件里调用 |
| `getGlobalStylesId(css)` | 全局样式的名字；元素上写 `css={id}` 或 `css={[id, own]}` |
| `bindAppGlobalStyle(...)` | 同上，用于整个应用 |
| `domUniqueId()` | 页面内唯一的 id |
| `bindTheme` `getCurrentTheme` `updateTheme` | [主题](../essentials/theme) |
| `baseThemes` `lightThemes` `darkThemes` `webThemeVars(theme)` `deriveWebTheme(name, colors)` | 主题的 CSS 变量，由 lupine.core 的颜色生成 |
| `<Icon name size? fill? />` | `lupine.core/icons` 的图标（[图标](../essentials/icons)） |
| `blendColor(a, b, weight, alpha?)` `hexToRgb` `rgbToHex` | 颜色计算 |

## 环境

| | |
| --- | --- |
| `webEnv(name, default)` | `.env` 中 `WEB.` 的变量 |
| `WebConfig.get(name, default)` | 可以随时修改的配置（异步） |
| `getEitherCookie(name)` `setCookie(name, value)` | 读 cookie（两边都能用）、写 cookie（浏览器） |
| `bindLang` `getCurrentLangText` | 多语言文字 |
| `Logger` | 带级别的日志 |

## lupine.core

signal 和普通工具函数，没有 DOM，可以在任何 JavaScript 环境使用；`lupine.web` 把它全部转出：

```ts
import { createEffect, createSignal, flush } from 'lupine.web';

const [n, setN] = createSignal(1);
createEffect(() => console.log(n()));
flush(); // 1
setN(2);
flush(); // 2
```
