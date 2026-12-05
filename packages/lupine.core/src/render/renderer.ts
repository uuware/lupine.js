import {
  createDeferredOwner,
  createRenderEffect,
  createRoot,
  createSignal,
  disposeOwner,
  getOwner,
  onCleanup,
  Owner,
  releaseEffects,
  runWithOwner,
  untrack,
} from '../signal';
import { EventHandler, Host, PropValue } from './host';
import { Child, isVNode } from './jsx';
import { ForProps, isFor } from './control-flow';

// One renderer for every platform: lupine.web pages (browser and server), lupine.native apps on Android, iOS, macOS,
// Windows and in a browser. Signals change the nodes they belong to; there is no virtual DOM and no diffing.

/**
 * A stretch of siblings inside one host parent. Reactive places and list rows are regions, so finding "what comes
 * next" needs no placeholder nodes in the host.
 */
interface Region<N> {
  up: Region<N> | null; // the region it is part of, in the same host parent
  parent: N;
  items: (Region<N> | Leaf<N>)[];
  before?: N | null; // fixed insertion point while a list adds rows
  text?: boolean; // a reactive place that holds one text node
}
interface Leaf<N> {
  node: N;
}
interface Row<N, T> {
  item: T;
  region: Region<N>;
  setIndex: (i: number) => void;
  dispose: () => void;
}
/** async parts of one mount, and the refs it holds back until it is attached */
interface Tracker {
  pending: Promise<void>[];
  held: (() => void)[] | null;
}

/** Older form of handle, event and special of the host. */
export interface RendererOptions<N> {
  handle?: (node: N) => any;
  event?: (node: N, name: string, handler: EventHandler, props: any) => EventHandler | null;
  props?: { [name: string]: (node: N, value: any, props: any) => boolean };
}

/** What mount returns. */
export interface Mounted<N> {
  /** Remove everything again. leave: only stop it, the nodes stay (what holds them is going away). */
  stop(leave?: boolean): void;
  /** Resolved when the async parts (async components, promises) are in, those that come later in them too. */
  ready: Promise<void>;
  /**
   * The content is where it belongs now (in the page): refs are called and effects start. parent: the content was
   * moved into it (out of a fragment it was made in).
   */
  attach(parent?: N): void;
}

const EVENT = /^on(?:[A-Z]|focusin$|focusout$)/;
const isLeaf = (item: any): item is Leaf<any> => 'node' in item;
const isPromise = (v: any): v is Promise<Child> => typeof v.then === 'function';
const isText = (v: any) => typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint';

/** the error of an object that is not a vnode (as React: "Objects are not valid as a child") */
const notAnElement = (v: any) => {
  const keys = Object.keys(v).slice(0, 5).join(', ');
  // {type: 'div', props} without the mark: data, or the JSX of an older lupine.web / lupine.native.core
  const older = typeof v?.type === 'string' && v.props && typeof v.props === 'object'
    ? ' If it comes from JSX: lupine.web older than 1.3.1 or lupine.native.core older than 1.1.1 with this lupine.core, update them together (npx create-lupine --update-version).'
    : '';
  return `Not an element: an object {${keys}} in JSX. Data is shown as text (String(x), JSON.stringify(x)); an element is made by JSX or createVNode().${older}`;
};

const runAll = (list: (() => void)[]) => {
  for (const fn of list) {
    try {
      fn();
    } catch (e) {
      console.error(e);
    }
  }
};

