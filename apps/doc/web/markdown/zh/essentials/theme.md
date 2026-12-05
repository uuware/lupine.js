---
title: 主题
---

# 主题

## 设置

```tsx
import { bindTheme } from 'lupine.web';
import { darkThemes, lightThemes } from 'lupine.web';

// 默认主题的名字，和所有主题
bindTheme('light', {
  light: { ...lightThemes, '--primary-accent-color': '#0a8f2a' },
  dark: { ...darkThemes, '--primary-accent-color': '#0ac92a' },
});
```

`lightThemes` 和 `darkThemes` 由 lupine.core 的颜色生成，和 native 应用（`lupine.native.components`）是同一套颜色。别的主题只要给背景色和文字色，其他颜色由它们混合出来：

```tsx
import { bindTheme, deriveTheme } from 'lupine.web';
import { darkThemes, deriveWebTheme, lightThemes, webThemeVars } from 'lupine.web';

bindTheme('light', {
  light: lightThemes,
  dark: darkThemes,
  sepia: deriveWebTheme('sepia', { bg: '#f4ecd8', text: '#5b4636' }),
  // 和同一个网站的 native 应用一样的主题
  night: webThemeVars(deriveTheme('night', { bg: '#101418', primary: '#36c2f0' })),
});
```

主题是 CSS 变量的集合，放在 `[data-theme="..."]` 下。样式里只用变量，换主题时不需要更新任何组件：

```tsx
const css: CssProps = {
  color: 'var(--primary-color)',
  backgroundColor: 'var(--primary-bg-color)',
  border: 'var(--primary-border)',
};
```

| 变量 | 用途 |
| --- | --- |
| `--primary-bg-color` `--secondary-bg-color` | 页面背景、浮起的面板背景 |
| `--primary-color` `--secondary-color` | **文字**颜色 |
| `--primary-accent-color` | 品牌色：主按钮的背景、选中 |
| `--primary-border` `--secondary-border-color` | 边框 |
| `--success-color` `--warning-color` `--error-color`（及 `-bg-color`） | 状态 |

## 切换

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

`updateTheme(name)` 把名字存进 cookie `theme`（lupine.core 的 `AppKeys.theme`），服务器读它；`updateTheme(name, false)` 只显示不保存。同一个站点里的 lupine.native 应用也把主题存在这个 cookie 里；站点没有的名字会显示站点的默认主题，cookie 不变。

需要在代码里跟随主题（例如画布），监听事件：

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

主题的名字存在 cookie 里。服务器按它输出变量和 `data-theme`，所以暗色页面从第一个字节起就是暗色的。
