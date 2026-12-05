---
title: Navigation
---

# Navigation

The router of `lupine.native.components`: a set of tabs with a stack of pages above. In narrow windows pages slide in and can be dragged back from the left edge; in wide ones they just change.

```tsx
import { onBack, Text, View } from 'lupine.native.core';
import { col, NavBar, NavItem, OverlayHost, Pages, router, Row, Screen, Section } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const items: NavItem[] = [
  { key: '/', label: 'Home', icon: icons.home, testID: 'tab-home' },
  { key: '/me', label: 'Me', icon: icons.user, testID: 'tab-me' },
];

const Home = () => (
  <Screen title='Home' grouped>
    <Section>
      <Row label='First item' onPress={() => router.push('/item/1', { from: 'home' })} />
    </Section>
  </Screen>
);
const Me = () => <Screen title='Me' padded />;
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
      {/* one menu: a tab bar at the bottom on phones, a column on the left on wide windows */}
      <NavBar items={items} active={router.tab} onPress={router.navigate} width={240} />
    </Pages>
    <OverlayHost />
  </View>
);
```

| | |
| --- | --- |
| `router.push(path, params?)` | opens a page; `params` become the query |
| `router.replace(path)` | instead of the current one |
| `router.back()` | back; `false` if there is nothing |
| `router.navigate(path)` | switch to a tab, close all pages |
| `router.path()` `router.tab()` | current path and tab (signals) |
| `useFocused()` | is this page on top? Call it while the page is created |

A route `'*'` takes any path (put it last; `params.path` is the path): pages of a depth that varies, such as `/en/guide/start` of `lupine.press/native`.

Tabs are created on their first visit and kept. Stacked pages are removed when one goes back, and their `onCleanup` runs. `OverlayHost` shows sheets and messages: put it last.

`NavBar` is the menu of the tabs for every width, each item made once: a tab bar at the bottom on phones (pushed pages cover it), a column with the names and `header` on the left on wide windows (`mobileAbove`, as `isWide()`). The width decides by css (`media()`), so a page that a server renders is right at once. `Pages side={240}` gives it its place: children of `Pages` go below the pages on phones and into a column of that width beside them on wide windows. `BottomTabBar` and `Sidebar` are the two halves, for other layouts.

## The back button

The back button of Android asks the functions of `onBack`, the newest one first; `false` passes it on, and if nobody wants it, the app exits:

```tsx
import { onBack, View } from 'lupine.native.core';
import { Toast } from 'lupine.native.components';

const Root = () => {
  let last = 0;
  onBack(() => {
    if (Date.now() - last < 2000) return false;
    last = Date.now();
    Toast.info('Press back again to exit');
  });
  return <View />;
};
```

## Links

```tsx
import { onURL, openURL } from 'lupine.native.core';
import { router } from 'lupine.native.components';

// myapp://item/3
onURL((url) => router.push(url.replace(/^\w+:\//, '')));
openURL('https://example.com');
```

## Addresses on the web

The entry for the web can let the address bar follow the router:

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

More for navigation (tabs, menus, drawers, breadcrumbs): [Navigation components](../native-components/navigation).