export const createRenderer = <N>(host: Host<N>, options?: RendererOptions<N>) => {
  if (options) host = { ...host, handle: options.handle || host.handle, event: options.event || host.event, special: options.props || host.special };
  // refs are called when the nodes of a change are all in their parents (and, for a held mount, when it is attached)
  let refs: (() => void)[] | null = null;
  let tracker: Tracker | null = null;
  const batch = (fn: () => void) => {
    if (refs) return fn();
    const held = tracker?.held;
    const list = (refs = held || []);
    try {
      fn();
    } finally {
      refs = null;
      if (!held) runAll(list);
    }
  };

  const firstNode = (item: Region<N> | Leaf<N>): N | undefined => {
    if (isLeaf(item)) return item.node;
    for (const i of item.items) {
      const node = firstNode(i);
      if (node !== undefined) return node;
    }
    return undefined;
  };

  /** The first host node after a region, null if there is none. */
  const nextNode = (region: Region<N>): N | null => {
    if (region.before !== undefined) return region.before;
    const { up } = region;
    if (!up) return null;
    for (let i = up.items.indexOf(region) + 1; i < up.items.length; i++) {
      const node = firstNode(up.items[i]);
      if (node !== undefined) return node;
    }
    return nextNode(up);
  };

  const eachNode = (region: Region<N>, fn: (node: N) => void) =>
    region.items.forEach((i) => (isLeaf(i) ? fn(i.node) : eachNode(i, fn)));

  const clear = (region: Region<N>) => {
    eachNode(region, (node) => host.remove(region.parent, node));
    region.items = [];
    region.text = false;
  };

  const addRegion = (region: Region<N>): Region<N> => {
    const child: Region<N> = { up: region, parent: region.parent, items: [] };
    region.items.push(child);
    return child;
  };

  const insertLeaf = (node: N, region: Region<N>) => {
    const before = nextNode(region);
    region.items.push({ node });
    host.insert(region.parent, node, before);
  };

  /** Add a child at the end of a region. */
  const mount = (child: Child, region: Region<N>): void => {
    // (an empty text: {() => text() && <View/>})
    if (child === null || child === undefined || child === '' || typeof child === 'boolean') return;
    if (typeof child === 'function') return mountReactive(child, region);
    if (Array.isArray(child)) return child.forEach((c) => mount(c, region));
    if (isText(child)) {
      if (!host.createText) throw new Error(`Text must be inside <Text>: "${child}"`);
      return insertLeaf(host.createText(String(child)), region);
    }
    if (isPromise(child)) return mountPromise(child, region);
    // data (an object of a server's answer) is not an element: only what jsx() made, or a component
    if (!isVNode(child)) throw new Error(notAnElement(child));
    const { type, props } = child;
    if (typeof type === 'function') {
      if (isFor(type)) mountFor(props, region);
      else mount(untrack(() => type(props)), region);
    } else if (type === 'Fragment') {
      if (props.dangerouslySetInnerHTML !== undefined) mountRaw(props.dangerouslySetInnerHTML, region);
      else mount(props.children, region);
    } else mountNode((child.native && host.native) || host, type, props, region);
  };

  const mountRaw = (html: any, region: Region<N>) => {
    if (!host.createRaw) throw new Error('This platform has no html');
    for (const node of host.createRaw(html === null || html === undefined ? '' : String(html), region.parent)) insertLeaf(node, region);
  };

  /**
   * {fn}: the content follows fn. A text is changed in place; anything else is made again, in a root of its own (the
   * effect only reads fn, so an unchanged value leaves the content alone).
   */
  const mountReactive = (fn: () => Child, region: Region<N>) => {
    const own = addRegion(region);
    const owner = getOwner();
    let prev: any = own; // nothing is equal to it
    // under the owner of the place: disposed with it
    let disposeContent: (() => void) | null = null;
    createRenderEffect(() => {
      const child = fn();
      if (Object.is(child, prev)) return;
      prev = child;
      untrack(() =>
        batch(() => {
          if (own.text && isText(child) && child !== '' && host.setText) {
            host.setText((own.items[0] as Leaf<N>).node, String(child));
            return;
          }
          disposeContent?.();
          disposeContent = null;
          clear(own);
          if (child === null || child === undefined || typeof child === 'boolean' || isText(child)) {
            mount(child, own);
            own.text = own.items.length === 1 && isText(child);
          } else {
            createRoot((dispose) => {
              disposeContent = dispose;
              mount(child, own);
            }, owner);
          }
        })
      );
    });
  };

  const mountPromise = (promise: Promise<Child>, region: Region<N>) => {
    const own = addRegion(region);
    const owner = getOwner();
    const mine = tracker;
    let gone = false;
    onCleanup(() => (gone = true));
    const done = promise.then((child) => {
      if (gone) return;
      const prev = tracker;
      tracker = mine;
      try {
        runWithOwner(owner, () => batch(() => mount(child, own)));
      } finally {
        tracker = prev;
      }
    });
    mine?.pending.push(done);
    host.wait?.(done);
  };

  /** h: the host of this node (the native host for a primitive on the web); its parent is the main host's. */
  const mountNode = (h: Host<N>, type: string, props: any, region: Region<N>) => {
    const node = h.createNode(type, region.parent, props);
    let hasEvent = false;
    let names = Object.keys(props);
    // css first: class names below it use its ids. src last, after onLoad: a picture that is at hand is loaded at once
    if ('css' in props && names[0] !== 'css') names = ['css', ...names.filter((n) => n !== 'css')];
    if ('src' in props) names = names.filter((n) => n !== 'src').concat('src');
    const special = h.special;
    for (const name of names) {
      const value = props[name];
      if (name === 'children' || name === 'key' || value === undefined || value === null) continue;
      const own = special && special[name];
      if (own) {
        if (value !== false && own(node, value, props)) hasEvent = true;
      } else if (name === 'style') {
        bindStyle(h, node, value);
      } else if (name === 'ref') {
        if (typeof value !== 'function') continue;
        const handle = h.handle ? h.handle(node) : node;
        if (refs) refs.push(() => value(handle));
        else value(handle);
      } else if (EVENT.test(name)) {
        if (typeof value !== 'function') continue;
        const event = name[2].toLowerCase() + name.slice(3);
        const handler = h.event ? h.event(node, event, value, props) : value;
        if (!handler) continue;
        hasEvent = true;
        h.setEvent(node, event, handler);
      } else if (typeof value === 'function') {
        bind(value, (v) => h.setProp(node, name, v));
      } else {
        h.setProp(node, name, value);
      }
    }
    if ((hasEvent || type.includes('.')) && h.release) onCleanup(() => h.release!(node));
    // children first, so the parent is attached only once, complete
    if (props.children !== undefined) mount(props.children, { up: null, parent: node, items: [] });
    insertLeaf(node, region);
  };

  const bind = (fn: () => any, apply: (value: any) => void) => {
    let prev: any;
    let first = true;
    createRenderEffect(() => {
      const value = fn();
      if (!first && value === prev) return;
      first = false;
      prev = value;
      apply(value);
    });
  };

  // media() of lupine.native.core: a value by the width of the window, which knows its steps
  const setMedia = (h: Host<N>, node: N, key: string, value: any) => {
    const { base, steps } = value.steps() as { base: PropValue; steps: [number, PropValue][] };
    h.setMedia!(node, key, base, steps);
  };
  /** style: an object (its values may be functions or media()), a list of them, a string, or a function of these */
  const bindStyle = (h: Host<N>, node: N, style: any) => {
    if (typeof style === 'string') return h.setProp(node, 'style', style);
    if (typeof style !== 'function') {
      const flat = flattenStyle(style);
      for (const key in flat) {
        const value = flat[key];
        if (typeof value === 'function' && value.steps && h.setMedia) setMedia(h, node, key, value);
        else if (typeof value === 'function') bind(value, (v) => h.setStyle(node, key, v));
        else if (value !== undefined) h.setStyle(node, key, value);
      }
      return;
    }
    let prev: Record<string, any> = {};
    let text = false;
    createRenderEffect(() => {
      const now = style();
      if (typeof now === 'string') {
        h.setProp(node, 'style', now);
        prev = {};
        text = true;
        return;
      }
      if (text) h.setProp(node, 'style', undefined);
      text = false;
      const next = flattenStyle(now);
      for (const key in next) {
        const value = next[key];
        if (typeof value === 'function' && value.steps && h.setMedia) {
          setMedia(h, node, key, value);
          delete next[key];
        } else if (typeof value === 'function') next[key] = value();
      }
      for (const key in prev) if (next[key] === undefined) h.setStyle(node, key, undefined);
      for (const key in next) if (next[key] !== undefined && next[key] !== prev[key]) h.setStyle(node, key, next[key]);
      prev = next;
    });
  };

  /** The list is all that is in its host parent (an empty fallback aside): it can be cleared at once. */
  const fillsParent = (list: Region<N>) => {
    const up = list.up;
    if (!up || up.up || up.before !== undefined) return false;
    return up.items.every((i) => i === list || (!isLeaf(i) && firstNode(i) === undefined));
  };

  const mountFor = <T>(props: ForProps<T>, region: Region<N>) => {
    const list = addRegion(region);
    const owner = getOwner();
    const renderRow = (Array.isArray(props.children) ? props.children[0] : props.children) as ForProps<T>['children'];
    let rows: Row<N, T>[] = [];
    onCleanup(() => rows.forEach((r) => r.dispose()));

    createRenderEffect(() => {
      const items: readonly T[] = (typeof props.each === 'function' ? props.each() : props.each) || [];
      untrack(() =>
        batch(() => {
          if (!items.length) {
            if (!rows.length) return;
            rows.forEach((row) => row.dispose());
            if (host.removeAll && fillsParent(list)) {
              host.removeAll(list.parent);
              list.items = [];
            } else clear(list);
            rows = [];
            return;
          }
          // reuse rows by identity; the same item may be in the list more than once
          const old = new Map<T, number[]>();
          for (let i = rows.length - 1; i >= 0; i--) {
            const at = old.get(rows[i].item);
            if (at) at.push(i);
            else old.set(rows[i].item, [i]);
          }
          const from: number[] = []; // old index of each new row, -1 for a new one
          for (let i = 0; i < items.length; i++) {
            const at = old.get(items[i]);
            from.push(at && at.length ? at.pop()! : -1);
          }
          const kept = new Set(from);
          if (rows.length && kept.size === 1 && kept.has(-1) && host.removeAll && fillsParent(list)) {
            // all rows are new
            rows.forEach((row) => row.dispose());
            host.removeAll(list.parent);
          } else {
            rows.forEach((row, i) => {
              if (kept.has(i)) return;
              row.dispose();
              clear(row.region);
            });
          }

          // 1. move the kept rows that are out of order (all others stay untouched), from the end
          const next: (Row<N, T> | null)[] = from.map((i) => (i < 0 ? null : rows[i]));
          list.items = next.filter((r) => r).map((r) => r!.region);
          const stay = longestIncreasing(from);
          let before = nextNode(list);
          for (let i = next.length - 1; i >= 0; i--) {
            const row = next[i];
            if (!row) continue;
            const anchor = before;
            if (!stay.has(i)) eachNode(row.region, (node) => host.insert(list.parent, node, anchor));
            const first = firstNode(row.region);
            if (first !== undefined) before = first;
            row.setIndex(i);
          }

          // 2. create the new rows in order
          const anchors: (N | null)[] = [];
          let anchor = nextNode(list);
          for (let i = next.length - 1; i >= 0; i--) {
            anchors[i] = anchor;
            const first = next[i] && firstNode(next[i]!.region);
            if (first !== undefined && first !== null) anchor = first;
          }
          const created: Row<N, T>[] = [];
          list.items = [];
          for (let i = 0; i < next.length; i++) {
            let row = next[i];
            if (!row) {
              const [index, setIndex] = createSignal(i);
              const added: Row<N, T> = {
                item: items[i],
                region: { up: list, parent: list.parent, items: [], before: anchors[i] },
                setIndex,
                dispose: () => {},
              };
              row = next[i] = added;
              created.push(added);
              list.items.push(added.region);
              createRoot((dispose) => {
                added.dispose = dispose;
                mount(renderRow(items[i], index), added.region);
              }, owner);
            } else {
              list.items.push(row.region);
            }
          }
          created.forEach((row) => delete row.region.before);
          rows = next as Row<N, T>[];
        })
      );
    });

    if (props.fallback !== undefined) {
      mountReactive(() => (((typeof props.each === 'function' ? props.each() : props.each) || []).length ? null : props.fallback), region);
    }
  };

  /** Move the regions of a mount to another host parent. */
  const retarget = (region: Region<N>, from: N, to: N) => {
    if (region.parent === from) region.parent = to;
    for (const item of region.items) if (!isLeaf(item)) retarget(item, from, to);
  };

  /**
   * Mount into a host container. hold: refs and effects wait for attach() (the container is a fragment that goes into
   * the page later, when ready says that the async parts are in).
   */
  const mountIn = (child: Child | (() => Child), container: N, hold = false): Mounted<N> => {
    const region: Region<N> = { up: null, parent: container, items: [] };
    const owner: Owner = hold ? createDeferredOwner() : createRoot(() => getOwner()!, null);
    const mine: Tracker = { pending: [], held: hold ? [] : null };
    const prevTracker = tracker;
    const prevRefs = refs;
    tracker = mine;
    refs = null;
    try {
      runWithOwner(owner, () => batch(() => mount(child as Child, region)));
    } finally {
      tracker = prevTracker;
      refs = prevRefs;
    }
    const ready = (async () => {
      while (mine.pending.length) await Promise.all(mine.pending.splice(0).map((p) => p.catch((e) => console.error(e))));
    })();
    let stopped = false;
    return {
      ready,
      attach: (parent) => {
        if (parent !== undefined && parent !== region.parent) retarget(region, region.parent, parent);
        const held = mine.held;
        mine.held = null;
        if (held) runAll(held);
        if (hold) releaseEffects(owner);
      },
      stop: (leave) => {
        if (stopped) return;
        stopped = true;
        mine.held = null;
        disposeOwner(owner);
        if (leave) region.items = [];
        else clear(region);
      },
    };
  };

  /** Mount into a host container. Returns a function that removes everything again. */
  const render = (child: Child | (() => Child), container: N): (() => void) => mountIn(child, container).stop;

  return { render, mount: mountIn };
};

const flattenStyle = (style: any): Record<string, any> => {
  if (!style) return {};
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flattenStyle));
  return { ...style };
};

/** Positions of the longest increasing subsequence (ignoring -1): these rows don't have to move. */
export const longestIncreasing = (list: number[]): Set<number> => {
  const tails: number[] = [];
  const prev: number[] = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i] < 0) continue;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[tails[mid]] < list[i]) lo = mid + 1;
      else hi = mid;
    }
    prev[i] = lo > 0 ? tails[lo - 1] : -1;
    tails[lo] = i;
  }
  const result = new Set<number>();
  for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = prev[i]) result.add(i);
  return result;
};
