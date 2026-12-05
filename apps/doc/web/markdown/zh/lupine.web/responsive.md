---
title: 响应式页面
---

# 响应式页面

媒体查询写在 `css` 属性里。lupine.core 把断点定义成常量，页面、组件和原生应用使用同样的宽度。

```tsx
import { CssProps, MediaQueryMaxWidth, MediaQueryRange } from 'lupine.web';

const css: CssProps = {
  display: 'flex',
  gap: '24px',
  maxWidth: MediaQueryMaxWidth.DesktopMax,
  margin: '0 auto',
  '.side': { width: '240px', flexShrink: 0 },
  [MediaQueryRange.TabletBelow]: {
    flexDirection: 'column',
    '.side': { width: 'auto' },
  },
  [MediaQueryRange.ExtraSmallBelow]: { padding: '8px' },
};

export const Layout = () => (
  <div css={css}>
    <nav class='side'>菜单</nav>
    <main>内容</main>
  </div>
);
```

CSS 是服务器发送的 HTML 的一部分，所以在任何脚本运行之前布局就是对的。

## 断点

| 名称 | 最大宽度 | `...Below` | `...Above` |
| --- | --- | --- | --- |
| `ExtraSmall` | 480px | 竖屏的小手机 | 比它宽的 |
| `Mobile` | 767px | 手机 | 平板及更宽 |
| `Tablet` | 991px | 平板和手机 | 小桌面及更宽 |
| `Desktop` | 1399px | 桌面及以下 | 大屏幕 |

- `MediaQueryMaxWidth.MobileMax` 等是宽度值（`'767px'`）；`MediaQueryRange.MobileBelow` 是 `@media only screen and (max-width: 767px)`，`MediaQueryRange.MobileAbove` 是 `@media only screen and (min-width: 767px)`。
- 同名的 `...Below` 和 `...Above` 都包含这个宽度本身。需要不含这一像素的范围时：`adjustedMediaQueryRange(MediaQueryDirection.Above, MediaQueryMaxWidth.MobileMax, 1)` 得到 `(min-width: 768px)`。
- 修改宽度要在入口文件开头、生成样式之前做一次：`MediaQueryMaxWidth.MobileMax = '800px'`。原生组件的 `media()` 和 `isWide()` 也会跟着变。

## 手机和桌面布局

优先用 CSS：两部分都渲染，按宽度隐藏其中一个。两者都在 HTML 里，浏览器接管时不会跳动。

```tsx
import { CssProps, MediaQueryRange } from 'lupine.web';

const css: CssProps = {
  '.menu-bar': { display: 'flex', gap: '16px' },
  '.menu-button': { display: 'none' },
  [MediaQueryRange.MobileBelow]: {
    '.menu-bar': { display: 'none' },
    '.menu-button': { display: 'block' },
  },
};

export const Header = () => (
  <header css={css}>
    <nav class='menu-bar'>
      <a href='/'>首页</a> <a href='/docs'>文档</a>
    </nav>
    <button class='menu-button'>菜单</button>
  </header>
);
```

当代码必须知道宽度时（换一个组件，而不只是换样式），只在浏览器中读取。服务器不知道窗口大小，所以先渲染默认内容，在 `onMount` 中再切换：

```tsx
import { createSignal, MediaQueryRange, onCleanup, onMount } from 'lupine.web';

const useNarrow = () => {
  const [narrow, setNarrow] = createSignal(false);
  onMount(() => {
    const query = matchMedia(MediaQueryRange.MobileBelow.replace('@media ', ''));
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener('change', update);
    onCleanup(() => query.removeEventListener('change', update));
  });
  return narrow;
};
```

## 像应用一样的页面

需要页头、手机上的底部标签栏、宽屏上的侧边栏、滑入的页面和侧边菜单时，在页面中使用 [lupine.native.components](../native-components/overview)。它们自己随宽度变化，服务器用 CSS 规则渲染它们，所以首个 HTML 就是正确的布局：

| | |
| --- | --- |
| `NavBar` | 宽窗口上是一列项目，手机上是底部标签栏 |
| `Pages` 加 `side={240}` | 应用的页面；宽窗口上 `NavBar` 是旁边的一列，手机上是下方的标签栏 |
| `Columns` | 宽时并排，手机上上下排列 |
| `isWide()` | 宽于 `MediaQueryMaxWidth.MobileMax` |
| `media({ base, mobileAbove, tabletAbove, desktopAbove })` | 按宽度取样式值（lupine.native.core） |

responsive-starter 模板就是这样做的：一份代码，手机上是标签栏或侧边菜单，宽窗口上是一列导航，浏览器和原生应用都一样。

<img src="/lupine.js/assets/doc/templates/responsive-starter-web-1.png" width="560" alt="宽浏览器窗口中的 responsive-starter">
<img src="/lupine.js/assets/doc/templates/responsive-starter-ios-3-notes.png" width="220" alt="手机上的 responsive-starter">

见 [布局](../native-components/layout) 和 [导航](../native-components/navigation)。

## 视口

- `index.html` 需要 `<meta name="viewport" content="width=device-width, initial-scale=1">`，否则手机会按桌面宽度显示页面。
- 加上 `viewport-fit=cover` 后，页面会延伸到刘海和圆角下面；用 `padding: env(safe-area-inset-top)`（以及 `-bottom`、`-left`、`-right`）让内容留在安全区域内。
- 要占满手机屏幕的高度，用 `100dvh`，它会随浏览器地址栏变化；`100vh` 不会。

另见：[样式](../essentials/styles)、[主题](../essentials/themes)。
