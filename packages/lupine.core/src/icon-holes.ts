// The direction of the shapes in the path of an icon, so that filled (fill, nonzero) a shape inside another one is a
// hole: the stop in circle-stop, the lens of camera. Only the direction changes, not a point: drawn with lines the
// icon is the same. Lines (no area) and shapes that are not inside another one are left as they are. scripts/icons.mjs
// does it for the icons of lupine.core/icons. iconNegative: the parts of an icon filled as a negative (the fill of Icon).

type Seg = { c: 'L' | 'C'; n: string[] };
type Sub = { start: string[]; segs: Seg[]; closed: boolean; pts: number[][]; area: number; box: number[] };

const num = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const xy = (n: string[], i: number) => [Number(n[i]), Number(n[i + 1])];

/** the subpaths of path data of M L C Z (absolute, as svgToPath makes it); null when it has other commands */
const parse = (d: string): Sub[] | null => {
  const subs: Sub[] = [];
  let cur: Sub | null = null;
  for (const m of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const c = m[1];
    const n = m[2].match(num) ?? [];
    if (c === 'M') {
      cur = { start: n.slice(0, 2), segs: [], closed: false, pts: [xy(n, 0)], area: 0, box: [] };
      subs.push(cur);
      for (let i = 2; i + 1 < n.length; i += 2) cur.segs.push({ c: 'L', n: n.slice(i, i + 2) });
    } else if (!cur) return null;
    else if (c === 'L') for (let i = 0; i + 1 < n.length; i += 2) cur.segs.push({ c: 'L', n: n.slice(i, i + 2) });
    else if (c === 'C') for (let i = 0; i + 5 < n.length; i += 6) cur.segs.push({ c: 'C', n: n.slice(i, i + 6) });
    else if (c === 'Z' || c === 'z') cur.closed = true;
    else return null;
  }
  for (const s of subs) {
    // the points along it (curves in 8 steps), for its area and what it holds
    let [x, y] = s.pts[0];
    for (const g of s.segs) {
      if (g.c === 'L') [x, y] = xy(g.n, 0);
      else {
        const [x1, y1, x2, y2, x3, y3] = g.n.map(Number);
        for (let k = 1; k <= 8; k++) {
          const t = k / 8;
          const u = 1 - t;
          s.pts.push([u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3]);
        }
        [x, y] = [x3, y3];
        continue;
      }
      s.pts.push([x, y]);
    }
    let a = 0;
    for (let i = 0, j = s.pts.length - 1; i < s.pts.length; j = i++) a += (s.pts[j][0] + s.pts[i][0]) * (s.pts[j][1] - s.pts[i][1]);
    s.area = a / 2;
    const xs = s.pts.map((p) => p[0]);
    const ys = s.pts.map((p) => p[1]);
    s.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  return subs;
};

const inside = (p: number[], poly: number[][]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/** a holds b: a is larger, and b is in it (its points between those it is drawn through: they may touch a) */
const holds = (a: Sub, b: Sub) => {
  if (Math.abs(a.area) <= Math.abs(b.area) * 1.2) return false;
  if (b.box[0] < a.box[0] - 0.5 || b.box[1] < a.box[1] - 0.5 || b.box[2] > a.box[2] + 0.5 || b.box[3] > a.box[3] + 0.5) return false;
  const along: number[][] = [];
  for (let i = 1; i < b.pts.length; i++)
    for (const t of [0.25, 0.5, 0.75]) along.push([b.pts[i - 1][0] + (b.pts[i][0] - b.pts[i - 1][0]) * t, b.pts[i - 1][1] + (b.pts[i][1] - b.pts[i - 1][1]) * t]);
  return along.filter((p) => inside(p, a.pts)).length >= along.length * 0.9;
};

/** closed: by Z, or it ends where it starts */
const closed = (s: Sub) => {
  const end = s.segs.length ? s.segs[s.segs.length - 1].n.slice(-2) : s.start;
  return s.closed || (Number(end[0]) === Number(s.start[0]) && Number(end[1]) === Number(s.start[1]));
};

const write = (s: Sub) => `M${s.start.join(' ')}${s.segs.map((g) => g.c + g.n.join(' ')).join('')}${s.closed ? 'Z' : ''}`;

/** the same subpath the other way round (a closed one starts where it did) */
const reverse = (s: Sub): Sub => {
  // the points it goes through: start, then the end of each segment
  const ends = [s.start, ...s.segs.map((g) => g.n.slice(-2))];
  const back: Seg[] = [];
  for (let i = s.segs.length - 1; i >= 0; i--) {
    const g = s.segs[i];
    back.push(g.c === 'L' ? { c: 'L', n: ends[i] } : { c: 'C', n: [...g.n.slice(2, 4), ...g.n.slice(0, 2), ...ends[i]] });
  }
  const last = ends[ends.length - 1];
  if (!s.closed) return { ...s, start: last, segs: back };
  // closed: from the start back along its closing line, then the segments the other way
  const same = Number(last[0]) === Number(s.start[0]) && Number(last[1]) === Number(s.start[1]);
  return { ...s, segs: same ? back : [{ c: 'L', n: last }, ...back] };
};

/** the path data with the shapes held by others the other way round (those not held: the way of the largest one) */
export const orientHoles = (d: string): string => {
  const subs = parse(d);
  if (!subs) return d;
  // lines and dots have no area: they don't take part
  const shapes = subs.filter((s) => Math.abs(s.area) >= 1);
  if (shapes.length < 2) return d;
  // the way of the largest one: the outside ones go so, a hole the other way (and inside it so again)
  const way = shapes.reduce((a, b) => (Math.abs(b.area) > Math.abs(a.area) ? b : a)).area > 0;
  let changed = false;
  const out = subs.map((s) => {
    if (Math.abs(s.area) < 1) return s;
    const depth = shapes.filter((a) => a !== s && holds(a, s)).length;
    // a hole is a closed shape: an open line inside (an arrow, a question mark) is left as it is
    if (depth % 2 === 1 && !closed(s)) return s;
    if (s.area > 0 === (way === (depth % 2 === 0))) return s;
    changed = true;
    return reverse(s);
  });
  return changed ? out.map(write).join('') : d;
};

/** a circle (r 11) for an icon with no outline of its own */
const ring = 'M12 1C18.075 1 23 5.925 23 12C23 18.075 18.075 23 12 23C5.925 23 1 18.075 1 12C1 5.925 5.925 1 12 1Z';

/**
 * An icon filled as a negative: body filled and edge drawn (with the line of the icon) in its color, then cut drawn
 * with the same line taken away, so what is inside the outline (a cross, dots, an arrow, the lens of camera) shows
 * what is under the icon, as thick as the lines are. An icon with no closed outline (arrows) is cut out of a circle.
 */
export const iconNegative = (d: string): { body: string; edge: string; cut: string } => {
  const subs = parse(d);
  if (!subs) return { body: ring, edge: '', cut: d };
  const shapes = subs.filter((s) => closed(s) && Math.abs(s.area) >= 1);
  const outer = subs.filter((s) => !shapes.some((a) => a !== s && holds(a, s)));
  const body = outer.filter((s) => shapes.includes(s));
  if (!body.length) return { body: ring, edge: '', cut: d };
  return { body: body.map(write).join(''), edge: outer.map(write).join(''), cut: subs.filter((s) => !outer.includes(s)).map(write).join('') };
};
