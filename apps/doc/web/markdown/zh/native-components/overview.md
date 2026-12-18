---
title: 概览
---

# lupine.native.components

[lupine.native](../native/overview) 应用的组件库：页面和路由、表单、选择器、底部面板和消息、列表、表格、图表、媒体、动效、对话，以及做游戏用的部件。它们在 iOS、Android、macOS、Windows 和网页上外观一致，颜色取自主题，文字取自当前语言，也可以直接用在 [lupine.web 的页面](#在-lupine-web-页面中使用)里。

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
    <Button title='保存' kind='primary' onPress={() => Toast.success('已保存')} />
    <Button title='详情' onPress={() => router.push('/item/1')} />
  </Screen>
);
const Me = () => <Screen title={tr('nav.me', 'Me')} padded />;
const Item = (p: { id: string }) => <Screen title={`#${p.id}`} onBack={router.back} padded />;

export const App = () => {
  untrack(syncAppearance); // 系统控件和状态栏跟随主题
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

`Pages` 管理标签页以及压在它们上面的页面（见[导航](navigation)）；`NavBar` 在手机上是底部标签栏，在宽窗口里是左侧的一列；`OverlayHost` 放在最后，用来显示底部面板、对话框和提示。

<img src="/lupine.js/assets/doc/templates/fullstack-note-android-8-components.png" width="220" alt="fullstack-note 模板在 Android 上展示 lupine.native.components 的组件">

## 入口

| 导入 | 内容 |
| --- | --- |
| `lupine.native.components` | 主题、多语言、路由、[布局](layout)、[按钮和展示](basics)、[表单](forms)、[选择器](pickers)、[导航](navigation)、[弹层](overlays)、[数据](data)、[媒体](media)（图片、上传、代码、声音、视频、地图）、[动效](motion)、[对话与 AI](chat) |
| `lupine.native.components/charts` | [图表](charts) |
| `lupine.native.components/table` | [`DataTable`](data) |
| `lupine.native.components/markdown` | [`Markdown`、`Html`](media) |
| `lupine.native.components/qrcode` | [`QRCode`、`Barcode`](media) |
| `lupine.native.components/game` | [游戏](game) |
| `lupine.native.components/examples` | [`ExampleBrowser`](#示例)，所有组件的示例 |

只有导入的东西才会进入打包结果；图表、表格、Markdown、二维码和游戏因此是单独的入口。

## 属性的约定

- 大多数属性可以给值，也可以给函数：`title='首页'` 或 `title={() => t('home', 'Home')}`，`value={name}` 直接传 signal。传函数时控件会自动更新。
- 控件是受控的：`value` 加 `onChange`（文本框是 `onChangeText`），signal 由你持有。
- 本节表格里的 `Str` 指 `string | () => string`（`Color`、`ErrorText` 同理）；自己写组件时用 `val(v)` 读取这种属性。
- `testID` 是 [lupine.native 测试](../native/testing)用的名字，组件内部的部件会得到 `testID-…` 形式的名字。
- 颜色来自主题：`col('text')` 是一个函数，所以切换主题时所有东西都会重绘。

## 主题

```tsx
import { Text, View } from 'lupine.native.core';
import { addThemes, col, deriveTheme, setThemePref, theme, themePref, themes } from 'lupine.native.components';

// 在启动时、显示任何东西之前
addThemes({ forest: deriveTheme('forest', { bg: '#10231a', primary: '#3ccf65' }) });
addThemes({ light: { ...themes.light, c: { ...themes.light.c, primary: '#0a8f2a' } } }); // 修改 light 的颜色

const Panel = () => (
  <View style={{ padding: 16, backgroundColor: col('bgElevated'), borderColor: () => (theme().mode === 'dark' ? '#333333' : '#dddddd') }}>
    <Text style={{ color: col('text') }} onPress={() => setThemePref('forest')}>
      {() => `${themePref()}: ${theme().name}`}
    </Text>
  </View>
);
```

| 名称 | 说明 |
| --- | --- |
| `themes` | 按名字存放的主题：`light`、`dark`、`ocean`、`sand`，以及 `addThemes` 加入的 |
| `addThemes({ name: Theme })` | 增加主题，或替换同名主题的颜色；要在显示任何东西之前调用 |
| `deriveTheme(name, { bg, text?, primary? })` | 由背景色、文字色和主色生成完整主题；浅色还是深色由背景决定 |
| `themePref()` | `'system'` 或主题名 |
| `setThemePref(name)` | 选择并保存；`'system'` 跟随系统的浅色/深色模式 |
| `theme()` | 当前的 `Theme`：`{ name, mode: 'light' \| 'dark', c: ThemeColors }` |
| `col(name)` | 当前主题的某个颜色，以函数形式给样式用：`color: col('textSecondary')` |
| `syncAppearance()` | 把系统外观（状态栏、滚动条、原生控件）设成 `theme().mode`；在根组件的 effect 里调用 |
| `lightColors`、`darkColors` | `light` 和 `dark` 的颜色 |

颜色（`ThemeColors`）：`primary onPrimary primaryBg bg bgSecondary bgElevated text textSecondary textTertiary textDisabled border separator link header headerText tabBar tabActive tabInactive sidebar sidebarText inputBg inputText inputBorder inputBorderFocus buttonBg buttonText buttonBorder hover selected success successBg info infoBg warning warningBg error errorBg mask shadow rowAlt`。不在样式里、而是在代码里取颜色时用 `theme().c.primary`。

计算颜色：`blendColor(a, b, t)`、`withAlpha(color, alpha)`、`contrastText(bg, light, dark)`、`isDark(color)`、`luminance`、`hexToRgb`、`rgbToHex`。

这些颜色、`deriveTheme` 和辅助函数都属于 lupine.core，所以 lupine.web 的网站以 CSS 变量的形式拥有同样的颜色（[主题](../essentials/themes)）。应用运行在 lupine.web 页面里时，`setThemePref` 也会切换页面上同名的主题，反过来也一样。

<img src="/lupine.js/assets/doc/templates/fullstack-note-ios-22-home-dark.png" width="220" alt="深色主题下的 fullstack-note 模板">

## 多语言

英文直接写在代码里，其他语言另外添加：

```tsx
import { Text } from 'lupine.native.core';
import { addLnTexts, addTexts, lang, languages, lnJa, lnZhHans, setLang, setLanguages, t, tr } from 'lupine.native.components';

addTexts('zh-Hans', { home: { title: '首页', items: '{n} 项' } }); // 或扁平写法：{ 'home.title': '首页' }
addLnTexts({ 'zh-Hans': lnZhHans, ja: lnJa }); // 控件自带的文字（确定、取消、月份……）
setLanguages(['en', 'zh-Hans']); // 第一个是兜底语言

const Title = () => (
  <>
    <Text>{tr('home.title', 'Home')}</Text>
    <Text>{() => t('home.items', '{n} items', { n: 3 })}</Text>
    <Text onPress={() => setLang('zh-Hans')}>{() => languages.find((l) => l.code === lang())!.name}</Text>
  </>
);
```

| 名称 | 说明 |
| --- | --- |
| `t(key, english, params?)` | 当前的文字；`{name}` 换成 `params.name` |
| `tr(key, english, params?)` | 同上，但返回函数，用在 JSX 和属性里：会跟随语言变化 |
| `addTexts(code, texts)` | 某种语言的文字：分组（`{ home: { title } }`）或带点的键（`'home.title'`） |
| `setLanguages(list)` | 可选的语言，启动时调用一次：代码（`'ja'`）或 `{ code, name }` |
| `languages` | 上面这个列表，带名称 |
| `lang()` / `setLang(code)` | 当前语言 / 选择语言（会保存；`{ keep: false }`：只是现在用） |
| `addLnTexts({ code: LnTexts })` | 控件的文字（分组 `ln`）；自带 `lnZhHans` 和 `lnJa` |
| `languageNames`、`languageName(code)` | 约 30 种语言用其本身文字写的名称 |
| `hasText(key, code?)`、`matchLanguage(tag, codes)` | 是否有这条文字；为 `zh-TW` 这样的标签在 `codes` 里找最合适的 |

- 启动时先用保存的选择，没有就用系统语言。服务器渲染页面时：先看 cookie `lang`，再看 `Accept-Language`。
- 某种语言缺少的文字，依次取它的基础语言（`pt-BR` 取 `pt`）、`setLanguages` 的第一个、`addTexts('en', ...)`，最后是代码里的英文。
- `zh-CN` 和 `zh-Hans` 算同一种语言，`zh-TW`、`zh-HK` 和 `zh-Hant` 也是。
- 控件自带英文；中文和日文在 lupine.core 里，只有添加了它们的应用才会打包进去。其他语言：`addLnTexts({ fr: { ln: { ok: 'OK', cancel: 'Annuler' } } })`，键名参照 `lnZhHans`，没给的仍是英文。
- 这和 lupine.web 用的是同一套多语言（[多语言](../essentials/languages)）：页面和应用共用文字和 cookie。

<img src="/lupine.js/assets/doc/templates/fullstack-note-android-4-chinese.png" width="220" alt="中文界面的 fullstack-note 模板">

## 设置页的行

```tsx
import { LanguageRow, router, Screen, Section, ThemeRow } from 'lupine.native.components';

const Settings = () => (
  <Screen title='设置' onBack={router.back} grouped>
    <Section title='外观'>
      <ThemeRow />
      <LanguageRow />
    </Section>
  </Screen>
);
```

`ThemeRow`（`label`，`names`：可选的主题）和 `LanguageRow`（`label`）显示当前的选择，点一下打开底部面板。不用行的话：`await pickTheme({ title?, names? })` 和 `await pickLanguage({ title? })` 打开面板、设置并返回所选（关闭时为 `null`）。`themeLabel(name)` 是主题显示的名字。

## 图标

```tsx
import { addIcons, Icon } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const mine = { rocket: 'M12 2L15 9H9Z M9 9V20H15V9' }; // 24 x 24 的路径数据
addIcons({ check: 'M4 12L10 18L20 6' }); // 替换 'check'，控件里的也一起换

const Icons = () => (
  <>
    <Icon name={icons.home} size={24} />
    <Icon name={mine} color='#e5383b' />
  </>
);
```

图标是 24 x 24 的路径数据。lupine 的图标在 `lupine.core/icons` 里，每个单独导出，所以打包时只带上用到的（[图标](../essentials/icons)）。`addIcons` 会在所有地方替换同名图标；直接写名字（`name='home'`）只对 `addIcons` 加过的图标有效。`iconPath(icon)` 返回路径数据，`IconName` 是 `name` 属性的类型。

## 在 lupine.web 页面中使用

lupine.web 和 lupine.native.core 共用一个渲染器，所以这些组件就是网页里的普通组件，外面和里面都可以是 HTML。页面需要导入基础组件的宿主：浏览器里是 `lupine.native.core/web`，服务器渲染时是 `lupine.native.core/web/server`。

```tsx
import 'lupine.native.core/web';
import { Button, Toast } from 'lupine.native.components';

export const ContactPage = () => (
  <div class='contact'>
    <h1>联系我们</h1>
    <Button title='发送' kind='primary' onPress={() => Toast.success('已发送')} />
  </div>
);
```

页面里没有 `OverlayHost` 时，第一个底部面板、对话框或提示会自己在页面上方建一层。

模板 `responsive-starter` 和 `fullstack-note` 更进一步：整个应用就是网站的页面。服务器先渲染（搜索引擎能看到文字），浏览器接手，地址栏跟着应用的页面走：

```tsx
// web/src/index.tsx：网站
import { bindRouter, PageRouter } from 'lupine.web';
import 'lupine.native.core/web/server'; // 服务器渲染的页面里的基础组件
import { AppPage } from '../../app/src/index.web';

const pageRouter = new PageRouter();
// 网站自己的页面放在它前面：pageRouter.use('/note/:id', NotePage)
pageRouter.use('*', AppPage, { keep: true }); // 只创建一次并保留；它自己跟随地址
bindRouter(pageRouter);
```

```tsx
// app/src/index.web.tsx：作为页面的应用
import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/web';
import { App } from './app';

export const AppPage = () => {
  if (!serverRequest()) onCleanup(router.followUrl()); // 浏览器的地址栏和后退按钮
  return (
    <View style={{ height: '100%' }}>
      <App />
    </View>
  );
};
// 没有网站的静态页面（lupine-native web）
export const start = (container: HTMLElement) => runApp(AppPage, container);
```

服务器渲染时，路由显示所请求地址的页面（未知地址显示 `notFound` 并返回状态码 404），主题取自 cookie `theme` 和 `color-scheme`，语言取自 `lang` 或 `Accept-Language`，标题取自 `Pages`。`NavBar`、`Pages side` 和 `Columns` 用 CSS 媒体查询来区分宽窄，所以渲染出的页面一开始就符合宽度。`followUrl` 见[导航](navigation)，构建见[网页目标](../native/web-target)。

<img src="/lupine.js/assets/doc/templates/fullstack-note-web-1.png" width="100%" alt="作为网站页面的 fullstack-note 应用">

## 示例

每个组件在 `lupine.native.components/examples` 里都有示例和代码。`ExampleBrowser` 把它们做成一个页面：分组、搜索、每个示例下面的代码，宽屏上还可以切换宽度（手机、平板）、主题和语言。它就是 `apps/native-demo` 的 Components 部分、本站的 [/demo](/lupine.js/demo) 页面，以及 lupine.api 管理后台的 Components 页面（Test > Components）。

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
  examples: [{ id: 'hello', title: 'Hello', render: () => <T>你好</T> }],
};
export const App = () => <ExampleBrowser groups={[...exampleGroups, mine]} title='组件' />;
```

“页面”分组里是用这些组件做成的完整页面：登录（以及注册和找回密码）、设置和个人资料。可以在浏览器里复制它们的代码，作为应用最初几个页面的起点。

`ExampleBrowser` 的属性：`groups`（默认 `exampleGroups`）、`title`、`overlays`（页面已有 `OverlayHost` 时设为 `false`）。示例带有测试：`lupine.native.components/examples/run` 的 `runExampleTests({ only?, groups?, looks? })` 依次打开每个示例并运行它的测试，可以在为测试构建的原生应用里运行，也可以在浏览器里运行。

<img src="/lupine.js/assets/doc/demo/browser-wide.png" width="100%" alt="ExampleBrowser">
