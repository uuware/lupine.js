// The icons (24 x 24, strokes). Those of lupine are in lupine.core/icons (the same on a site of lupine.web), one
// export each, so a page has only those that it uses:
//   import * as icons from 'lupine.core/icons';
//   <Icon name={icons.home} />          the app's own: const mine = { mine: 'M4 4L20 20' };  <Icon name={mine} />
// addIcons({ check: 'M…' }) puts another icon in place of one of that name, also in the controls. A name alone
// (<Icon name='home' />) is one that addIcons has.

import type { IconDef } from 'lupine.core';

export type { IconDef };
/** a name of addIcons, or an icon */
export type IconName = string | IconDef;

const paths: { [name: string]: string } = {};
const warned = new Set<string>();

/** Icons by name, over those of the same name. */
export const addIcons = (...lists: IconDef[]) => {
  for (const list of lists)
    for (const name in list) {
      if (list[name].startsWith('<')) console.warn(`addIcons: "${name}" is svg; svgToPath of lupine.native.core makes its path data`);
      paths[name] = list[name];
    }
};

/** The path data of an icon: one that addIcons has, or the icon itself. */
export const iconPath = (icon: IconName | null | undefined): string => {
  if (!icon) return '';
  if (typeof icon === 'object') {
    for (const name in icon) return paths[name] ?? icon[name];
    return '';
  }
  const path = paths[icon];
  if (path === undefined && !warned.has(icon)) {
    warned.add(icon);
    console.warn(`Icon "${icon}" is not there: addIcons(icons.${icon.replace(/-(\w)/g, (_, c) => c.toUpperCase())}) (import * as icons from 'lupine.core/icons'), or an icon of the app`);
  }
  return path ?? '';
};
