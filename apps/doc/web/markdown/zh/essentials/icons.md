---
title: 图标
---

# 图标

`lupine.core/icons` 是 lupine.js 的图标：共 538 个，24 × 24，用线条绘制，网页和应用里完全一样。每个图标是单独的导出，所以页面或应用里只包含它导入的图标。

网页上用 `lupine.web` 的 `Icon`：

```tsx
import { Icon } from 'lupine.web';
import * as icons from 'lupine.core/icons';

const Toolbar = (props: { onClose: () => void }) => (
  <div>
    <Icon name={icons.x} onClick={props.onClose} /> {/* 1em，文字的颜色 */}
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
| `size` | `xs` 14、`sm` 18、`md` 22、`lg` 28、`xl` 36，数字（px）或 CSS 尺寸；默认 `1em` | 同样的名字或数字；默认 `md`（22） |
| 颜色 | `color`，或 `currentColor`：文字的颜色 | `color`；默认 `col('text')` |
| 其他 | `class`、`style`、`onClick`、`title` 等 SVG 属性 | `style`、`testID` |

两边的样式和动画完全一样：

| Prop | 作用 |
| --- | --- |
| `strokeWidth` | `thin` 1.5、`regular` 2（默认）、`bold` 2.5，或数字 |
| `fill` | 填充形状（实心的心、星） |
| `duotone` | 双色：线条下面用同色浅浅地填充 |
| `gradient`、`gradientAngle` | 线条的渐变色（`['#ff5f6d', '#ffc371']`）和角度（默认 135） |
| `rotate`、`flipH`、`flipV` | 旋转角度、水平/垂直镜像 |
| `glow`、`shadow` | 发光（true 或颜色）、下方阴影 |
| `frame`、`frameColor`、`frameBorder`、`framePadding` | 放在圆形 `circle`、方形 `square` 或圆角方形 `rounded` 里 |
| `badge`、`badgeColor` | 右上角的角标：小圆点（`true`）、数字（超过 99 显示 99+）或短文字 |
| `animation` | `spin`、`pulse`、`beat`、`beatFade`、`fade`、`bounce`、`shake`、`wiggle`、`ring`、`flip`、`rays` |
| `duration`、`delay`、`iterations`、`reverse`、`paused` | 动画的时长、延迟、次数、反向、暂停；系统设置“减少动态效果”时都不动 |

```tsx
import { Icon, IconStack } from 'lupine.native.components'; // 或 lupine.web
import * as icons from 'lupine.core/icons';

<Icon name={icons.bell} size='lg' badge={3} />
<Icon name={icons.heart} size='xl' gradient={['#ff5f6d', '#ffc371']} animation='beat' />
<Icon name={icons.check} frame='circle' frameColor='#2f9e44' color='#fff' strokeWidth='bold' />
<IconStack size={36} layers={[{ name: icons.file }, { name: icons.plus, size: 16, place: 'bottom-right', frame: 'circle' }]} />
```

`IconStack` 把几个图标叠在一起：每一层是一个 `Icon` 的属性，加上位置 `place`（`center`、`top-left`、`bottom-right` …）和偏移 `offset`。

接受图标的组件（`NavBar` 的项、`Row`、按钮 …）接受同样的对象：`icon={icons.home}`。

## 所有图标

共 538 个，分 22 类：箭头、界面、操作、状态、文字编辑、设计、文件、媒体、音乐、通讯、人物、设备、开发、图表、时间、购物、地图与出行、天气与自然、生活、游戏、形状，以及 Lupine 标志。全部是为 lupine.js 统一绘制的：24 × 24，四周留 2 px，线宽 2，圆头圆角，只有轮廓线。

**图标浏览器**里可以看到全部图标：按名字或同义词搜索（搜 `close` 能找到 `x`），按类别切换，点一个图标就显示它的代码，以及细线、粗线、双色、渐变、圆框几种样子。它是 [/demo](/lupine.js/demo) 和原生 demo 应用里 Icons 组的第一个示例。

<img src="/lupine.js/assets/doc/demo/icon-browser.png" width="320" alt="图标浏览器">

名字描述图标画的是什么，用 kebab-case；导出名是对应的 camelCase（`arrow-left` → `icons.arrowLeft`）：

- `circle-*` 是放在圆里的图形（`circle-check`、`circle-x`、`circle-help`），`square-*` 是放在圆角方框里（`square-pen`、`square-check`）。
- `*-plus`、`*-minus`、`*-check`、`*-x`、`*-search`、`*-cog`、`*-pen`、`*-lock`：物体加一个小标记（`user-plus`、`file-check`、`folder-search`）。
- `*-off`：物体加一道斜线（`eye-off`、`bell-off`、`wifi-off`）；`-up` `-down` `-left` `-right`：同一个图形转了方向。

<img src="/lupine.js/assets/doc/demo/icons.png" width="620" alt="lupine.core/icons 的全部图标（按类别）">

以前版本的名字和现在对应的图标：

| 以前 | 现在 | 以前 | 现在 |
| --- | --- | --- | --- |
| `back` | `chevronLeft` | `layerUp` / `layerDown` | `bringForward` / `sendBackward` |
| `close` | `x` | `logo` | `lupine` |
| `edit` | `pencil` | `more` | `ellipsis` |
| `chat` | `messageCircle` | `paw` | `pawPrint` |
| `success` / `error` | `circleCheck` / `circleX` | `refresh` | `refreshCw` |
| `warning` | `triangleAlert` | `restart` / `rotate` | `rotateCcw` / `rotateCw` |
| `help` / `hint` | `circleHelp` / `lightbulb` | `resize` | `expand` |
| `external` | `externalLink` | `select` | `squareDashed` |
| `language` | `languages` | `share` | `shareNodes`（现在的 `share` 是方框加箭头） |
| `clearFormat` | `removeFormatting` | `sliders` | `slidersHorizontal` |
| `highlight` | `highlighter` | `sort` | `arrowUpDown` |
| `grip` | `gripVertical` | `text` / `tone` | `type` / `audioWaveform` |
| `volume` | `volume2`（现在的 `volume` 是只有喇叭） | | |

`lupine.core/icon-catalog` 的 `iconCatalog` 是所有类别、各自的图标和搜索用的同义词，可以用来做自己的图标浏览器；只显示图标的应用不需要它。

图标本身是 lupine.core 里的 `icons/<类别>/<名字>.svg`。改动后在那里运行 `npm run icons`，生成 `src/icon-set.ts` 和 `src/icon-catalog.ts`；`node scripts/icon-check.mjs` 检查是否符合规范，`node scripts/icon-sheet.mjs icons/<类别> --out=sheet.png` 生成一张总表方便查看。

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
