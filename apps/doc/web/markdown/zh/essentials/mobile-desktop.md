---
title: 移动端和桌面端
---

# 移动端和桌面端

两条路：

- **响应式网页**：同一个站点适应手机和电脑，用这一页的工具。
- **原生应用**（iOS、Android、macOS、Windows，同时也能编译成网页）：见 [原生](../native/overview)，没有 WebView 外壳。

## 断点

| | 最大宽度 |
| --- | --- |
| `ExtraSmall` | 480px |
| `Mobile` | 767px |
| `Tablet` | 991px |
| `Desktop` | 1399px |

每个都有 `...Below` 和 `...Above`，可以通过 `MediaQueryMaxWidth.MobileMax = '800px'` 修改。

```tsx
import { CssProps } from 'lupine.web';
import { MediaQueryMaxWidth, MediaQueryRange } from 'lupine.web';

const css: CssProps = {
  maxWidth: MediaQueryMaxWidth.DesktopMax,
  display: 'flex',
  [MediaQueryRange.TabletBelow]: { flexDirection: 'column' },
  [MediaQueryRange.ExtraSmallBelow]: { padding: '8px' },
};
```

## 应用的布局

手机上像应用一样的页面（标题栏、底部的标签栏、侧滑菜单、滑入的页面、返回键）用 [lupine.native.components](../native-components/overview) 的组件：`Screen`、`Header`、`BottomTabBar`、`SideMenu`、`Pages` 和 `onBack`（[布局](../native-components/layout)、[导航](../native-components/navigation)）。lupine.web 的页面可以直接显示它们（[网页里](../native/web-target)），同一份代码也是五个平台的原生应用。

## 条件编译

构建时按变量保留或去掉代码（`lupine-build` 的 `--mobile=1`、`--dev=1` 等）：

```ts nocheck
// #if DEV==='1'
console.log('a development build');
// #endif
```
