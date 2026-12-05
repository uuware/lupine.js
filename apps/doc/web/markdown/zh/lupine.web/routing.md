---
title: 路由
---

# 路由

`PageRouter` 把地址映射到页面。同一个路由在服务器（SSR）和浏览器中都会运行。

```tsx
import { bindRouter, PageProps, PageRouter } from 'lupine.web';

const Home = () => <h1>首页</h1>;
const Note = async (props: PageProps) => {
  const id = props.urlParameters['id'];
  return <h1>笔记 {id}</h1>;
};
const NotFound = () => <h1>找不到页面</h1>;

const pageRouter = new PageRouter();
pageRouter.use('/', Home);
pageRouter.use('/note/:id', Note);
pageRouter.use('*', NotFound); // 放在最后
bindRouter(pageRouter);
```

`bindRouter` 在入口文件中调用一次。它同时负责在浏览器中启动页面，并让服务器找到这个路由。

## 路径

路由按 `use` 的顺序逐个尝试，第一个匹配的路由决定显示什么。

| 路径 | 匹配 |
| --- | --- |
| `/` | 只匹配 `/` |
| `/about` | `/about` 及其下的所有地址（`/about/team`） |
| `/note/:id` | `/note/1`，以及 `id` 为空的 `/note`；不匹配 `/note/1/2` |
| `/share/:type/?id` | `/share/link` 和 `/share/link/7`：从第一个 `?` 起各段都可省略 |
| `/user/:id/edit` | `/user/1/edit`：不带 `:` 或 `?` 的段必须是同样的文字 |
| `*` | 所有地址 |

- 路径以 `/` 开头，末尾的 `/` 会被去掉。更具体的路径要放在前面，因为 `/about` 也匹配 `/about/team`。
- 参数值在 `props.urlParameters` 中（已解码），查询字符串在 `props.query` 中。
- 参数从路径中第一个 `/:` 开始：`/note/:id` 可以；前面没有 `:` 段、直接出现 `?` 段的路径不行。

## 页面

页面是接收 `PageProps` 的组件，可以是 `async` 的：服务器会等它完成，所以它加载的数据会出现在 HTML 里。

| `PageProps` | |
| --- | --- |
| `url` | 路径，不含查询字符串 |
| `query` | 查询字符串的 `{ name: value }` |
| `urlParameters` | 路径中的 `:` 和 `?` 段 |
| `renderPageFunctions` | `fetchData` 和 `baseUrl`（[服务器端渲染](ssr)） |

`getRenderPageProps()` 在任何地方都能取到同一个对象，适合拿不到 props 的组件。

一个路由可以有多个处理函数，按顺序调用；返回 `null` 的交给下一个。全部返回 `null` 时，这个地址视为“找不到”（后面的路由不再尝试）：

```tsx
import { getEitherCookie, Redirect } from 'lupine.web';

// getEitherCookie 在服务器和浏览器中都能读取 Cookie
const needLogin = () => (getEitherCookie('user') ? null : <Redirect url='/login' />);

pageRouter.use('/orders', needLogin, OrdersPage);
```

> 页面里的检查只决定显示什么，数据的访问权限必须由 API 再检查一次。

## 嵌套路由

路由本身也可以作为处理函数，它拿到路径的剩余部分：

```tsx
const userRouter = new PageRouter();
userRouter.use('/profile', ProfilePage); // /user/profile
userRouter.use('/settings', SettingsPage); // /user/settings

pageRouter.use('/user', userRouter);
```

## 过滤器

`setFilter(fn)` 在一个路由的所有路由规则之前运行。返回一个节点时，显示它而不是页面；返回 `null` 时继续。fullstack 模板的管理页面就是这样检查登录的：

```tsx
import { PageProps, PageRouter, Redirect } from 'lupine.web';

const adminRouter = new PageRouter();
const checkAuth = async (props: PageProps) => {
  if (typeof document === 'undefined') return <div></div>; // 这些页面不做 SSR
  const data = await props.renderPageFunctions.fetchData('/api/admin/auth');
  if (data?.json?.devLogin) return null;
  return props.url === '/admin/login' ? null : <Redirect url='/admin/login' />;
};
adminRouter.setFilter(checkAuth);
```

## 框架页

`setFramePage` 把一个路由的所有页面放进同一个布局。第一页之后，只替换占位元素里的内容；页头、菜单以及它们的 signal 都保留。

