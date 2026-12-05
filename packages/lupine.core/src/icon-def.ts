// An icon: { name: path data } (24 x 24, strokes). Those of lupine.core/icons (one export each, so a page has only
// those that it uses), or the app's own; <Icon name={icons.home} /> of lupine.native.components and lupine.web.components.
export type IconDef = { readonly [name: string]: string };

/** The path data of an icon. */
export const iconData = (icon: IconDef): string => {
  for (const name in icon) return icon[name];
  return '';
};
