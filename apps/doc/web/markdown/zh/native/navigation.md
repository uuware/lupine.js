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
| `router.replace(path)` | 替换当前页 |
| `router.back()` | 返回；没有可返回时为 `false` |
| `router.navigate(path)` | 切换标签，清空页面 |
| `router.path()` `router.tab()` | 当前路径、标签（signal） |
| `useFocused()` | 这个页面是否在最上面；在创建页面时调用 |

路由 `'*'` 接受任何路径（放在最后；`params.path` 是路径）：层数不固定的页面，比如 `lupine.press/native` 的 `/en/guide/start`。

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
import { onURL, openURL } from 'lupine.native.core';
import { router } from 'lupine.native.components';

// myapp://item/3
onURL((url) => router.push(url.replace(/^\w+:\//, '')));
openURL('https://example.com');
```

## 网页地址

网页入口可以让地址栏跟随路由：

```tsx dom
// src/index.web.tsx
import { createEffect, createRoot } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/web';
import { App } from './app';

const start = location.hash.slice(1);
if (start) router.push(start);
createRoot(() => {
  createEffect(() => {
    const path = router.path();
    if (location.hash.slice(1) !== path) history.pushState(null, '', `#${path}`);
  });
});
addEventListener('popstate', () => {
  const path = location.hash.slice(1) || '/';
  if (path !== router.path() && !router.back()) router.push(path);
});
runApp(App);
```

更多导航组件（标签、菜单、抽屉、面包屑）见 [导航组件](../native-components/navigation)。