```tsx
import { VNode } from 'lupine.web';

const Frame = async (placeholderClassname: string, vnode: VNode<any>) => (
  <div class='app'>
    <header>
      <a href='/'>首页</a> <a href='/about'>关于</a>
    </header>
    <main class={placeholderClassname}>{vnode}</main>
  </div>
);

pageRouter.setFramePage({ component: Frame, placeholderClassname: 'app-content' });
```

## 常驻页面

`use` 的最后一个参数可以是选项。设置 `keep: true` 后，页面只创建一次并一直保留：切到别的路由时隐藏它，回来时（点链接或后退按钮）原样显示，不重新渲染。每次重新显示时，`window` 会收到 `lupine-kept` 事件（`detail.pushed`：点链接时为 true，后退/前进按钮时为 false）。

```tsx
pageRouter.use('/note/:id', NotePage); // 网站自己的页面，在服务器上渲染
pageRouter.use('*', AppPage, { keep: true }); // lupine.native.components 的应用自己跟随地址
```

这适用于用自己的路由跟随地址的页面，例如模板里的应用（lupine.native.components 的 `router.followUrl()`，见 [网页与 SSR](../native/web-target)）。`keep` 只用于 `bindRouter` 所绑定路由的规则，不能用在框架页里面。

## 找不到页面

没有对应路由的地址会显示一行简短的错误，服务器返回状态码 404。在最后加一个 `*` 路由可以显示自己的页面，并在那里设置状态码：

```tsx
import { getRequestContext, isFrontEnd } from 'lupine.web';

const NotFound = () => {
  if (!isFrontEnd()) getRequestContext().statusCode = 404;
  return <h1>找不到页面</h1>;
};
pageRouter.use('*', NotFound);
```

## 链接与跳转

点击指向本站页面的 `<a href>` 时，在当前页面里运行路由，不重新加载文档。文档上的一个监听器处理所有链接，包括 `rawHtml` 生成的链接。以下情况交给浏览器处理：

- `target="_blank"`、`download`、`rel="external"`、`data-bypass`
- 其他网站、`mailto:`、`javascript:`
- 按住 Ctrl、Cmd、Shift 或 Alt 点击（新标签页或新窗口）

`href="#id"` 滚动到对应 id 的元素。

| 函数 | 作用 |
| --- | --- |
| `initializePage(url?)` | 跳转到本站的一个路径并加入历史记录；不带 `url` 时重新渲染当前地址 |
| `refreshPage(url?)` | 在浏览器中加载 `url`（或当前页面），作为新文档 |
| `<Redirect url title? delaySeconds? />` | 先显示 `title`（默认 `redirect...`），`delaySeconds`（默认 0）秒后 `refreshPage(url)` |
| `isNavigableUrl(url)` | 路径、`http(s):`、`mailto:`、`tel:` 返回 true；其他协议 `refreshPage` 会拒绝 |
| `isSafeRedirectUrl(url)` | 是本站路径时返回它，否则返回 `undefined`；用于来自查询参数的地址 |

```tsx
import { initializePage } from 'lupine.web';

const Search = () => {
  let input!: HTMLInputElement;
  const go = () => initializePage(`/search?q=${encodeURIComponent(input.value)}`);
  return (
    <div>
      <input ref={(el) => (input = el)} />
      <button onClick={go}>搜索</button>
    </div>
  );
};
```

如果第一个页面带着 `?redirect=/path`（或 `#redirect=/path`）打开，浏览器会跳到本站的这个路径。模板里用于静态托管的 `404.html` 就利用了这一点。

## 标题和 meta 标签

| 函数 | |
| --- | --- |
| `setDefaultPageTitle(text)` | 没有设置标题的页面使用的标题，在入口文件中调用 |
| `setTitle(text)` | 当前页面的标题（lupine.core；在桌面应用中也是窗口标题） |
| `setPageTitle(text)` | 同上，只用于 lupine.web 页面 |
| `setMeta(name, content)` | 一个 meta 标签：`description`、`og:title`（property）、`http-equiv:refresh`；`undefined` 删除它 |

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

在服务器上，它们写进页面的 HTML；在浏览器中，它们修改当前文档。每个新页面都从默认标题开始。

## 错误与子目录

```tsx
pageRouter.setErrorHandler(async (error, path) => <p>{`${path}: ${error.message}`}</p>);
pageRouter.setSubDir('/my-app'); // 网站部署在 example.com/my-app/ 下
```

页面抛出的错误会记录到日志，错误处理函数决定在它的位置显示什么。`setSubDir` 在比较路由之前先从地址中去掉这个目录。

另见：[服务器端渲染](ssr)、[概览](overview)。
