// The tree of nodes and its layout, as cpp/lupine/runtime.cpp does for the native shells: Yoga places the nodes, the
// host (host.ts) shows them. Same props, same styles, same order of things, so a page looks the same.
import type { Frame, Insets, Yoga } from './yoga';

export const ROOT = 1;

export interface Host {
  createView(id: number, type: string): void;
  /** already detached; its children are destroyed first */
  destroyView(id: number): void;
  insertView(parent: number, child: number, index: number): void;
  detachView(parent: number, child: number): void;
  setProp(id: number, name: string, value: unknown): void;
  setPadding(id: number, padding: Insets): void;
  listen(id: number, event: string): void;
  setFrame(id: number, frame: Frame): void;
  setTranslate(id: number, x: number, y: number): void;
  setContentSize(id: number, size: { width: number; height: number }): void;
  /** Infinity: no limit */
  measure(id: number, maxWidth: number, maxHeight: number): { width: number; height: number };
  command(id: number, name: string, value: unknown): void;
}

interface Node {
  id: number;
  type: string;
  yoga: number;
  parent: Node | null;
  children: Node[];
  frame: Frame;
  content: { width: number; height: number };
  padding: Insets;
  placed: boolean;
  alignSelf: boolean;
  wantsLayout: boolean;
  z: number;
  /** a child has a zIndex */
  sorted: boolean;
  translateX: unknown;
  translateY: unknown;
}

/** controls whose size comes from the platform */
const isMeasured = (type: string) => type === 'text' || type === 'button' || type === 'input' || type === 'textarea' || type === 'switch' || type === 'slider' || type === 'spinner';
const affectsSize = (name: string) =>
  name === 'text' || name === 'title' || name === 'fontSize' || name === 'fontWeight' || name === 'numberOfLines' || name === 'bare' || name === 'lineHeight' || name === 'spans' || name === 'multiline' || name === 'fontFamily' || name === 'letterSpacing' || name === 'fontStyle';

const same = (a: Frame, b: Frame) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

