// The native runtime of a WeChat mini program (Skyline), in JavaScript: what cpp/lupine/runtime.cpp and a platform
// host give the other platforms (globalThis.__lupine, see src/native-globals.d.ts). src/native.ts runs on it as on
// them. It is the first module of the bundle (the starter that lupine-native weapp writes imports it before the app).
//
// Views: a table of nodes. The page shows the root with the component ln-tree; an ln-tree shows LEVELS levels of
// nodes with templates (bin/weapp.js writes them), the nodes below are ln-trees again, and so are the children of a
// scroll view (rows of a list). A component owns the data of its levels ({n: tree}); a change is a path into it
// ('n.c[2].x'), sent with one setData per component after the effects of a turn.
import { toCss, transforms } from '../../web/src/css';
import { call as callWx, callSync as callSyncWx, setEmitter, shareMessage } from './calls';

import { complete } from './context';
import { download, flavor, mp as wx, toPath } from './wx';
declare const getApp: any;

/** how many levels of nodes an ln-tree shows (bin/weapp.js writes as many templates) */
export const LEVELS = 4;

const g = globalThis as any;
const timeOrigin = Date.now();
// native.ts replaces these: the runtime keeps the platform's own
const platformTimeout: typeof setTimeout = g.setTimeout.bind(g);
const platformConsole = g.console;

type Data = { [key: string]: any };
interface Node {
  id: number;
  type: string;
  parent: number;
  kids: number[];
  css: Map<string, string>;
  /** transform parts: translateX ... in the order of css.ts */
  tf: Map<string, string>;
  /** what the templates show: t s x ... (the children are kids) */
  props: Data;
  dirty: Set<string> | null;
  events: Set<string>;
  /** the ln-tree, when the node is at the top of one */
  comp?: any;
  testID?: string;
  /** what the user has typed (the field shows it; value isn't sent back) */
  typed?: string;
  caret?: number;
  focused?: boolean;
  /** x y width height pageX pageY, after the last time it was measured */
  box?: number[];
  canvas?: { node: any; ctx: any; width: number; height: number; dpr: number } | null;
}

const nodes = new Map<number, Node>();
let nextId = 1;
const pending = new Set<Node>();
let scheduled = false;
let waiting = 0;
const idleWaiters: (() => void)[] = [];

const emit = (node: number, name: string, payload?: any) => g.__lupineEvent?.(node, name, payload);

// ---- sending

/** the node is the top of a component: the root, a child of a scroll view, LEVELS levels below the last top */
const localOf = (n: Node): number => {
  if (!n.parent) return 0;
  const p = nodes.get(n.parent)!;
  if (p.type === 'scroll') return 0;
  const l = localOf(p) + 1;
  return l >= LEVELS ? 0 : l;
};
/** the node at the top of the component that shows n, and the path to n in its data */
const placeOf = (n: Node): [Node, string] => {
  let path = '';
  let cur = n;
  for (let l = localOf(n); l > 0; l--) {
    const p = nodes.get(cur.parent)!;
    path = `.c[${p.kids.indexOf(cur.id)}]` + path;
    cur = p;
  }
  return [cur, 'n' + path];
};
const childEntry = (n: Node, k: number, local: number) => (n.type === 'scroll' || local + 1 >= LEVELS ? { i: k, b: 1 } : serialize(nodes.get(k)!, local + 1));
/** the children as the page gets them (and what it has now: sentKids) */
const childData = (n: Node, local: number) => {
  (n as any).sentKids = n.kids.slice();
  return n.kids.map((k) => childEntry(n, k, local));
};
/**
 * The places of the children that changed, when only a few did and there are as many as before (a row of a long list
 * replaced): those entries go alone, not the whole list again (Skyline compares all of it, 300 rows: 120 ms)
 */
const changedPlaces = (n: Node): number[] | null => {
  const before: number[] | undefined = (n as any).sentKids;
  if (!before || before.length !== n.kids.length || n.kids.length < 8) return null;
  const out: number[] = [];
  for (let k = 0; k < n.kids.length; k++) if (n.kids[k] !== before[k] && out.push(k) * 4 > n.kids.length) return null;
  return out;
};
const serialize = (n: Node, local: number): Data => ({ i: n.id, ...n.props, c: childData(n, local) });
const shown = (n: Node): boolean => {
  for (let cur = n; ; cur = nodes.get(cur.parent)!) {
    if (cur.id === root) return true;
    if (!cur.parent || !nodes.has(cur.parent)) return false;
  }
};
const cover = (n: Node, local: number, covered: Set<number>) => {
  covered.add(n.id);
  if (n.type !== 'scroll' && local + 1 < LEVELS) for (const k of n.kids) cover(nodes.get(k)!, local + 1, covered);
};

/** setData calls and how long they took until the page had them (tests of speed read it: __lupineMp.stats) */
const stats = { sent: 0, done: 0, ms: 0, max: 0 };
const done = () => {
  if (--waiting > 0) return;
  afterRender();
  while (idleWaiters.length && waiting === 0 && !scheduled) idleWaiters.shift()!();
};
const setData = (comp: any, data: Data) => {
  waiting++;
  stats.sent++;
  const t = Date.now();
  try {
    comp.setData(data, () => {
      const ms = Date.now() - t;
      stats.done++;
      stats.ms += ms;
      if (ms > stats.max) stats.max = ms;
      done();
    });
  } catch (e) {
    waiting--;
    platformConsole.error('[lupine] setData', e);
  }
};
/** everything that has been sent is on the screen */
export const whenIdle = () => new Promise<void>((r) => (waiting === 0 && !scheduled ? r() : idleWaiters.push(r)));

const send = () => {
  scheduled = false;
  const out = new Map<any, Data>();
  const to = (comp: any) => out.get(comp) || (out.set(comp, {}), out.get(comp)!);
  const covered = new Set<number>();
  // children first: what they bring is sent with them
  for (const n of pending) {
    if (!n.dirty?.has('c') || !nodes.has(n.id) || !shown(n)) continue;
    const [top, path] = placeOf(n);
    if (!top.comp) continue;
    const local = localOf(n);
    const places = changedPlaces(n);
    const sent = places ? places.map((k) => n.kids[k]) : n.kids;
    if (n.type !== 'scroll' && local + 1 < LEVELS) for (const k of sent) cover(nodes.get(k)!, local + 1, covered);
    if (!places) to(top.comp)[path + '.c'] = childData(n, local);
    else {
      for (const k of places) to(top.comp)[`${path}.c[${k}]`] = childEntry(n, n.kids[k], local);
      (n as any).sentKids = n.kids.slice();
    }
  }
  for (const n of pending) {
    if (!n.dirty || covered.has(n.id) || !nodes.has(n.id) || !shown(n)) continue;
    const [top, path] = placeOf(n);
    if (!top.comp) continue;
    const data = to(top.comp);
    n.dirty.forEach((k) => k !== 'c' && (data[`${path}.${k}`] = n.props[k]));
    // the translate on its way to the screen (a measured box has it)
    if (n.dirty.has('s')) (n as any).sent = [n.tf.get('translateX'), n.tf.get('translateY')];
  }
  for (const n of pending) n.dirty = null;
  pending.clear();
  out.forEach((data, comp) => {
    for (const _ in data) return setData(comp, data);
  });
  // nothing sent: still a turn that has ended
  if (!waiting) {
    waiting++;
    done();
  }
};

const change = (n: Node, key: string, value?: any) => {
  if (key !== 'c') {
    if (n.props[key] === value && !(n.dirty && n.dirty.has(key))) return;
    n.props[key] = value;
  }
  (n.dirty || (n.dirty = new Set())).add(key);
  pending.add(n);
  if (!scheduled) {
    scheduled = true;
    // after the effects of lupine.core, which run in a microtask, too
    Promise.resolve().then(send);
  }
};

// ---- styles

