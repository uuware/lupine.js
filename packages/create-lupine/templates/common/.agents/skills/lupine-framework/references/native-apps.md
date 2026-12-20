# Native apps (lupine.native)

One TSX code base for iOS, Android, macOS, Windows and the web. The UI is made of the controls of each platform (Windows paints its own), the layout is flexbox (Yoga), JS runs in Hermes on the UI thread. Documentation: https://uuware.github.io/lupine.js/en/native/overview and https://uuware.github.io/lupine.js/en/native-components/overview.

## No DOM

- App code imports from `lupine.native.core` and `lupine.native.components` only. `document`, `window`, `localStorage`, `HTMLElement`, `lupine.web` and `lupine.web.components` are errors in a native bundle.
- Only the entry for the web (`src/index.web.tsx`) may use the DOM; `tsconfig.json` has no `dom` and excludes that file.
- `fetch`, `Headers`, `FormData`, `AbortController`, `URL`, `WebSocket`, `TextEncoder` and timers are there on all platforms. Packages of npm work if they need no DOM, `Blob` or `XMLHttpRequest`.

## An app

Start a project with `npx create-lupine@latest my-app`: every template is a native app with its site. In this repository copy a template: `apps/lupine-template-fullstack-note` (tabs, pages, themes, languages, sign-in, notes on the server) or `apps/lupine-template-responsive-starter` (no backend); `apps/native-demo` shows everything else, with `/admin`.

```text
apps/my-app/
  lupine.json               for lupine-build (npm run dev): "name", "nativeOut", "nativeApp": "app" (the build takes .web.tsx
                            first, the file loaders and the constants from lupine.native.core), the page, the API
  app/package.json          name, version, "lupineNative": { name, title, id, entry, permissions, plugins }
  app/src/app.tsx           the app
  app/src/index.native.tsx  runApp(App) from 'lupine.native.core/native'
  app/src/index.web.tsx     followAddress = () => router.followUrl(); AppPage (the app, following the address in the
                            browser); start(container) for lupine-native web
  app/src/index.test.tsx    runApp(App) and the tests
  web/src/index.tsx         lupine.web page of the site (one bundle, one renderer; import 'lupine.native.core/web/server'
                            for SSR): pageRouter.use('*', AppPage, { keep: true }), made once, it follows the address;
                            own pages before it (the app is hidden while they are shown; a link of the site or the
                            back button shows it again: lupine.web sends 'lupine-kept', router.followUrl() opens the
                            page of the address)
  web/src/admin/            the admin pages, an entry of its own (/admin): lupine.api/admin, menus of the app for its
                            admins, the tools for the developer (DEV_ADMIN_USER)
  api/src/index.ts          lupine.api: routes under /api, then StaticServer (without "apiEntryPoint" a default one)
```

`--app=my-app`, `--app=apps/my-app` and `--app=apps/my-app/app` are the same app. The site: `npm run dev` with `my-app` in `APPS` of `.env` and `DOMAINS:my-app=my-app.app.localhost`; the address bar shows the pages of the app (`/me`, `router.followUrl()`; not on a static page of `lupine-native web`).

```tsx
// src/app.tsx
import { createSignal, insets, Text, TextInput, View } from 'lupine.native.core';
import { Button, col, OverlayHost, Toast } from 'lupine.native.components';

export const App = () => {
  const [name, setName] = createSignal('');
  return (
    <View style={{ flex: 1, padding: 16, gap: 12, paddingTop: () => insets().top + 16, backgroundColor: col('bg') }}>
      <TextInput testID='name' value={name} onChangeText={setName} placeholder='Name' />
      <Button title='Greet' kind='primary' disabled={() => !name()} onPress={() => Toast.success(`Hello ${name()}`)} />
      <Text style={{ color: col('text') }}>{() => `${name().length} letters`}</Text>
      <OverlayHost />
    </View>
  );
};
```

Signals, `For`, `Show`, `onMount`, `onCleanup` work as on the web (references/reactivity-and-state.md) and come from `lupine.native.core`.

## Components (lupine.native.core)

