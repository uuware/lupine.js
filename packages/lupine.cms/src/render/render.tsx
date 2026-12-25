// A document as views of lupine.native: each node by its block, a global block ($ref) by its document, the page in
// the Slot of its frame. The same on the web (the server renders it first), on phones, desktops and mini programs,
// and on the canvas of the designer (editing).

import { Child, Show, Text, View } from 'lupine.native.core';
import { col } from 'lupine.native.components';
import { CmsNode, PageDoc } from '../shared/model';
import { resolveValue, Settled } from '../shared/values';
import { valueReads } from '../shared/checks';
import { getBlock } from '../blocks/registry';
import { makeArgs } from './args';
import { RenderCtx, scopeOf } from './context';
import { hiddenEverywhere } from './style';

export const renderNodes = (nodes: CmsNode[] | undefined, ctx: RenderCtx): Child => (nodes?.length ? nodes.map((n) => renderNode(n, ctx)) : null);

const readsForm = (v: unknown) => {
  try {
    return valueReads(v).some((p) => p.split('.')[0] === 'form');
  } catch {
    return false;
  }
};

export const renderNode = (node: CmsNode, ctx: RenderCtx): Child => {
  if (node.hidden || hiddenEverywhere(node.visible)) return null;
  if (node.type === '$ref') return renderRef(node, ctx);
  const block = getBlock(node.type);
  if (!block) return ctx.editing ? <Missing node={node} text={`? ${node.type}`} /> : null;
  // what a Form hides by its own values is not sent: the fields inside know the conditions around them
  if (ctx.up?.form && !ctx.editing && readsForm(node.when)) {
    const when = node.when;
    const outer = ctx;
    ctx = { ...ctx, up: { ...ctx.up, shownWhen: [...((ctx.up.shownWhen as (() => boolean)[]) || []), () => !!resolveValue(when, scopeOf(outer))] } };
  }
  let out: Child;
  try {
    out = block.render(makeArgs(node, block, ctx, renderNodes));
  } catch (e: any) {
    console.error(`cms block ${node.type} ${node.id}: ${e?.message || e}`);
    return ctx.editing ? <Missing node={node} text={`${node.type}: ${e?.message || e}`} /> : null;
  }
  if (node.when === undefined || node.when === '' || ctx.editing) return out;
  const when = node.when;
  return <Show when={() => !!resolveValue(when, scopeOf(ctx))}>{out}</Show>;
};

/** a global block: its document, with the values of the reference for the props that it exposes */
const renderRef = (node: CmsNode, ctx: RenderCtx): Child => {
  const doc = node.ref ? ctx.globals[node.ref] : undefined;
  if (!doc || ctx.refs.includes(doc.id)) return ctx.editing ? <Missing node={node} text={`global ${node.ref || '?'}`} /> : null;
  const overrides: { [nodeId: string]: { [prop: string]: unknown } } = {};
  for (const [name, x] of Object.entries(doc.exposed || {})) {
    if (node.overrides && name in node.overrides) (overrides[x.node] ||= {})[x.prop] = node.overrides[name];
  }
  const inner = renderNode(doc.root, { ...ctx, refs: [...ctx.refs, doc.id], overrides, editing: false });
  // in the designer the reference is one node: selected as a whole, its inside edited in its own document
  return ctx.editing ? <View testID={`n:${node.id}`}>{inner}</View> : inner;
};

/**
 * a card (a document of kind card, or a global block) with the data of ctx (item …); props: its exposed props, worked
 * out already (they are data now: not worked out again)
 */
export const renderCard = (id: string, ctx: RenderCtx, props?: { [name: string]: unknown }): Child => {
  const overrides: { [name: string]: any } = {};
  for (const k of Object.keys(props || {})) overrides[k] = new Settled(props![k]);
  return renderRef({ id: `card:${id}`, type: '$ref', ref: id, ...(props ? { overrides } : {}) }, { ...ctx, editing: false });
};

const Missing = (p: { node: CmsNode; text: string }) => (
  <View testID={`n:${p.node.id}`} style={{ padding: 8, borderWidth: 1, borderColor: col('error'), backgroundColor: col('errorBg') }}>
    <Text style={{ color: col('error'), fontSize: 12 }}>{p.text}</Text>
  </View>
);

/** a page in its frame (when it has one): the frame's Slot shows the page */
export const renderDoc = (page: PageDoc, ctx: RenderCtx, frame?: PageDoc): Child => {
  if (!frame) return renderNode(page.root, ctx);
  // the designer edits the page: the frame is only around it
  return renderNode(frame.root, { ...ctx, editing: false, inner: { root: page.root, ctx: { ...ctx, inFrame: true } } });
};
