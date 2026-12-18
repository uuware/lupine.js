// What changed between two versions of a document (a revision and now): the nodes added, removed, changed (which of
// their parts) and moved, and the settings of the page. Nodes are the same when their ids are.

import type { CmsNode, PageDoc } from './model';
import { walk } from './tree';

export type ChangeKind = 'added' | 'removed' | 'changed' | 'moved';
export interface Change {
  kind: ChangeKind;
  /** the node ('' for the settings of the page) */
  id: string;
  type: string;
  name?: string;
  /** what changed: props.text, style, events, visible, when, hidden, locked, name, ref, overrides; for the page: meta, path ... */
  what?: string[];
}

interface Place {
  node: CmsNode;
  parent: string;
  slot: string;
  index: number;
}
const places = (root: CmsNode) => {
  const map = new Map<string, Place>();
  walk(root, (node, parent, slot) => {
    const list = parent && slot ? parent.slots?.[slot] || [] : [];
    map.set(node.id, { node, parent: parent?.id || '', slot: slot || '', index: list.indexOf(node) });
  });
  return map;
};

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const NODE_PARTS = ['style', 'events', 'visible', 'when', 'hidden', 'locked', 'name', 'ref', 'overrides'] as const;
const PAGE_PARTS = ['path', 'frame', 'meta', 'access', 'data', 'exposed'] as const;

/** the changes from `from` (a revision) to `to` (now), in the order of the nodes of `to`, then those removed */
export const diffDocs = (from: PageDoc, to: PageDoc): Change[] => {
  const out: Change[] = [];
  const page = PAGE_PARTS.filter((k) => !same((from as any)[k], (to as any)[k]));
  if (page.length) out.push({ kind: 'changed', id: '', type: 'Page', what: page });
  const before = places(from.root);
  const after = places(to.root);
  for (const [id, now] of after) {
    const was = before.get(id);
    const n = now.node;
    if (!was) {
      // (what is inside a new node is new with it)
      if (!now.parent || before.has(now.parent)) out.push({ kind: 'added', id, type: n.type, name: n.name });
      continue;
    }
    const what: string[] = [];
    const keys = new Set([...Object.keys(was.node.props || {}), ...Object.keys(n.props || {})]);
    for (const k of keys) if (!same(was.node.props?.[k], n.props?.[k])) what.push(`props.${k}`);
    for (const k of NODE_PARTS) if (!same((was.node as any)[k], (n as any)[k])) what.push(k);
    if (was.node.type !== n.type) what.push('type');
    // moved: another parent or slot; or another place among the same siblings, not only because others came or went
    let moved = was.parent !== now.parent || was.slot !== now.slot;
    if (!moved && was.index !== now.index) {
      // the siblings that are in this parent and slot in both versions
      const kept = (root: Map<string, Place>, other: Map<string, Place>, p: Place) =>
        (root.get(p.parent)?.node.slots?.[p.slot] || []).filter((c) => other.get(c.id)?.parent === p.parent && other.get(c.id)?.slot === p.slot).map((c) => c.id);
      moved = kept(before, after, was).indexOf(id) !== kept(after, before, now).indexOf(id);
    }
    // changed and moved: one change, its place among what changed
    if (what.length) out.push({ kind: 'changed', id, type: n.type, name: n.name, what: moved ? [...what, 'place'] : what });
    else if (moved) out.push({ kind: 'moved', id, type: n.type, name: n.name });
  }
  // (what was inside a removed node went with it)
  for (const [id, was] of before) if (!after.has(id) && (!was.parent || after.has(was.parent))) out.push({ kind: 'removed', id, type: was.node.type, name: was.node.name });
  return out;
};