// A child that its column doesn't stretch (alignItems or alignSelf center, flex-start, flex-end) is, in Yoga, as wide as
// its content but at most the column. Skyline doesn't stop at the column: a long text ran out of it in one line.
// - A view without a width of its own gets max-width: 100%.
// - A <text> is laid out once, as wide as its words in one line, unless its box gets a width (max-width on it cuts the
//   box, not the line). So such a text is shown in a view (wrapped: n.props.w) with the box styles and max-width: 100%,
//   and the <text> in it fills it, with the styles of the letters (n.props.ts).
const letterCss = /^(color$|font|text-|line-height$|letter-spacing$|white-space$|word-|direction$|-webkit-text)/;
const unstretched = (n: Node) => {
  const p = nodes.get(n.parent);
  if (!p || /^row/.test(p.css.get('flex-direction') || (p.props.hz ? 'row' : 'column'))) return false;
  const self = n.css.get('align-self');
  return (self && self !== 'auto' ? self : p.css.get('align-items') || 'stretch') !== 'stretch';
};
/** after a change of the node's place or of the alignment of its parent (see unstretched) */
const refit = (n: Node) => {
  const fit = unstretched(n);
  if (!!(n as any).fit === fit) return;
  (n as any).fit = fit;
  if (n.type === 'text') change(n, 'w', fit);
  change(n, 's', styleText(n));
};

const styleText = (n: Node) => {
  let s = '';
  if (n.type === 'text' && n.props.w) {
    // a wrapped text: the box here, the letters in ts
    let ts = '';
    n.css.forEach((v, k) => (letterCss.test(k) ? (ts += `${k}:${v};`) : (s += `${k}:${v};`)));
    if (!n.css.has('max-width')) s += 'max-width:100%;';
    change(n, 'ts', ts);
  } else {
    n.css.forEach((v, k) => (s += `${k}:${v};`));
    if ((n as any).fit && !n.css.has('width') && !n.css.has('max-width')) s += 'max-width:100%;';
  }
  if (n.type === 'scroll') s += fitStyle(n);
  if (n.tf.size) {
    // the order of the native shells: move, then turn, then scale (CSS applies the last first)
    let t = '';
    for (const k of order) if (n.tf.has(k)) t += `${k}(${n.tf.get(k)}) `;
    s += `transform:${t.trim()};`;
  }
  return s;
};
// css.ts gives the parts of a transform as custom properties (--ln-x): here the whole transform
const transformOf: { [name: string]: [string, (v: any) => string] } = {
  translateX: ['translateX', (v) => `${v}px`],
  translateY: ['translateY', (v) => `${v}px`],
  rotate: ['rotate', (v) => `${v}deg`],
  rotateX: ['rotateX', (v) => `${v}deg`],
  rotateY: ['rotateY', (v) => `${v}deg`],
  scale: ['scale', (v) => String(v)],
  scaleX: ['scaleX', (v) => String(v)],
  scaleY: ['scaleY', (v) => String(v)],
};
const order = Object.keys(transformOf);
const setStyle = (n: Node, name: string, value: any) => {
  if (name in transforms || name in transformOf) {
    const t = transformOf[name];
    if (!t) return;
    if (value === undefined || value === null) n.tf.delete(t[0]);
    else n.tf.set(t[0], t[1](value));
  } else if (name === 'color' && n.type === 'icon') {
    // an icon is a picture: its color goes into the svg
    n.props.ico = value ?? undefined;
    change(n, 'ic', iconUri(n));
    return;
  } else if (name === 'textGradient') {
    // Skyline: no text clipped to a background
    return;
  } else {
    for (const [k, v] of toCss(name, value)) v === null ? n.css.delete(k) : n.css.set(k, v);
  }
  if (name === 'alignSelf') refit(n);
  else if (name === 'alignItems' || name === 'flexDirection') for (const k of n.kids) refit(nodes.get(k)!);
  change(n, 's', styleText(n));
  // the box is measured right after the render: once more when the transition has ended
  const transition = n.css.get('transition');
  if (transition && (name in transformOf || name === 'opacity')) {
    const ms = parseFloat(transition.split(' ')[1]) || 0;
    clearTimeout((n as any).ended);
    (n as any).ended = platformTimeout(afterRender, ms + 30);
  }
};

// ---- props

const modes: Data = { cover: 'aspectFill', contain: 'aspectFit', stretch: 'scaleToFill', center: 'center' };
const keyboards: Data = { number: 'number', decimal: 'digit', email: 'text', default: 'text' };
/** "text US color US size US weight US decoration US background US id US style US family RS ..." (components.ts) */
const parseSpans = (text: string) =>
  String(text || '')
    .split('\u001e')
    .filter((s) => s !== '')
    .map((part, k) => {
      const [x, color, size, weight, decoration, background, id, style, family] = part.split('\u001f');
      let s = '';
      if (color) s += `color:${color};`;
      if (size) s += `font-size:${size}px;`;
      if (weight) s += `font-weight:${weight};`;
      if (decoration) s += `text-decoration:${decoration};`;
      if (background) s += `background-color:${background};`;
      if (style) s += `font-style:${style};`;
      if (family) s += `font-family:${family};`;
      return { x, s, id: id === undefined || id === '' ? -1 : Number(id), k };
    });

