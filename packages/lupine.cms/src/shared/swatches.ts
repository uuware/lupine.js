// Swatches: named backgrounds of a site (a color or a gradient, in light and in dark) with the text colors on them. A
// box with the style key `swatch: 'sunset'` takes the background, and the texts inside it take its text color; the
// colors $text, $textSecondary, $textTertiary, $separator and $border inside it are those on the swatch (as the GradientView
// of a music app hands its `on` colors down). The site may change them and add its own (SiteInfo.swatches), and have
// palettes: other sets of swatches and colors (SiteInfo.palettes), one of which is shown (local.palette on the device,
// else SiteInfo.palette): the whole site changes with it.

import { contrastText, hexToRgb } from 'lupine.core';
import type { I18nText } from './model';

export interface Swatch {
  label?: I18nText | string;
  /** a color ('#0ea5e9', '$primaryBg') or a gradient ('linear-gradient(135deg, #f97316, #db2777)') */
  light: string;
  /** in dark mode (default: light) */
  dark?: string;
  /** the text on it (default: black or white, by the background) */
  text?: string;
  textDark?: string;
}

export interface Palette {
  label?: I18nText | string;
  /** the colors of the site ($brand …) in this palette */
  colors?: { [name: string]: string | { light?: string; dark?: string } };
  swatches?: { [name: string]: Swatch };
}

const g = (angle: number, ...stops: string[]) => `linear-gradient(${angle}deg, ${stops.join(', ')})`;

/** the swatches every site has: those of the theme, then gradients */
export const BUILTIN_SWATCHES: { [name: string]: Swatch } = {
  primary: { label: 'Primary', light: '$primary', text: '$onPrimary' },
  primarySoft: { label: 'Primary, soft', light: '$primaryBg', text: '$text' },
  // dark: bgSecondary is the page's black there (grouped lists); a box needs to show on the page and on cards
  muted: { label: 'Muted', light: '$bgSecondary', dark: '$separator', text: '$text' },
  elevated: { label: 'Card', light: '$bgElevated', text: '$text' },
  success: { label: 'Success', light: '$successBg', text: '$text' },
  info: { label: 'Info', light: '$infoBg', text: '$text' },
  warning: { label: 'Warning', light: '$warningBg', text: '$text' },
  error: { label: 'Error', light: '$errorBg', text: '$text' },
  ink: { label: 'Ink', light: '#111827', dark: '#f3f4f6' },
  sunset: { label: 'Sunset', light: g(135, '#f97316', '#db2777'), dark: g(135, '#c2410c', '#9d174d') },
  ocean: { label: 'Ocean', light: g(135, '#06b6d4', '#2563eb'), dark: g(135, '#0e7490', '#1e3a8a') },
  forest: { label: 'Forest', light: g(135, '#22c55e', '#0f766e'), dark: g(135, '#15803d', '#134e4a') },
  grape: { label: 'Grape', light: g(135, '#a855f7', '#6366f1'), dark: g(135, '#7e22ce', '#3730a3') },
  peach: { label: 'Peach', light: g(135, '#fed7aa', '#fecdd3'), dark: g(135, '#7c2d12', '#881337') },
  mint: { label: 'Mint', light: g(135, '#d1fae5', '#cffafe'), dark: g(135, '#064e3b', '#164e63') },
  sky: { label: 'Sky', light: g(180, '#e0f2fe', '#f0f9ff'), dark: g(180, '#0c4a6e', '#082f49') },
  rose: { label: 'Rose', light: g(135, '#fb7185', '#e11d48'), dark: g(135, '#be123c', '#881337') },
  gold: { label: 'Gold', light: g(135, '#fde68a', '#f59e0b'), dark: g(135, '#b45309', '#78350f') },
  night: { label: 'Night', light: g(160, '#1e293b', '#0f172a'), dark: g(160, '#0f172a', '#020617') },
  aurora: { label: 'Aurora', light: g(120, '#22d3ee', '#a78bfa', '#f472b6'), dark: g(120, '#0891b2', '#7c3aed', '#be185d') },
  candy: { label: 'Candy', light: g(90, '#fbcfe8', '#ddd6fe', '#bae6fd'), dark: g(90, '#831843', '#4c1d95', '#0c4a6e') },
  lava: { label: 'Lava', light: g(135, '#ef4444', '#f59e0b'), dark: g(135, '#991b1b', '#92400e') },
  ice: { label: 'Ice', light: g(135, '#f8fafc', '#dbeafe'), dark: g(135, '#1e293b', '#1e3a8a') },
  sand: { label: 'Sand', light: g(135, '#fef3c7', '#fde68a'), dark: g(135, '#422006', '#713f12') },
  slate: { label: 'Slate', light: g(135, '#64748b', '#334155'), dark: g(135, '#334155', '#0f172a') },
  neon: { label: 'Neon', light: g(90, '#00ffff', '#ddf124', '#ff00ff'), dark: g(90, '#06b6d4', '#a3e635', '#d946ef'), text: '#111111', textDark: '#ffffff' },
};

