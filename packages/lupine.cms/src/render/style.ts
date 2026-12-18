// The style of a node (StyleSet: by width) as a style of lupine.native. A key set for one width only is a media()
// value (css rules in the page that the server renders, the window's width elsewhere); a value '$name' is a color of
// the theme (col: it follows light and dark) or of the site (SiteInfo.colors).
//
// Texts take the text keys (color, fontSize …) of the boxes around them, as on a web page: a container hands its text
// keys down (inherit), and the Text, Heading, Button … blocks put them under their own.

import { media, Style, TextStyle } from 'lupine.native.core';
import { lightColors, theme, ThemeColors } from 'lupine.native.components';
import { BREAKPOINTS, Breakpoint, SiteInfo, StyleProps, StyleSet, Visibility } from '../shared/model';
import { swatchesOf, swatchLook, SwatchLook } from '../shared/swatches';
import { localState } from './local';

export const TEXT_KEYS = new Set([
  'color', 'fontSize', 'fontWeight', 'fontStyle', 'fontFamily', 'lineHeight', 'letterSpacing', 'textDecorationLine', 'textAlign', 'textGradient',
]);
/** what a text takes from the boxes around it (not textGradient, which paints a background) */
const INHERITED = new Set(['color', 'fontSize', 'fontWeight', 'fontStyle', 'fontFamily', 'lineHeight', 'letterSpacing', 'textAlign']);

/** the value of a key where no width sets it (a key set from a wider step only: below it this one) */
const DEFAULTS: { [key: string]: string | number } = {
  display: 'flex', flexDirection: 'column', flexWrap: 'nowrap', justifyContent: 'flex-start', alignItems: 'stretch', alignSelf: 'auto',
  flex: 0, flexGrow: 0, flexShrink: 0, flexBasis: 'auto', gap: 0,
  width: 'auto', height: 'auto', minWidth: 0, minHeight: 0, maxWidth: '100%', maxHeight: 100000,
  margin: 0, marginTop: 0, marginRight: 0, marginBottom: 0, marginLeft: 0, marginHorizontal: 0, marginVertical: 0,
  padding: 0, paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0, paddingHorizontal: 0, paddingVertical: 0,
  position: 'relative', top: 'auto', right: 'auto', bottom: 'auto', left: 'auto', zIndex: 0, overflow: 'visible',
  opacity: 1, scale: 1, rotate: 0, translateX: 0, translateY: 0,
  backgroundColor: 'transparent', backgroundImage: 'none', boxShadow: 'none',
  borderWidth: 0, borderTopWidth: 0, borderRightWidth: 0, borderBottomWidth: 0, borderLeftWidth: 0, borderColor: 'transparent', borderRadius: 0,
  borderTopLeftRadius: 0, borderTopRightRadius: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0,
  color: '$text', fontSize: 14, fontWeight: 'normal', fontStyle: 'normal', lineHeight: 0, letterSpacing: 0, textDecorationLine: 'none', textAlign: 'left',
};

const themeNames = new Set(Object.keys(lightColors));

/** the palette shown: chosen on the device (local.palette), else the site's */
export const paletteOf = (site?: SiteInfo): string | undefined => {
  if (!site?.palettes) return undefined;
  const own = localState().palette;
  return typeof own === 'string' && site.palettes[own] ? own : site.palette;
};

const pairValue = (own: unknown) => {
  if (typeof own === 'string') return own;
  const pair = own as { light?: string; dark?: string };
  return theme().mode === 'dark' ? pair.dark ?? pair.light : pair.light ?? pair.dark;
};

/** a color of the theme or of the site ('$primary', '$brand'), else the value itself; site colors may differ in dark
 *  and in a palette; on: the colors on a swatch around ($text, $textSecondary … are those on it) */
export const colorValue = (v: unknown, site?: SiteInfo, on?: () => SwatchLook | null): unknown => {
  if (typeof v !== 'string' || v[0] !== '$') return v;
  const name = v.slice(1);
  if (on && ON_KEYS.has(name)) {
    const plain = colorValue(v, site);
    return () => {
      const look = on();
      return look ? look[name === 'border' ? 'separator' : (name as keyof SwatchLook)] : typeof plain === 'function' ? plain() : plain;
    };
  }
  if (site?.palettes && Object.values(site.palettes).some((p) => p.colors?.[name] !== undefined)) {
    return () => {
      const p = paletteOf(site);
      const own = (p && site.palettes![p]?.colors?.[name]) ?? site.colors?.[name];
      if (own !== undefined) return pairValue(own);
      return themeNames.has(name) ? theme().c[name as keyof ThemeColors] : undefined;
    };
  }
  const own = site?.colors?.[name];
  if (typeof own === 'string') return own;
  if (own && typeof own === 'object') return () => pairValue(own);
  if (themeNames.has(name)) return () => theme().c[name as keyof ThemeColors];
  return undefined;
};
/** the colors that are those of a swatch inside it */
const ON_KEYS = new Set(['text', 'textSecondary', 'textTertiary', 'separator', 'border']);

/** a color now: '$name' resolved (theme, site, palette), else the value */
export const colorNow = (v: string, site?: SiteInfo): string => {
  const c = colorValue(v, site);
  return String((typeof c === 'function' ? c() : c) ?? v);
};

/** the look of a swatch by its name now (light or dark, the palette); null: none. 'sunset/night': sunset in light
 *  mode, night in dark mode (a swatch for each theme, as a music app's cards) */