const iconUri = (n: Node) => {
  const color = n.props.ico || '#000';
  const fill = n.props.icf;
  const width = n.props.icw ?? 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${n.props.icp || ''}" fill="${fill ? color : 'none'}" stroke="${fill ? 'none' : color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};


/** the classes of a node besides its type: bare (no style of its own), pointerEvents */
const classes = (n: Node) => {
  const pe = (n as any).pe;
  return [(n as any).bare && 'ln-bare', pe === 'none' && 'ln-none', pe === 'box-none' && 'ln-box-none', pe === 'box-only' && 'ln-box-only'].filter(Boolean).join(' ');
};

const setProp = (n: Node, name: string, value: any) => {
  const t = n.type;
  switch (name) {
    case 'text':
    case 'title':
      return change(n, 'x', value === undefined || value === null ? '' : String(value));
    case 'spans':
      return change(n, 'sp', parseSpans(value));
    case 'numberOfLines':
      return change(n, 'nl', Number(value) || 0);
    case 'selectable':
      return change(n, 'sel', !!value);
    case 'testID':
      n.testID = value === undefined || value === null ? undefined : String(value);
      return;
    case 'value':
      if (t === 'input' || t === 'textarea') {
        const v = value === undefined || value === null ? '' : String(value);
        // what the user has typed is already in the field
        if (n.typed !== undefined && v === n.typed && n.props.v !== undefined) return;
        // the field shows what was typed, not what was sent last: a value that refuses a key (digits only) can be
        // the same as the one sent before, and the page would see no change → first what the field shows, then it
        if (n.typed !== undefined && v !== n.typed && n.props.v === v) {
          change(n, 'v', n.typed);
          n.typed = v;
          whenIdle().then(() => n.typed === v && change(n, 'v', v));
          return;
        }
        n.typed = v;
        return change(n, 'v', v);
      }
      if (t === 'switch') return change(n, 'v', !!value);
      return change(n, 'v', Number(value) || 0);
    case 'placeholder':
      return change(n, 'ph', value ?? '');
    case 'placeholderColor':
      return change(n, 'pc', value ? `color:${value}` : '');
    case 'secureTextEntry':
      return change(n, 'pw', !!value);
    case 'keyboardType':
      return change(n, 'kt', keyboards[value] || 'text');
    case 'maxLength':
      return change(n, 'ml', Number(value) || -1);
    case 'editable':
      return change(n, 'dis', value === false);
    case 'disabled':
      return change(n, 'dis', !!value);
    case 'autoFocus':
      return value ? change(n, 'fo', true) : undefined;
    case 'returnKey':
      return change(n, 'rk', value || 'done');
    case 'bare':
      (n as any).bare = !!value;
      return change(n, 'k', classes(n));
    case 'min':
      return change(n, 'mn', Number(value) || 0);
    case 'max':
      return change(n, 'mx', Number(value) || 0);
    case 'step':
      return change(n, 'stp', Number(value) || 1);
    case 'src':
      n.props.loaded = false;
      if (t === 'image') change(n, 'ld', true);
      n.props.from = value ?? '';
      return source(n);
    case 'headers':
      n.props.hd = value || '';
      return n.props.from && source(n);
    case 'resizeMode':
      return change(n, 'md', modes[value] || 'aspectFill');
    case 'path':
      n.props.icp = value ?? '';
      return change(n, 'ic', iconUri(n));
    case 'fill':
      if (t !== 'icon') return;
      n.props.icf = !!value;
      return change(n, 'ic', iconUri(n));
    case 'strokeWidth':
      n.props.icw = value;
      return change(n, 'ic', iconUri(n));
    case 'horizontal':
      change(n, 'hz', !!value);
      return n.kids.forEach((k) => refit(nodes.get(k)!));
    case 'showsIndicator':
      return change(n, 'nb', value === false);
    case 'scrollEnabled':
      return change(n, 'ns', value === false);
    case 'paging':
      return change(n, 'pg', !!value);
    case 'page':
      return scrollToPage(n, Number(value) || 0);
    case 'snapInterval':
      return change(n, 'snp', Number(value) || 0);
    case 'feedback':
      return change(n, 'calm', !value);
    case 'pointerEvents':
      (n as any).pe = value || 'auto';
      return change(n, 'k', classes(n));
    case 'transition':
      if (value) n.css.set('transition', `transform ${value}ms ease-out, opacity ${value}ms`);
      else n.css.delete('transition');
      return change(n, 's', styleText(n));
    case 'paused':
      return change(n, 'pa', !!value);
    case 'muted':
    case 'loop':
    case 'controls':
      return change(n, name.slice(0, 2), !!value);
    case 'tintColor':
      return;
    case 'antialias':
      n.props.aa = value !== false;
      return;
    case 'alpha':
      n.props.al = !!value;
      return;
    case 'size':
      return change(n, 'k', value === 'large' ? 'ln-spinner-large' : '');
    case 'appearance':
      return;
    case 'exit':
      exiting = true;
      try {
        wx.exitMiniProgram();
      } catch {}
      return;
  }
};

// ---- events of the components (ln-tree calls these)

const fromEvent = (e: any) => Number(e?.currentTarget?.dataset?.i ?? e?.target?.dataset?.i);
const touchType: Data = { touchstart: 'start', touchmove: 'move', touchend: 'end', touchcancel: 'cancel' };
// where the view was when the finger came down
const origins = new Map<number, number[]>();
const touchPayload = (id: number, e: any) => {
  const type = touchType[e.type] || 'move';
  if (type === 'start' || !origins.has(id)) origins.set(id, boxOf(id));
  const o = origins.get(id)!;
  const point = (t: any) => ({ id: t.identifier, x: t.clientX - o[4], y: t.clientY - o[5], pageX: t.clientX, pageY: t.clientY });
  const changed = (e.changedTouches || [])[0];
  const all = [...(e.touches || [])].map(point);
  const p = changed ? point(changed) : all[0];
  if (type === 'end' || type === 'cancel') {
    if (!(e.touches || []).length) origins.delete(id);
    return { type, time: e.timeStamp || Date.now(), point: p, touches: all.filter((t) => t.id !== p.id) };
  }
  return { type, time: e.timeStamp || Date.now(), point: p, touches: all.some((t) => t.id === p.id) ? all : [...all, p] };
};

export const componentEvent = (name: string, e: any) => {
  const id = fromEvent(e);
  const n = nodes.get(id);
  if (!n) return;
  const d = e.detail || {};
  switch (name) {
    case 'tap':
      return n.props.dis ? undefined : emit(id, 'press');
    case 'lp':
      return n.props.dis ? undefined : emit(id, 'longPress');
    case 'tch':
      return emit(id, 'touch', touchPayload(id, e));
    case 'span':
      return emit(id, 'spanPress', Number(e.currentTarget.dataset.s));
    case 'inp':
      n.typed = String(d.value ?? '');
      n.caret = d.cursor ?? n.typed.length;
      emit(id, 'changeText', n.typed);
      if (n.events.has('contentSize')) contentSize(n);
      return;
    case 'sub':
      return emit(id, 'submit', String(d.value ?? n.typed ?? ''));
    case 'foc':
      n.focused = true;
      return emit(id, 'focus');
    case 'blr':
      n.focused = false;
      if (n.props.fo) change(n, 'fo', false);
      return emit(id, 'blur');
    case 'sw':
      n.props.v = !!d.value;
      return emit(id, 'valueChange', !!d.value);
    case 'sl':
      n.props.v = Number(d.value);
      return emit(id, 'valueChange', Number(d.value));
    case 'scr': {
      const b = boxOf(id);
      const x = d.scrollLeft || 0;
      const y = d.scrollTop || 0;
      n.props.sx = x;
      n.props.sy = y;
      if (n.events.has('scroll')) emit(id, 'scroll', { x, y, contentWidth: d.scrollWidth || 0, contentHeight: d.scrollHeight || 0, width: b[2], height: b[3] });
      if (n.props.pg && b[2] > 0) settlePage(n, x, b[2]);
      if (n.props.snp) {
        (n as any).most = n.props.hz ? (d.scrollWidth || 0) - b[2] : (d.scrollHeight || 0) - b[3];
        clearTimeout((n as any).resting);
        (n as any).resting = platformTimeout(() => snapRest(n), 150);
      }
      return;
    }
    case 'ld':
      n.props.loaded = true;
      // a picture: its size; a video: its duration, too
      return emit(id, 'load', n.type === 'video' ? { width: d.width || 0, height: d.height || 0, duration: d.duration || 0 } : { width: d.width || 0, height: d.height || 0 });
    case 'er':
      return emit(id, 'error', String(d.errMsg || 'error'));
    case 'vend':
      return emit(id, 'end');
    case 'vtime':
      if ((n as any).waiting) {
        (n as any).waiting = false;
        emit(id, 'buffering', false);
      }
      return emit(id, 'progress', { position: d.currentTime || 0, duration: d.duration || 0 });
    case 'vwait':
      (n as any).waiting = true;
      return emit(id, 'buffering', true);
    case 'vplay':
      if (!(n as any).waiting) return;
      (n as any).waiting = false;
      return emit(id, 'buffering', false);
  }
};

// paging: the scroll view of Skyline doesn't stop at pages; it is taken there when it rests
const pageTimers = new Map<number, any>();
const settlePage = (n: Node, x: number, width: number) => {
  clearTimeout(pageTimers.get(n.id));
  pageTimers.set(
    n.id,
    platformTimeout(() => {
      const page = Math.round(x / width);
      if (Math.abs(page * width - x) > 1) scrollTo(n, page * width, 0, true);
      if (n.props.page !== page) {
        n.props.page = page;
        emit(n.id, 'page', page);
      }
    }, 120)
  );
};
/** the picture or video of a node: with headers, from a temporary file (downloaded with them) */
const source = (n: Node) => {
  const from: string = n.props.from;
  if (!n.props.hd || !/^https?:/i.test(from)) return change(n, 'src', toPath(from));
  const asked = ((n as any).fetching = from + '\n' + n.props.hd);
  download(from, n.props.hd).then(
    (file) => (n as any).fetching === asked && change(n, 'src', file),
    (e) => (n as any).fetching === asked && nodes.has(n.id) && (change(n, 'src', ''), emit(n.id, 'error', e.message))
  );
};
const scrollTo = (n: Node, x: number, y: number, animated: boolean) => {
  change(n, 'sa', animated);
  // the same value again doesn't move it: a tiny difference does
  // (only the ones given: scroll-left of nothing is a warning each time)
  if (typeof x === 'number' && isFinite(x)) change(n, 'sl', n.props.sl === x ? x + 0.01 : x);
  if (typeof y === 'number' && isFinite(y)) change(n, 'st', n.props.st === y ? y + 0.01 : y);
};
/** a scrolling view with snapInterval has come to rest: to the nearest multiple, then snap */
const snapRest = (n: Node) => {
  const px = n.props.snp;
  if (!px || !nodes.has(n.id)) return;
  const at = n.props.hz ? n.props.sx || 0 : n.props.sy || 0;
  const index = Math.round(at / px);
  const most = (n as any).most;
  const to = most > 0 ? Math.min(index * px, most) : index * px;
  if (Math.abs(at - to) > 1) return n.props.hz ? scrollTo(n, to, 0, true) : scrollTo(n, 0, to, true);
  emit(n.id, 'snap', index);
};
const scrollToPage = (n: Node, page: number) => {
  const w = boxOf(n.id)[2];
  if (n.props.page === page) return;
  n.props.page = page;
  if (w > 0) scrollTo(n, page * w, 0, true);
  else afterNextRender(() => scrollTo(n, page * boxOf(n.id)[2], 0, false));
};

// ---- measuring: after each render, the nodes that need it (layout events, canvases, touches, tests)

const watched = new Set<number>();
let measureAll = false;

// ---- a scroll view as big as what is in it, as in Yoga, when its style doesn't say how big along the way it scrolls:
// Skyline's scroll-view is 0 high then (a sheet with a header, a ScrollView with flexShrink: 1 and a button showed
// only the header and the button). Its first and last child are measured, and their span becomes its size.
const fitting = new Set<number>();
const pxOf = (v: string | undefined) => (v && v.endsWith('px') ? parseFloat(v) || 0 : 0);
const growOf = (n: Node) => {
  const flex = n.css.get('flex');
  return Math.max(parseFloat(n.css.get('flex-grow') || '0') || 0, flex ? parseFloat(flex) || 0 : 0);
};
/** 'height' or 'width' when the scroll view takes the size of what is in it; '' when its style or parent sets it */
const fitAxis = (n: Node): '' | 'height' | 'width' => {
  if (n.type !== 'scroll') return '';
  const axis = n.props.hz ? 'width' : 'height';
  // flex-basis: auto sets no size (NavBar on phones: the row of tabs in a ScrollView with flexBasis 'auto')
  const basis = n.css.get('flex-basis');
  if (n.css.has(axis) || (basis && basis !== 'auto') || growOf(n) > 0) return '';
  if (n.css.get('position') === 'absolute' && (axis === 'height' ? n.css.has('top') && n.css.has('bottom') : n.css.has('left') && n.css.has('right'))) return '';
  // across its parent's direction, the parent stretches it
  const p = nodes.get(n.parent);
  const row = !!p && /^row/.test(p.css.get('flex-direction') || (p.props.hz ? 'row' : 'column'));
  return row === (axis === 'width') ? axis : '';
};
const fitStyle = (n: Node) => {
  const fit = (n as any).fit;
  const axis = fit === undefined ? '' : fitAxis(n);
  return axis ? `${axis}:${fit}px;` : '';
};
const fitScrolls = () => {
  for (const id of fitting) {
    const n = nodes.get(id);
    const axis = n ? fitAxis(n) : '';
    if (!n || !axis || !n.kids.length) continue;
    const first = nodes.get(n.kids[0])?.box;
    const last = nodes.get(n.kids[n.kids.length - 1])?.box;
    if (!first || !last) continue;
    const [at, size, a, b] = axis === 'height' ? [1, 3, 'top', 'bottom'] : [0, 2, 'left', 'right'];
    const span = Math.ceil(last[at] + last[size] - first[at] + pxOf(n.css.get(`padding-${a}`)) + pxOf(n.css.get(`padding-${b}`)) + pxOf(n.css.get(`border-${a}-width`) ?? n.css.get('border-width')) + pxOf(n.css.get(`border-${b}-width`) ?? n.css.get('border-width')));
    if ((n as any).fit !== undefined && Math.abs((n as any).fit - span) < 1) continue;
    (n as any).fit = span;
    change(n, 's', styleText(n));
  }
};
const renderWaiters: (() => void)[] = [];
const afterNextRender = (f: () => void) => renderWaiters.push(f);
const boxOf = (id: number) => nodes.get(id)?.box || [0, 0, 0, 0, 0, 0];

let measuring = false;
let again = false;
const afterRender = () => {
  if (measuring) return void (again = true);
  const want = new Set<number>();
  for (const id of watched) {
    const n = nodes.get(id);
    if (!n) {
      watched.delete(id);
      continue;
    }
    want.add(id);
    if (n.parent) want.add(n.parent);
  }
  for (const id of fitting) {
    const n = nodes.get(id);
    if (!n) fitting.delete(id);
    else if (fitAxis(n) && n.kids.length) [id, n.kids[0], n.kids[n.kids.length - 1]].forEach((k) => want.add(k));
  }
  // tests: the views with a testID, and those that fingers can be on (hitTest)
  if (measureAll) nodes.forEach((n) => (n.testID || n.events.has('press') || n.events.has('touch') || n.events.has('longPress')) && want.add(n.id));
  const byComp = new Map<any, number[]>();
  for (const id of want) {
    const n = nodes.get(id);
    if (!n || !shown(n)) continue;
    const top = placeOf(n)[0];
    if (!top.comp) continue;
    (byComp.get(top.comp) || (byComp.set(top.comp, []), byComp.get(top.comp)!)).push(id);
  }
  const waiters = renderWaiters.splice(0);
  if (!byComp.size) return waiters.forEach((f) => f());
  measuring = true;
  let left = byComp.size;
  const rects = new Map<number, any>();
  // a query of a component that has gone may not answer
  const round = ++rounds;
  const late = platformTimeout(() => {
    if (round !== rounds || !measuring) return;
    platformConsole.warn(`[lupine] measuring: ${left} of ${byComp.size} queries without an answer`);
    left = 1;
    finish(null);
  }, 1500);
  const finish = (res: any[] | null, ids: number[] = []) => {
    if (round !== rounds) return;
    ids.forEach((id, k) => res && res[k] && rects.set(id, res[k]));
    if (--left) return;
    clearTimeout(late);
    rounds++;
    done();
  };
  byComp.forEach((ids, comp) => {
    const q = comp.createSelectorQuery();
    for (const id of ids) {
      // the answer has the translate that was sent: a drag that goes on meanwhile is added later (moved)
      const n = nodes.get(id);
      if (n) (n as any).asked = shiftOf(n, true);
      q.select(`#n${id}`).boundingClientRect();
    }
    q.exec((res: any[]) => finish(res, ids));
  });
  const done = () => {
    measuring = false;
    rects.forEach((r, id) => {
      const n = nodes.get(id);
      if (!n) return;
      const p = n.parent ? rects.get(n.parent) || (nodes.get(n.parent)?.box && { left: nodes.get(n.parent)!.box![4], top: nodes.get(n.parent)!.box![5] }) : null;
      const box = [r.left - (p ? p.left : 0), r.top - (p ? p.top : 0), r.width, r.height, r.left, r.top];
      const old = n.box;
      n.box = box;
      (n as any).shift = (n as any).asked || shiftOf(n);
      if (n.events.has('layout') && (!old || old[0] !== box[0] || old[1] !== box[1] || old[2] !== box[2] || old[3] !== box[3])) emit(id, 'layout', { x: box[0], y: box[1], width: box[2], height: box[3] });
      if (n.events.has('contentSize')) {
        try {
          contentSize(n);
        } catch (e: any) {
          platformConsole.error(`contentSize: ${e && e.stack}`);
        }
      }
    });
    fitScrolls();
    waiters.forEach((f) => f());
    if (again) {
      again = false;
      afterRender();
    }
  };
};
let rounds = 0;

/** translateX, translateY (px) of a node and the nodes it is in: the measured box has them */
const shiftOf = (n: Node, sent = false): [number, number] => {
  let x = 0;
  let y = 0;
  for (let cur: Node | undefined = n; cur; cur = cur.parent ? nodes.get(cur.parent) : undefined) {
    const was = sent && (cur as any).sent;
    const tx = was ? was[0] : cur.tf.get('translateX');
    const ty = was ? was[1] : cur.tf.get('translateY');
    if (tx && tx.endsWith('px')) x += parseFloat(tx) || 0;
    if (ty && ty.endsWith('px')) y += parseFloat(ty) || 0;
  }
  return [x, y];
};
/** how far a node has been moved (translate) since it was measured: a drag is quicker than measuring */
const moved = (n: Node): [number, number] => {
  const then = (n as any).shift as [number, number] | undefined;
  if (!then) return [0, 0];
  const now = shiftOf(n);
  return [now[0] - then[0], now[1] - then[1]];
};

// ---- the size that the text of a text area needs (Skyline does not tell it): its lines, measured with a canvas

let ruler: any = null;
const px = (n: Node, name: string, or: number) => {
  const v = parseFloat(n.css.get(name) || '');
  return Number.isNaN(v) ? or : v;
};
const contentSize = (n: Node) => {
  if (!n.box) return;
  const size = px(n, 'font-size', 16);
  const line = px(n, 'line-height', Math.round(size * 1.4));
  // the padding and border of .ln-textarea (weapp.js), unless the style has its own
  const inner = n.box[2] - px(n, 'padding-left', 8) - px(n, 'padding-right', 8) - 2;
  ruler = ruler || wx.createOffscreenCanvas({ type: '2d', width: 1, height: 1 }).getContext('2d');
  ruler.font = `${n.css.get('font-weight') || 'normal'} ${size}px ${n.css.get('font-family') || 'sans-serif'}`;
  const text = String(n.typed ?? n.props.v ?? '');
  let lines = 0;
  for (const part of text.split('\n')) {
    // whole words on a line, as long as they fit
    let width = 0;
    let count = 1;
    for (const word of part.split(/(?<=\s)/)) {
      const w = ruler.measureText(word).width;
      if (width > 0 && width + w > inner) {
        count++;
        width = 0;
      }
      width += w;
      while (width > inner && inner > 0) {
        count++;
        width -= inner;
      }
    }
    lines += count;
  }
  const height = lines * line + px(n, 'padding-top', 6) + px(n, 'padding-bottom', 6);
  const key = `${Math.round(inner)},${Math.round(height)}`;
  if (key === (n as any).csz) return;
  (n as any).csz = key;
  emit(n.id, 'contentSize', { width: Math.round(inner), height: Math.round(height) });
};

// ---- canvas: type="2d", its node from a query; painted with the real context

const paint = (id: number, width: number, height: number, fn: (ctx: any) => void) => {
  const n = nodes.get(id) as any;
  if (!n) return;
  // the newest painting and size, for when the canvas comes
  n.painting = fn;
  n.size = [width, height];
  const draw = (c: NonNullable<Node['canvas']>) => {
    const [w, h] = n.size;
    if (c.width !== w || c.height !== h) {
      c.node.width = Math.max(1, Math.round(w * c.dpr));
      c.node.height = Math.max(1, Math.round(h * c.dpr));
      c.width = w;
      c.height = h;
    }
    const ctx = c.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.node.width, c.node.height);
    ctx.scale(c.dpr, c.dpr);
    try {
      n.painting(ctx);
    } catch (e: any) {
      // what the context of the mini program does not have
      platformConsole.error(`canvas: ${e && e.stack}`);
    }
  };
  if (n.canvas) return draw(n.canvas);
  if (n.asking) return;
  n.asking = true;
  // Skyline creates the canvas a moment after the render: until then the query finds nothing (the DevTools have no
  // Skyline canvas at all: their query does not answer)
  withCanvas(n, (canvas) => {
    n.asking = false;
    n.canvas = { node: canvas, ctx: complete(canvas.getContext('2d')), width: 0, height: 0, dpr: wx.getWindowInfo().pixelRatio || 2 };
    clocks.set(n.id, canvas);
    draw(n.canvas);
  });
};
/** the node of the canvas of a view, once Skyline has it */
const withCanvas = (n: Node, then: (canvas: any) => void, fail?: (why: string) => void, tries = 0) => {
  if (!nodes.has(n.id)) return;
  const top = placeOf(n)[0];
  if (!top.comp) return afterNextRender(() => withCanvas(n, then, fail, tries));
  let answered = false;
  const again = () => {
    if (tries < 50 && nodes.has(n.id)) return void platformTimeout(() => withCanvas(n, then, fail, tries + 1), 100);
    (n as any).asking = false;
    if (nodes.has(n.id)) fail?.('the canvas of the view did not come');
  };
  // a query that never answers is asked again
  platformTimeout(() => !answered && ((answered = true), again()), 2000);
  top.comp
    .createSelectorQuery()
    .select(`#n${n.id}`)
    .node()
    .exec((res: any[]) => {
      if (answered) return;
      answered = true;
      const canvas = res && res[0] && res[0].node;
      if (canvas) then(canvas);
      else again();
    });
};
// GL (gl.ts): the WebGL of a canvas, as on the web
/** canvases whose requestAnimationFrame can drive the frames: GL views first */
const clocks = new Map<number, any>();
const frameClock = () => {
  let found: any = null;
  clocks.forEach((canvas, id) => {
    if (!nodes.has(id)) clocks.delete(id);
    else if (!found || nodes.get(id)!.type === 'gl.view') found = canvas;
  });
  return found && typeof found.requestAnimationFrame === 'function' ? found : null;
};
const openGl = (n: Node) =>
  withCanvas(
    n,
    (canvas) => {
      clocks.set(n.id, canvas);
      const gl = canvas.getContext('webgl2', { stencil: true, antialias: n.props.aa !== false, alpha: !!n.props.al }) || canvas.getContext('webgl', { stencil: true });
      if (!gl) return emit(n.id, 'error', 'WebGL is not available');
      contexts.set(n.id, { gl, restore: fixGl(gl, canvas), size: '' });
      restoreGl = 2;
      emit(n.id, 'context', { gl, scale: wx.getWindowInfo().pixelRatio || 2 });
    },
    (why) => emit(n.id, 'error', why)
  );