export const makeTree = (yoga: Yoga, host: Host, emit: (node: number, name: string, payload?: unknown) => void) => {
  const nodes = new Map<number, Node>();
  let nextId = ROOT + 1;
  let width = 0;
  let height = 0;
  let dirty = false;
  let layoutDepth = 0;
  let translateDirty: number[] = [];
  let layoutEvents: number[] = [];
  let commands: { node: number; name: string; value: unknown }[] = [];

  const create = (id: number, type: string) => {
    const n: Node = {
      id, type, yoga: yoga.node(type === 'scroll'), parent: null, children: [], frame: { x: 0, y: 0, width: 0, height: 0 }, content: { width: 0, height: 0 },
      padding: { top: 0, right: 0, bottom: 0, left: 0 }, placed: false, alignSelf: false, wantsLayout: false, z: 0, sorted: false, translateX: undefined, translateY: undefined,
    };
    if (isMeasured(type))
      yoga.measure(n.yoga, (w, wm, h, hm) => {
        const size = host.measure(id, isNaN(w) ? Infinity : w, isNaN(h) ? Infinity : h);
        // 1: exactly, 2: at most
        if (wm === 1) size.width = w;
        if (wm === 2) size.width = Math.min(size.width, w);
        if (hm === 1) size.height = h;
        if (hm === 2) size.height = Math.min(size.height, h);
        return size;
      });
    nodes.set(id, n);
    return n;
  };
  create(ROOT, 'view');

  const find = (id: number) => {
    const n = nodes.get(Number(id));
    if (!n) throw new Error(`no such node: ${id}`);
    return n;
  };
  const markMeasureDirty = (n: Node) => isMeasured(n.type) && yoga.dirty(n.yoga);

  const setProp = (n: Node, name: string, value: unknown) => {
    if (name === 'horizontal' && n.type === 'scroll') yoga.style(n.yoga, 'flexDirection', value ? 'row' : 'column');
    host.setProp(n.id, name, value);
    if (affectsSize(name)) markMeasureDirty(n);
    dirty = true;
  };

  const setStyle = (n: Node, name: string, value: unknown) => {
    dirty = true;
    if (yoga.style(n.yoga, name, value)) {
      if (name === 'alignSelf') n.alignSelf = true;
      if (name === 'display') host.setProp(n.id, 'hidden', value === 'none');
      return;
    }
    if (name === 'translateX' || name === 'translateY') {
      if (name === 'translateX') n.translateX = value;
      else n.translateY = value;
      translateDirty.push(n.id);
      return;
    }
    if (name === 'zIndex') {
      n.z = Number(value) || 0;
      if (n.parent) place(n);
      return;
    }
    if (name === 'borderWidth') yoga.border(n.yoga, value == null ? NaN : Number(value));
    host.setProp(n.id, name, value);
    if (affectsSize(name)) markMeasureDirty(n);
  };

  // the host knows the children in the order of their zIndex
  const place = (child: Node) => {
    let index = 0;
    let before = true;
    for (const other of child.parent!.children) {
      if (other === child) before = false;
      else if (other.z < child.z || (before && other.z === child.z)) index++;
    }
    child.parent!.sorted = true;
    host.insertView(child.parent!.id, child.id, index);
  };

  const insert = (parent: Node, child: Node, before: Node | null) => {
    if (child.parent && child.parent !== parent) throw new Error('insert: the node has another parent');
    const list = parent.children;
    if (child.parent) {
      list.splice(list.indexOf(child), 1);
      yoga.remove(parent.yoga, child.yoga);
    }
    const at = before ? list.indexOf(before) : list.length;
    if (at < 0) throw new Error("insert: 'before' is not in this parent");
    list.splice(at, 0, child);
    child.parent = parent;
    // a control of fixed size isn't stretched across a column
    if (child.type === 'switch' && !child.alignSelf) yoga.alignSelf(child.yoga, yoga.row(parent.yoga) ? 'auto' : 'flex-start');
    yoga.insert(parent.yoga, child.yoga, at);
    if (child.z || parent.sorted) place(child);
    else host.insertView(parent.id, child.id, at);
    dirty = true;
  };

  const detach = (child: Node) => {
    const parent = child.parent;
    if (!parent) return;
    parent.children.splice(parent.children.indexOf(child), 1);
    yoga.remove(parent.yoga, child.yoga);
    child.parent = null;
    host.detachView(parent.id, child.id);
    dirty = true;
  };

  const destroy = (n: Node) => {
    while (n.children.length) {
      const child = n.children.pop()!;
      yoga.remove(n.yoga, child.yoga);
      child.parent = null;
      destroy(child);
    }
    host.destroyView(n.id);
    yoga.free(n.yoga);
    nodes.delete(n.id);
  };

  const applyTranslate = (n: Node) => {
    if (!n.placed) {
      translateDirty.push(n.id); // not in the page yet
      return;
    }
    const resolve = (v: unknown, size: number) => {
      if (v == null) return 0;
      if (typeof v === 'string' && v.trim().endsWith('%')) return (parseFloat(v) * size) / 100;
      return Number.parseFloat(String(v)) || 0;
    };
    host.setTranslate(n.id, resolve(n.translateX, n.frame.width), resolve(n.translateY, n.frame.height));
  };

  const applyLayout = (n: Node) => {
    if (!yoga.fresh(n.yoga)) return;
    // the host has hidden it; it keeps its size and scroll positions
    if (yoga.hidden(n.yoga)) return;
    const frame = yoga.frame(n.yoga);
    if (n.id !== ROOT && (!n.placed || !same(frame, n.frame))) {
      const resized = frame.width !== n.frame.width || frame.height !== n.frame.height;
      n.placed = true;
      n.frame = frame;
      host.setFrame(n.id, frame);
      if (n.wantsLayout) layoutEvents.push(n.id);
      if (resized && (typeof n.translateX === 'string' || typeof n.translateY === 'string')) translateDirty.push(n.id);
    }
    if (n.type === 'text' || n.type === 'input' || n.type === 'textarea') {
      const p = yoga.padding(n.yoga);
      const b = yoga.borders(n.yoga);
      const all = { top: p.top + b.top, right: p.right + b.right, bottom: p.bottom + b.bottom, left: p.left + b.left };
      const o = n.padding;
      if (all.top !== o.top || all.right !== o.right || all.bottom !== o.bottom || all.left !== o.left) {
        n.padding = all;
        host.setPadding(n.id, all);
      }
    }
    for (const child of n.children) applyLayout(child);
    if (n.type === 'scroll') {
      const row = yoga.row(n.yoga);
      const size = row ? { width: 0, height: frame.height } : { width: frame.width, height: 0 };
      for (const child of n.children) {
        if (yoga.hidden(child.yoga)) continue;
        const f = child.frame;
        const m = yoga.margin(child.yoga);
        if (row) size.width = Math.max(size.width, f.x + f.width + m.right);
        else size.height = Math.max(size.height, f.y + f.height + m.bottom);
      }
      const p = yoga.padding(n.yoga);
      if (row) size.width += p.right;
      else size.height += p.bottom;
      if (size.width !== n.content.width || size.height !== n.content.height) {
        n.content = size;
        host.setContentSize(n.id, size);
      }
    }
  };

  const updateFrames = () => {
    if (!dirty || width <= 0 || height <= 0) return;
    dirty = false;
    const root = nodes.get(ROOT)!;
    yoga.layout(root.yoga, width, height);
    applyLayout(root);
    const list = translateDirty;
    translateDirty = [];
    for (const id of list) {
      const n = nodes.get(id);
      if (n) applyTranslate(n);
    }
  };

  const runCommands = () => {
    const list = commands;
    commands = [];
    for (const c of list) if (nodes.has(c.node)) host.command(c.node, c.name, c.value);
  };

  /** after each turn of JS: lay out, then the layout events (which may change things: again, but not forever) */
  const layout = () => {
    if (width <= 0 || height <= 0) return;
    updateFrames();
    runCommands();
    for (let round = 0; round < 10 && layoutEvents.length; round++) {
      const events = layoutEvents;
      layoutEvents = [];
      for (const id of events) {
        const n = nodes.get(id);
        if (n) emit(id, 'layout', { x: n.frame.x, y: n.frame.y, width: n.frame.width, height: n.frame.height });
      }
      if (dirty && layoutDepth < 8) {
        layoutDepth++;
        layout();
        layoutDepth--;
      }
    }
  };

  return {
    nodes,
    layout,
    updateFrames,
    /** the size of the window changed */
    setSize: (w: number, h: number) => {
      width = w;
      height = h;
      dirty = true;
    },
    setScale: (scale: number) => {
      yoga.scale(scale);
      dirty = true;
    },
    fontsChanged: () => {
      nodes.forEach(markMeasureDirty);
      dirty = true;
    },
    /** the size of a measured node may have changed (an input that grows with its text) */
    remeasure: (id: number) => {
      const n = nodes.get(id);
      if (n) {
        markMeasureDirty(n);
        dirty = true;
      }
    },
    createNode: (type: string) => {
      const id = nextId++;
      create(id, String(type));
      host.createView(id, String(type));
      return id;
    },
    setProp: (id: number, name: string, value: unknown) => setProp(find(id), name, value),
    setStyle: (id: number, name: string, value: unknown) => setStyle(find(id), name, value),
    listen: (id: number, event: string) => {
      const n = find(id);
      if (event === 'layout') n.wantsLayout = true;
      else host.listen(n.id, event);
    },
    insert: (parent: number, child: number, before: number) => insert(find(parent), find(child), before ? find(before) : null),
    remove: (id: number) => {
      const n = find(id);
      detach(n);
      destroy(n);
    },
    command: (id: number, name: string, value: unknown) => {
      // a new scroll view can't scroll before it has a size
      commands.push({ node: find(id).id, name: String(name), value });
      if (!dirty) runCommands();
    },
    frameOf: (id: number) => {
      updateFrames();
      return find(id).frame;
    },
  };
};

export type Tree = ReturnType<typeof makeTree>;