| | |
| --- | --- |
| `View` | box; `onPress`, `onLongPress`, `onTouch={gesture({...})}`, `onLayout`, `pointerEvents` |
| `Text` | all text is inside `Text`; `numberOfLines`, `selectable`, `heading` (1–6: `<h1>`… on the web) |
| `TextInput` | `value` (signal), `onChangeText`, `onSubmit`, `keyboardType`, `returnKey`, `secureTextEntry`, `multiline` |
| `ScrollView` | `horizontal`, `onScroll`, `refreshing`/`onRefresh` |
| `List` | many rows of one height (`items`, `itemHeight`); `VirtualList`, `SectionList`, `InfiniteList` in lupine.native.components |
| `Image`, `Icon`, `Svg`, `Canvas`, `GL` | pictures, icons, 2D drawing, WebGL 2 and three.js |
| `Video`, `WebView`, `Camera` | media |
| `Button`, `Switch`, `Slider` | the system's own controls; for one look on all platforms use those of lupine.native.components |

All of them: `style`, `ref` (`focus()`, `measure()`, `scrollTo()`), `testID`, `transition` (milliseconds), `repeat` (`{ prop, from, to, duration, alternate?, easing?, rest?, offset? }` or a list: a change that repeats for as long as the view is there, run by the platform without JavaScript frames on iOS, Android and the web; use it, not `onFrame`, for spinners and endless decoration; `decorationRate(n)` sets how many steps a second such decoration takes on Android, 30 by default).

## Styles

A style is an object; each value may be a function. Nothing is inherited and there are no style sheets: share constants and merge them (`{ ...card, opacity: () => ... }` or `style={[a, b]}`).

