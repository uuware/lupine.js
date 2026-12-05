---
title: Styles
---

# Styles

Styles are where web pages and apps differ most:

| | Web (`lupine.web`) | Apps (`lupine.native.core`) |
| --- | --- | --- |
| how | CSS-in-JS: the `css` prop, an object with nested selectors | `style`: an object of properties, no selectors |
| values | CSS text: `'12px'`, `'1rem'`, `'var(--primary-color)'` | numbers (density independent pixels), `'50%'`, colors |
| layout | everything CSS has | flexbox only, `column` by default |
| changing values | `class={() => ...}`, `style={() => ...}` | any value may be a function |
| wide and narrow | `@media` in the `css` object | `media({ base, mobileAbove, ... })` |
| colors of the theme | CSS variables: `var(--primary-color)` | `col('text')` of `lupine.native.components` |

The components of `lupine.native.components` use style objects in web pages too.

## The web: the css prop

```tsx
import { CssProps } from 'lupine.web';

const Card = () => {
  const css: CssProps = {
    padding: '20px',
    backgroundColor: 'var(--secondary-bg-color)', // camel case or with hyphens
    borderRadius: '8px',
    h1: { color: 'var(--primary-accent-color)' }, // descendants
    '.note': { fontSize: '12px' },
    '&:hover': { opacity: 0.9 }, // the element itself
    '&.active': { border: '1px solid currentColor' },
    '.a, .b': { margin: 0 },
  };
  return (
    <div css={css}>
      <h1>Hello</h1>
      <p class='note'>...</p>
    </div>
  );
};
```

The element gets a unique class name and a style sheet for it; when the server renders the page, the styles are part of the HTML. `css` is processed once: for styles that change, use `class={() => ...}` or `style={() => ({ ... })}`.

### Class names of your own: &

`&` stands for the unique class name of the element. Write `.&-title` in the styles and `class='&-title'` in JSX: both become something like `l12-title`, which can't clash with other components. It works for all descendants, also in child components without a `css` of their own.

```tsx
import { createSignal, CssProps } from 'lupine.web';

const Accordion = (props: { title: string; text: string }) => {
  const [open, setOpen] = createSignal(false);
  const css: CssProps = {
    border: 'var(--primary-border)',
    '.&-title': { padding: '8px', fontWeight: 'bold', cursor: 'pointer' },
    '.&-title.open': { color: 'var(--primary-accent-color)' },
    '.&-body': { padding: '8px' },
  };
  return (
    <section css={css}>
      <div class={() => (open() ? '&-title open' : '&-title')} onClick={() => setOpen(!open())}>
        {props.title}
      </div>
      {() => open() && <div class='&-body'>{props.text}</div>}
    </section>
  );
};
```

`document.querySelector('.&-title')` finds nothing: the real name is made at run time. Use a `ref` when you need the element.

### One style sheet for many instances

A component with `css` that is shown 100 times has 100 style sheets. For those that repeat, use `bindGlobalStyle` inside the component: the styles of one name go into `<head>` once.

```tsx
import { bindGlobalStyle, CssProps, getGlobalStylesId } from 'lupine.web';

const css: CssProps = {
  display: 'flex',
  gap: '8px',
  '.&-name': { fontWeight: 'bold' },
};
const Tag = (props: { name: string; style?: CssProps }) => {
  const id = getGlobalStylesId(css);
  bindGlobalStyle(id, css);
  return (
    <div css={[id, props.style]}>
      <span class='&-name'>{props.name}</span>
    </div>
  );
};
```

`getGlobalStylesId` gives the object a name; `css={id}` gives the element that class, and `&` stands for it. An array adds styles of this one element, which win: `<Tag name='a' style={{ '.&-name': { color: 'red' } }} />`.

`bindGlobalStyle(name, css, forceUpdate?, noTopClassName?)`: with a fixed name (`bindGlobalStyle('my-tag', css)`) the rules are under `.my-tag`; `true` as the fourth argument leaves that class out, for selectors such as `body` or `[data-theme="dark" i]`.

### Styles of the whole app

`bindAppGlobalStyle` may be called at the top of a module or in `index.tsx`. It belongs to the app, not to one page or one request:

```tsx
import { bindAppGlobalStyle } from 'lupine.web';

bindAppGlobalStyle('app-css', { body: { margin: 0 }, '.warning': { color: 'var(--warning-color)' } }, false, true);
```

> When pages are rendered on the server, use `bindAppGlobalStyle` at the top of a module, never `bindGlobalStyle`: that one belongs to the request of a page.

### Media queries and keyframes

```tsx
import { CssProps, MediaQueryRange } from 'lupine.web';

const css: CssProps = {
  width: '50%',
  [MediaQueryRange.MobileBelow]: { width: '100%' }, // @media only screen and (max-width: 767px)
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
  '@keyframes my-slide-in': {
    '0%': { transform: 'translateX(-100%)' },
    '100%': { transform: 'translateX(0)' },
  },
  animation: 'my-slide-in 0.5s ease-out',
};
```

`MediaQueryRange` has `ExtraSmallBelow/Above` (480px), `MobileBelow/Above` (767px), `TabletBelow/Above` (991px) and `DesktopBelow/Above` (1399px); `MediaQueryMaxWidth` holds the widths. Names of keyframes are global: give them a prefix.

### CSS files

`.css` files can be imported; the build makes one file of them:

```tsx
import './styles/global.css';
```

## Apps: style objects

```tsx
import { createSignal, Text, View } from 'lupine.native.core';
import { col } from 'lupine.native.components';

const Badge = (props: { count: () => number }) => {
  const [pressed, setPressed] = createSignal(false);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 12,
        backgroundColor: () => (props.count() > 0 ? col('primary')() : col('bgSecondary')()),
        opacity: () => (pressed() ? 0.6 : 1),
      }}
      onPress={() => setPressed(!pressed())}
    >
      <Text style={{ fontSize: 13, color: col('text') }}>{props.count}</Text>
    </View>
  );
};
```

- Only the properties that every platform supports exist; anything else is a type error. They are those of flexbox layout (`flex`, `flexDirection`, `justifyContent`, `alignItems`, `gap`, `padding...`, `margin...`, `position`, `width` ...), of views (`backgroundColor`, `backgroundImage` with a linear gradient, `boxShadow`, `borderRadius`, `border...`, `opacity`, `translateX`, `translateY`, `scale`, `rotate`, `zIndex`, `overflow`) and of text (`color`, `fontSize`, `fontWeight`, `fontStyle`, `fontFamily`, `lineHeight`, `letterSpacing`, `textAlign`, `textDecorationLine`).
- Numbers are density independent pixels; sizes may also be `'50%'` or `'auto'`.
- Each value may be a function of signals: only that property is updated. The whole `style` may be a function too.
- `style` may be an array; `false`, `null` and `undefined` in it are left out: `style={[base, big && large]}`.
- `transition={200}` on a view animates changes of `opacity`, `translateX`, `translateY` and `scale`.

### Wide and narrow

`media()` picks a value by the width of the window, with the same breakpoints as the web pages:

```tsx
import { media, View } from 'lupine.native.core';

<View style={{ flexDirection: media({ base: 'column', mobileAbove: 'row' }), gap: 12 }}>...</View>;
```

`base` is for phones; `mobileAbove` (wider than 767px), `tabletAbove` (991px) and `desktopAbove` (1399px) for wider windows. When the server renders the web version of an app, `media()` becomes `@media` rules, so the page is right before any script runs.

More in [Native: style](../native/style).

## See also

- [Themes](themes): colors that follow light and dark
- [lupine.web: responsive pages](../lupine.web/responsive)
