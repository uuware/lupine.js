---
title: 主题与多语言
---

# lupine.native.components

原生应用的组件库，在五个平台上外观一致，也可以用于 [网页](../native/web-target)。颜色跟随主题，文字跟随语言，深色模式自动适应。

| 入口 | 内容 |
| --- | --- |
| `lupine.native.components` | 主题、多语言、路由、布局、表单、选择器、列表、导航、弹层、动效 |
| `.../charts` | [图表](charts) |
| `.../table` | [数据表](data) |
| `.../markdown` | [Markdown、HTML](media) |
| `.../qrcode` | [二维码、条形码](media) |
| `.../game` | [游戏](game) |

每个组件都能在 `apps/native-demo`（组件） 里看到。属性里的值大多可以是函数：`value={name}`、`title={() => ...}`。

### 示例

所有组件的示例和代码在 `lupine.native.components/examples`：`<ExampleBrowser />` 是一个页面，有分组、搜索、每个示例的代码；宽屏上还能切换手机、平板的宽度，主题和语言。apps/native-demo 在五个平台上显示它，这个网站在 [/demo](/demo)，lupine.api 的 admin 在 Test > Components。示例带测试：`lupine.native.components/examples/run` 的 `runExampleTests()` 运行它们（原生应用走测试钩子，web 上走 DOM 事件）。

## 应用的骨架

```tsx
import { createEffect, untrack, View } from 'lupine.native.core';
import { col, OverlayHost, Screen, setLanguages, syncAppearance } from 'lupine.native.components';

setLanguages(['en', 'zh-Hans']);

export const App = () => {
  untrack(syncAppearance); // 系统控件的明暗跟随主题
  createEffect(syncAppearance);
  return (
    <View style={{ flex: 1, backgroundColor: col('bg') }}>
      <Screen title='Hello' padded />
      <OverlayHost />
    </View>
  );
};
```

`OverlayHost` 显示弹层和提示，放在最后。页面和标签见 [导航](../native/navigation)。

## 主题

```tsx
import { Text, View } from 'lupine.native.core';
import { addThemes, col, deriveTheme, setThemePref, theme, themePref, themes } from 'lupine.native.components';

// 启动时：由背景色和主色得出一套
addThemes({ forest: deriveTheme('forest', { bg: '#10231a', primary: '#3ccf65' }) });
addThemes({ sepia: deriveTheme('sepia', { bg: '#f4ecd8', text: '#5b4636' }) });
// 或者替换默认主题的颜色
addThemes({ light: { ...themes.light, c: { ...themes.light.c, primary: '#0a8f2a' } } });

const Panel = () => (
  <View style={{ backgroundColor: col('bgElevated'), borderColor: () => (theme().mode === 'dark' ? '#333333' : '#dddddd') }}>
    <Text style={{ color: col('text') }} onPress={() => setThemePref('dark')}>
      {() => `${themePref()} ${theme().name}`}
    </Text>
  </View>
);
```

- `col('primary')` 是函数，直接放进样式；在代码里取值用 `theme().c.primary`。
- `setThemePref('system' | 'light' | 'dark' | ...)` 会记住；`system` 跟随系统。
- 内置 `light dark ocean sand`。
- 颜色：`primary onPrimary bg bgSecondary bgElevated text textSecondary textTertiary border separator link success warning error ...`
- 颜色计算：`blendColor`、`withAlpha`、`contrastText`、`isDark`。
- 颜色、`deriveTheme`（背景色，可选的文字色和主色）和这些函数都在 lupine.core：lupine.web 的网站用同样的颜色做 CSS 变量（lupine.web 的 `webThemeVars`，见[主题](../essentials/theme)）。
- `pickTheme()` 和 `pickLanguage()` 在底部的选单里询问并设置；`ThemeRow` 和 `LanguageRow` 是设置页里做同样事情的一行。

## 多语言

```tsx
import { Text } from 'lupine.native.core';
import { addTexts, lang, languages, setLang, setLanguages, t, tr } from 'lupine.native.components';

addTexts('zh-Hans', { home: { title: '首页', items: '{n} 项' } }); // 也可以扁平：{ 'home.title': '首页' }
setLanguages(['en', 'zh-Hans']); // 第一个是后备；名字来自 languageNames

const Title = () => (
  <>
    <Text>{tr('home.title', 'Home')}</Text>
    <Text>{() => t('home.items', '{n} items', { n: 3 })}</Text>
    <Text onPress={() => setLang('zh-Hans')}>{() => languages.find((l) => l.code === lang())!.name}</Text>
  </>
);
```

英语写在代码里（第二个参数），所以总有文字可显示；别的语言另外加。`tr(key, english)` 是函数，放进 JSX 就会跟随语言；`t(key, english)` 是现在的文字。一开始用系统语言，`setLang` 会记住。服务器渲染页面时：用这个请求的语言（cookie `lang`，否则 `Accept-Language`）。

- 某种语言没有的文字：先用它的基本语言（`pt-BR` → `pt`），再用 `setLanguages` 的第一个，最后用英语（`addTexts('en', ...)` 的，可以改代码里的说法；没有就用代码里的）。
- `zh-CN` 和 `zh-Hans` 是同一种语言，`zh-TW`、`zh-HK` 和 `zh-Hant` 也是同一种：文字和选择用哪个写都可以。
- `setLanguages` 可以只给代码（`'ja'`），也可以给 `{ code, name }`；`languageNames` 有约 30 种语言用本语言写的名字，`languageName(code)` 取其中一个。
- 组件自己的文字（`ln` 组）默认只有英语，写在组件代码里。中文和日语在 lupine.core 里，由应用打开（页面只带用到的部分）：`addLnTexts({ 'zh-Hans': lnZhHans, ja: lnJa })`。加别的语言：`addLnTexts({ fr: { ln: { ok: 'OK', cancel: 'Annuler', ... } } })`，key 和 `lnZhHans` 的一样；没有的用英语。
- 这些在 lupine.core：lupine.web 的页面也用同样的 `addTexts`、`t`、`tr`（`import { t } from 'lupine.web'`）；浏览器里的选择存在 cookie `lang`。
