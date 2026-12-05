---
title: 页面路由
---

# 页面路由

`PageRouter` 把 URL 对应到组件，在服务器和浏览器里行为相同，写法和后端的 `ApiRouter` 一致。

## 基本用法

```tsx
import { bindRouter, PageProps, PageRouter } from 'lupine.web';

const HomePage = async () => <h1>Home</h1>;
const AboutPage = async (props: PageProps) => <p>{props.query['tab']}</p>;
const NotFoundPage = async () => <h1>404</h1>;

const pageRouter = new PageRouter();
pageRouter.use('/', HomePage);
pageRouter.use('/about', AboutPage);
pageRouter.use('*', NotFoundPage); // 放在最后
bindRouter(pageRouter);
```

- 按注册顺序匹配；`/about` 也匹配 `/about/...`，所以更具体的路径先注册。
- 处理函数就是组件：参数是 `PageProps`（`url`、`query`、`urlParameters`、`renderPageFunctions`），可以是异步的，可以用 signal 和 `onMount`。返回 `null` 就交给下一个处理函数。

## 参数

- `/:id` 必选，`/?id` 可选（它之后的都可选）。路径里的第一个参数必须是 `/:` 的。
- 查询字符串在 `props.query`。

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

## 跳转

站内的 `<a href="/about">` 自动变成页内跳转。代码里用 `initializePage`：

```tsx
import { initializePage } from 'lupine.web';

const Go = () => <button onClick={() => initializePage('/about?tab=1')}>关于</button>;
```

## 子路由

```tsx
const ProfilePage = async () => <h1>Profile</h1>;
const SettingsPage = async () => <h1>Settings</h1>;

const userRouter = new PageRouter();
userRouter.use('/profile', ProfilePage);
userRouter.use('/settings', SettingsPage);

pageRouter.use('/user', userRouter); // /user/profile, /user/settings
```

## 过滤器（登录检查）

```tsx
import { PageProps } from 'lupine.web';

const LoginPage = async () => <h1>请登录</h1>;
// 返回节点：就显示它；返回 null：继续
const checkAuth = async (props: PageProps) => (isLoggedIn() ? null : <LoginPage />);

userRouter.use('/orders', checkAuth, ProfilePage); // 一条路由
userRouter.setFilter(checkAuth); // 整个路由器
```

> 前端的检查只决定显示什么。数据的权限必须由 API 检查。

## 框架（布局）

`setFramePage` 给一个路由器的所有页面套上布局。之后的跳转只替换占位元素里的内容，布局和它的状态保留。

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

## 保留的页面（keep）

带 `keep: true` 的页面只创建一次，之后一直保留：下次再走到它的路由（链接、浏览器的后退按钮）时，按原样重新显示，不重新渲染。显示别的页面时，它被隐藏。每次重新显示时，`window` 会收到事件 `lupine-kept`（`detail.pushed`：来自链接，而不是后退按钮），页面可以据此跟上地址。适合自己跟着地址走的页面，例如应用（[应用作为网站的页面](../native/web-target)）。

```tsx
pageRouter.use('/note/:id', NotePage);
pageRouter.use('*', AppPage, { keep: true }); // 选项放在最后
```

## 错误与子目录

```tsx
pageRouter.setErrorHandler(async (error, path) => <p>{`${path}: ${error.message}`}</p>);
pageRouter.setSubDir('/my-app'); // 部署在 example.com/my-app/
```
