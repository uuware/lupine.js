# Icons

All icons are SVG paths: there is no icon font.

## Pages and apps: lupine.core/icons

`lupine.core/icons` has the icons of lupine.js (24 x 24, lines). Each icon is an export of its own, so a page or an app contains only the icons it imports.

```tsx
// web pages
import { Icon } from 'lupine.web';
import * as icons from 'lupine.core/icons';

<Icon name={icons.x} onClick={onClose} />;
<Icon name={icons.star} size={20} fill />;
```

```tsx
// apps (and pages made with lupine.native.components)
import { Icon, col } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

<Icon name={icons.star} size={20} color={col('warning')} fill />;
```

- Find a name in the icon browser of the components demo, or in `packages/lupine.core/icons/<category>/*.svg`.
- An icon of the app's own: `{ 'my-icon': '<path data, 24 x 24>' }`, used the same way (`addIcons` gives it a name).
- A new icon of lupine.js: an SVG in `packages/lupine.core/icons/<category>/`, then `npm run icons` in `packages/lupine.core`.

## The admin pages of lupine.api

They use `Icon` of `lupine.api/admin/ui/admin-ui` with the small set in `admin/ui/admin-icons.ts` (SVG bodies, 24 x 24, lines of 2 in the color of the text):

```tsx
import { Icon } from './ui/admin-ui';

<span class='adm-icon-btn' onClick={onEdit} title='Edit'>
  <Icon name='edit' size={16} />
</span>;
```

- `adm-icon-btn`: an icon that is pressed (a pointer, a background on hover; `color-red` for delete).
- An icon that is missing: add its SVG body to `adminIcons`.

## Rules for agents

- Don't use `<i class='...'>` icon classes or icon fonts: they are gone.
- Don't paste raw SVG markup into components: use `Icon` with `lupine.core/icons` (or `adminIcons` in the admin).
- Colors come from `currentColor` (web) or `color` (apps), so icons follow the theme.
