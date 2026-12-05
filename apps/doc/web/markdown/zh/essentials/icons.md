---
title: 图标
---

# 图标

`lupine.core/icons` 是 lupine.js 的图标：24 × 24，用线条绘制，网页和应用里完全一样。每个图标是单独的导出，所以页面或应用里只包含它导入的图标。

网页上用 `lupine.web` 的 `Icon`：

```tsx
import { Icon } from 'lupine.web';
import * as icons from 'lupine.core/icons';

const Toolbar = (props: { onClose: () => void }) => (
  <div>
    <Icon name={icons.close} onClick={props.onClose} /> {/* 1em，文字的颜色 */}
    <Icon name={icons.star} size={20} fill />
  </div>
);
```

应用里用 `lupine.native.components` 的 `Icon`：

```tsx
import { Icon, col } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Rating = () => <Icon name={icons.star} size={20} color={col('warning')} fill />;
```

| Prop | 网页（`lupine.web`） | 应用（`lupine.native.components`） |
| --- | --- | --- |
| `name` | 一个图标（`icons.home`） | 一个图标，或交给 `addIcons` 的名字 |
| `size` | 数字（px）或 CSS 尺寸；默认 `1em` | 数字；默认 22 |
| 颜色 | `currentColor`：文字的颜色，用 CSS 设置 | `color`；默认 `col('text')` |
| `fill` | 填充形状 | 填充形状 |
| 其他 | `class`、`style`、`onClick`、`title` 等 SVG 属性 | `style` |

接受图标的组件（`NavBar` 的项、`Row`、按钮 …）接受同样的对象：`icon={icons.home}`。

## 所有图标

```text
alignCenter alignJustify alignLeft alignRight back bell bold calendar camera chat check chevronDown chevronLeft
chevronRight chevronUp circle clearFormat clock close code contrast copy crop download edit eraser error external
eyeOff eye file filter flipHorizontal flipVertical folder frame grid grip heart help highlight hint home image indent
info italic language layerDown layerUp layers link listOrdered list lock logo mail menu merge minus moon more mosaic
move music outdent palette pause paw play plus redo refresh resize restart rotate roundedCorner search select settings
share shield sliders smile sort star strikethrough success sun tag textColor text tone trash trophy underline undo
unlink upload user vibrate volume warning zoomIn zoomOut
```

<img src="/lupine.js/assets/doc/demo/icons.png" width="620" alt="lupine.core/icons 的全部图标">

## 自己的图标

图标是一个 `{ 名字: 路径数据 }` 对象，坐标范围 24 × 24：

```tsx
const mine = { mine: 'M4 4L20 20M20 4L4 20' };

<Icon name={mine} />;
```

`lupine.native.core` 的 `svgToPath(svgText)` 把 SVG 文件里的形状（path、circle、rect、line、polygon …）合成一条路径。Responsive Starter 把自己的图标放在 `app/src/shell/icons.ts`。

应用里，`addIcons` 可以替换同名的图标，组件内部用到的也会一起换掉：

```ts
import { addIcons } from 'lupine.native.components';

addIcons({ check: 'M4 12L10 18L20 6' }); // 应用里所有的对勾，包括复选框和菜单里的
```

只写名字（`<Icon name='home' />`）时，用的是 `addIcons` 里的图标；名字不存在时什么都不显示，并警告一次。

## 网页上的 SVG 文件和图标字体

SVG 文件以文本形式导入；`sanitizeSvgContent` 会去掉其中的脚本和事件处理：

```tsx
import { sanitizeSvgContent } from 'lupine.web';
import logo from './logo.svg';

const Logo = () => <span class='logo' dangerouslySetInnerHTML={sanitizeSvgContent(logo)}></span>;
```

图标字体也可以用，按类名使用：`<i class='ifc-icon ma-close'></i>`。[Icons Font Customization](https://github.com/uuware/icons-font-customization) 可以用你挑选的图标生成字体（woff2、woff、ttf 和 CSS）。`lupine.api` 的管理页面就用这样的字体。
