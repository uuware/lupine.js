// The color of a site in the controls of lupine.native.components (buttons, links, the active tab, a focused input),
// which take it from the theme: the theme's primary color replaced, in light and in dark. The blocks of the CMS take
// '$primary' from the site's colors already (SiteInfo.colors.primary); this makes the rest follow.
//
// An app calls it once, before anything is shown (app.tsx): setAccent('#b45309', '#f59e0b').
import { blendColor, contrastText } from 'lupine.core';
import { addThemes, themes } from 'lupine.native.components';
import type { Theme } from 'lupine.native.components';

const accented = (t: Theme, primary: string): Theme => {
  const soft = blendColor(t.c.bg, primary, 0.15);
  return {
    ...t,
    c: { ...t.c, primary, onPrimary: contrastText(primary), primaryBg: soft, selected: soft, link: primary, tabActive: primary, inputBorderFocus: primary },
  };
};

/** the accent of the light themes, and of the dark ones (default: the same) */
export const setAccent = (light: string, dark = light) => {
  const list: { [name: string]: Theme } = {};
  for (const [name, t] of Object.entries(themes)) list[name] = accented(t, t.mode === 'dark' ? dark : light);
  addThemes(list);
};
