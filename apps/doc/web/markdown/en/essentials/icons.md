---
title: Icons
---

# Icons

`lupine.core/icons` has the icons of lupine.js: 538 of them, 24 × 24, drawn with lines, the same on the web and in apps. Each icon is an export of its own, so a page or an app contains only the icons it imports.

On the web, `Icon` of `lupine.web`:

```tsx
import { Icon } from 'lupine.web';
import * as icons from 'lupine.core/icons';

const Toolbar = (props: { onClose: () => void }) => (
  <div>
    <Icon name={icons.x} onClick={props.onClose} /> {/* 1em, the color of the text */}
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
| `size` | `xs` 14, `sm` 18, `md` 22, `lg` 28, `xl` 36, a number (px) or a CSS size; default `1em` | the same names or a number; default `md` (22) |
| color | `color`, or `currentColor`: the color of the text | `color`; default `col('text')` |
| others | `class`, `style`, `onClick`, `title` and other SVG attributes | `style`, `testID` |

Both take the same looks and motions:

| Prop | What it does |
| --- | --- |
| `strokeWidth` | `thin` 1.5, `regular` 2 (default), `bold` 2.5, or a number |
| `fill` | fills the shape (a solid heart or star); what is inside its outline (the cross of circle-plus, the dots of message-circle-more) is cut out, so it shows what is under the icon. An icon without an outline (arrow-up-down) is cut out of a circle |
| `duotone` | the shape filled lightly under its line, in the same color |
| `gradient`, `gradientAngle` | colors along the line (`['#ff5f6d', '#ffc371']`), at an angle (default 135) |
| `rotate`, `flipH`, `flipV` | turned by degrees, mirrored |
| `glow`, `shadow` | a glow (true or a color), a shadow below |
| `frame`, `frameColor`, `frameBorder`, `framePadding` | in a `circle`, `square` or `rounded` square |
| `badge`, `badgeColor` | a dot (`true`), a number (over 99: 99+) or a short text at the top right |
| `animation` | `spin`, `pulse`, `beat`, `beatFade`, `fade`, `bounce`, `shake`, `wiggle`, `ring`, `flip`, `rays` |
| `duration`, `delay`, `iterations`, `reverse`, `paused` | how it moves; nothing moves when the system asks for less motion |

```tsx
import { Icon, IconStack } from 'lupine.native.components'; // or lupine.web
import * as icons from 'lupine.core/icons';

<Icon name={icons.bell} size='lg' badge={3} />
<Icon name={icons.heart} size='xl' gradient={['#ff5f6d', '#ffc371']} animation='beat' />
<Icon name={icons.check} frame='circle' frameColor='#2f9e44' color='#fff' strokeWidth='bold' />
<IconStack size={36} layers={[{ name: icons.file }, { name: icons.plus, size: 16, place: 'bottom-right', frame: 'circle' }]} />
```

`IconStack` lays icons over each other: each layer is the props of an `Icon` with a `place` (`center`, `top-left`, `bottom-right` …) and an `offset`.

Components that take an icon (`NavBar` items, `Row`, buttons ...) take the same objects: `icon={icons.home}`.

## The icons

538 icons in 22 categories: arrows, interface, actions, status, text, design, files, media, music, communication, people, devices, development, charts, time, shopping, maps & travel, weather & nature, life, games, shapes, and the Lupine logo. All of them are drawn for lupine.js in one style: a 24 × 24 box with 2 px free around the drawing, lines of 2 with round ends and corners, outlines only.

The **icon browser** shows them all: search by name or by words (`close` finds `x`), pick a category, press an icon to see its code and how it looks thin, bold, in two tones, in a gradient and in a circle. It is the first example of the group Icons in [/demo](/lupine.js/demo) and in the native demo app.

<img src="/lupine.js/assets/doc/demo/icon-browser.png" width="320" alt="The icon browser">

A name says what the icon shows, in kebab-case; the export is the same in camelCase (`arrow-left` → `icons.arrowLeft`):

- `circle-*` is the shape in a circle (`circle-check`, `circle-x`, `circle-help`), `square-*` in a rounded square (`square-pen`, `square-check`).
- `*-plus`, `*-minus`, `*-check`, `*-x`, `*-search`, `*-cog`, `*-pen`, `*-lock`: the object with a small mark (`user-plus`, `file-check`, `folder-search`).
- `*-off`: the object crossed out (`eye-off`, `bell-off`, `wifi-off`); `-up` `-down` `-left` `-right`: one drawing turned.

<img src="/lupine.js/assets/doc/demo/icons.png" width="620" alt="All icons of lupine.core/icons by category">

The names of earlier versions, and their icon now:

| Before | Now | Before | Now |
| --- | --- | --- | --- |
| `back` | `chevronLeft` | `layerUp` / `layerDown` | `bringForward` / `sendBackward` |
| `close` | `x` | `logo` | `lupine` |
| `edit` | `pencil` | `more` | `ellipsis` |
| `chat` | `messageCircle` | `paw` | `pawPrint` |
| `success` / `error` | `circleCheck` / `circleX` | `refresh` | `refreshCw` |
| `warning` | `triangleAlert` | `restart` / `rotate` | `rotateCcw` / `rotateCw` |
| `help` / `hint` | `circleHelp` / `lightbulb` | `resize` | `expand` |
| `external` | `externalLink` | `select` | `squareDashed` |
| `language` | `languages` | `share` | `shareNodes` (`share` is now the box with an arrow) |
| `clearFormat` | `removeFormatting` | `sliders` | `slidersHorizontal` |
| `highlight` | `highlighter` | `sort` | `arrowUpDown` |
| `grip` | `gripVertical` | `text` / `tone` | `type` / `audioWaveform` |
| `volume` | `volume2` (`volume` is now the speaker alone) | | |

`iconCatalog` of `lupine.core/icon-catalog` has the categories with their icons and the words to search by, for a browser of your own; an app that only shows icons doesn't need it.

The icons are the files `icons/<category>/<name>.svg` of lupine.core. After a change, `npm run icons` there makes `src/icon-set.ts` and `src/icon-catalog.ts`; `node scripts/icon-check.mjs` checks the style, `node scripts/icon-sheet.mjs icons/<category> --out=sheet.png` draws a sheet to look at.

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

## SVG files on the web

An SVG file is imported as text; `sanitizeSvgContent` removes scripts and event handlers from it:

```tsx
import { sanitizeSvgContent } from 'lupine.web';
import logo from './logo.svg';

const Logo = () => <span class='logo' dangerouslySetInnerHTML={sanitizeSvgContent(logo)}></span>;
```

An SVG of others (uploaded, imported) that goes into a page: `sanitizeSvgContent(svg, { inline: true })`. It has no `<style>` and no classes then, which would change the page around it.
