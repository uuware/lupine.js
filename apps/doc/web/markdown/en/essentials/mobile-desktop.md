---
title: Mobile and desktop
---

# Mobile and desktop

There are two ways:

- A **responsive web site** that suits phones and computers: that is this page.
- A **native app** (iOS, Android, macOS, Windows, and a web build of the same code): see [Native](../native/overview). It isn't a web view in a shell.

## Breakpoints

| | Max. width |
| --- | --- |
| `ExtraSmall` | 480px |
| `Mobile` | 767px |
| `Tablet` | 991px |
| `Desktop` | 1399px |

Each has a `...Below` and an `...Above`; change them with `MediaQueryMaxWidth.MobileMax = '800px'`.

```tsx
import { CssProps } from 'lupine.web';
import { MediaQueryMaxWidth, MediaQueryRange } from 'lupine.web';

const css: CssProps = {
  maxWidth: MediaQueryMaxWidth.DesktopMax,
  display: 'flex',
  [MediaQueryRange.TabletBelow]: { flexDirection: 'column' },
  [MediaQueryRange.ExtraSmallBelow]: { padding: '8px' },
};
```

## The layout of an app

For pages that look like an app on a phone (a header, a bar of tabs at the bottom, a side menu, pages that slide in, the back button) use the components of [lupine.native.components](../native-components/overview): `Screen`, `Header`, `BottomTabBar`, `SideMenu`, `Pages` and `onBack` ([Layout](../native-components/layout), [Navigation](../native-components/navigation)). A page of lupine.web shows them as they are ([on the web](../native/web-target)), and the same code is a native app on five platforms.

## Conditional compilation

Parts of the code are kept or removed by the build (`--mobile=1`, `--dev=1` of `lupine-build`):

```ts nocheck
// #if DEV==='1'
console.log('a development build');
// #endif
```
