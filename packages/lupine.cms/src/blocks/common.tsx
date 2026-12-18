// Helpers of the blocks.

import { Child, Style, Text, TextStyle, View } from 'lupine.native.core';
import { col, webHref } from 'lupine.native.components';
import { isObject } from '../shared/model';
import { resolveText } from '../shared/values';
import type { BlockArgs } from '../render/args';
import { RenderCtx, scopeOf } from '../render/context';
import { pathIn } from '../render/nav';
import { colorValue } from '../render/style';

/** a slot, or in the designer a place to drop blocks into when it is empty */
export const slotOrDrop = (b: BlockArgs, name = 'default', label?: string, extra?: Partial<RenderCtx>): Child => {
  if (b.hasSlot(name) || !b.ctx.editing) return b.slot(name, extra);
  return (
    <View testID={`s:${b.node.id}:${name}`} style={{ minHeight: 48, alignSelf: 'stretch', borderWidth: 1, borderColor: col('border'), borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: col('bgSecondary') }}>
      <Text style={{ fontSize: 12, color: col('textTertiary') }}>{label ?? (name === 'default' ? '+' : `+ ${name}`)}</Text>
    </View>
  );
};

/** the address a press goes to (its first action is go to a fixed path): an <a href> on the web, for search engines */
export const hrefOf = (b: BlockArgs, event = 'press'): string | undefined => {
  const first = b.node.events?.[event]?.[0];
  if (!first || first.action !== 'go' || b.ctx.editing) return undefined;
  const to = resolveText(first.to, scopeOf(b.ctx));
  return to ? webHref(pathIn(to, b.ctx.lang, b.ctx.site)) : undefined;
};

/** the style of a text block: its own defaults, then the text keys of the boxes around, then the node's */
export const textStyle = (b: BlockArgs, base: { [key: string]: unknown }): Style<TextStyle> => {
  const own: { [key: string]: unknown } = {};
  for (const k of Object.keys(base)) own[k] = colorValue(base[k], b.ctx.site);
  const style: { [key: string]: unknown } = { ...b.view, ...own, ...b.ctx.inherit, ...b.ownText };
  // a size of its own (or from around) with the line height of the block: the line goes with the size, as much higher
  // as the block's is (a number of 56 in a line of 24 is cut on phones, it runs over the lines around on the web)
  const set = (k: string) => k in (b.ownText as object) || k in (b.ctx.inherit as object) || k in (b.view as object);
  const size = style.fontSize;
  if (typeof base.lineHeight === 'number' && typeof base.fontSize === 'number' && base.fontSize > 0 && !set('lineHeight') && set('fontSize')) {
    const ratio = base.lineHeight / base.fontSize;
    if (typeof size === 'number') style.lineHeight = Math.round(size * ratio);
    else if (typeof size === 'function') style.lineHeight = () => Math.round(Number((size as () => unknown)()) * ratio);
  }
  return style as Style<TextStyle>;
};

/** a number of a field ('12' too), or the fallback */
export const num = (v: unknown, fallback: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
};

/** an icon field: { name: 'path data' } or a name */
export const iconOf = (v: unknown): string | { [name: string]: string } | undefined => {
  if (typeof v === 'string' && v) return v;
  if (isObject(v) && Object.keys(v).length) return v as { [name: string]: string };
  return undefined;
};
