// What a block's render gets: its node, its values (resolved in the language and with the data), its style, its slots
// and its events.

import { Child, Style, TextStyle, untrack } from 'lupine.native.core';
import { CmsNode, isDynamic, isObject, Value } from '../shared/model';
import { resolveText, resolveValue, Settled } from '../shared/values';
import type { Block } from '../blocks/registry';
import { RenderCtx, scopeOf } from './context';
import { inheritText, NodeStyle, toStyle } from './style';
import { runActions } from './actions';

/** the test id of a node: its anchor, with {{ }} worked out once (an id does not change) */
const anchorOf = (anchor: unknown, ctx: RenderCtx): string | undefined => {
  if (typeof anchor !== 'string' || !anchor) return undefined;
  return anchor.includes('{{') ? untrack(() => String(resolveText(anchor, scopeOf(ctx)) ?? '')) || undefined : anchor;
};

export interface BlockArgs {
  node: CmsNode;
  block: Block;
  ctx: RenderCtx;
  /** a value now (inside a function: it follows the state of the page) */
  get: <T = unknown>(name: string) => T;
  /** a value for a prop of lupine.native: the value, or a function when it follows the data or the state */
  val: <T = unknown>(name: string, map?: (v: unknown) => T) => T | (() => T);
  /** a value as a text */
  text: (name: string) => string | (() => string);
  /**
   * a value as an address: what a {{ }} inside it gives is one part of it (encoded: it can't end the address or begin
   * another one); a value that is one {{ }} alone is the whole address
   */
  link: (name: string) => string;
  /** the style of the box (the node's, over the block's defaults) */
  view: Style<TextStyle>;
  /** the text keys: of the boxes around, then the node's own */
  textStyle: Style<TextStyle>;
  /** view and textStyle together: for a block that is a text (Heading, Text) */
  style: Style<TextStyle>;
  /** the text keys of the node itself (without those around) */
  ownText: Style<TextStyle>;
  testID?: string;
  /** the nodes of a slot (its children inherit this node's text keys) */
  slot: (name?: string, extra?: Partial<RenderCtx>) => Child;
  hasSlot: (name?: string) => boolean;
  /** the handler of an event (undefined: none, or the designer's canvas) */
  on: (event: string) => (() => void) | undefined;
  /** the actions of an event exist (a link: an <a href> on the web) */
  has: (event: string) => boolean;
  /** each node of a slot by itself (a Grid puts each in a cell) */
  items: (name?: string, extra?: Partial<RenderCtx>) => Child[];
  /** another node (the Slot of a frame: the page) */
  render: (node: CmsNode, ctx: RenderCtx) => Child;
}

/** a value changes with the data or the state: bindings, expressions, {{ }} in a text */
export const isLive = (v: unknown): boolean => {
  if (typeof v === 'string') return v.includes('{{');
  if (v instanceof Settled) return false;
  if (Array.isArray(v)) return v.some(isLive);
  if (isDynamic(v)) return true;
  if (isObject(v)) return Object.values(v).some(isLive);
  return false;
};

export const makeArgs = (
  node: CmsNode,
  block: Block,
  ctx: RenderCtx,
  renderSlot: (nodes: CmsNode[] | undefined, ctx: RenderCtx) => Child,
): BlockArgs => {
  const raw = (name: string): Value | undefined => {
    const over = ctx.overrides?.[node.id];
    if (over && name in over) return over[name] as Value;
    if (node.props && name in node.props) return node.props[name];
    return block.fields.find((f) => f.name === name)?.default;
  };
  const get = <T,>(name: string): T => resolveValue(raw(name), scopeOf(ctx)) as T;
  const st: NodeStyle = toStyle(node.style, { site: ctx.site, defaults: block.defaults?.style, visible: node.visible, live: (t) => () => resolveText(t, scopeOf(ctx)), on: ctx.on });
  // inside a swatch: its colors ($text …) for the nodes in the slots
  const on = st.on ? { on: st.on } : {};
  const textStyle = { ...ctx.inherit, ...st.text };
  const inner = inheritText(ctx.inherit, st.text);
  return {
    node,
    block,
    ctx,
    get,
    val: <T,>(name: string, map?: (v: unknown) => T) => {
      const v = raw(name);
      const read = () => (map ? map(get(name)) : get<T>(name));
      return isLive(v) ? read : untrack(read);
    },
    text: (name: string) => {
      const v = raw(name);
      const read = () => resolveText(v, scopeOf(ctx));
      return isLive(v) ? read : untrack(read);
    },
    link: (name: string) => {
      const v = raw(name);
      if (typeof v !== 'string' || !v.includes('{{') || /^\s*\{\{(?:(?!\}\})[\s\S])+\}\}\s*$/.test(v)) return resolveText(v, scopeOf(ctx)).trim();
      return v.replace(/\{\{[\s\S]+?\}\}/g, (part) => encodeURIComponent(resolveText(part, scopeOf(ctx)))).trim();
    },
    view: st.view,
    textStyle,
    style: { ...st.view, ...textStyle },
    ownText: st.text,
    // an anchor may hold {{ }} (add-{{item.id}}: one for each item of a list)
    testID: ctx.editing ? `n:${node.id}` : anchorOf(node.props?.anchor, ctx),
    slot: (name = 'default', extra) => renderSlot(node.slots?.[name], { ...ctx, inherit: inner, ...on, ...extra }),
    hasSlot: (name = 'default') => !!node.slots?.[name]?.length,
    on: (event: string) => {
      const list = node.events?.[event];
      if (!list?.length || ctx.editing) return undefined;
      return () => void runActions(list, ctx);
    },
    has: (event: string) => !!node.events?.[event]?.length,
    items: (name = 'default', extra) => (node.slots?.[name] || []).map((n) => renderSlot([n], { ...ctx, inherit: inner, ...on, ...extra })),
    render: (n, c) => renderSlot([n], c),
  };
};