/** the WebGL contexts of GL views */
const contexts = new Map<number, { gl: any; restore: () => void; size: string }>();
// the end of a test on a phone: WeChat may keep this app (and what its GPU has) while it starts the next one
g.__lupineRelease = () => {
  contexts.forEach((c) => c.gl.getExtension('WEBGL_lose_context')?.loseContext());
  contexts.clear();
};
/**
 * Before a frame. A new context, or a canvas of another size (gl.ts), and Skyline sometimes forgets what another
 * context has bound (its program: INVALID_OPERATION for each uniform, nothing drawn): it is bound again, in this
 * frame and the next.
 */
let restoreGl = 0;
let framesAsked = 0;
const watchGl = () => {
  contexts.forEach((c) => {
    const size = `${c.gl.canvas.width},${c.gl.canvas.height}`;
    if (size !== c.size) ((c.size = size), (restoreGl = 2));
  });
  if (restoreGl <= 0) return;
  restoreGl--;
  contexts.forEach((c) => c.restore());
};
/** a property of a host object (an assignment may not take) */
const setOn = (o: any, name: string, value: unknown) => {
  try {
    o[name] = value;
  } catch {}
  if (o[name] !== value) Object.defineProperty(o, name, { value, writable: true, configurable: true });
};
/** the WebGL of Skyline on phones, closer to that of the web */
const fixGl = (gl: any, canvas: any) => {
  // three.js listens for webglcontextlost on its canvas (gl.canvas: one object, the same each time)
  const own = gl.canvas || canvas;
  if (typeof own.addEventListener !== 'function') {
    setOn(own, 'addEventListener', () => {});
    setOn(own, 'removeEventListener', () => {});
  }
  if (gl.canvas !== own) setOn(gl, 'canvas', own);
  // getParameter: 1 and 0 for flags, undefined for no object; the framebuffers that are bound, it doesn't know
  const flags = new Set([gl.DEPTH_WRITEMASK, gl.BLEND, gl.CULL_FACE, gl.DEPTH_TEST, gl.DITHER, gl.POLYGON_OFFSET_FILL, gl.SAMPLE_ALPHA_TO_COVERAGE, gl.SAMPLE_COVERAGE, gl.SAMPLE_COVERAGE_INVERT, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, gl.RASTERIZER_DISCARD, gl.TRANSFORM_FEEDBACK_ACTIVE, gl.TRANSFORM_FEEDBACK_PAUSED].filter((v) => v !== undefined));
  let [draw, read, vao, arrayBuffer, unit] = [null as unknown, null as unknown, null as unknown, null as unknown, gl.TEXTURE0];
  /** unit,target -> texture */
  const textures = new Map<string, unknown>();
  const kinds = new Map([
    [gl.TEXTURE_BINDING_2D, gl.TEXTURE_2D],
    [gl.TEXTURE_BINDING_CUBE_MAP, gl.TEXTURE_CUBE_MAP],
    [gl.TEXTURE_BINDING_3D, gl.TEXTURE_3D],
    [gl.TEXTURE_BINDING_2D_ARRAY, gl.TEXTURE_2D_ARRAY],
  ]);
  const getParameter = gl.getParameter.bind(gl);
  setOn(gl, 'getParameter', (p: number) => {
    if (p === gl.FRAMEBUFFER_BINDING) return draw; // = DRAW_FRAMEBUFFER_BINDING
    if (p === gl.READ_FRAMEBUFFER_BINDING) return read;
    if (p === gl.VERTEX_ARRAY_BINDING) return vao;
    if (p === gl.ARRAY_BUFFER_BINDING) return arrayBuffer;
    if (kinds.has(p)) return textures.get(`${unit},${kinds.get(p)}`) || null;
    const v = getParameter(p);
    if (v === undefined) return null;
    if (p === gl.COLOR_WRITEMASK && v) return Array.from(v, Boolean);
    return typeof v === 'number' && flags.has(p) ? v !== 0 : v;
  });
  // deleting the framebuffer that is bound binds the default one (Skyline keeps the deleted one)
  const bind = gl.bindFramebuffer.bind(gl);
  const remove = gl.deleteFramebuffer.bind(gl);
  setOn(gl, 'bindFramebuffer', (target: number, f: unknown) => {
    if (target !== gl.READ_FRAMEBUFFER) draw = f || null;
    if (target === gl.READ_FRAMEBUFFER || target === gl.FRAMEBUFFER) read = f || null;
    bind(target, f);
  });
  setOn(gl, 'deleteFramebuffer', (f: unknown) => {
    if (f && (f === draw || f === read)) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    remove(f);
  });
  const active = gl.activeTexture.bind(gl);
  setOn(gl, 'activeTexture', (u: number) => ((unit = u), active(u)));
  const bindTexture = gl.bindTexture.bind(gl);
  setOn(gl, 'bindTexture', (target: number, t: unknown) => (textures.set(`${unit},${target}`, t || null), bindTexture(target, t)));
  const deleteTexture = gl.deleteTexture.bind(gl);
  setOn(gl, 'deleteTexture', (t: unknown) => {
    textures.forEach((v, k) => v === t && textures.set(k, null));
    deleteTexture(t);
  });
  if (gl.bindVertexArray) {
    const bindVertexArray = gl.bindVertexArray.bind(gl);
    setOn(gl, 'bindVertexArray', (v: unknown) => ((vao = v || null), bindVertexArray(v)));
  }
  // the buffer of an attribute (vertex array -> index -> buffer); 1 and 0 for its flags
  const pointers = new Map<unknown, Map<number, unknown>>();
  const bindBuffer = gl.bindBuffer.bind(gl);
  setOn(gl, 'bindBuffer', (target: number, b: unknown) => {
    if (target === gl.ARRAY_BUFFER) arrayBuffer = b || null;
    bindBuffer(target, b);
  });
  for (const name of ['vertexAttribPointer', 'vertexAttribIPointer']) {
    const f = gl[name] && gl[name].bind(gl);
    if (!f) continue;
    setOn(gl, name, (index: number, ...rest: unknown[]) => {
      if (!pointers.has(vao)) pointers.set(vao, new Map());
      pointers.get(vao)!.set(index, arrayBuffer);
      f(index, ...rest);
    });
  }
  const attributeFlags = new Set([gl.VERTEX_ATTRIB_ARRAY_ENABLED, gl.VERTEX_ATTRIB_ARRAY_NORMALIZED, gl.VERTEX_ATTRIB_ARRAY_INTEGER].filter((v) => v !== undefined));
  const getVertexAttrib = gl.getVertexAttrib.bind(gl);
  setOn(gl, 'getVertexAttrib', (index: number, p: number) => {
    if (p === gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) return pointers.get(vao)?.get(index) || null;
    const v = getVertexAttrib(index, p);
    return typeof v === 'number' && attributeFlags.has(p) ? v !== 0 : v;
  });
  let program: unknown = null;
  const useProgram = gl.useProgram.bind(gl);
  setOn(gl, 'useProgram', (p: unknown) => ((program = p || null), useProgram(p)));
  // what is deleted isn't bound again
  const forget = (name: string, gone: (o: unknown) => void) => {
    const f = gl[name] && gl[name].bind(gl);
    if (f) setOn(gl, name, (o: unknown) => (o && gone(o), f(o)));
  };
  forget('deleteProgram', (o) => o === program && (program = null));
  forget('deleteBuffer', (o) => o === arrayBuffer && (arrayBuffer = null));
  forget('deleteVertexArray', (o) => o === vao && (vao = null));
  // drawBuffers([BACK]) and readBuffer(BACK) on the default framebuffer (three.js): Skyline's is a framebuffer of its
  // own, which says INVALID_OPERATION; they change nothing there
  if (gl.drawBuffers) {
    const drawBuffers = gl.drawBuffers.bind(gl);
    setOn(gl, 'drawBuffers', (list: number[]) => {
      if (!(draw === null && list.length === 1 && list[0] === gl.BACK)) drawBuffers(list);
    });
    const readBuffer = gl.readBuffer.bind(gl);
    setOn(gl, 'readBuffer', (mode: number) => {
      if (!(read === null && mode === gl.BACK)) readBuffer(mode);
    });
  }
  // what is bound, again (see watchGl)
  return () => {
    const [u, d, r] = [unit, draw, read];
    gl.useProgram(program);
    if (gl.bindVertexArray) gl.bindVertexArray(vao);
    if (gl.READ_FRAMEBUFFER) {
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, d);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, r);
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, d);
    gl.bindBuffer(gl.ARRAY_BUFFER, arrayBuffer);
    textures.forEach((t, key) => {
      const [at, target] = key.split(',').map(Number);
      gl.activeTexture(at);
      gl.bindTexture(target, t);
    });
    gl.activeTexture(u);
  };
};
/** the canvas node of a Canvas view (for createImage and such of the canvas) */
export const canvasOf = (id: number) => nodes.get(id)?.canvas?.node;

