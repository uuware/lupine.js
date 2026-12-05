# Styling & Themes

## 1. Style Binding & Ampersand (`&`) Namespace Pattern

Lupine.js uses CSS-in-JS and achieves component style isolation by dynamically generating unique class name prefixes (e.g. `l1234`) and replacing the `&` symbol.

```tsx
import { createSignal, CssProps } from 'lupine.web';

export const MyComponent = () => {
  const [active, setActive] = createSignal(false);
  const css: CssProps = {
    // Top-level rules apply directly to the bound root container itself
    width: '100%',
    padding: '1rem',

    // Rules targeting descendant elements
    '.&-title': { fontWeight: 'bold' },
    '.&-btn': {
      '&:hover': { background: 'var(--secondary-bg-color)' },
      '&.active': { color: 'var(--primary-accent-color)' },
    },
  };

  return (
    <aside css={css}>
      <div class='&-title'>Hello</div>
      <button class={() => (active() ? '&-btn active' : '&-btn')} onClick={() => setActive(!active())}>
        Click Me
      </button>
    </aside>
  );
};
```

### Key Rules
1. **Top-Level Properties Apply to Root Element**: Do not wrap root styles in an unnecessary outer `.&-container` in `CssProps`.
2. **JSX Class Names**: Use `class="&-item"` or `class="row-box &-item"` (never write `className`).
3. **No DOM Queries**: `querySelector('.&-item')` finds nothing. What changes is a signal; an element you need has a `ref={(el) => ...}`.

---

## 2. Dark Mode & Color Variable Conventions (Dark Mode Semantics)

**Never hardcode color values (such as `#000`, `#fff`, `#f0f0f0`)**. Always use standardized CSS variables:

1. **Background Colors**:
   - `var(--primary-bg-color)`: Deepest background (white in light mode, **pure black** in dark mode).
   - `var(--secondary-bg-color)`: Elevated cards/panels/modal backgrounds (light gray in light mode, **dark gray** in dark mode to prevent blending into pure black backgrounds).
2. **Text Colors**:
   - `var(--primary-color)`: Primary text color (dark gray/black in light mode, **white** in dark mode).
   - ⚠️ **Dark Mode Trap**: Never use `--primary-color` as the background color for a blue primary button; otherwise, the button background turns white in dark mode.
3. **Brand & Action Highlights**:
   - `var(--primary-accent-color)`: Primary brand color (e.g. Lupine blue), used for primary button backgrounds, active tabs, etc.
   - Pair primary button text with `var(--primary-bg-color)` to ensure high contrast.
4. **Borders & Spacing**:
   - Borders: `var(--primary-border)`, `var(--secondary-border-color)`
   - Spacing: `var(--space-m)` (8px), `var(--space-l)` (16px)

---

## 3. CSS Scope Reuse

### Sharing Styles Across Component Instances (Module Level)
When rendering many identical components (such as list items), avoid injecting duplicate `<style>` tags by using `bindGlobalStyle`:

```tsx
import { bindGlobalStyle, CssProps, getGlobalStylesId } from 'lupine.web';

const cssShared: CssProps = {
  display: 'flex',
  '.&-content': { color: 'red' },
};

export const ListItem = () => {
  const globalCssId = getGlobalStylesId(cssShared);
  bindGlobalStyle(globalCssId, cssShared);

  return (
    <div css={globalCssId}>
      <div class='&-content'>Shared CSS</div>
    </div>
  );
};
```

The element gets the id as a class, and `&` in class names here and below stands for it. `css={[globalCssId, props.style]}` adds styles of this element, which win.

### Application-Level Global Styles
At the top of a module, or once in `index.tsx`, use `bindAppGlobalStyle`. It is shared by all pages and, on the server, by all requests; `bindGlobalStyle` belongs inside a component (it is per request in SSR). The 4th parameter `noTopClassName = true` writes the rules without a class in front (for `body`, `html`, `[data-theme]`):
```tsx
import { bindAppGlobalStyle, CssProps } from 'lupine.web';

const appSharedCss: CssProps = {
  body: { margin: 0, fontFamily: 'var(--font-family-base)' },
  '.app-card': { padding: 'var(--space-l)', borderRadius: '8px' },
};
bindAppGlobalStyle('app-shared-css', appSharedCss, false, true);
```

---

## 4. Themes

```tsx
import { bindTheme, getCurrentTheme, updateTheme } from 'lupine.web';
import { darkThemes, lightThemes } from 'lupine.web';

bindTheme('light', {
  light: { ...lightThemes, '--primary-accent-color': '#0a8f2a' },
  dark: { ...darkThemes, '--primary-accent-color': '#0ac92a' },
}); // index.tsx

const Toggle = () => (
  <button onClick={() => updateTheme(getCurrentTheme().themeName === 'dark' ? 'light' : 'dark')}>Theme</button>
);
```

The variables of `lightThemes`/`darkThemes` come from the colors of lupine.core (the same as native apps). Another theme from a background and its text: `deriveWebTheme('sepia', { bg: '#f4ecd8', text: '#5b4636' })`, or `webThemeVars(deriveTheme(...))` for a theme that a native app has, too. Color helpers (`blendColor`, `withAlpha`, `contrastText`, `isDark`) are in lupine.core.

A theme is a set of CSS variables; components that use variables only need no change when it switches. The name is kept in a cookie, so the server renders the right theme from the first byte. Code that draws (canvas) listens to `updateThemeEventName` on `window`, in `onMount`.
