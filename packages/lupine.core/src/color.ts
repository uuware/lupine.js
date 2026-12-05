// Colors as '#rgb', '#rrggbb' or '#rrggbbaa', for lupine.web and lupine.native alike (themes, charts, pickers).

export type RGBA = { r: number; g: number; b: number; a: number };

/** '#1677ff' -> { r: 22, g: 119, b: 255, a: 1 }; '#rgb' and '#rrggbbaa', too. Not a color: black. */
export const hexToRgb = (hex: string): RGBA => {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  if (Number.isNaN(n)) return { r: 0, g: 0, b: 0, a: 1 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a };
};

const hex2 = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');

/** { r, g, b, a } -> '#rrggbb', or '#rrggbbaa' when a < 1 */
export const rgbToHex = ({ r, g, b, a = 1 }: Partial<RGBA> & { r: number; g: number; b: number }) =>
  '#' + hex2(r) + hex2(g) + hex2(b) + (a < 1 ? hex2(a * 255) : '');

/** `a` mixed towards `b` by `t` (0: a, 1: b); with alpha: that opacity. blendColor(bg, text, 0.1): a line on bg. */
export const blendColor = (a: string, b: string, t: number, alpha?: number): string => {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  const mix = (p: number, q: number) => p + (q - p) * t;
  return rgbToHex({ r: mix(x.r, y.r), g: mix(x.g, y.g), b: mix(x.b, y.b), a: alpha ?? mix(x.a, y.a) });
};

/** the same color with another opacity */
export const withAlpha = (c: string, alpha: number) => rgbToHex({ ...hexToRgb(c), a: alpha });

/** WCAG relative luminance, 0..1 */
export const luminance = (c: string) => {
  const { r, g, b } = hexToRgb(c);
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

export const isDark = (c: string) => luminance(c) < 0.4;

/** a readable text color on a background */
export const contrastText = (bg: string, light = '#ffffff', dark = '#111111') => (isDark(bg) ? light : dark);