// ---- commands

const command = (n: Node, name: string, value: any) => {
  if (name === 'focus') return change(n, 'fo', true);
  if (name === 'blur') return change(n, 'fo', false);
  if (name === 'scrollTo') {
    const [x, y, animated] = String(value || '0,0,1').split(',').map(Number);
    return scrollTo(n, x || 0, y || 0, animated !== 0);
  }
  if (n.type === 'video') {
    const top = placeOf(n)[0];
    const video = top.comp && wx.createVideoContext(`n${n.id}`, top.comp);
    if (!video) return;
    if (name === 'play') video.play();
    else if (name === 'pause') video.pause();
    else if (name === 'seek') video.seek(Number(value) || 0);
    else if (name === 'fullscreen') value ? video.requestFullScreen() : video.exitFullScreen();
  }
};

// ---- window

let navHeight = 0;
// the row of the capsule: below the status bar, as high as the capsule and the space above it twice
let bar = '0,0,0';
const windowText = () => {
  const w = wx.getWindowInfo();
  if (!navHeight) {
    // the custom navigation bar: the status bar and the capsule of the mini program
    const status = w.statusBarHeight || 0;
    try {
      const m = wx.getMenuButtonBoundingClientRect();
      navHeight = m && m.bottom ? m.bottom + (m.top - status) : status;
      if (m && m.bottom) bar = [status, navHeight - status, Math.max(0, w.windowWidth - m.left)].join(',');
    } catch {
      navHeight = status;
    }
    // the page under the bar of the mini program (its own title bar, no custom navigation): nothing over the top
    if (w.screenHeight && w.windowHeight && w.screenHeight - w.windowHeight >= navHeight - 2) {
      navHeight = -1;
      bar = '0,0,0';
    }
  }
  const safe = w.safeArea || { bottom: w.windowHeight, left: 0, right: w.windowWidth };
  let dark = false;
  try {
    dark = wx.getAppBaseInfo().theme === 'dark';
  } catch {}
  const bottom = Math.max(0, w.screenHeight - safe.bottom);
  return [w.windowWidth, w.windowHeight, Math.max(0, navHeight), Math.max(0, w.windowWidth - safe.right), bottom, safe.left || 0, dark ? 1 : 0, bar].join(',');
};

