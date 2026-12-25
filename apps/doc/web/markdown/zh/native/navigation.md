---
title: 导航
---

# 导航

`lupine.native.components` 的路由：一组标签页，上面叠放页面。窄窗口里页面滑入，可以从左边缘拖回；宽窗口里直接切换。

```tsx
import { onBack, Text, View } from 'lupine.native.core';
import { col, NavBar, NavItem, OverlayHost, Pages, router, Row, Screen, Section } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const items: NavItem[] = [
  { key: '/', label: '首页', icon: icons.home, testID: 'tab-home' },
  { key: '/me', label: '我的', icon: icons.user, testID: 'tab-me' },
];

const Home = () => (
  <Screen title='首页' grouped>
    <Section>
      <Row label='第一项' onPress={() => router.push('/item/1', { from: 'home' })} />
    </Section>
  </Screen>
);
const Me = () => <Screen title='我的' padded />;
const Item = (p: { id: string; from?: string }) => (
  <Screen title={`#${p.id}`} onBack={router.back} padded>
    <Text>{p.from}</Text>
  </Screen>
);

export const App = () => (
  <View style={{ flex: 1, backgroundColor: col('bg') }}>
    <Pages
      side={240}
      tabs={[{ path: '/', page: Home }, { path: '/me', page: Me }]}
      routes={[{ path: '/item/:id', page: (p) => <Item id={p.id} from={p.from} /> }]}
      notFound={() => <Screen title='404' onBack={router.back} />}
    >
      {/* 一个菜单：手机上是底部的 tab 栏，宽窗口是左边的一列 */}
      <NavBar items={items} active={router.tab} onPress={router.navigate} width={240} />
    </Pages>
    <OverlayHost />
  </View>
);
```

| | |
| --- | --- |
| `router.push(path, params?)` | 打开页面，`params` 成为查询参数 |
| `router.replace(path, params?)` | 替换当前页 |
| `router.back()` | 返回；没有可返回时为 `false` |
| `router.canGoBack()` | 标签页上面是否叠着页面 |
| `router.navigate(path)` | 切换标签，清空页面 |
| `router.path()` `router.tab()` | 当前路径、标签（signal） |
| `router.followUrl()` | 网页：地址栏跟随页面，见 [网页与 SSR](web-target) |
| `useFocused()` `useShown()` | 这个页面是否在最上面 / 是否正在显示（包括保留的标签页）；在创建页面时调用 |

路由可以有 `title`（字符串，或参数的函数：浏览器标签、服务器渲染的页面和桌面窗口的标题）和 `swipe: false`（不能从边缘拖动返回）。

路由 `'*'` 接受任何路径（放在最后；`params.path` 是路径）：层数不固定的页面，比如 `lupine.press/native` 的 `/en/guide/start`。

标签页加上 `query: true` 后，带查询的地址是叠在标签页上的一个页面：`/?tag=js` 用 `{ tag: 'js', path: '/' }` 再调用一次这个标签页的 `page`（打开地址、服务器渲染、前进后退都一样），`/` 还是标签页。不加时查询留给页面自己用（`/?debug`），显示的是标签页。

标签页第一次访问时创建，之后保留；叠放的页面返回时移除，它的 `onCleanup` 会运行。`OverlayHost` 显示弹层和提示，放在最后。

`NavBar` 是各种宽度通用的 tab 菜单，每一项只渲染一次：手机上是底部的 tab 栏（打开的页面会盖住它），宽窗口（`mobileAbove`，和 `isWide()` 一样）是左边一列，带名字和 `header`。宽度由 css 决定（`media()`），所以服务器渲染的页面一开始就是对的。`Pages side={240}` 给它位置：`Pages` 的 children 在手机上放在页面下面，宽窗口放在旁边这么宽的一列里。`BottomTabBar` 和 `Sidebar` 是它的两半，用于别的布局。

## 返回键

Android 的返回键依次询问 `onBack` 登记的函数，最新的先问；返回 `false` 交给下一个，没有人处理就退出应用：

```tsx
import { onBack, View } from 'lupine.native.core';
import { Toast } from 'lupine.native.components';

const Root = () => {
  let last = 0;
  onBack(() => {
    if (Date.now() - last < 2000) return false;
    last = Date.now();
    Toast.info('再按一次退出');
  });
  return <View />;
};
```

## 链接

```tsx
import { canOpenURL, onURL, openURL } from 'lupine.native.core';
import { router } from 'lupine.native.components';

// myapp://item/3
onURL((url) => router.push(url.replace(/^\w+:\//, '')));
openURL('https://example.com');
canOpenURL('weixin://').then((yes) => console.log(yes)); // 有没有能打开它的应用
```

在 iOS 上，`canOpenURL` 只对列在 `LSApplicationQueriesSchemes`（`lupineNative.ios.plist`）里的 scheme 给出答案。应用的 scheme 是 `lupineNative.scheme`（默认由 id 生成）。`lupine.native.components` 的 `openLink(href)` 用外部程序打开网址，用路由打开路径。

不管地址来自哪里，`openURL`（因而 `openLink`、`Markdown` 里的链接、lupine.cms 页面的链接）都不会打开 `javascript:`、`vbscript:`、`data:`、`file:` 或本机路径（`C:\…`、`\\server\…`）；`//host` 当作 `https://host`。在 Windows 和 macOS 上只打开 `http(s)`、`mailto`、`tel`、`sms` 和你允许的 scheme（`allowLinkSchemes('myapp')`），因为系统会启动任何声称能打开某个 scheme 的程序。手机上其他应用的 scheme 也能打开，但来自内容的链接除外：`Markdown` 和 lupine.cms 页面的链接，以及你自己用 `openURL(url, { content: true })` 打开的，在手机上也只允许上面这几种。`linkOf(url)` 返回会被打开的地址（`''` 表示不打开）。网页上 `Text` 的 `href` 也经过它。

## 网页地址

在网页上，`router.followUrl()` 让地址栏显示页面的路径（`/item/1`），让浏览器的前进后退在应用里移动，并能直接打开某个地址对应的页面。模板在 `src/index.web.tsx` 里调用它；应用作为网站页面以及静态页面（GitHub Pages）的用法见 [网页与 SSR](web-target)。

更多导航组件（标签、菜单、抽屉、面包屑）见 [导航组件](../native-components/navigation)。
