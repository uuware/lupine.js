import { addThemes, blendColor, themes } from 'lupine.native.components';
import { shop } from '../shop.config';

// The buttons, chips and tabs in the color of the shop (shop.color), on the light and the dark theme;
// on dark a little lighter, so that it stands out.
const tint = (base: (typeof themes)['light'], primary: string) => ({ ...base, c: { ...base.c, primary, primaryBg: blendColor(base.c.bg, primary, 0.15), link: primary, tabActive: primary } });
addThemes({
  light: tint(themes.light, shop.color),
  dark: tint(themes.dark, blendColor(shop.color, '#ffffff', 0.25)),
});
