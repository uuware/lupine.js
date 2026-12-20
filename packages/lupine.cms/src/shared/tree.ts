import { CmsNode, newId } from './model';

// The tree of a document. Every change returns a new root and keeps the untouched branches (the designer's undo keeps
// the old roots). A node is found by its id; slots are named lists of children ('default', 'item', 'empty' …).

export interface Found {
  node: CmsNode;
  parent?: CmsNode;
  slot?: string;
  index: number;
  /** the ancestors, the root first */
  path: CmsNode[];
}

/** calls fn for every node, depth first; fn returning false skips the node's children */
export const walk = (root: CmsNode, fn: (node: CmsNode, parent: CmsNode | undefined, slot: string | undefined, depth: number) => boolean | void) => {
  const go = (n: CmsNode, parent: CmsNode | undefined, slot: string | undefined, depth: number) => {
    if (fn(n, parent, slot, depth) === false) return;
    for (const s of Object.keys(n.slots || {})) for (const c of n.slots![s]) go(c, n, s, depth + 1);
  };
  go(root, undefined, undefined, 0);
};

export const find = (root: CmsNode, id: string): Found | undefined => {
  if (root.id === id) return { node: root, index: 0, path: [] };
  const path: CmsNode[] = [];
  const go = (n: CmsNode): Found | undefined => {
    path.push(n);
    for (const s of Object.keys(n.slots || {})) {
      const list = n.slots![s];
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === id) return { node: list[i], parent: n, slot: s, index: i, path: [...path] };
        const f = go(list[i]);
        if (f) return f;
      }
    }
    path.pop();
    return undefined;
  };
  return go(root);
};

/** the root with the node of id replaced by fn(node); the same root when there is no such node */
export const update = (root: CmsNode, id: string, fn: (node: CmsNode) => CmsNode): CmsNode => {
  if (root.id === id) return fn(root);
  let changed = false;
  const go = (n: CmsNode): CmsNode => {
    if (!n.slots) return n;
    let slots: CmsNode['slots'] | undefined;
    for (const s of Object.keys(n.slots)) {
      const list = n.slots[s];
      let next: CmsNode[] | undefined;
      for (let i = 0; i < list.length; i++) {
        const c = list[i].id === id ? ((changed = true), fn(list[i])) : go(list[i]);
        if (c !== list[i]) (next ||= list.slice())[i] = c;
      }
      if (next) (slots ||= { ...n.slots })[s] = next;
    }
    return slots ? { ...n, slots } : n;
  };
  const out = go(root);
  return changed ? out : root;
};

/** the root without the node (and its children) */
export const remove = (root: CmsNode, id: string): CmsNode => {
  const f = find(root, id);
  if (!f || !f.parent || !f.slot) return root;
  return update(root, f.parent.id, (p) => ({ ...p, slots: { ...p.slots, [f.slot!]: p.slots![f.slot!].filter((c) => c.id !== id) } }));
};

/** the root with node put into slot of parentId at index (at the end when index is missing or too big) */
export const insert = (root: CmsNode, parentId: string, slot: string, node: CmsNode, index?: number): CmsNode =>
  update(root, parentId, (p) => {
    const list = (p.slots?.[slot] || []).slice();
    list.splice(index === undefined || index < 0 || index > list.length ? list.length : index, 0, node);
    return { ...p, slots: { ...p.slots, [slot]: list } };
  });

/** is a an ancestor of b (or b itself)? */
export const contains = (root: CmsNode, a: string, b: string): boolean => {
  if (a === b) return true;
  const f = find(root, b);
  return !!f && f.path.some((n) => n.id === a);
};

/** the root with the node moved into slot of parentId at index (an index in the list as it is before the move) */
export const move = (root: CmsNode, id: string, parentId: string, slot: string, index?: number): CmsNode => {
  const f = find(root, id);
  if (!f || !f.parent || contains(root, id, parentId)) return root;
  let at = index;
  if (at !== undefined && f.parent.id === parentId && f.slot === slot && f.index < at) at--;
  return insert(remove(root, id), parentId, slot, f.node, at);
};

