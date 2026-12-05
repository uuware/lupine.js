---
title: 主题
---

# 主题

网页和应用共用 `lupine.core` 里的一套主题颜色：`lightColors`、`darkColors`，以及用一个背景色调出整套主题的 `deriveTheme`。`lupine.web` 把它们变成 CSS 变量；`lupine.native.components` 把它们当作 signal 使用。

| | 网页（`lupine.web`） | 应用（`lupine.native.components`） |
| --- | --- | --- |
| 设置 | `bindTheme('light', { light, dark, ... })` | `themes` 里有 `light`、`dark`、`ocean`、`sand`；`addThemes({...})` |
| 使用颜色 | `css` 里写 `color: 'var(--primary-color)'` | `style` 里写 `color: col('text')` |
| 切换 | `updateTheme('dark')` | `setThemePref('dark')`，或 `'system'` |
| 当前主题 | `getCurrentTheme().themeName` | `theme()`、`themePref()` |
| 保存在 | cookie `theme` | `storage`（网页上就是同一个 cookie） |

## 颜色

`ThemeColors` 为每种用途起了一个名字，两边用的名字相同：

| 名字 | 用途 |
| --- | --- |
| `bg`、`bgSecondary`、`bgElevated` | 页面、分组区域、浮在页面上的卡片和面板 |
| `text`、`textSecondary`、`textTertiary`、`textDisabled` | 文字 |
| `primary`、`onPrimary`、`primaryBg` | 你的主色、主色上的文字、主色的浅背景 |
| `border`、`separator` | 线条 |
| `header`、`headerText`、`tabBar`、`tabActive`、`tabInactive`、`sidebar`、`sidebarText` | 应用的框架 |
| `inputBg`、`inputText`、`inputBorder`、`inputBorderFocus`、`buttonBg`、`buttonText`、`buttonBorder` | 控件 |
| `hover`、`selected`、`rowAlt`、`link`、`mask`、`shadow` | 状态、行、链接、遮罩 |
| `success`、`info`、`warning`、`error`（以及 `...Bg`） | 提示信息 |

用一个背景色、可选的文字颜色和主色调出自己的主题；是浅色还是深色由背景决定：

```ts
import { deriveTheme } from 'lupine.web'; // 或 'lupine.native.components'

const sepia = deriveTheme('sepia', { bg: '#f4ecd8', text: '#5b4636' });
const night = deriveTheme('night', { bg: '#101418', primary: '#36c2f0' });
```

颜色工具也在 `lupine.core` 里：`blendColor(a, b, t)`、`withAlpha(color, alpha)`、`contrastText(bg)`、`isDark(color)`。

## 网页

```tsx
import { bindTheme, darkThemes, deriveWebTheme, lightThemes } from 'lupine.web';

// 默认主题，以及所有主题
bindTheme('light', {
  light: { ...lightThemes, '--primary-accent-color': '#0a8f2a' },
  dark: darkThemes,
  sepia: deriveWebTheme('sepia', { bg: '#f4ecd8', text: '#5b4636' }),
});
```

`lightThemes` 和 `darkThemes` 就是 `lupine.core` 的颜色转成的 CSS 变量。`webThemeVars(theme)` 可以转换任何主题，比如同一网站的应用也有的主题：`webThemeVars(deriveTheme('night', { bg: '#101418' }))`。

一个主题就是 `[data-theme="<名字>"]` 下的一组 CSS 变量。只用变量的样式，切换主题时什么都不用改：

```tsx
const css: CssProps = {
  color: 'var(--primary-color)',
  backgroundColor: 'var(--primary-bg-color)',
  border: 'var(--primary-border)',
};
```

| 变量 | 用途 |
| --- | --- |
| `--primary-bg-color`、`--secondary-bg-color` | 页面、浮在上面的卡片和面板 |
| `--primary-color`、`--secondary-color` | 文字 |
| `--primary-accent-color` | 你的主色：主要按钮、选中状态 |
| `--primary-border`、`--primary-border-color`、`--secondary-border-color` | 边框 |
| `--success-color`、`--info-color`、`--warning-color`、`--error-color`（以及 `-bg-color`） | 提示信息 |
| `--input-...`、`--button-...`、`--header-...`、`--sidebar-...` | 控件和框架 |

用 `updateTheme` 切换：

```tsx
import { getCurrentTheme, updateTheme } from 'lupine.web';

const ThemeButton = () => (
  <button onClick={() => updateTheme(getCurrentTheme().themeName === 'dark' ? 'light' : 'dark')}>主题</button>
);
```

`updateTheme(name)` 设置 `data-theme`，并把名字存进 cookie `theme`，服务器会读取它：深色页面从第一个字节起就是深色的。`updateTheme(name, false)` 只显示、不保存。需要自己绘制的代码（canvas）在 `onMount` 里监听 `window` 上的 `updateThemeEventName` 事件。

## 应用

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

- `col('text')` 返回一个函数，所以样式会跟着主题变化。所有颜色都用它：组件里不要写固定颜色。
- `theme()` 是当前主题（`{ name, mode, c }`）；`theme().c.primary` 只读一次颜色。
- `setThemePref(name)` 选择并保存主题；`'system'` 跟随系统的浅色或深色。`themePref()` 是当前的选择。
- `addThemes({ sepia: deriveTheme('sepia', { bg: '#f4ecd8' }) })` 添加主题，或者给 `light`、`dark` 换颜色。要在显示任何内容之前调用。
- `syncAppearance` 让系统控件和状态栏跟随浅色或深色。模板在根组件里这样调用：

```tsx
import { createEffect, untrack, View } from 'lupine.native.core';
import { col, syncAppearance } from 'lupine.native.components';

export const App = () => {
  untrack(syncAppearance); // 在创建第一个控件之前
  createEffect(syncAppearance);
  return <View style={{ flex: 1, backgroundColor: col('bg') }}>...</View>;
};
```

## 带原生组件的网页，以及应用的网页版

两边用同一个名字 `theme`（`AppKeys.theme`）保存主题：网页上是 cookie，应用里是 `storage`。当 `lupine.web` 页面里有 `lupine.native.components` 的组件时，它们互相跟随：页面的 `updateTheme` 会切换组件（组件有同名主题时），组件的 `setThemePref` 也会切换页面（页面有同名主题时）。服务器按 cookie 里的主题渲染两者。

## 另见

- [样式](styles)
- [原生组件：概览](../native-components/overview)
