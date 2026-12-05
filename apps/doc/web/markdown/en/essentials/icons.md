---
title: Icons
---

# Icons

`Icon` of lupine.web shows an icon of `lupine.core/icons` (24 × 24, strokes), the same icons as in native apps. A page has only the icons that it imports:

```tsx
import { Icon } from 'lupine.web';
import * as icons from 'lupine.core/icons';

<Icon name={icons.close} onClick={close} />   // 1em, the color of the text
<Icon name={icons.star} size={20} fill />
const mine = { mine: 'M4 4L20 20' };          // an icon of your own: path data
<Icon name={mine} class='big' />
```

An icon font works as well, by class names: `<i class='ifc-icon ma-close'></i>`. [Icons Font Customization](https://github.com/uuware/icons-font-customization) makes one: pick what you need from more than 78,000 free icons and get a font (woff2, woff, ttf) and CSS with nothing else in it.

An SVG file is imported as text; `sanitizeSvgContent` leaves out scripts and event handlers:

```tsx
import { sanitizeSvgContent } from 'lupine.web';
import logo from './logo.svg';

const Logo = () => <span class='logo' dangerouslySetInnerHTML={sanitizeSvgContent(logo)}></span>;
```

In native apps see [Icons](../native/canvas).