/** a deep copy with new ids (pasting, duplicating, templates) */
export const cloneNew = (node: CmsNode, ids: Set<string> = new Set()): CmsNode => {
  let id = newId();
  while (ids.has(id)) id = newId();
  ids.add(id);
  const out: CmsNode = { ...node, id };
  if (node.slots) {
    out.slots = {};
    for (const s of Object.keys(node.slots)) out.slots[s] = node.slots[s].map((c) => cloneNew(c, ids));
  }
  return out;
};

/** the root with a copy of the node right after it; also the copy's id */
export const duplicate = (root: CmsNode, id: string): { root: CmsNode; id?: string } => {
  const f = find(root, id);
  if (!f || !f.parent || !f.slot) return { root };
  const copy = cloneNew(f.node, allIds(root));
  return { root: insert(root, f.parent.id, f.slot, copy, f.index + 1), id: copy.id };
};

/** the nodes put into a new container (wrapper: its type, props …) where the first of them was; they must be siblings */
export const wrap = (root: CmsNode, ids: string[], wrapper: Omit<CmsNode, 'id' | 'slots'>, slot = 'default'): { root: CmsNode; id?: string } => {
  const found = ids.map((id) => find(root, id)).filter((f): f is Found => !!f && !!f.parent);
  if (!found.length) return { root };
  const parent = found[0].parent!;
  const pslot = found[0].slot!;
  if (found.some((f) => f.parent!.id !== parent.id || f.slot !== pslot)) return { root };
  found.sort((a, b) => a.index - b.index);
  const box: CmsNode = { ...wrapper, id: newId(), slots: { [slot]: found.map((f) => f.node) } };
  const chosen = new Set(found.map((f) => f.node.id));
  const next = update(root, parent.id, (p) => {
    const list: CmsNode[] = [];
    for (const c of p.slots![pslot]) {
      if (c.id === found[0].node.id) list.push(box);
      if (!chosen.has(c.id)) list.push(c);
    }
    return { ...p, slots: { ...p.slots, [pslot]: list } };
  });
  return { root: next, id: box.id };
};

/** the children of a container put where it was (the container goes away) */
export const unwrap = (root: CmsNode, id: string): CmsNode => {
  const f = find(root, id);
  if (!f || !f.parent || !f.slot) return root;
  const children = Object.values(f.node.slots || {}).flat();
  return update(root, f.parent.id, (p) => {
    const list = p.slots![f.slot!].slice();
    list.splice(f.index, 1, ...children);
    return { ...p, slots: { ...p.slots, [f.slot!]: list } };
  });
};

export const allIds = (root: CmsNode): Set<string> => {
  const out = new Set<string>();
  walk(root, (n) => void out.add(n.id));
  return out;
};

/** the nodes in the order they are shown: for the designer's ↑ ↓ keys between siblings, ← parent, → first child */
export const siblings = (root: CmsNode, id: string) => {
  const f = find(root, id);
  if (!f) return {};
  const list = f.parent && f.slot ? f.parent.slots![f.slot] : [];
  const firstChild = Object.values(f.node.slots || {}).flat()[0];
  return {
    parent: f.parent?.id,
    prev: list[f.index - 1]?.id,
    next: list[f.index + 1]?.id,
    first: firstChild?.id,
  };
};

/** a node, made sure every id is there once (a pasted or imported tree): ids that come again get new ones */
export const fixIds = (root: CmsNode): CmsNode => {
  const seen = new Set<string>();
  const go = (n: CmsNode): CmsNode => {
    let id = n.id && /^[A-Za-z0-9_-]{1,40}$/.test(n.id) ? n.id : newId();
    while (seen.has(id)) id = newId();
    seen.add(id);
    const out: CmsNode = id === n.id ? { ...n } : { ...n, id };
    if (n.slots) {
      out.slots = {};
      for (const s of Object.keys(n.slots)) out.slots[s] = (n.slots[s] || []).map(go);
    }
    return out;
  };
  return go(root);
};

/** how many nodes */
export const count = (root: CmsNode) => {
  let n = 0;
  walk(root, () => void n++);
  return n;
};

/** the html of the Html blocks of a document (sorted): a change of it needs devadmin */
export const htmlOf = (root: CmsNode | undefined): string[] => {
  const out: string[] = [];
  if (root) walk(root, (n) => void (n.type === 'Html' && out.push(JSON.stringify(n.props?.html ?? ''))));
  return out.sort();
};