// ---- tests (builds with --test): the actions of cpp/lupine/host.h, as the shells do them

const byTestID = (id: string) => {
  if (!id) return nodes.get(root);
  let found: Node | undefined;
  nodes.forEach((n) => n.testID === id && shown(n) && (found = n));
  return found;
};
/** the node a finger at x, y (on the screen) is on: the last drawn (zIndex, then order) of those whose measured box has it */
const hitTest = (n: Node, x: number, y: number): Node | undefined => {
  const pe = (n as any).pe;
  if (pe === 'none' || !shown(n)) return undefined;
  if (pe !== 'box-only') {
    const z = (k: Node) => Number(k.css.get('z-index')) || 0;
    const kids = n.kids.map((k) => nodes.get(k)!).filter(Boolean);
    const order = kids.map((k, i) => [k, i] as const).sort((a, b) => z(a[0]) - z(b[0]) || a[1] - b[1]);
    for (let i = order.length - 1; i >= 0; i--) {
      const hit = hitTest(order[i][0], x, y);
      if (hit) return hit;
    }
  }
  const b = n.box;
  if (pe !== 'box-none' && b && x >= b[4] && x < b[4] + b[2] && y >= b[5] && y < b[5] + b[3]) return n;
  return undefined;
};

/** the span of a text at x, y in it: its lines laid out again with a canvas (Skyline does not tell where a span is) */
const spanAt = (n: Node, x: number, y: number): number | undefined => {
  const width = n.box ? n.box[2] : 0;
  if (!width) return undefined;
  const size = px(n, 'font-size', 16);
  const line = px(n, 'line-height', Math.round(size * 1.4));
  ruler = ruler || wx.createOffscreenCanvas({ type: '2d', width: 1, height: 1 }).getContext('2d');
  const parts: { x: string; s: string; id: number }[] = [...(n.props.x ? [{ x: String(n.props.x), s: '', id: -1 }] : []), ...(n.props.sp || [])];
  let cx = 0;
  let row = 0;
  for (const part of parts) {
    const style = (k: string) => (part.s.match(new RegExp(`(?:^|;)${k}:([^;]+)`)) || [])[1];
    const own = parseFloat(style('font-size') || '') || size;
    ruler.font = `${style('font-style') || ''} ${style('font-weight') || n.css.get('font-weight') || 'normal'} ${own}px ${style('font-family') || n.css.get('font-family') || 'sans-serif'}`;
    // words (with the space after them), and each CJK character on its own
    for (const piece of part.x.match(/[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]|[^\s\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]*\s*/g) || []) {
      if (!piece) continue;
      if (piece === '\n') {
        cx = 0;
        row++;
        continue;
      }
      const w = ruler.measureText(piece).width;
      if (cx > 0 && cx + ruler.measureText(piece.trimEnd()).width > width) {
        cx = 0;
        row++;
      }
      if (y >= row * line && y < (row + 1) * line && x >= cx && x < cx + w) return part.id;
      cx += w;
    }
  }
  return undefined;
};