- Flexbox, **top to bottom** by default; numbers are density independent pixels; `flex: 1` takes what is left.
- `margin`/`padding` with `Horizontal`, `Vertical`, `Top` etc.; `gap`; `position: 'absolute'`; `display: 'none'`.
- Look: `backgroundColor`, `backgroundImage: 'linear-gradient(...)'`, `borderRadius`, `borderWidth`, `borderColor`, `boxShadow`, `opacity`, `translateX`, `scale`, `rotate`.
- What isn't supported is a TypeScript error (no `borderStyle: dashed`, no 3D transforms). Text widths differ a little between platforms: don't rely on where lines break.
- Safe areas: `insets()`; size of the window: `windowInfo()`. Wide or narrow: prefer `media({ base: 'column', mobileAbove: 'row' })` (a style value with the breakpoints of the web pages, `MediaQueryMaxWidth` of lupine.core; on the web the server renders it as `@media` css, so the page doesn't change when the app starts); `isWide()`, `screenSize()`, `Grid`, `ShowWhen` use the width in JS, which the server only guesses; `Columns` uses `media()`.

## Themes, languages (lupine.native.components)

- Colors: `col('bg')`, `col('bgElevated')`, `col('text')`, `col('primary')`, ... (functions, so they follow the theme). No fixed colors in components.
- `theme()`, `setThemePref('dark' | 'light' | 'system')`, `addThemes`, `deriveTheme(name, { bg, text?, primary? })`; `syncAppearance` lets the system's controls follow. The colors and `deriveTheme` are in lupine.core (lupine.web.components makes CSS variables of them).
- Texts (lupine.core, the same for lupine.web): `addTexts('zh-Hans', { group: { name: '...' } })`, `setLanguages(['en', 'zh-Hans'])` (first = fallback, names from `languageNames`), `t('group.name', 'English text', params)` (English is required: it is in the code, other languages are added; no en file), `tr` (same arguments) for JSX, `setLang`. `zh-CN` = `zh-Hans`. The controls' texts (group `ln`): English in the controls; zh-Hans and ja when the app turns them on: `addLnTexts({ 'zh-Hans': lnZhHans, ja: lnJa })`. `<T>` is a `Text` with the theme's text color.

- Icons: `import * as icons from 'lupine.core/icons'`, one export each (a page has only those it uses): `<Icon name={icons.home} />`, `icon={icons.home}` (use this, not names). The app's own: `const mine = { mine: 'M...' }` (path data; `svgToPath` makes it from svg). `addIcons({ check: 'M...' })` only to put another icon in place of a name (also in the controls); a bare name (`icon='home'`) is one of addIcons, unknown ones show nothing and warn once.

## Pages and navigation

```tsx
import { View } from 'lupine.native.core';
import { col, NavBar, NavItem, OverlayHost, Pages, router, Row, Screen, Section } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const items: NavItem[] = [
  { key: '/', label: 'Home', icon: icons.home, testID: 'tab-home' },
  { key: '/me', label: 'Me', icon: icons.user, testID: 'tab-me' },
];
const Home = () => (
  <Screen title='Home' grouped>
    <Section>
      <Row label='First' onPress={() => router.push('/item/1')} />
    </Section>
  </Screen>
);
const Me = () => <Screen title='Me' padded />;
const Item = (p: { id: string }) => <Screen title={`#${p.id}`} onBack={router.back} padded />;

export const App = () => (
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
```

- `router.push(path, params?)`, `router.replace`, `router.back()`, `router.navigate(tab)`, `router.path()`, `router.tab()`, `useFocused()`.
- Tabs are kept; a stacked page is removed when one goes back and its `onCleanup` runs.
- `NavBar`: one menu, each item made once: a tab bar at the bottom on phones, a column on the left on wide windows (css by `media()`). `Pages side={240}` puts the children of `Pages` beside the pages on wide windows. Don't render `Sidebar` and `BottomTabBar` both with `Show when={isWide}`: the server's page would show the wrong one.
- The Android back button: `onBack(() => ...)`, newest first; return `false` to pass it on.

## Messages and panels

- `Toast.success('Saved')`, `await MessageBox.confirm({...})`, `await ActionSheet.select({...})`, `Loading.during(promise)`. Questions to the user are bottom action sheets, not alerts.
- `BottomSheet`, `Dialog`, `SlidePanel`, `DrawerLayout`: opened and closed by a signal (`visible={() => open()}`).
- They need `<OverlayHost />`, as the last child of the root.

## Forms

`createForm`, `Field`, `TextField`, `Select`, `DatePicker` and other pickers of lupine.native.components (`apps/doc/.../native-components/forms.md`). A single value is a signal with `TextInput value={v} onChangeText={setV}`.

## Platform functions (lupine.native.core)

`Platform.OS` (`'ios' | 'android' | 'macos' | 'windows' | 'web'`), `Platform.select({...})`; `storage` (synchronous key/value), `secureStorage`, `files`, `clipboard`, `share`, `pickFiles`, `pickImages`, `Camera`, `geolocation`, `notifications`, `haptics`, `createAudioContext`, `requestPermission`, `deviceInfo`, `appState`, `openURL`, `onURL`, `desktop` and `startProcess` (desktops only). Look up the exact names in the docs before using one.

Files for one platform: `name.ios.tsx` before `name.native.tsx` before `name.tsx`; the web takes `name.web.tsx`.

Plugins (sign-in, payments, ads, ...): `lupine.native.plugins/<name>`, switched on in `lupineNative.plugins`, often only in a variant (`--variant=...`).

## The command line

In the repository `npm run native -- ...`, in a project `npx lupine-native ...`:

```bash
npx lupine-native doctor                                  # what is missing for which platform
npx lupine-native web     --app=apps/my-app --watch
npx lupine-native macos   --app=apps/my-app --run         # ios, android, windows the same
npx lupine-native ios     --app=apps/my-app --run --device --serial=<udid> --team=<team>
npx lupine-native android --app=apps/my-app --run --serial=<adb device>
npx lupine-native android --app=apps/my-app --release --install   # onto a connected phone: uses a build that is there or builds; asks for the device if several
npx lupine-native devices                                     # connected phones (Android, iOS)
npx lupine-native bump --app=my-app                           # store release: version x.y.z -> x.y.(z+1), build + 1; the code reads APP_VERSION
npx lupine-native ios     --app=apps/my-app --ipa --release --device --team=<team>   # App Store: archive, .ipa (first time --provision)
npx lupine-native ios     --app=apps/my-app --upload        # newest .ipa to App Store Connect / TestFlight; API key in dist/cert (AuthKey_<id>.p8, appstore.json {keyId, issuerId})
npx lupine-native ios     --app=apps/my-app --open --release --device --team=<team>  # Xcode project (android --open: Android Studio); bundles the JS before each build there; --rebuild after lupineNative changes
npx lupine-native windows --app=apps/my-app --run         # on a Mac or Linux --run opens it in Wine
npx lupine-native docker  android --app=apps/my-app       # builds in Docker, nothing installed
```

Options: `--release`, `--variant=<name>`, `--env=<file>`, `--define=NAME=value`, `--engine=quickjs` (smaller, slower).

Constants in the code (also in pages of lupine-build): `process.env.NODE_ENV` (`NODE_ENV` of the env file: `.env.development`, `.env.production` with `--release`), `APP_VARIANT`, `APP_VERSION`, `APP_BUILD`. `webEnv('API_BASE_URL', '')` of lupine.native.core: the public `WEB.*` keys of the env file, as in lupine.web. An app that calls the server gets its address from `.env.mobile` (imports `.env`, sets `WEB.API_BASE_URL`; the site doesn't use it): build store releases with `--release --env=.env.mobile`. Don't delete `.env.mobile` from a project with an API. The result is in `dist/native/<app>/<platform>[-<variant>]` (`nativeOut` of the project's `lupine.json` changes `dist/native`; `--out` changes all).

## Tests

`src/index.test.tsx` drives real controls through `__lupine.test(testID, action, argument)` and prints `TEST ok name`, `TEST FAIL name`, then `TEST RESULT PASSED n ok`.

```bash
npx lupine-native test macos   --app=apps/my-app
npx lupine-native test android --app=apps/my-app --serial=<adb device>
```

The app id gets `.test`, so the data of the released app isn't touched. After a change, run the tests of the platforms it affects; `tsc --noEmit -p apps/my-app` finds DOM use and wrong styles.

## The web target

The web version of an app is the site of `npm run dev` (the app in the page's bundle). `lupine-native web` only makes a static page without a server (it writes `index.html` itself; no `app/web` folder), for sites that are only files and for measurements. Large libraries (three.js) are loaded when needed: a `webEntryPoints` entry with `"format": "esm"` or files copied with `copyFiles` (`{node_modules}/...`), then `import(url)` (`apps/native-demo/README.md`). SSR: in the site the page has `<App />` as a component (`<div class='ln-root'><App /></div>`; one renderer for the page and the app) and imports `lupine.native.core/web/server`; the server renders it with the page (the css of the primitives first), the browser renders it again (no hydration) (`apps/lupine-template-fullstack-note/web/src/index.tsx`). Without a site: `renderToString(App)` of `lupine.native.core/web/server`. On the server the router, the theme and the language are those of the request (address; cookies `theme`, `lang`, `color-scheme`: `AppKeys` of lupine.core; `Accept-Language`); an unknown path gets `notFound` and status 404. Rules for the app's code:
- **No user data in variables of modules**: the server renders all requests with the same modules. Per request: `serverRequest()` (`url`, `cookie()`, `languages`, `data`).
- **Side effects** (timers, subscriptions, DOM, storage) only in `onMount` and effects; they don't run on the server.
- **Data**: in `onMount` (the server's page is without it), or in an async component with `await fetchData('/api/...')` (lupine.native.core; on the server it calls the API directly), which the server waits for.
- **Widths** by `media()`, not `isWide()` (see Styles).
- `setTitle`, `setMeta('og:title', ...)`: the page's title and meta tags (server and browser); `setTitle` is the window's title on macOS and Windows.

Native components in a page of lupine.web: lupine.web and lupine.native have one renderer (`lupine.core/render`), so they are ordinary components of the page (`<View><Chart /></View>`), with html elements around and inside them; `import 'lupine.native.core/web'` and `import 'lupine.native.core/web/server'` (SSR) bring the hosts of the primitives (the console says which is missing). The ref of a primitive is its handle, of an html element the element. Text directly in a View works only on the web.