/** the colors of a gradient, or the color */
export const stopsOf = (v: string): string[] => {
  if (!/gradient\(/.test(v)) return [v];
  return (v.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) || []).map((c) => (c.startsWith('rgb') ? rgbText(c) : c));
};
const rgbText = (c: string) => {
  const [r, g2, b] = (c.match(/[\d.]+/g) || []).map(Number);
  return '#' + [r, g2, b].map((x) => Math.max(0, Math.min(255, Math.round(x || 0))).toString(16).padStart(2, '0')).join('');
};
export const isGradient = (v: string) => /gradient\(/.test(v);

/** the middle of a background: its color, or the mix of a gradient's colors */
export const middleColor = (v: string): string => {
  const stops = stopsOf(v).filter((c) => c.startsWith('#'));
  if (!stops.length) return '#808080';
  let r = 0, gg = 0, b = 0;
  for (const c of stops) {
    const x = hexToRgb(c);
    r += x.r;
    gg += x.g;
    b += x.b;
  }
  const n = stops.length;
  return `#${[r / n, gg / n, b / n].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
};

/** the swatches of a site in a palette: built in, the site's, the palette's */
export const swatchesOf = (site: { swatches?: { [n: string]: Swatch }; palettes?: { [n: string]: Palette } } | undefined, palette?: string): { [name: string]: Swatch } => ({
  ...BUILTIN_SWATCHES,
  ...(site?.swatches || {}),
  ...((palette && site?.palettes?.[palette]?.swatches) || {}),
});

/** what a box with a swatch is painted with: a value is a color or a gradient, or '$name' (the caller resolves it) */
export interface SwatchLook {
  /** a color ('#…' or '$name') for backgroundColor, else undefined */
  color?: string;
  /** a gradient for backgroundImage */
  image?: string;
  text: string;
  /** the second and third text, the lines: from the text (with less of it) */
  textSecondary: string;
  textTertiary: string;
  separator: string;
}

/** a swatch in light or dark; resolve: '$name' → '#…' (theme or site colors), to work out the text */
export const swatchLook = (s: Swatch, dark: boolean, resolve: (v: string) => string = (v) => v): SwatchLook => {
  const raw = (dark ? s.dark : undefined) ?? s.light;
  const bg = raw[0] === '$' ? resolve(raw) : raw;
  const ownText = dark ? s.textDark ?? s.text : s.text;
  const text = ownText ? (ownText[0] === '$' ? resolve(ownText) : ownText) : contrastText(middleColor(bg), '#ffffff', '#111111');
  const on = text.startsWith('#') ? text : '#111111';
  const fade = (a: number) => `${on.slice(0, 7)}${Math.round(a * 255).toString(16).padStart(2, '0')}`;
  return {
    ...(isGradient(bg) ? { image: bg } : { color: bg }),
    text,
    textSecondary: fade(0.78),
    textTertiary: fade(0.58),
    separator: fade(0.18),
  };
};

const NAME = /^[A-Za-z][\w-]{0,39}$/;
const checkSwatchMap = (m: unknown, where: string): string => {
  if (m === undefined) return '';
  if (!m || typeof m !== 'object' || Array.isArray(m)) return `${where}: an object of swatches is needed`;
  for (const [n, s] of Object.entries(m as object)) {
    if (!NAME.test(n)) return `${where}: "${n}" is not a name (letters, digits, - and _)`;
    if (!s || typeof s !== 'object' || typeof (s as Swatch).light !== 'string' || !(s as Swatch).light.trim()) return `${where}.${n}: "light" (a color or a gradient) is needed`;
    for (const k of ['dark', 'text', 'textDark'] as const) if ((s as Swatch)[k] !== undefined && typeof (s as Swatch)[k] !== 'string') return `${where}.${n}.${k}: a color is needed`;
  }
  return '';
};

/** what is wrong with the swatches and palettes of a site ('' when nothing) */
export const checkSwatches = (site: { swatches?: unknown; palettes?: unknown; palette?: unknown }): string => {
  const e = checkSwatchMap(site.swatches, 'swatches');
  if (e) return e;
  const p = site.palettes;
  if (p !== undefined) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return 'palettes: an object of palettes is needed';
    for (const [n, v] of Object.entries(p as object)) {
      if (!NAME.test(n)) return `palettes: "${n}" is not a name (letters, digits, - and _)`;
      if (!v || typeof v !== 'object' || Array.isArray(v)) return `palettes.${n}: an object is needed`;
      const c = (v as Palette).colors;
      if (c !== undefined && (!c || typeof c !== 'object' || Array.isArray(c))) return `palettes.${n}.colors: an object of colors is needed`;
      const e2 = checkSwatchMap((v as Palette).swatches, `palettes.${n}.swatches`);
      if (e2) return e2;
    }
  }
  if (site.palette !== undefined && site.palette !== '' && (typeof site.palette !== 'string' || !(p as any)?.[site.palette])) return `palette: "${String(site.palette)}" is not one of the palettes`;
  return '';
};
