// SVG markup on a canvas: shapes, groups, symbols, text and gradients. Style sheets, filters, masks and clip paths are
// not supported.
import type { Context2D } from './canvas';
import { Canvas, MaybeSignal } from './components';
import { createPath } from './canvas';
import type { VNode } from './jsx';
import { normalizePath, shapePath } from './svg';
import type { StyleProp, ViewStyle } from './style';

interface Tag {
  name: string;
  attrs: { [name: string]: string };
  children: (Tag | string)[];
}

const entities: { [name: string]: string } = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) =>
  s.includes('&') ? s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : entities[e] ?? m)) : s;

const parse = (markup: string): Tag => {
  const root: Tag = { name: '', attrs: {}, children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<[!?][^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markup))) {
    const top = stack[stack.length - 1];
    if (m[5] !== undefined) {
      if (top.name === 'text' || top.name === 'tspan') top.children.push(decode(m[5]));
    } else if (m[1]) {
      if (stack.length > 1) stack.pop();
    } else if (m[2]) {
      const tag: Tag = { name: m[2], attrs: {}, children: [] };
      for (const a of m[3].match(/[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*')/g) || []) {
        const eq = a.indexOf('=');
        tag.attrs[a.slice(0, eq).trim()] = decode(a.slice(eq + 1).trim().slice(1, -1));
      }
      // style="fill:red" wins over fill="..."
      if (tag.attrs.style) for (const s of tag.attrs.style.split(';')) if (s.includes(':')) tag.attrs[s.slice(0, s.indexOf(':')).trim()] = s.slice(s.indexOf(':') + 1).trim();
      top.children.push(tag);
      if (!m[4]) stack.push(tag);
    }
  }
  return root;
};

type Matrix = [number, number, number, number, number, number];
const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const numbers = (s: string | undefined) => (s?.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number);
const parseTransform = (s: string | undefined): Matrix => {
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  for (const part of s?.match(/\w+\s*\([^)]*\)/g) || []) {
    const v = numbers(part.slice(part.indexOf('(')));
    const rad = ((v[0] || 0) * Math.PI) / 180;
    const [cos, sin] = [Math.cos(rad), Math.sin(rad)];
    if (part.startsWith('matrix')) m = multiply(m, v as Matrix);
    else if (part.startsWith('translate')) m = multiply(m, [1, 0, 0, 1, v[0], v[1] || 0]);
    else if (part.startsWith('scale')) m = multiply(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0]);
    else if (part.startsWith('rotate')) m = multiply(multiply(m, [1, 0, 0, 1, v[1] || 0, v[2] || 0]), multiply([cos, sin, -sin, cos, 0, 0], [1, 0, 0, 1, -(v[1] || 0), -(v[2] || 0)]));
    else if (part.startsWith('skewX')) m = multiply(m, [1, 0, Math.tan(rad), 1, 0, 0]);
    else if (part.startsWith('skewY')) m = multiply(m, [1, Math.tan(rad), 0, 1, 0, 0]);
  }
  return m;
};

// what children inherit
interface Look {
  fill: string;
  stroke: string;
  strokeWidth: number;
  cap: string;
  join: string;
  dash: number[];
  fillRule: string;
  alpha: number;
  fillOpacity: number;
  strokeOpacity: number;
  size: number;
  family: string;
  weight: string;
  italic: boolean;
  anchor: string;
  color: string;
  hidden: boolean;
}

