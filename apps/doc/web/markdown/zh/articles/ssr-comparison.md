---
title: 'SSR：React、Angular 与 lupine.js'
description: React（Next.js）、Angular 和 lupine.js 如何在服务器上渲染页面。
---

# 服务器端渲染：React、Angular 与 lupine.js

服务器端渲染（SSR）发送的是完整的 HTML 页面，而不是等脚本去填充的空页面。搜索引擎和链接预览能看到正文，访问者在脚本加载完之前就能看到页面。React（通常借助 Next.js）和 Angular 是在客户端库之上再加一层框架来做 SSR。lupine.js 从一开始就为 SSR 设计：lupine.api 渲染 lupine.web 的页面。

![lupine.js 的 SSR](/lupine.js/assets/ssr.png)

## 1. 页面是怎么生成的

### React（Next.js、Remix）

- 服务器把组件树渲染成 HTML。
- 浏览器下载页面的 JavaScript，重新运行组件来构建虚拟 DOM，然后对 HTML 进行“水合”（hydration）：比较并挂上事件处理函数。
- React Server Components 把一部分代码留在服务器上，减小了包体积，代价是要区分服务器组件和客户端组件，还要处理流式传输和 Suspense 边界。

### Angular

- Angular 在服务器上渲染，并传递状态（`TransferState`），浏览器不必再次获取数据。
- 旧版本会丢掉服务器的 HTML 重新渲染（看得见的闪烁）；新版本可以在不销毁 HTML 的情况下水合。但框架本身（依赖注入、变更检测）仍然要在浏览器里启动。

### lupine.js

- lupine.api 的 `serverSideRenderPage` 在服务器上运行当前地址的页面组件，直接拼接 HTML 字符串。两端都没有虚拟 DOM。
- 它收集页面在 `<head>` 里需要的东西：标题、meta 标签、`css` 属性和全局样式的 CSS、主题。
- 在浏览器里，脚本把当前地址的页面再渲染一次，替换服务器的 HTML，并把 signal 连接到真实元素上。此后只有读取了 signal 的地方会变化。

## 2. 无样式内容闪烁

SSR 的 HTML 可能比样式先到。如果样式来得晚，访问者会短暂看到没有样式的页面。

- **Next.js** 把 CSS Modules 或 Tailwind 的样式收集到页面里。运行时 CSS-in-JS 库在水合时还要重新计算样式。
- **lupine.js** 在渲染时收集每个 `css` 属性和 `bindGlobalStyle` 的样式，写进响应的 `<head>`。第一次绘制就带着样式，不需要 JavaScript。

## 3. 数据

### Next.js（App Router）

```tsx nocheck
// 服务器组件
async function Page() {
  const data = await db.query();
  return <ClientComponent data={data} />;
}
```

数据和界面写在一起，但服务器组件不能有状态和副作用，那些要放到客户端组件里。

### lupine.js

页面可以是 `async` 函数。同一个函数在服务器上渲染第一个页面，访问者切换页面时在浏览器里运行：

```tsx
import { PageProps, setMeta, setPageTitle } from 'lupine.web';

export const ProductPage = async (props: PageProps) => {
  // 第一个页面在服务器上运行，之后在浏览器里运行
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

爬虫或链接预览打开 `/product/42` 时，HTML 里已经有标题和 meta 标签。一个函数，没有服务器代码和客户端代码的分界。

## 4. 体积与概念

| | Next.js / React | Angular | lupine.js |
| --- | --- | --- | --- |
| 最小页面 | 几十 KB 以上 | 约 100 KB 以上 | 压缩后 7.1 KB |
| SSR 之后浏览器做什么 | 虚拟 DOM 水合 | 水合、变更检测 | 渲染一次页面，之后靠 signal |
| 概念 | 服务器组件和客户端组件、Server Actions | 模块、依赖注入 | 函数、signal |

lupine.js 的数字由仓库里的 `apps/native-bench` 测得（一个带 signal、渲染和 CSS-in-JS 的计数器）；另外两者的数字很大程度上取决于版本和配置。

## 怎么选

- **React / Next.js**：团队熟悉 React，需要大量第三方 React 库，部署在 Vercel 上。
- **Angular**：大型企业应用，需要它的结构（模块、依赖注入）和配套工具。
- **lupine.js**：
  - 第一个页面要快、要小；
  - 重视 SEO 和链接预览，想在页面里直接设置 meta 标签；
  - 前端和后端用同一个框架，原生应用也用同样的 TSX；
  - 依赖少，构建简单。

lupine.js 的 SSR 详见 [SSR](../lupine.web/ssr)。
