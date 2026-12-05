---
title: Themes
---

# Themes

Web pages and apps share one set of theme colors from `lupine.core`: `lightColors`, `darkColors`, and `deriveTheme`, which mixes a whole theme from a background. `lupine.web` turns them into CSS variables; `lupine.native.components` uses them as signals.

| | Web (`lupine.web`) | Apps (`lupine.native.components`) |
| --- | --- | --- |
| set up | `bindTheme('light', { light, dark, ... })` | `themes` has `light`, `dark`, `ocean`, `sand`; `addThemes({...})` |
| use a color | `color: 'var(--primary-color)'` in `css` | `color: col('text')` in `style` |
| switch | `updateTheme('dark')` | `setThemePref('dark')`, or `'system'` |
| current | `getCurrentTheme().themeName` | `theme()`, `themePref()` |
| kept in | the cookie `theme` | `storage` (on the web: the same cookie) |

## The colors

`ThemeColors` has one name for each role; both sides use the same names:

| Names | For |
| --- | --- |
| `bg`, `bgSecondary`, `bgElevated` | the page, grouped areas, cards and sheets above it |
| `text`, `textSecondary`, `textTertiary`, `textDisabled` | text |
| `primary`, `onPrimary`, `primaryBg` | your color, text on it, a light background of it |
| `border`, `separator` | lines |
| `header`, `headerText`, `tabBar`, `tabActive`, `tabInactive`, `sidebar`, `sidebarText` | frames of the app |
| `inputBg`, `inputText`, `inputBorder`, `inputBorderFocus`, `buttonBg`, `buttonText`, `buttonBorder` | controls |
| `hover`, `selected`, `rowAlt`, `link`, `mask`, `shadow` | states, rows, links, overlays |
| `success`, `info`, `warning`, `error` (and `...Bg`) | messages |

A theme of your own from a background, optionally its text and the main color; light or dark follows from the background:

```ts
import { deriveTheme } from 'lupine.web'; // or 'lupine.native.components'

const sepia = deriveTheme('sepia', { bg: '#f4ecd8', text: '#5b4636' });
const night = deriveTheme('night', { bg: '#101418', primary: '#36c2f0' });
```

Color helpers are in `lupine.core` too: `blendColor(a, b, t)`, `withAlpha(color, alpha)`, `contrastText(bg)`, `isDark(color)`.

## The web

```tsx
import { bindTheme, darkThemes, deriveWebTheme, lightThemes } from 'lupine.web';

// the default theme, and all themes
bindTheme('light', {
  light: { ...lightThemes, '--primary-accent-color': '#0a8f2a' },
  dark: darkThemes,
  sepia: deriveWebTheme('sepia', { bg: '#f4ecd8', text: '#5b4636' }),
});
```

`lightThemes` and `darkThemes` are the colors of `lupine.core` as CSS variables. `webThemeVars(theme)` does the same for any theme, e.g. one that an app of the same site has: `webThemeVars(deriveTheme('night', { bg: '#101418' }))`.

A theme is a set of CSS variables under `[data-theme="<name>"]`. Styles that use only variables need no change when the theme switches:

```tsx
const css: CssProps = {
  color: 'var(--primary-color)',
  backgroundColor: 'var(--primary-bg-color)',
  border: 'var(--primary-border)',
};
```

| Variable | For |
| --- | --- |
| `--primary-bg-color`, `--secondary-bg-color` | the page, cards and panels above it |
| `--primary-color`, `--secondary-color` | text |
| `--primary-accent-color` | your color: main buttons, selection |
| `--primary-border`, `--primary-border-color`, `--secondary-border-color` | borders |
| `--success-color`, `--info-color`, `--warning-color`, `--error-color` (and `-bg-color`) | messages |
| `--input-...`, `--button-...`, `--header-...`, `--sidebar-...` | controls and frames |

Switch with `updateTheme`:

```tsx
import { getCurrentTheme, updateTheme } from 'lupine.web';

const ThemeButton = () => (
  <button onClick={() => updateTheme(getCurrentTheme().themeName === 'dark' ? 'light' : 'dark')}>Theme</button>
);
```

`updateTheme(name)` sets `data-theme` and saves the name in the cookie `theme`, which the server reads: a dark page is dark from its first byte. `updateTheme(name, false)` only shows it. Code that draws (a canvas) listens to the event `updateThemeEventName` on `window`, in `onMount`.

## Apps

```tsx
import { Text, View } from 'lupine.native.core';
import { col, setThemePref, themePref, themes } from 'lupine.native.components';

const ThemePicker = () => (
  <View style={{ flex: 1, padding: 16, gap: 8, backgroundColor: col('bg') }}>
    {['system', ...Object.keys(themes)].map((name) => (
      <Text style={{ color: () => (themePref() === name ? col('primary')() : col('text')()) }} onPress={() => setThemePref(name)}>
        {name}
      </Text>
    ))}
  </View>
);
```

- `col('text')` returns a function, so the style follows the theme. Use it for every color: no fixed colors in components.
- `theme()` is the current theme (`{ name, mode, c }`); `theme().c.primary` reads a color once.
- `setThemePref(name)` chooses and stores a theme; `'system'` follows light or dark of the system. `themePref()` is the choice.
- `addThemes({ sepia: deriveTheme('sepia', { bg: '#f4ecd8' }) })` adds themes, or gives `light` and `dark` other colors. Call it before anything is shown.
- `syncAppearance` lets the system's controls and status bar follow light or dark. The templates call it in the root component:

```tsx
import { createEffect, untrack, View } from 'lupine.native.core';
import { col, syncAppearance } from 'lupine.native.components';

export const App = () => {
  untrack(syncAppearance); // before the first control is created
  createEffect(syncAppearance);
  return <View style={{ flex: 1, backgroundColor: col('bg') }}>...</View>;
};
```

## Web pages with native components, and the web version of an app

Both keep the theme under the same name, `theme` (`AppKeys.theme`): a cookie on the web, `storage` in apps. When a `lupine.web` page shows components of `lupine.native.components`, they follow each other: `updateTheme` of the page switches the components when they have a theme of that name, and `setThemePref` of the components switches the page when it has one. The server renders both with the theme of the cookie.

## See also

- [Styles](styles)
- [Native components: overview](../native-components/overview)