/** Paint the markup into (0, 0, width, height). `color` is what currentColor means. */
export const drawSvg = (ctx: Context2D, markup: string, width: number, height: number, color = '#000000') => {
  const root = parse(markup);
  const ids: { [id: string]: Tag } = {};
  const collect = (tag: Tag) => {
    if (tag.attrs.id) ids[tag.attrs.id] = tag;
    for (const c of tag.children) if (typeof c !== 'string') collect(c);
  };
  collect(root);
  const paths = new Map<Tag, { path: any; d: string }>();

  const length = (s: string | undefined, whole: number, fallback = 0) => (s === undefined ? fallback : s.endsWith('%') ? (parseFloat(s) / 100) * whole : parseFloat(s) || 0);
  // the box of an inner <svg> or <symbol>
  const enter = (tag: Tag, w: number, h: number, look: Look) => {
    const [vx, vy, vw, vh] = numbers(tag.attrs.viewBox);
    if (vw && vh) {
      const stretch = tag.attrs.preserveAspectRatio === 'none';
      const k = Math.min(w / vw, h / vh);
      ctx.translate(stretch ? 0 : (w - vw * k) / 2, stretch ? 0 : (h - vh * k) / 2);
      ctx.scale(stretch ? w / vw : k, stretch ? h / vh : k);
      ctx.translate(-vx, -vy);
    }
    children(tag, look, vw || w, vh || h);
  };

  const paintOf = (value: string, look: Look, d: string): any => {
    if (value === 'currentColor') return look.color;
    const id = /^url\(\s*['"]?#([^)'"]+)/.exec(value)?.[1];
    if (!id) return value;
    const tag = ids[id];
    if (!tag || !/Gradient$/.test(tag.name)) return null;
    const href = (t: Tag) => ids[(t.attrs.href || t.attrs['xlink:href'] || '').slice(1)];
    const attr = (n: string) => {
      for (let t: Tag | undefined = tag; t; t = href(t)) if (t.attrs[n] !== undefined) return t.attrs[n];
      return undefined;
    };
    let stops: Tag | undefined = tag;
    while (stops && !stops.children.length) stops = href(stops);
    let m = parseTransform(attr('gradientTransform'));
    const user = attr('gradientUnits') === 'userSpaceOnUse';
    if (!user) {
      // the box of the shape: control points are close enough
      const v = numbers(d);
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i + 1 < v.length; i += 2) [x0, y0, x1, y1] = [Math.min(x0, v[i]), Math.min(y0, v[i + 1]), Math.max(x1, v[i]), Math.max(y1, v[i + 1])];
      m = multiply([x1 - x0, 0, 0, y1 - y0, x0, y0], m);
    }
    const at = (x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    const n = (name: string, fallback: string) => length(attr(name) ?? fallback, user ? width : 1);
    let gradient: any;
    if (tag.name === 'linearGradient') gradient = ctx.createLinearGradient(...at(n('x1', '0'), n('y1', '0')), ...at(n('x2', '100%'), n('y2', '0')));
    else {
      const [x, y] = at(n('cx', '50%'), n('cy', '50%'));
      const r = n('r', '50%') * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
      gradient = ctx.createRadialGradient(...at(n('fx', attr('cx') ?? '50%'), n('fy', attr('cy') ?? '50%')), 0, x, y, r);
    }
    for (const s of stops?.children || [])
      if (typeof s !== 'string') {
        const c = s.attrs['stop-color'] || '#000000';
        gradient.addColorStop(length(s.attrs.offset, 1), withOpacity(c === 'currentColor' ? look.color : c, parseFloat(s.attrs['stop-opacity'] ?? '1')));
      }
    return gradient;
  };

  const shape = (tag: Tag, look: Look) => {
    let p = paths.get(tag);
    if (!p) {
      const d = normalizePath(shapePath(tag.name, (n) => tag.attrs[n]));
      paths.set(tag, (p = { path: createPath(d), d }));
    }
    const fill = look.fill !== 'none' && tag.name !== 'line' && paintOf(look.fill, look, p.d);
    if (fill) {
      ctx.globalAlpha = look.alpha * look.fillOpacity;
      ctx.fillStyle = fill;
      ctx.fill(p.path, look.fillRule as any);
    }
    const stroke = look.stroke !== 'none' && look.strokeWidth > 0 && paintOf(look.stroke, look, p.d);
    if (stroke) {
      ctx.globalAlpha = look.alpha * look.strokeOpacity;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = look.strokeWidth;
      ctx.lineCap = look.cap;
      ctx.lineJoin = look.join;
      ctx.setLineDash(look.dash);
      ctx.stroke(p.path);
    }
  };

  // runs of one line of text share their anchor
  const text = (tag: Tag, look: Look) => {
    let x = 0;
    let y = 0;
    let line: { text: string; look: Look; dx: number; dy: number }[] = [];
    const font = (l: Look) => `${l.italic ? 'italic ' : ''}${l.weight} ${l.size}px ${l.family}`;
    const flush = () => {
      const widths = line.map((r) => ((ctx.font = font(r.look)), ctx.measureText(r.text).width + r.dx));
      const total = widths.reduce((a, b) => a + b, 0);
      const anchor = line[0]?.look.anchor;
      let at = x - (anchor === 'middle' ? total / 2 : anchor === 'end' ? total : 0);
      line.forEach((r, i) => {
        y += r.dy;
        const fill = r.look.fill !== 'none' && paintOf(r.look.fill, r.look, '');
        if (fill && !r.look.hidden) {
          ctx.globalAlpha = r.look.alpha * r.look.fillOpacity;
          ctx.fillStyle = fill;
          ctx.font = font(r.look);
          ctx.fillText(r.text, at + r.dx, y);
        }
        at += widths[i];
      });
      x = at;
      line = [];
    };
    const runs = (t: Tag, inherited: Look) => {
      const l = inherit(t, inherited);
      const moved = t.attrs.x !== undefined || t.attrs.y !== undefined;
      if (moved && line.length) flush();
      if (t.attrs.x !== undefined) x = parseFloat(t.attrs.x);
      if (t.attrs.y !== undefined) y = parseFloat(t.attrs.y);
      let dx = parseFloat(t.attrs.dx || '0');
      let dy = parseFloat(t.attrs.dy || '0');
      for (const c of t.children) {
        if (typeof c !== 'string') runs(c, l);
        else if (c) {
          line.push({ text: c.replace(/\s+/g, ' '), look: l, dx, dy });
          dx = dy = 0;
        }
      }
    };
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    runs(tag, look);
    flush();
  };

  const inherit = (tag: Tag, p: Look): Look => {
    const a = tag.attrs;
    const n = (name: string, fallback: number) => (a[name] === undefined ? fallback : parseFloat(a[name]));
    return {
      fill: a.fill ?? p.fill,
      stroke: a.stroke ?? p.stroke,
      strokeWidth: n('stroke-width', p.strokeWidth),
      cap: a['stroke-linecap'] ?? p.cap,
      join: a['stroke-linejoin'] ?? p.join,
      dash: a['stroke-dasharray'] === undefined ? p.dash : numbers(a['stroke-dasharray']),
      fillRule: a['fill-rule'] ?? p.fillRule,
      alpha: p.alpha * n('opacity', 1),
      fillOpacity: n('fill-opacity', p.fillOpacity),
      strokeOpacity: n('stroke-opacity', p.strokeOpacity),
      size: n('font-size', p.size),
      family: (a['font-family'] ?? p.family).split(',')[0].replace(/['"]/g, ''),
      weight: a['font-weight'] ?? p.weight,
      italic: a['font-style'] === undefined ? p.italic : a['font-style'] !== 'normal',
      anchor: a['text-anchor'] ?? p.anchor,
      color: a.color && a.color !== 'currentColor' ? a.color : p.color,
      hidden: a.visibility === undefined ? p.hidden : a.visibility === 'hidden',
    };
  };

  const node = (tag: Tag, parent: Look, w: number, h: number) => {
    if (tag.attrs.display === 'none' || /^(defs|symbol|style|title|desc|metadata|.*Gradient|clipPath|mask|filter)$/.test(tag.name)) return;
    const look = inherit(tag, parent);
    const transform = tag.attrs.transform;
    const own = transform || tag.name === 'svg' || tag.name === 'use';
    if (own) ctx.save();
    if (transform) ctx.transform(...parseTransform(transform));
    if (tag.name === 'svg') {
      ctx.translate(length(tag.attrs.x, w), length(tag.attrs.y, h));
      enter(tag, length(tag.attrs.width, w, w), length(tag.attrs.height, h, h), look);
    } else if (tag.name === 'use') {
      const target = ids[(tag.attrs.href || tag.attrs['xlink:href'] || '').slice(1)];
      ctx.translate(length(tag.attrs.x, w), length(tag.attrs.y, h));
      if (target?.name === 'symbol') {
        const box = numbers(target.attrs.viewBox);
        enter(target, length(tag.attrs.width, w, box[2] || w), length(tag.attrs.height, h, box[3] || h), inherit(target, look));
      } else if (target) node(target, look, w, h);
    } else if (tag.name === 'text') text(tag, parent);
    else if (tag.name === 'g' || tag.name === 'a' || tag.name === '') children(tag, look, w, h);
    else if (!look.hidden && /^(path|rect|circle|ellipse|line|polyline|polygon)$/.test(tag.name)) shape(tag, look);
    if (own) ctx.restore();
  };
  const children = (tag: Tag, look: Look, w: number, h: number) => {
    for (const c of tag.children) if (typeof c !== 'string') node(c, look, w, h);
  };

  const top = root.children.find((c): c is Tag => typeof c !== 'string' && c.name === 'svg');
  if (!top) return;
  ctx.save();
  const look: Look = {
    fill: '#000000', stroke: 'none', strokeWidth: 1, cap: 'butt', join: 'miter', dash: [], fillRule: 'nonzero', alpha: 1, fillOpacity: 1, strokeOpacity: 1,
    size: 16, family: 'serif', weight: '400', italic: false, anchor: 'start', color, hidden: false,
  };
  // the whole picture is made to fit, whatever size it says it has
  if (!top.attrs.viewBox && top.attrs.width) top.attrs.viewBox = `0 0 ${parseFloat(top.attrs.width)} ${parseFloat(top.attrs.height)}`;
  enter(top, width, height, inherit(top, look));
  ctx.restore();
};

const withOpacity = (color: string, opacity: number) => {
  if (opacity >= 1) return color;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return color;
  const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
  return `#${full}${Math.round(opacity * 255).toString(16).padStart(2, '0')}`;
};

export interface SvgProps {
  markup: MaybeSignal<string>;
  /** what currentColor means */
  color?: MaybeSignal<string>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}
/** A picture from SVG markup. Icons of one color are cheaper as <Icon>. */
export const Svg = ({ markup, color, ...props }: SvgProps): VNode =>
  Canvas({
    ...props,
    draw: (ctx, size) => drawSvg(ctx, typeof markup === 'function' ? markup() : markup, size.width, size.height, typeof color === 'function' ? color() : color),
  });