const upTo = (n: Node, event: string): Node | undefined => {
  for (let cur: Node | undefined = n; cur; cur = cur.parent ? nodes.get(cur.parent) : undefined) if (cur.events.has(event)) return cur;
  return undefined;
};
const textOf = (n: Node): string => {
  if (n.type === 'input' || n.type === 'textarea') return n.typed ?? '';
  if (n.props.sp) return n.props.sp.map((s: any) => s.x).join('');
  if (n.type === 'text' || n.type === 'button') return n.props.x ?? '';
  return n.kids.map((k) => textOf(nodes.get(k)!)).join('');
};
let fingerAt: number[] | null = null;
let fingerMoved = false;
const test = (id: string, action: string, arg?: any): any => {
  measureAll = true;
  const n = byTestID(id);
  if (!n) return '<missing>';
  const b = n.box;
  switch (action) {
    case 'click': {
      if (n.props.dis) return false;
      if (n.type === 'switch') return test(id, 'toggle');
      const target = upTo(n, 'press');
      if (target) emit(target.id, 'press');
      if (n.type === 'input' || n.type === 'textarea') change(n, 'fo', true);
      return !!target || n.type === 'input' || n.type === 'textarea';
    }
    case 'longPress': {
      const target = upTo(n, 'longPress');
      if (target) emit(target.id, 'longPress');
      return !!target;
    }
    case 'toggle':
      n.props.v = !n.props.v;
      change(n, 'v', n.props.v);
      emit(n.id, 'valueChange', n.props.v);
      return true;
    case 'touch':
      emit(n.id, 'touch', String(arg ?? ''));
      return true;
    case 'finger': {
      // "down | move | up,x,y" in the view: a finger on what is there (the view itself or one it is in)
      const [type, xs, ys] = String(arg).split(',');
      const x = Number(xs);
      const y = Number(ys);
      const o = b || [0, 0, 0, 0, 0, 0];
      const t = { identifier: 1, clientX: o[4] + x, clientY: o[5] + y };
      const kind = type === 'down' ? 'touchstart' : type === 'move' ? 'touchmove' : 'touchend';
      if (type === 'down') {
        fingerAt = [x, y];
        fingerMoved = false;
      } else if (fingerAt && Math.hypot(x - fingerAt[0], y - fingerAt[1]) > 8) fingerMoved = true;
      // what is at that place: another view can be in front of this one, or this one lets fingers through
      const on = hitTest(nodes.get(root)!, t.clientX, t.clientY) || n;
      const target = upTo(on, 'touch');
      if (target) emit(target.id, 'touch', touchPayload(target.id, { type: kind, timeStamp: Date.now(), changedTouches: [t], touches: kind === 'touchend' ? [] : [t], currentTarget: { dataset: { i: target.id } } }));
      if (type === 'up' && !fingerMoved) {
        const press = upTo(on, 'press');
        if (press && !press.props.dis) emit(press.id, 'press');
      }
      return true;
    }
    case 'text':
      return textOf(n);
    case 'value':
      return n.type === 'input' || n.type === 'textarea' ? n.typed ?? '' : n.type === 'switch' ? !!n.props.v : Number(n.props.v) || 0;
    case 'enabled':
      return !n.props.dis;
    case 'loaded':
      return n.type === 'image' ? !!n.props.loaded : true;
    case 'tapText': {
      // a finger on part of a text: the span there, if it can be pressed
      const [x, y] = String(arg).split(',').map(Number);
      const span = spanAt(n, x, y);
      if (span === undefined || span < 0 || !n.events.has('spanPress')) return false;
      emit(n.id, 'spanPress', span);
      return true;
    }
    case 'fits':
      return true;
    case 'lines':
      return 1;
    case 'x':
      return b ? b[0] : 0;
    case 'y':
      return b ? b[1] : 0;
    case 'width':
      return b ? b[2] : 0;
    case 'height':
      return b ? b[3] : 0;
    case 'screenX':
      return b ? b[4] + moved(n)[0] : 0;
    case 'screenY':
      return b ? b[5] + moved(n)[1] : 0;
    case 'focus':
      change(n, 'fo', true);
      n.focused = true;
      return true;
    case 'focused':
      return !!n.focused;
    case 'blur':
      change(n, 'fo', false);
      n.focused = false;
      return true;
    case 'caret':
      if (arg === undefined || arg === null) return n.caret ?? (n.typed || '').length;
      n.caret = Number(arg);
      return true;
    case 'type': {
      if (n.type !== 'input' && n.type !== 'textarea') return false;
      const text = String(arg ?? '');
      const value = n.typed ?? String(n.props.v ?? '');
      const at = Math.min(n.caret ?? value.length, value.length);
      n.typed = value.slice(0, at) + text + value.slice(at);
      n.caret = at + text.length;
      change(n, 'v', n.typed);
      emit(n.id, 'changeText', n.typed);
      return true;
    }
    case 'screenshot':
      // the test runner takes it (automator): it reads this line
      platformConsole.log(`SHOT ${String(arg || 'shot').replace(/^shot-|\.png$/g, '')}`);
      return true;
    case 'exit':
      return true;
  }
  return null;
};

