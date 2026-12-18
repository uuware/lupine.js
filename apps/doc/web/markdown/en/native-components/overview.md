---
title: Overview
---

# lupine.native.components

Components for apps of [lupine.native](../native/overview): pages and a router, forms, pickers, sheets and messages, lists, tables, charts, media, motion, chat and parts for games. They look the same on iOS, Android, macOS, Windows and the web, take their colors from the theme and their texts from the language, and also work inside pages of [lupine.web](#in-pages-of-lupine-web).

```tsx
import { createEffect, untrack, View } from 'lupine.native.core';
import { Button, col, NavBar, NavItem, OverlayHost, Pages, router, Screen, setLanguages, syncAppearance, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

setLanguages(['en', 'zh-Hans']);

const items: NavItem[] = [
  { key: '/', label: tr('nav.home', 'Home'), icon: icons.home, testID: 'tab-home' },
  { key: '/me', label: tr('nav.me', 'Me'), icon: icons.user, testID: 'tab-me' },
];
const Home = () => (
  <Screen title={tr('nav.home', 'Home')} padded>
    <Button title='Save' kind='primary' onPress={() => Toast.success('Saved')} />
    <Button title='Details' onPress={() => router.push('/item/1')} />
  </Screen>
);
const Me = () => <Screen title={tr('nav.me', 'Me')} padded />;
const Item = (p: { id: string }) => <Screen title={`#${p.id}`} onBack={router.back} padded />;

export const App = () => {
  untrack(syncAppearance); // the system's controls and status bar follow the theme
  createEffect(syncAppearance);
  return (
    <View style={{ flex: 1, backgroundColor: col('bg') }}>
      <Pages
        side={240}
        tabs={[{ path: '/', page: Home }, { path: '/me', page: Me }]}
        routes={[{ path: '/item/:id', page: (p) => <Item id={p.id} /> }]}
        notFound={() => <Screen title='404' onBack={router.back} />}
      >
        <NavBar items={items} active={router.tab} onPress={router.navigate} width={240} />
      </Pages>
      <OverlayHost />
    </View>
  );
};
```

`Pages` holds the tabs and the pages pushed over them (see [Navigation](navigation)), `NavBar` is a tab bar on phones and a side column on wide windows, and `OverlayHost`, the last child, shows sheets, dialogs and toasts.

<img src="/lupine.js/assets/doc/templates/fullstack-note-android-8-components.png" width="220" alt="Components of lupine.native.components in the fullstack-note template on Android">

## Entries

| Import | Has |
| --- | --- |
| `lupine.native.components` | themes, languages, router, [layout](layout), [buttons and display](basics), [forms](forms), [pickers](pickers), [navigation](navigation), [overlays](overlays), [data](data), [media](media) (pictures, uploads, code, sound, video, maps), [motion](motion), [chat and AI](chat) |
| `lupine.native.components/charts` | [charts](charts) |
| `lupine.native.components/table` | [`DataTable`](data) |
| `lupine.native.components/markdown` | [`Markdown`, `Html`](media) |
| `lupine.native.components/qrcode` | [`QRCode`, `Barcode`](media) |
| `lupine.native.components/game` | [games](game) |
| `lupine.native.components/examples` | [`ExampleBrowser`](#the-examples), the examples of all components |

Only what you import ends up in the bundle; charts, the table, Markdown, QR codes and games are separate entries for that reason.

## Props

- Most props take a value or a function: `title='Home'` or `title={() => t('home', 'Home')}`, `value={name}` with a signal. A function keeps the control up to date.
- Controls are controlled: `value` plus `onChange` (`onChangeText` for text fields). The signal belongs to you.
- `Str` in the tables of these pages means `string | () => string` (`Color` and `ErrorText` are alike); `val(v)` reads such a prop in components of your own.
- `testID` names a control for the tests of [lupine.native](../native/testing); parts of it get `testID-…` names.
- Colors come from the theme: `col('text')` is a function, so a change of theme repaints everything.

## Themes

```tsx
import { Text, View } from 'lupine.native.core';
import { addThemes, col, deriveTheme, setThemePref, theme, themePref, themes } from 'lupine.native.components';

// at the start, before anything is shown
addThemes({ forest: deriveTheme('forest', { bg: '#10231a', primary: '#3ccf65' }) });
addThemes({ light: { ...themes.light, c: { ...themes.light.c, primary: '#0a8f2a' } } }); // other colors for 'light'

const Panel = () => (
  <View style={{ padding: 16, backgroundColor: col('bgElevated'), borderColor: () => (theme().mode === 'dark' ? '#333333' : '#dddddd') }}>
    <Text style={{ color: col('text') }} onPress={() => setThemePref('forest')}>
      {() => `${themePref()}: ${theme().name}`}
    </Text>
  </View>
);
```

| Name | Meaning |
| --- | --- |
| `themes` | the themes by name: `light`, `dark`, `ocean`, `sand`, and those of `addThemes` |
| `addThemes({ name: Theme })` | more themes, or other colors for an existing name; call it before anything is shown |
| `deriveTheme(name, { bg, text?, primary? })` | a whole theme from a background, its text and a main color; light or dark by the background |
| `themePref()` | `'system'` or the name of a theme |
| `setThemePref(name)` | chooses and saves it; `'system'` follows the light or dark mode of the system |
| `theme()` | the current `Theme`: `{ name, mode: 'light' \| 'dark', c: ThemeColors }` |
| `col(name)` | a color of the current theme as a function, for styles: `color: col('textSecondary')` |
| `syncAppearance()` | sets the system's appearance (status bar, scroll bars, native controls) to `theme().mode`; call it in an effect of the root |
| `lightColors`, `darkColors` | the colors of `light` and `dark` |

The colors (`ThemeColors`): `primary onPrimary primaryBg bg bgSecondary bgElevated text textSecondary textTertiary textDisabled border separator link header headerText tabBar tabActive tabInactive sidebar sidebarText inputBg inputText inputBorder inputBorderFocus buttonBg buttonText buttonBorder hover selected success successBg info infoBg warning warningBg error errorBg mask shadow rowAlt`. In code (not in a style) read them with `theme().c.primary`.

To compute colors: `blendColor(a, b, t)`, `withAlpha(color, alpha)`, `contrastText(bg, light, dark)`, `isDark(color)`, `luminance`, `hexToRgb`, `rgbToHex`.

The colors, `deriveTheme` and these helpers are part of lupine.core, so a site of lupine.web has the same colors as CSS variables ([Themes](../essentials/themes)). When an app runs in a page of lupine.web, `setThemePref` also switches the theme of the page if it has one of that name, and the other way round.

<img src="/lupine.js/assets/doc/templates/fullstack-note-ios-22-home-dark.png" width="220" alt="The fullstack-note template in the dark theme">

## Languages

English is written in the code, the other languages are added:

```tsx
import { Text } from 'lupine.native.core';
import { addLnTexts, addTexts, lang, languages, lnJa, lnZhHans, setLang, setLanguages, t, tr } from 'lupine.native.components';

addTexts('zh-Hans', { home: { title: '首页', items: '{n} 项' } }); // or flat: { 'home.title': '首页' }
addLnTexts({ 'zh-Hans': lnZhHans, ja: lnJa }); // the texts of the controls (OK, Cancel, months ...)
setLanguages(['en', 'zh-Hans']); // the first one is the fallback

const Title = () => (
  <>
    <Text>{tr('home.title', 'Home')}</Text>
    <Text>{() => t('home.items', '{n} items', { n: 3 })}</Text>
    <Text onPress={() => setLang('zh-Hans')}>{() => languages.find((l) => l.code === lang())!.name}</Text>
  </>
);
```

| Name | Meaning |
| --- | --- |
| `t(key, english, params?)` | the text now; `{name}` is replaced by `params.name` |
| `tr(key, english, params?)` | the same as a function, for JSX and props: it follows the language |
| `addTexts(code, texts)` | texts of a language: groups (`{ home: { title } }`) or keys with dots (`'home.title'`) |
| `setLanguages(list)` | the languages to choose from, once at the start: codes (`'ja'`) or `{ code, name }` |
| `languages` | that list, with names |
| `lang()` / `setLang(code)` | the language now / choose one (saved; `{ keep: false }`: for now only) |
| `addLnTexts({ code: LnTexts })` | texts of the controls (group `ln`); `lnZhHans` and `lnJa` are included |
| `languageNames`, `languageName(code)` | names of about 30 languages in their own language |
| `hasText(key, code?)`, `matchLanguage(tag, codes)` | is there a text; the best of `codes` for a tag such as `zh-TW` |

- At the start the app takes the saved choice, else the language of the system. While a server renders a page: the cookie `lang`, else `Accept-Language`.
- A text that the language lacks comes from its base language (`pt` for `pt-BR`), then from the first of `setLanguages`, then from `addTexts('en', ...)`, then from the code.
- `zh-CN` and `zh-Hans` are one language, as are `zh-TW`, `zh-HK` and `zh-Hant`.
- The controls carry their English texts; Chinese and Japanese are in lupine.core and only in the bundle of an app that adds them. Another language: `addLnTexts({ fr: { ln: { ok: 'OK', cancel: 'Annuler' } } })` with the keys of `lnZhHans`; the rest stays English.
- It is the same i18n as in lupine.web ([Languages](../essentials/languages)): a page and an app share texts and the cookie.

<img src="/lupine.js/assets/doc/templates/fullstack-note-android-4-chinese.png" width="220" alt="The fullstack-note template in Chinese">

## Settings rows

```tsx
import { LanguageRow, router, Screen, Section, ThemeRow } from 'lupine.native.components';

const Settings = () => (
  <Screen title='Settings' onBack={router.back} grouped>
    <Section title='Appearance'>
      <ThemeRow />
      <LanguageRow />
    </Section>
  </Screen>
);
```

`ThemeRow` (`label`, `names`: the themes offered) and `LanguageRow` (`label`) show the current choice and open a sheet. Without a row: `await pickTheme({ title?, names? })` and `await pickLanguage({ title? })` open the sheet, set the choice and return it (`null` if closed). `themeLabel(name)` is the name shown for a theme.

## Icons

```tsx
import { addIcons, Icon } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const mine = { rocket: 'M12 2L15 9H9Z M9 9V20H15V9' }; // path data, 24 x 24
addIcons({ check: 'M4 12L10 18L20 6' }); // replaces 'check', also inside the controls

const Icons = () => (
  <>
    <Icon name={icons.home} size={24} />
    <Icon name={mine} color='#e5383b' />
  </>
);
```

Icons are path data of 24 x 24. Those of lupine are in `lupine.core/icons`, one export each, so a bundle has only those it uses ([Icons](../essentials/icons)). `addIcons` puts an icon in place of one of the same name everywhere; a plain name (`name='home'`) works for icons that `addIcons` has. `iconPath(icon)` returns the path data, `IconName` is the type of the `name` prop.

## In pages of lupine.web

lupine.web and lupine.native.core share one renderer, so these components are ordinary components of a web page, with HTML around and inside them. A page imports the hosts of the primitives: `lupine.native.core/web` in the browser and `lupine.native.core/web/server` where the server renders the page.

```tsx
import 'lupine.native.core/web';
import { Button, Toast } from 'lupine.native.components';

export const ContactPage = () => (
  <div class='contact'>
    <h1>Contact</h1>
    <Button title='Send' kind='primary' onPress={() => Toast.success('Sent')} />
  </div>
);
```

Without an `OverlayHost`, the first sheet, dialog or toast makes its own layer over the page.

The templates `responsive-starter` and `fullstack-note` go further: the whole app is the page of the site. The server renders it (search engines see the text), the browser takes over, and the address bar follows the pages of the app:

```tsx
// web/src/index.tsx: the site
import { bindRouter, PageRouter } from 'lupine.web';
import 'lupine.native.core/web/server'; // the primitives in the page that the server renders
import { AppPage } from '../../app/src/index.web';

const pageRouter = new PageRouter();
// pages of the site itself go before it: pageRouter.use('/note/:id', NotePage)
pageRouter.use('*', AppPage, { keep: true }); // made once, kept; it follows the address itself
bindRouter(pageRouter);
```

```tsx
// app/src/index.web.tsx: the app as a page
import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/web';
import { App } from './app';

export const AppPage = () => {
  if (!serverRequest()) onCleanup(router.followUrl()); // address bar and back button of the browser
  return (
    <View style={{ height: '100%' }}>
      <App />
    </View>
  );
};
// a static page without a site (lupine-native web)
export const start = (container: HTMLElement) => runApp(AppPage, container);
```

While the server renders, the router shows the page of the requested address (an unknown one gets `notFound` and status 404), the theme comes from the cookies `theme` and `color-scheme`, the language from `lang` or `Accept-Language`, and the title from `Pages`. `NavBar`, `Pages side` and `Columns` choose by CSS media queries, so the rendered page fits the width at once. See [Navigation](navigation) for `followUrl` and [Web target](../native/web-target) for the build.

<img src="/lupine.js/assets/doc/templates/fullstack-note-web-1.png" width="100%" alt="The fullstack-note app as the page of its site">

## The examples

Every component has an example with its code in `lupine.native.components/examples`. `ExampleBrowser` shows them as a page: groups, a search, the code below each example, and on wide screens a choice of width (phone, tablet), theme and language. It is the Components part of `apps/native-demo`, the [/demo](/lupine.js/demo) page of this site and the Components page in the admin of lupine.api (Test > Components).

```tsx
import { ExampleBrowser, exampleGroups } from 'lupine.native.components/examples';
import type { ExampleGroup } from 'lupine.native.components/examples';
import { T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const mine: ExampleGroup = {
  id: 'mine',
  name: 'My components',
  icon: icons.star,
  color: '#ff9500',
  examples: [{ id: 'hello', title: 'Hello', render: () => <T>Hello</T> }],
};
export const App = () => <ExampleBrowser groups={[...exampleGroups, mine]} title='Components' />;
```

The group Pages has whole pages made of the components: sign in with a new account and a forgotten password, settings, and a profile. Copy their code from the browser as a start for the first pages of an app.

`ExampleBrowser` props: `groups` (default `exampleGroups`), `title`, `overlays` (`false` when the page already has an `OverlayHost`). The examples have tests: `runExampleTests({ only?, groups?, looks? })` of `lupine.native.components/examples/run` opens each example and runs its test, in a native app built for tests or in a browser.

<img src="/lupine.js/assets/doc/demo/browser-wide.png" width="100%" alt="ExampleBrowser">
