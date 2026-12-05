---
title: Icons
---

# Icons

`lupine.core/icons` has the icons of lupine.js: 24 × 24, drawn with strokes, the same on the web and in apps. Each icon is an export of its own, so a page or an app contains only the icons it imports.

On the web, `Icon` of `lupine.web`:

```tsx
import { Icon } from 'lupine.web';
import * as icons from 'lupine.core/icons';

const Toolbar = (props: { onClose: () => void }) => (
  <div>
    <Icon name={icons.close} onClick={props.onClose} /> {/* 1em, the color of the text */}
    <Icon name={icons.star} size={20} fill />
  </div>
);
```

In apps, `Icon` of `lupine.native.components`:

```tsx
import { Icon, col } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Rating = () => <Icon name={icons.star} size={20} color={col('warning')} fill />;
```

| Prop | Web (`lupine.web`) | Apps (`lupine.native.components`) |
| --- | --- | --- |
| `name` | an icon (`icons.home`) | an icon, or a name given to `addIcons` |
| `size` | number (px) or CSS size; default `1em` | number; default 22 |
| color | `currentColor`: the color of the text, set it with CSS | `color`; default `col('text')` |
| `fill` | fill the shape | fill the shape |
| others | `class`, `style`, `onClick`, `title` and other SVG attributes | `style` |

Components that take an icon (`NavBar` items, `Row`, buttons ...) take the same objects: `icon={icons.home}`.

## The icons

```text
alignCenter alignJustify alignLeft alignRight back bell bold calendar camera chat check chevronDown chevronLeft
chevronRight chevronUp circle clearFormat clock close code contrast copy crop download edit eraser error external
eyeOff eye file filter flipHorizontal flipVertical folder frame grid grip heart help highlight hint home image indent
info italic language layerDown layerUp layers link listOrdered list lock logo mail menu merge minus moon more mosaic
move music outdent palette pause paw play plus redo refresh resize restart rotate roundedCorner search select settings
share shield sliders smile sort star strikethrough success sun tag textColor text tone trash trophy underline undo
unlink upload user vibrate volume warning zoomIn zoomOut
```

<img src="/lupine.js/assets/doc/demo/icons.png" width="620" alt="All icons of lupine.core/icons">

## Icons of your own

An icon is an object `{ name: path data }` for a 24 × 24 box:

```tsx
const mine = { mine: 'M4 4L20 20M20 4L4 20' };

<Icon name={mine} />;
```

`svgToPath(svgText)` of `lupine.native.core` turns the shapes of an SVG file (path, circle, rect, line, polygon ...) into one path. Responsive Starter keeps its own icons in `app/src/shell/icons.ts`.

In apps, `addIcons` puts an icon in place of one of the same name, also inside the components:

```ts
import { addIcons } from 'lupine.native.components';

addIcons({ check: 'M4 12L10 18L20 6' }); // every check mark of the app, also in checkboxes and menus
```

A name alone (`<Icon name='home' />`) is one that `addIcons` has; an unknown name shows nothing and warns once.

## SVG files and icon fonts on the web

An SVG file is imported as text; `sanitizeSvgContent` removes scripts and event handlers from it:

```tsx
import { sanitizeSvgContent } from 'lupine.web';
import logo from './logo.svg';

const Logo = () => <span class='logo' dangerouslySetInnerHTML={sanitizeSvgContent(logo)}></span>;
```

An icon font works as well, by class names: `<i class='ifc-icon ma-close'></i>`. [Icons Font Customization](https://github.com/uuware/icons-font-customization) makes one from the icons you pick (woff2, woff, ttf, and the CSS). The admin pages of `lupine.api` use such a font.
