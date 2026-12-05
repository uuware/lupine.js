---
title: 'CSS-in-JS in lupine.web'
description: 'The styling engine of lupine.web: nesting, media queries, keyframes, global styles, without a library.'
---

# CSS-in-JS in lupine.web, without a library

A web page usually gets its styles from separate CSS files, or from a CSS-in-JS library such as styled-components or Emotion that adds to the bundle. lupine.web has a small CSS-in-JS engine of its own: a plain object in the `css` prop of an element, with nesting, media queries and keyframes, rendered on the server together with the page.

![CSS-in-JS of lupine.web](/lupine.js/assets/css-in-js.png)

## 1. An object in the css prop

```tsx
import { CssProps } from 'lupine.web';

export const LaunchButton = () => {
  const css: CssProps = {
    backgroundColor: '#0070f3',
    color: 'white',
    padding: '10px 20px',
    borderRadius: '5px',
    border: 'none',
    cursor: 'pointer',
    '&:hover': { backgroundColor: '#0051a2' },
    '&::before': { content: '"> "' },
  };
  return <button css={css}>Launch</button>;
};
```

The element gets a class of its own, and the rules are written for that class. Keys in camelCase become CSS names (`backgroundColor` is `background-color`). Two components never share a class by accident.

## 2. Nesting

`&` is the element itself. A key without `&` is a selector inside the element.

```tsx
const cardCss: CssProps = {
  padding: '20px',
  boxShadow: '0 4px 14px rgba(0,0,0,0.1)',
  h3: { marginTop: 0 },                       // h3 inside this card
  '.description': { color: '#666' },          // .description inside it
  '&.active': { borderColor: '#0070f3' },     // the card when it has the class active
  '.item': { '&:hover': { color: 'red' } },   // .item:hover inside it
};

<div css={cardCss} class='active'>
  <h3>Title</h3>
  <p class='description'>The description</p>
</div>;
```

`&` in a class name of an element inside stands for the class of the nearest `css` prop. Names like `&-title` can't collide with those of other components:

```tsx
const css: CssProps = {
  '.&-title': { fontWeight: 'bold' },
  '.&-text': { color: 'var(--secondary-color)' },
};

<div css={css}>
  <div class='&-title'>Title</div>
  <div class='&-text'>Text</div>
</div>;
```

## 3. Media queries next to the properties

```tsx
import { CssProps, MediaQueryRange } from 'lupine.web';

const boxCss: CssProps = {
  width: '100%',
  '@media (min-width: 768px)': {
    width: '50%',
    '&:hover': { backgroundColor: 'lightgreen' },
  },
  [MediaQueryRange.MobileBelow]: { padding: '8px' },
};
```

`MediaQueryRange` has the queries of the usual widths: `ExtraSmallBelow`, `MobileBelow`, `MobileAbove`, `TabletBelow`, `TabletAbove`, `DesktopBelow`, `DesktopAbove` and more.

## 4. Keyframes

```tsx
const spinnerCss: CssProps = {
  width: '40px',
  height: '40px',
  border: '4px solid #f3f3f3',
  borderTop: '4px solid #3498db',
  borderRadius: '50%',
  '@keyframes my-spin': {
    '0%': { transform: 'rotate(0deg)' },
    '100%': { transform: 'rotate(360deg)' },
  },
  animation: 'my-spin 1s linear infinite',
};
```

Names of keyframes are global in CSS: give them a prefix.

## 5. Styles that change

The `css` object is applied once. What changes is up to signals: switch a class, or set a CSS variable in the `style`. The hover color follows too, because it reads the variable:

```tsx
import { createSignal, CssProps } from 'lupine.web';

export const ColorBox = () => {
  const [color, setColor] = createSignal('blue');
  const css: CssProps = {
    color: 'var(--my-color)',
    '&:hover': { borderColor: 'var(--my-color)' },
    '&.large': { fontSize: '24px' },
  };
  return (
    <div
      css={css}
      class={() => (color() === 'red' ? 'large' : '')}
      style={() => `--my-color: ${color()}`}
      onClick={() => setColor(color() === 'red' ? 'blue' : 'red')}
    >
      Click to change the color
    </div>
  );
};
```

For colors that follow light and dark mode, use the variables of the theme (`var(--primary-color)`, `var(--primary-bg-color)` ...), see [Themes](../essentials/themes).

## 6. Global styles

Rules that hold for the whole page, such as utility classes:

```tsx
import { bindAppGlobalStyle } from 'lupine.web';

bindAppGlobalStyle(
  'global-utils',
  {
    '.text-center': { textAlign: 'center' },
    '.flex-center': { display: 'flex', justifyContent: 'center' },
  },
  false, // forceUpdate
  true,  // noTopClassName: the selectors as they are, not inside .global-utils
);
```

| Function | Where to call it | |
| --- | --- | --- |
| `bindAppGlobalStyle(id, css, forceUpdate?, noTopClassName?)` | at the top of a module | for all pages and all visitors |
| `bindGlobalStyle(id, css, forceUpdate?, noTopClassName?)` | in a component | for the page being rendered; written once per `id` |

The server puts these styles into the `<head>` of the page it renders.

## 7. CSS files

Plain `.css` files work too. Import them in a TSX file:

```tsx
// web/src/index.tsx
import './styles/global.css';
import './styles/app.css';
```

The build collects the imported CSS into one file, `index.css`, next to `index.js`, and the page loads it with a `<link>`. The order of the imports is the order in the file.

## Summary

- No package to add, the engine is part of lupine.web (and lupine.core).
- The server renders the styles of a page into its HTML, so the first paint is already styled.
- Nesting, media queries and keyframes in one object, next to the element they style.
- `CssProps` is a TypeScript type, so the editor completes the keys.

More in [Styles](../essentials/styles).
