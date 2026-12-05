---
title: CSS-in-JS
---

# CSS-in-JS

The `css` attribute of an element takes an object. The framework makes a unique class name and the styles for it; in SSR they are part of the HTML.

## Basics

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

For styles that change use `class={() => ...}` or `style={() => ({ ... })}`; `css` is processed once.

## Class names of your own: &

`&` stands for the unique class name of the element. Write `.&-title` in the styles and `class='&-title'` in JSX: both become something like `l12-title`, which can't clash with other components. It holds for all descendants, also in child components without a `css` of their own.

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

## One style sheet for many instances

A component with `css` that is shown 100 times has 100 style elements. For those that repeat use `bindGlobalStyle`: styles of one name are put into `<head>` once.

```tsx
import { bindGlobalStyle, CssProps } from 'lupine.web';

const css: CssProps = {
  display: 'flex',
  gap: '8px',
  '.my-tag-name': { fontWeight: 'bold' }, // .my-tag .my-tag-name
  '&.small': { fontSize: '12px' }, // .my-tag.small
};
const Tag = (props: { name: string; small?: boolean }) => {
  bindGlobalStyle('my-tag', css);
  return (
    <div class={props.small ? 'my-tag small' : 'my-tag'}>
      <span class='my-tag-name'>{props.name}</span>
    </div>
  );
};
```

- The first argument is a name, which is also the outermost class; the styles have to be static.
- `true` as the fourth argument leaves that class out, for selectors such as `:root`, `body`, `[data-theme="dark" i]`.
- Styles of the whole app: `bindAppGlobalStyle('app', css, false, true)` in `index.tsx`; it may be called outside of components.

```tsx
import { bindAppGlobalStyle } from 'lupine.web';

bindAppGlobalStyle('app-css', { body: { margin: 0 }, '.warning': { color: 'var(--warning-color)' } }, false, true);
```

`&` works here too: take the name from `getGlobalStylesId` and give it to the element as `css`. An array adds styles of this one element, which win:

```tsx
import { bindGlobalStyle, CssProps, getGlobalStylesId } from 'lupine.web';

const css: CssProps = {
  padding: '8px',
  '.&-title': { fontWeight: 'bold' },
};
const Card = (props: { title: string; style?: CssProps }) => {
  const id = getGlobalStylesId(css);
  bindGlobalStyle(id, css);
  return (
    <div css={[id, props.style]}>
      <div class='&-title'>{props.title}</div>
    </div>
  );
};

const App = () => <Card title='Hello' style={{ '.&-title': { color: 'red' } }} />;
```

## Media queries

```tsx
import { CssProps } from 'lupine.web';
import { MediaQueryRange } from 'lupine.web';

const css: CssProps = {
  width: '50%',
  [MediaQueryRange.MobileBelow]: {
    width: '100%',
    '&:hover': { opacity: 1 },
  },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
};
```

## Keyframes

```tsx
const css: CssProps = {
  '@keyframes my-slide-in': {
    '0%': { transform: 'translateX(-100%)' },
    '100%': { transform: 'translateX(0)' },
  },
  animation: 'my-slide-in 0.5s ease-out',
};
```

Names of keyframes are global: give them a prefix.

## CSS files

`.css` files can be imported too; the build makes one file of them:

```tsx
import './styles/global.css';
import './styles/app.css';
```
