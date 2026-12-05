---
title: Themes
---

# Themes

## Setup

```tsx
import { bindTheme } from 'lupine.web';
import { darkThemes, lightThemes } from 'lupine.web';

// the name of the default theme, and all themes
bindTheme('light', {
  light: { ...lightThemes, '--primary-accent-color': '#0a8f2a' },
  dark: { ...darkThemes, '--primary-accent-color': '#0ac92a' },
});
```

`lightThemes` and `darkThemes` are made from the colors of lupine.core, the same that native apps have (`lupine.native.components`). Another theme is a background and its text, the other colors are mixed from them:

```tsx
import { bindTheme, deriveTheme } from 'lupine.web';
import { darkThemes, deriveWebTheme, lightThemes, webThemeVars } from 'lupine.web';

bindTheme('light', {
  light: lightThemes,
  dark: darkThemes,
  sepia: deriveWebTheme('sepia', { bg: '#f4ecd8', text: '#5b4636' }),
  // the same theme as a native app of the same site
  night: webThemeVars(deriveTheme('night', { bg: '#101418', primary: '#36c2f0' })),
});
```

A theme is a set of CSS variables under `[data-theme="..."]`. If styles use variables only, no component has to be updated when the theme changes:

```tsx
const css: CssProps = {
  color: 'var(--primary-color)',
  backgroundColor: 'var(--primary-bg-color)',
  border: 'var(--primary-border)',
};
```

| Variable | For |
| --- | --- |
| `--primary-bg-color` `--secondary-bg-color` | background of the page, of panels above it |
| `--primary-color` `--secondary-color` | color of **text** |
| `--primary-accent-color` | your color: background of main buttons, selection |
| `--primary-border` `--secondary-border-color` | borders |
| `--success-color` `--warning-color` `--error-color` (and `-bg-color`) | states |

## Switching

```tsx
import { getCurrentTheme, updateTheme } from 'lupine.web';

const Header = () => (
  <header>
    <button onClick={() => updateTheme(getCurrentTheme().themeName === 'dark' ? 'light' : 'dark')}>☾</button>
    <select onChange={(e: any) => updateTheme(e.target.value)}>
      {Object.keys(getCurrentTheme().themes).map((name) => (
        <option selected={name === getCurrentTheme().themeName}>{name}</option>
      ))}
    </select>
  </header>
);
```

`updateTheme(name)` saves the name in the cookie `theme` (`AppKeys.theme` of lupine.core), which the server reads; `updateTheme(name, false)` only shows it. An app of lupine.native in the same site keeps its theme in the same cookie; a name that the site doesn't have shows the default theme of the site and stays in the cookie.

To follow the theme in code (for a canvas, say), listen to the event:

```tsx
import { createSignal, getCurrentTheme, onCleanup, onMount, updateThemeEventName } from 'lupine.web';

const ThemeName = () => {
  const [name, setName] = createSignal(getCurrentTheme().themeName);
  onMount(() => {
    const update = (e: any) => setName(e.detail);
    window.addEventListener(updateThemeEventName, update);
    onCleanup(() => window.removeEventListener(updateThemeEventName, update));
  });
  return <span>{name}</span>;
};
```

## SSR

The name of the theme is in a cookie. The server writes the variables and `data-theme` accordingly, so a dark page is dark from its first byte.
