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
| `router.replace(path, params?)` | instead of the current one |
| `router.back()` | back; `false` if there is nothing |
| `router.canGoBack()` | is there a page over the tabs? |
| `router.navigate(path)` | switch to a tab, close all pages |
| `router.path()` `router.tab()` | current path and tab (signals) |
| `router.followUrl()` | web: the address bar follows the pages, see [The web and SSR](web-target) |
| `useFocused()` `useShown()` | is this page on top / is it the one shown (also a kept tab)? Call them while the page is created |

A route may have `title` (a string or a function of the params: the title of the browser tab, of the page the server renders, of the window on desktops) and `swipe: false` (no going back by dragging from the edge).

A route `'*'` takes any path (put it last; `params.path` is the path): pages of a depth that varies, such as `/en/guide/start` of `lupine.press/native`.

A tab with `query: true` takes an address with a query as a page of its own over the tabs: `/?tag=js` opens the tab's `page` again with `{ tag: 'js', path: '/' }` (when the address is opened, when the server renders it, by back and forward), and `/` stays the tab. Without it the query is left to the page (`/?debug`) and the tab is shown.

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
import { canOpenURL, onURL, openURL } from 'lupine.native.core';
import { router } from 'lupine.native.components';

// myapp://item/3
onURL((url) => router.push(url.replace(/^\w+:\//, '')));
openURL('https://example.com');
canOpenURL('weixin://').then((yes) => console.log(yes)); // is there an app for it?
```

On iOS `canOpenURL` answers only for schemes listed in `LSApplicationQueriesSchemes` (`lupineNative.ios.plist`). The scheme of the app is `lupineNative.scheme` (default: made from the id). `openLink(href)` of `lupine.native.components` opens an address outside and a path in the router.

`openURL` (and so `openLink`, the links of `Markdown` and of lupine.cms pages) never opens `javascript:`, `vbscript:`, `data:`, `file:` or a path of the computer (`C:\…`, `\\server\…`), whatever the address comes from; `//host` is `https://host`. On Windows and macOS it opens only `http(s)`, `mailto`, `tel`, `sms` and the schemes you allow (`allowLinkSchemes('myapp')`), as the system would start any program that says it opens a scheme. On phones the schemes of other apps open too, but not from content: links of `Markdown` and of lupine.cms pages, and your own with `openURL(url, { content: true })`, keep to the same short list there. `linkOf(url)` tells what would be opened (`''`: nothing). On the web the `href` of a `Text` goes through it as well.

## Addresses on the web

On the web `router.followUrl()` lets the address bar show the path of the page (`/item/1`), lets the back and forward buttons of the browser move in the app, and opens the page of an address. The templates call it in `src/index.web.tsx`; see [The web and SSR](web-target) for the app as the page of a site and for static pages (GitHub Pages).

More for navigation (tabs, menus, drawers, breadcrumbs): [Navigation components](../native-components/navigation).
