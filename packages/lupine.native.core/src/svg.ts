// SVG markup of an icon -> one path with absolute M L C Z commands, which every platform can draw.

const num = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const fix = (n: number) => String(Math.round(n * 1000) / 1000);

/** The flags of an arc (the 4th and 5th of 7 values) may be written without separators: a1 1 0 01.5.5 */
const arcNumbers = (text: string): string[] => {
  const out: string[] = [];
  const flag = /[01]/g;
  for (let at = 0; ; ) {
    const next = out.length % 7 === 3 || out.length % 7 === 4 ? flag : num;
    next.lastIndex = at;
    const m = next.exec(text);
    if (!m) return out;
    out.push(m[0]);
    at = next.lastIndex;
  }
};

/** An elliptical arc as cubic curves (https://www.w3.org/TR/SVG/implnote.html#ArcImplementationNotes) */
const arc = (x1: number, y1: number, rx: number, ry: number, angle: number, large: boolean, sweep: boolean, x2: number, y2: number): number[][] => {
  if (!rx || !ry) return [[x1, y1, x2, y2, x2, y2]];
  const phi = (angle * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x = cos * dx + sin * dy;
  const y = -sin * dx + cos * dy;
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const scale = Math.sqrt((x * x) / (rx * rx) + (y * y) / (ry * ry));
  if (scale > 1) {
    rx *= scale;
    ry *= scale;
  }
  const d = rx * rx * y * y + ry * ry * x * x;
  const f = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - d) / d));
  const cx0 = (f * rx * y) / ry;
  const cy0 = (-f * ry * x) / rx;
  const cx = cos * cx0 - sin * cy0 + (x1 + x2) / 2;
  const cy = sin * cx0 + cos * cy0 + (y1 + y2) / 2;
  const start = Math.atan2((y - cy0) / ry, (x - cx0) / rx);
  let delta = Math.atan2((-y - cy0) / ry, (-x - cx0) / rx) - start;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  const parts = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9));
  const step = delta / parts;
  const k = (4 / 3) * Math.tan(step / 4);
  const at = (a: number, b: number) => [cx + cos * rx * a - sin * ry * b, cy + sin * rx * a + cos * ry * b];
  const out: number[][] = [];
  for (let i = 0; i < parts; i++) {
    const a = start + i * step;
    const b = a + step;
    out.push([
      ...at(Math.cos(a) - k * Math.sin(a), Math.sin(a) + k * Math.cos(a)),
      ...at(Math.cos(b) + k * Math.sin(b), Math.sin(b) - k * Math.cos(b)),
      ...at(Math.cos(b), Math.sin(b)),
    ]);
  }
  return out;
};

export const normalizePath = (d: string): string => {
  let out = '';
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let controlX = 0; // the last control point, for S and T
  let controlY = 0;
  let prev = '';
  const emit = (cmd: string, values: number[]) => (out += cmd + values.map(fix).join(' '));
  const curve = (c: number[]) => {
    emit('C', c);
    [controlX, controlY, x, y] = c.slice(2);
  };
  for (const part of d.match(/[a-z][^a-df-z]*/gi) || []) {
    const letter = part[0];
    const type = letter.toUpperCase();
    const relative = letter !== type;
    const v = (type === 'A' ? arcNumbers(part) : part.match(num) || []).map(Number);
    const size = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }[type];
    if (size === undefined) continue;
    let i = 0;
    do {
      const a = v.slice(i, i + size);
      const X = (n: number) => (relative ? x + n : n);
      const Y = (n: number) => (relative ? y + n : n);
      if (type === 'Z') {
        out += 'Z';
        x = startX;
        y = startY;
      } else if (type === 'M' && i === 0) {
        x = startX = X(a[0]);
        y = startY = Y(a[1]);
        emit('M', [x, y]);
      } else if (type === 'M' || type === 'L' || type === 'H' || type === 'V') {
        const nx = type === 'V' ? x : X(a[0]);
        const ny = type === 'H' ? y : type === 'V' ? Y(a[0]) : Y(a[1]);
        x = nx;
        y = ny;
        emit('L', [x, y]);
      } else if (type === 'C') {
        curve([X(a[0]), Y(a[1]), X(a[2]), Y(a[3]), X(a[4]), Y(a[5])]);
      } else if (type === 'S') {
        const smooth = prev === 'C' || prev === 'S';
        curve([smooth ? 2 * x - controlX : x, smooth ? 2 * y - controlY : y, X(a[0]), Y(a[1]), X(a[2]), Y(a[3])]);
      } else if (type === 'Q' || type === 'T') {
        const smooth = prev === 'Q' || prev === 'T';
        const qx = type === 'Q' ? X(a[0]) : smooth ? 2 * x - controlX : x;
        const qy = type === 'Q' ? Y(a[1]) : smooth ? 2 * y - controlY : y;
        const ex = X(a[size - 2]);
        const ey = Y(a[size - 1]);
        emit('C', [x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey]);
        [controlX, controlY, x, y] = [qx, qy, ex, ey];
      } else if (type === 'A') {
        arc(x, y, a[0], a[1], a[2], !!a[3], !!a[4], X(a[5]), Y(a[6])).forEach(curve);
      }
      prev = type;
      i += size;
    } while (size && i < v.length);
  }
  return out;
};

/** The path of a basic shape. */
export const shapePath = (type: string, text: (name: string) => string | undefined): string => {
  const n = (name: string) => parseFloat(text(name) || '0');
  if (type === 'path') return text('d') || '';
  if (type === 'line') return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`;
  if (type === 'polyline' || type === 'polygon') return `M${text('points')}${type === 'polygon' ? 'Z' : ''}`;
  if (type === 'rect') {
    const [x, y, w, h] = [n('x'), n('y'), n('width'), n('height')];
    const r = Math.min(n('rx') || n('ry'), w / 2, h / 2);
    if (!r) return `M${x} ${y}h${w}v${h}h${-w}Z`;
    const c = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
    return `M${x + r} ${y}h${w - 2 * r}${c(r, r)}v${h - 2 * r}${c(-r, r)}h${2 * r - w}${c(-r, -r)}v${2 * r - h}${c(r, -r)}Z`;
  }
  const rx = n('r') || n('rx');
  const ry = n('r') || n('ry');
  return `M${n('cx') - rx} ${n('cy')}a${rx} ${ry} 0 1 1 ${2 * rx} 0a${rx} ${ry} 0 1 1 ${-2 * rx} 0Z`;
};

/** The shapes of an svg (path circle ellipse rect line polyline polygon) as one path. */
export const svgToPath = (svg: string): string =>
  (svg.match(/<(path|circle|ellipse|rect|line|polyline|polygon)\b[^>]*>/g) || [])
    .map((tag) => normalizePath(shapePath(/<(\w+)/.exec(tag)![1], (name) => (new RegExp(`\\s${name}=["']([^"']*)["']`).exec(tag) || [])[1])))
    .join('');