export const swatchNow = (name: unknown, site?: SiteInfo): SwatchLook | null => {
  if (typeof name !== 'string' || !name) return null;
  const dark = theme().mode === 'dark';
  const slash = name.indexOf('/');
  const own = slash < 0 ? name : (dark ? name.slice(slash + 1) : name.slice(0, slash)).trim();
  if (!own) return null;
  const s = swatchesOf(site, paletteOf(site))[own];
  return s ? swatchLook(s, dark, (v) => colorNow(v, site)) : null;
};

/** a box painted with a swatch: its background, its text, and the colors on it for the nodes inside */
export const swatchStyle = (name: () => unknown, site?: SiteInfo) => {
  const look = () => swatchNow(name(), site);
  return {
    view: { backgroundColor: () => look()?.color ?? 'transparent', backgroundImage: () => look()?.image ?? 'none' } as Style<TextStyle>,
    text: { color: () => look()?.text } as Style<TextStyle>,
    on: look,
  };
};

/** '16' → 16 (what a text field gives); '50%', 'auto', '#fff' stay */
const plain = (v: string | number): string | number => (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : v);

/** a value with {{ }} (fontSize '{{ local.size ?? 16 }}'): the text it gives now, followed by the style */
export type LiveText = (text: string) => () => string;

const valueOf = (key: string, v: string | number | undefined, site?: SiteInfo, live?: LiveText, on?: () => SwatchLook | null): unknown => {
  if (v === undefined || v === '') return undefined;
  if (typeof v === 'string' && v.includes('{{') && live) {
    const read = live(v);
    return () => {
      const x = read();
      if (x === '' || x === undefined) return DEFAULTS[key];
      if (x[0] === '$') {
        const c = colorValue(x, site, on);
        return typeof c === 'function' ? c() : c;
      }
      return plain(x);
    };
  }
  if (key === 'lineHeight' && (v === 0 || v === '0')) return undefined;
  if (typeof v === 'string' && v[0] === '$') return colorValue(v, site, on);
  return plain(v);
};

export interface NodeStyle {
  /** of the box */
  view: Style<TextStyle>;
  /** the text keys of the node itself */
  text: Style<TextStyle>;
  /** the node has a swatch: the colors on it, for the nodes inside */
  on?: () => SwatchLook | null;
}

/**
 * A StyleSet as styles of lupine.native: each key either a value or a media() of the widths that set it. defaults:
 * the block's own values (under the node's), visible: shown or not by width.
 */
export const toStyle = (set: StyleSet | undefined, opts: { site?: SiteInfo; defaults?: StyleSet; visible?: Visibility; live?: LiveText; on?: () => SwatchLook | null } = {}): NodeStyle => {
  const out: NodeStyle = { view: {}, text: {} };
  const by: { [b in Breakpoint]?: StyleProps } = {};
  for (const b of BREAKPOINTS) {
    const d = opts.defaults?.[b];
    const own = set?.[b];
    if (d || own) by[b] = { ...(d || {}), ...(own || {}) };
  }
  const keys = new Set<string>();
  for (const b of BREAKPOINTS) for (const k of Object.keys(by[b] || {})) keys.add(k);
  // a swatch (all widths): the background and the text, under the keys the node sets itself
  const sw = by.base?.swatch;
  keys.delete('swatch');
  if (typeof sw === 'string' && sw) {
    const read = sw.includes('{{') && opts.live ? opts.live(sw) : () => sw;
    const st = swatchStyle(read, opts.site);
    Object.assign(out.view, st.view);
    Object.assign(out.text, st.text);
    out.on = st.on;
  }
  for (const key of keys) {
    const steps = BREAKPOINTS.filter((b) => b !== 'base' && by[b]?.[key] !== undefined && by[b]![key] !== '');
    const base = valueOf(key, by.base?.[key], opts.site, opts.live, opts.on);
    let value: unknown;
    if (!steps.length) value = base;
    else {
      const values: any = { base: base !== undefined ? base : valueOf(key, DEFAULTS[key], opts.site) };
      if (values.base === undefined) continue; // a key without a known default: only where it is set … skip it
      for (const b of steps) values[b] = valueOf(key, by[b]![key], opts.site, opts.live, opts.on);
      value = media(values);
    }
    if (value === undefined) continue;
    ((TEXT_KEYS.has(key) ? out.text : out.view) as any)[key] = value;
  }
  const display = visibility(opts.visible);
  if (display !== undefined) out.view.display = display as any;
  return out;
};

/** hidden on some widths: display by width (a node hidden everywhere is not rendered at all) */
export const visibility = (visible: Visibility | undefined): unknown => {
  if (!visible) return undefined;
  const steps = BREAKPOINTS.filter((b) => visible[b] !== undefined);
  if (!steps.length) return undefined;
  const values: any = { base: visible.base === false ? 'none' : 'flex' };
  for (const b of steps) if (b !== 'base') values[b] = visible[b] === false ? 'none' : 'flex';
  return steps.length === 1 && steps[0] === 'base' ? values.base : media(values);
};

/** hidden on every width */
export const hiddenEverywhere = (visible: Visibility | undefined) => {
  if (!visible || visible.base !== false) return false;
  return BREAKPOINTS.every((b) => visible[b] !== true);
};

/** the text keys that the children of a container take: those of the container over those around it */
export const inheritText = (around: Style<TextStyle>, own: Style<TextStyle>): Style<TextStyle> => {
  let out = around;
  for (const k of Object.keys(own)) {
    if (!INHERITED.has(k)) continue;
    if (out === around) out = { ...around };
    (out as any)[k] = (own as any)[k];
  }
  return out;
};