// ---- __lupine

const make = (type: string): Node => {
  const n: Node = { id: nextId++, type, parent: 0, kids: [], css: new Map(), tf: new Map(), props: { t: type, s: '', k: '' }, dirty: null, events: new Set() };
  nodes.set(n.id, n);
  if (type === 'scroll') fitting.add(n.id);
  return n;
};
const free = (n: Node) => {
  for (const k of n.kids) {
    const kid = nodes.get(k);
    if (kid) free(kid);
  }
  nodes.delete(n.id);
  watched.delete(n.id);
  fitting.delete(n.id);
  contexts.delete(n.id);
};

/** events: which key of the data says that the template binds it */
const eventKeys: Data = { press: 'p', longPress: 'lp', touch: 'tc', scroll: 'sc', load: 'ld', error: 'er', spanPress: 'spp' };

const root = make('view').id;
nodes.get(root)!.css.set('flex', '1');
nodes.get(root)!.props.s = 'flex:1;';
const language = (() => {
  try {
    return String(wx.getAppBaseInfo().language || 'zh_CN').replace('_', '-');
  } catch {
    return 'zh-CN';
  }
})();
const userData = (() => {
  try {
    return wx.env.USER_DATA_PATH;
  } catch {
    return 'wxfile://usr';
  }
})();

g.__lupine = {
  platform: flavor,
  js: true,
  language,
  root,
  documents: `${userData}/documents`,
  cache: `${userData}/cache`,
  createNode: (type: string) => make(type).id,
  setProp: (id: number, name: string, value: any) => {
    const n = nodes.get(id);
    if (n) setProp(n, name, value);
  },
  setStyle: (id: number, name: string, value: any) => {
    const n = nodes.get(id);
    if (n) setStyle(n, name, value);
  },
  listen: (id: number, event: string) => {
    const n = nodes.get(id);
    if (!n) return;
    n.events.add(event);
    if (n.type === 'gl.view' && event === 'context') afterNextRender(() => openGl(n));
    if (eventKeys[event]) change(n, eventKeys[event], true);
    if (event === 'layout' || event === 'touch' || event === 'scroll' || event === 'contentSize' || n.type === 'canvas' || n.props.pg) watched.add(id);
  },
  insert: (parentId: number, childId: number, before: number) => {
    const p = nodes.get(parentId);
    const c = nodes.get(childId);
    if (!p || !c) return;
    if (c.parent && c.parent !== parentId) {
      const old = nodes.get(c.parent);
      if (old) {
        old.kids = old.kids.filter((k) => k !== childId);
        change(old, 'c');
      }
    }
    const kids = p.kids.filter((k) => k !== childId);
    const at = before ? kids.indexOf(before) : -1;
    if (at < 0) kids.push(childId);
    else kids.splice(at, 0, childId);
    p.kids = kids;
    c.parent = parentId;
    refit(c);
    if (c.type === 'canvas' || p.props.pg) watched.add(c.type === 'canvas' ? childId : parentId);
    change(p, 'c');
  },
  remove: (childId: number) => {
    const c = nodes.get(childId);
    if (!c) return;
    const p = nodes.get(c.parent);
    if (p) {
      p.kids = p.kids.filter((k) => k !== childId);
      change(p, 'c');
    }
    free(c);
  },
  setTimer: (id: number, ms: number) => platformTimeout(() => g.__lupineTimer(id), ms),
  log: (level: number, message: string) => (level >= 3 ? platformConsole.error(message) : level === 2 ? platformConsole.warn(message) : platformConsole.log(message)),
  windowInfo: windowText,
  getItem: (key: string) => {
    try {
      const v = wx.getStorageSync(`lupine.${key}`);
      return v === '' || v === undefined || v === null ? undefined : String(v);
    } catch {
      return undefined;
    }
  },
  setItem: (key: string, value: string | null) => {
    try {
      if (value === null || value === undefined) wx.removeStorageSync(`lupine.${key}`);
      else wx.setStorageSync(`lupine.${key}`, value);
    } catch {}
  },
  draw: () => {},
  paint,
  command: (id: number, name: string, value: any) => {
    const n = nodes.get(id);
    if (n) command(n, name, value);
  },
  measure: (id: number) => {
    watched.add(id);
    return boxOf(id).join(',');
  },
  requestFrame: () => {
    // the last one counts: a loop that is stopped and started again between two pictures asks twice, and both would go on for ever
    const mine = ++framesAsked;
    // a canvas has the clock of the screen; WebGL shows only what is drawn in it
    const clock = frameClock();
    const frame = () => mine === framesAsked && (watchGl(), g.__lupineFrame(Date.now()));
    if (clock) clock.requestAnimationFrame(frame);
    else platformTimeout(frame, 16);
  },
  fontsChanged: () => {
    // texts with a font of their own: the same style again (one space more or less), and Skyline lays them out again
    nodes.forEach((n) => {
      const spans = n.props.sp && n.props.sp.some((sp: any) => /font-family/.test(sp.s));
      if (!n.css.has('font-family') && !spans) return;
      // (a wrapped text has its font in ts)
      const key = n.props.w ? 'ts' : 's';
      const s = String(n.props[key] || '');
      change(n, key, s.endsWith(' ') ? s.trimEnd() : `${s} `);
      if (spans) change(n, 'sp', n.props.sp.map((sp: any) => ({ ...sp })));
    });
    // canvases are painted again, widths measured again (src/fonts.ts)
    emit(0, 'looks');
  },
  // like performance.now(): from the start, not since 1970 (a GPU gives nothing for sin() of 1e9)
  now: () => Date.now() - timeOrigin,
  backWanted: (on: boolean) => {
    wantsBack = on;
    if (page && !exiting) page.setData({ guard: on });
  },
  call: (id: number, name: string, ...args: any[]) => {
    callWx(name, args).then(
      (v) => g.__lupineAnswer(id, true, v),
      (e) => g.__lupineAnswer(id, false, e && (e.errMsg || e.message || e))
    );
  },
  callSync: (name: string, ...args: any[]) => callSyncWx(name, args),
  handle: () => ({}),
  test,
};
setEmitter((event, payload) => emit(0, event, payload));

// ---- what the page and ln-tree call

export const attach = (comp: any, id: number) => {
  const n = nodes.get(id);
  if (!n) return;
  n.comp = comp;
  n.dirty = null;
  setData(comp, { n: serialize(n, 0) });
};
export const detach = (comp: any, id: number) => {
  const n = nodes.get(id);
  if (n && n.comp === comp) n.comp = undefined;
};
export const rootNode = () => root;
let page: any = null;
export const setPage = (p: any) => (page = p);
let exiting = false;
/** the app has an onBack: the page-container takes the back button or gesture; otherwise WeChat closes the app */
let wantsBack = false;
/** the back button or gesture (the page-container of the page has taken it): lupine's onBack, or the app closes */
export const back = () => {
  emit(0, 'back');
  if (exiting || !page) return;
  // the container has gone with the back: it comes again for the next one
  page.setData({ guard: false }, () => platformTimeout(() => page.setData({ guard: wantsBack && !exiting }), 50));
};
export const resized = () => emit(0, 'resize', windowText());
/** for tools: how many nodes there are */
export const nodeCount = () => nodes.size;
export { platformConsole };

g.__lupineMp = { attach, detach, componentEvent, rootNode, resized, whenIdle, nodeCount, canvasOf, setPage, back, shareMessage, wantsBack: () => wantsBack, stats };
// the page came first (tests start the bundle later)
if (g.__lupineReady) platformTimeout(() => g.__lupineReady(), 0);
