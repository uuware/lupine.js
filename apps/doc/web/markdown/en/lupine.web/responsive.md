---
title: Responsive pages
---

# Responsive pages

Media queries go into the `css` prop. lupine.core has the breakpoints as constants, so pages, components and native apps use the same widths.

```tsx
import { CssProps, MediaQueryMaxWidth, MediaQueryRange } from 'lupine.web';

const css: CssProps = {
  display: 'flex',
  gap: '24px',
  maxWidth: MediaQueryMaxWidth.DesktopMax,
  margin: '0 auto',
  '.side': { width: '240px', flexShrink: 0 },
  [MediaQueryRange.TabletBelow]: {
    flexDirection: 'column',
    '.side': { width: 'auto' },
  },
  [MediaQueryRange.ExtraSmallBelow]: { padding: '8px' },
};

export const Layout = () => (
  <div css={css}>
    <nav class='side'>Menu</nav>
    <main>Content</main>
  </div>
);
```

The CSS is part of the HTML that the server sends, so the layout is right before any script runs.

## Breakpoints

| Name | Max. width | `...Below` | `...Above` |
| --- | --- | --- | --- |
| `ExtraSmall` | 480px | phones held upright, small | wider than that |
| `Mobile` | 767px | phones | tablets and wider |
| `Tablet` | 991px | tablets and phones | small desktops and wider |
| `Desktop` | 1399px | everything up to a desktop | large screens |

- `MediaQueryMaxWidth.MobileMax` ... are the widths (`'767px'`); `MediaQueryRange.MobileBelow` is `@media only screen and (max-width: 767px)`, `MediaQueryRange.MobileAbove` is `@media only screen and (min-width: 767px)`.
- A `...Below` and the `...Above` of the same name both include the width itself. For a range without that pixel: `adjustedMediaQueryRange(MediaQueryDirection.Above, MediaQueryMaxWidth.MobileMax, 1)` is `(min-width: 768px)`.
- Change a width once, at the start of the entry file, before styles are made: `MediaQueryMaxWidth.MobileMax = '800px'`. `media()` and `isWide()` of the native components follow it too.

## Phone and desktop layouts

Prefer CSS: render both parts and hide one by width. Both are in the HTML, so nothing jumps when the browser takes over.

```tsx
import { CssProps, MediaQueryRange } from 'lupine.web';

const css: CssProps = {
  '.menu-bar': { display: 'flex', gap: '16px' },
  '.menu-button': { display: 'none' },
  [MediaQueryRange.MobileBelow]: {
    '.menu-bar': { display: 'none' },
    '.menu-button': { display: 'block' },
  },
};

export const Header = () => (
  <header css={css}>
    <nav class='menu-bar'>
      <a href='/'>Home</a> <a href='/docs'>Docs</a>
    </nav>
    <button class='menu-button'>Menu</button>
  </header>
);
```

When the code must know the width (a different component, not only a different style), read it in the browser only. The server doesn't know the window, so render the default first and switch in `onMount`:

```tsx
import { createSignal, MediaQueryRange, onCleanup, onMount } from 'lupine.web';

const useNarrow = () => {
  const [narrow, setNarrow] = createSignal(false);
  onMount(() => {
    const query = matchMedia(MediaQueryRange.MobileBelow.replace('@media ', ''));
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener('change', update);
    onCleanup(() => query.removeEventListener('change', update));
  });
  return narrow;
};
```

## Pages that look like an app

For a header, a bar of tabs at the bottom on phones and a side column on wide screens, pages that slide in and a side menu, use [lupine.native.components](../native-components/overview) in the page. They change with the width by themselves and the server renders them with CSS rules, so the first HTML already has the right layout:

| | |
| --- | --- |
| `NavBar` | a column of items on wide windows, a bar of tabs at the bottom on phones |
| `Pages` with `side={240}` | the pages of the app; on wide windows its `NavBar` is a column beside them, on phones a bar under them |
| `Columns` | columns side by side when wide, one under the other on phones |
| `isWide()` | wider than `MediaQueryMaxWidth.MobileMax` |
| `media({ base, mobileAbove, tabletAbove, desktopAbove })` | a style value by width (lupine.native.core) |

The responsive-starter template is built this way: one code base, a bar of tabs or a side menu on phones and a column on wide windows, in the browser and in native apps.

<img src="/lupine.js/assets/doc/templates/responsive-starter-web-1.png" width="560" alt="responsive-starter in a wide browser window">
<img src="/lupine.js/assets/doc/templates/responsive-starter-ios-3-notes.png" width="220" alt="responsive-starter on a phone">

See [Layout](../native-components/layout) and [Navigation](../native-components/navigation).

## The viewport

- `index.html` needs `<meta name="viewport" content="width=device-width, initial-scale=1">`, else phones show the page at desktop width.
- With `viewport-fit=cover` the page goes under the notch and the rounded corners; keep content inside with `padding: env(safe-area-inset-top)` (and `-bottom`, `-left`, `-right`).
- For the full height of a phone screen, `100dvh` follows the address bar of the browser; `100vh` doesn't.

See also: [Styles](../essentials/styles), [Themes](../essentials/themes).
