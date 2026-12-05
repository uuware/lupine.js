import { iconData, IconDef } from 'lupine.core';

/**
 * An icon of lupine.core/icons as HTML, for what is made as HTML or with document.createElement (the toolbars of the
 * editors), where <Icon> of lupine.web can't be used: the same SVG, in the color of the text (currentColor).
 *   button.innerHTML = iconHtml(icons.bold);
 */
export const iconHtml = (icon: IconDef, size = 20) =>
  `<svg class="ln-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${iconData(icon)}"/></svg>`;
