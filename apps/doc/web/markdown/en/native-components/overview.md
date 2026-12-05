---
title: Themes and languages
---

# lupine.native.components

Components for native apps. They look the same on five platforms and work on the [web](../native/web-target), too. Colors follow the theme, texts the language, and there is a dark mode.

| Entry | Has |
| --- | --- |
| `lupine.native.components` | themes, languages, router, layout, forms, pickers, lists, navigation, overlays, motion |
| `.../charts` | [charts](charts) |
| `.../table` | [data table](data) |
| `.../markdown` | [Markdown, HTML](media) |
| `.../qrcode` | [QR codes, bar codes](media) |
| `.../game` | [games](game) |

`apps/native-demo` (Components) shows all of them. Most properties take functions: `value={name}`, `title={() => ...}`.

### Examples

The examples of all components, with their code, are in `lupine.native.components/examples`: `<ExampleBrowser />` is a page with groups, a search, the code of each example, and on a wide screen the width of a phone or a tablet, a theme and a language. apps/native-demo shows it on five platforms, this site at [/demo](/demo), and the admin of lupine.api under Test > Components. The examples have tests: `runExampleTests()` of `lupine.native.components/examples/run` runs them (through the test hook of the native apps, through DOM events on the web).

## The frame of an app

```tsx
import { createEffect, untrack, View } from 'lupine.native.core';
import { col, OverlayHost, Screen, setLanguages, syncAppearance } from 'lupine.native.components';

setLanguages(['en', 'zh-Hans']);

export const App = () => {
  untrack(syncAppearance); // the system's controls follow the theme
  createEffect(syncAppearance);
  return (
    <View style={{ flex: 1, backgroundColor: col('bg') }}>
      <Screen title='Hello' padded />
      <OverlayHost />
    </View>
  );
};
```

`OverlayHost` shows sheets and messages: put it last. For pages and tabs see [Navigation](../native/navigation).

## Themes

```tsx
import { Text, View } from 'lupine.native.core';
import { addThemes, col, deriveTheme, setThemePref, theme, themePref, themes } from 'lupine.native.components';

// at the start: a theme from a background, its text (optional) and a main color
addThemes({ forest: deriveTheme('forest', { bg: '#10231a', primary: '#3ccf65' }) });
addThemes({ sepia: deriveTheme('sepia', { bg: '#f4ecd8', text: '#5b4636' }) });
// or other colors for the default theme
addThemes({ light: { ...themes.light, c: { ...themes.light.c, primary: '#0a8f2a' } } });

const Panel = () => (
  <View style={{ backgroundColor: col('bgElevated'), borderColor: () => (theme().mode === 'dark' ? '#333333' : '#dddddd') }}>
    <Text style={{ color: col('text') }} onPress={() => setThemePref('dark')}>
      {() => `${themePref()} ${theme().name}`}
    </Text>
  </View>
);
```

- `col('primary')` is a function for styles; in code take `theme().c.primary`.
- `setThemePref('system' | 'light' | 'dark' | ...)` is remembered; `system` follows the system.
- There are `light dark ocean sand`.
- Colors: `primary onPrimary bg bgSecondary bgElevated text textSecondary textTertiary border separator link success warning error ...`
- To calculate with colors: `blendColor`, `withAlpha`, `contrastText`, `isDark`.
- The colors, `deriveTheme` and these functions are in lupine.core: a site of lupine.web has the same colors as CSS variables (`webThemeVars` of lupine.web, see [Themes](../essentials/theme)).
- `pickTheme()` and `pickLanguage()` ask in a sheet and set the choice; `ThemeRow` and `LanguageRow` are rows of a page of settings that do the same.

## Languages

```tsx
import { Text } from 'lupine.native.core';
import { addTexts, lang, languages, setLang, setLanguages, t, tr } from 'lupine.native.components';

addTexts('zh-Hans', { home: { title: '首页', items: '{n} 项' } }); // or flat: { 'home.title': '首页' }
setLanguages(['en', 'zh-Hans']); // the first one is the fallback; names from languageNames

const Title = () => (
  <>
    <Text>{tr('home.title', 'Home')}</Text>
    <Text>{() => t('home.items', '{n} items', { n: 3 })}</Text>
    <Text onPress={() => setLang('zh-Hans')}>{() => languages.find((l) => l.code === lang())!.name}</Text>
  </>
);
```

English is in the code, the second argument, so there is always a text; the other languages are added. `tr(key, english)` is a function: in JSX it follows the language. `t(key, english)` is the text now. It starts with the language of the system; `setLang` is remembered. While the server renders a page: the language of the request (the cookie `lang`, else `Accept-Language`).

- A text that a language doesn't have: that of its base language (`pt` for `pt-BR`), then of the first of `setLanguages`, then English (of `addTexts('en', ...)`, which can change that of the code, else that of the code).
- `zh-CN` and `zh-Hans` are one language, as are `zh-TW`, `zh-HK` and `zh-Hant`: texts and choices under either fit.
- `setLanguages` takes codes (`'ja'`), or `{ code, name }`; `languageNames` has the names of about 30 languages in their own language, `languageName(code)` one of them.
- The controls have their texts (group `ln`) in English, in their code. Chinese and Japanese are in lupine.core, in an app that turns them on (a page has only what it uses): `addLnTexts({ 'zh-Hans': lnZhHans, ja: lnJa })`. Another language: `addLnTexts({ fr: { ln: { ok: 'OK', cancel: 'Annuler', ... } } })` with the keys of `lnZhHans`; the rest is English.
- It is lupine.core: a page of lupine.web uses the same `addTexts`, `t`, `tr` (`import { t } from 'lupine.web'`); in the browser the choice is the cookie `lang`.
