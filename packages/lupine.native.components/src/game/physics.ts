// Bodies in 2D that fall, roll, stack, hang on ropes. Made for games whose levels are checked by a program: the same steps
// give the same numbers on every phone, computer and in Node (only + - * / and square roots, everything in a fixed order).
// Lengths are what the game draws in (points); y goes down.
//   const world = createWorld({ gravity: { x: 0, y: 1400 } });
//   world.add({ fixed: true, x: 200, y: 600, shapes: [box(400, 20)] });
//   const ball = world.add({ x: 200, y: 0, shapes: [circle(20)], bounce: 0.3 });
//   createLoop({ update: () => world.step() });

export interface Vec {
  x: number;
  y: number;
}
/** A convex outline with round corners: one point with a radius is a circle, two a capsule. Clockwise on the screen (y down). */
export interface BodyShape {
  points: Vec[];
  radius: number;
}
export const circle = (radius: number, x = 0, y = 0): BodyShape => ({ points: [{ x, y }], radius });
export const capsule = (a: Vec, b: Vec, radius: number): BodyShape => ({ points: [a, b], radius });
/** round: of the corners (the size stays the same) */
export const box = (width: number, height: number, round = 0, x = 0, y = 0): BodyShape => {
  const [w, h] = [width / 2 - round, height / 2 - round];
  return { points: [{ x: x - w, y: y - h }, { x: x + w, y: y - h }, { x: x + w, y: y + h }, { x: x - w, y: y + h }], radius: round };
};
/** The convex outline around points; for one with dents give several shapes to a body. */
export const hull = (points: readonly Vec[], round = 0): BodyShape => {
  const list = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (sorted: Vec[]) => {
    const out: Vec[] = [];
    for (const p of sorted) {
      while (out.length > 1 && cross(sub(out[out.length - 1], out[out.length - 2]), sub(p, out[out.length - 1])) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return { points: list.length < 3 ? list : [...half(list), ...half(list.reverse())], radius: round };
};

const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const cross = (a: Vec, b: Vec) => a.x * b.y - a.y * b.x;
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;

/** cos and sin with + - * / only: Math.sin may differ in its last digit between engines */
const turned = (angle: number): Vec => {
  let a = angle - Math.floor(angle / (2 * Math.PI) + 0.5) * 2 * Math.PI;
  a /= 8;
  const q = a * a;
  let s = a * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - q / 72))));
  let c = 1 - (q / 2) * (1 - (q / 12) * (1 - (q / 30) * (1 - q / 56)));
  for (let i = 0; i < 3; i++) [c, s] = [c * c - s * s, 2 * c * s];
  const l = Math.sqrt(c * c + s * s);
  return { x: c / l, y: s / l };
};

export interface BodyOptions {
  x: number;
  y: number;
  /** radians */
  angle?: number;
  shapes: BodyShape[];
  /** never moves (ground, walls) */
  fixed?: boolean;
  /** moved by the game with move(): pushes others, isn't pushed */
  driven?: boolean;
  /** mass per area, default 1 */
  density?: number;
  friction?: number;
  /** 0 to 1 */
  bounce?: number;
  vx?: number;
  vy?: number;
  /** radians per second */
  spin?: number;
  /** how much of its speed it loses per second */
  drag?: number;
  spinDrag?: number;
  /** false: it doesn't turn */
  turns?: boolean;
  /** where the middle of its mass is, in its own coordinates (default: as its shapes say): low in a round body, and it stands up again like a tumbler toy */
  weight?: Vec;
  /** 1: as the others; 0: floats */
  gravity?: number;
  /** touches are reported, nothing is pushed */
  sensor?: boolean;
  /** bits: what it is, and what it touches */
  group?: number;
  touches?: number;
  /** true: it rests already (a pile that is put together from numbers of an earlier game) until something wakes it */
  asleep?: boolean;
  /** anything of the game */
  data?: any;
}
export interface Body extends Required<Omit<BodyOptions, 'angle' | 'shapes' | 'weight'>> {
  readonly id: number;
  shapes: BodyShape[];
  angle: number;
  /** cos and sin of the angle */
  turn: Vec;
  mass: number;
}
interface Inner extends Body {
  weight?: Vec;
  invMass: number;
  invInertia: number;
  cx: number;
  cy: number;
  still: number;
  /** the middle of its mass in its own coordinates */
  middle: Vec;
  moved: Vec & { angle: number };
  parts: Part[];
  /** its parts have to be looked at though it doesn't move: it is new, or was put somewhere */
  fresh: boolean;
  /** of the bodies that touch or hang together: the way to the first one */
  up: Inner | null;
  least: number;
}
/** A shape in the world, with a box around it. */
interface Part {
  b: Inner;
  s: number;
  n: number;
  r: number;
  /** corners and the directions of the sides, from the middle of the body in its own coordinates; then in the world */
  lx: number[];
  ly: number[];
  lnx: number[];
  lny: number[];
  x: number[];
  y: number[];
  nx: number[];
  ny: number[];
  /** a circle around it: its middle (own and in the world) and radius */
  lmx: number;
  lmy: number;
  mx: number;
  my: number;
  round: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
// Everything that is done in each step works on plain numbers in objects that stay: phones run this without a compiler,
// where lists and small objects that are made and thrown away cost more than the physics itself.
interface Point {
  /** from the middle of the bodies: in the world, and in their own coordinates */
  rax: number;
  ray: number;
  rbx: number;
  rby: number;
  lax: number;
  lay: number;
  lbx: number;
  lby: number;
  gap: number;
  id: number;
  normal: number;
  tangent: number;
  most: number;
  massN: number;
  massT: number;
  speed: number;
}
interface Contact {
  key: number;
  a: Inner;
  b: Inner;
  nx: number;
  ny: number;
  /** how many of the two points there are */
  n: number;
  p: Point;
  q: Point;
  friction: number;
  bounce: number;
  sensor: boolean;
  /** it has been told */
  struck: boolean;
  /** the step in which it was seen last */
  seen: number;
}
const newPoint = (): Point => ({ rax: 0, ray: 0, rbx: 0, rby: 0, lax: 0, lay: 0, lbx: 0, lby: 0, gap: 0, id: 0, normal: 0, tangent: 0, most: 0, massN: 0, massT: 0, speed: 0 });
export interface Hit {
  a: Body;
  b: Body;
  x: number;
  y: number;
  /** how fast they came together: for the loudness of a sound */
  speed: number;
  /** from a to b */
  nx: number;
  ny: number;
}

export interface JointOptions {
  a: Body;
  /** null: a place in the world */
  b?: Body | null;
  /** places in the coordinates of the bodies (of the world for b: null); default their origins */
  at?: Vec;
  to?: Vec;
  /** 'pin': both places stay together; 'rod': always so far apart; 'rope': at most so far apart */
  kind?: 'pin' | 'rod' | 'rope';
  /** rod, rope; default: as far as they are now */
  length?: number;
  /** how often per second it would swing: soft, like a rubber band. Without: hard */
  spring?: number;
  damping?: number;
  /** breaks when it is pulled harder (mass × length / s²) */
  strength?: number;
  /** the two bodies touch each other all the same */
  collide?: boolean;
  /** it goes away as soon as one of these is gone */
  needs?: Joint[];
}
export interface Joint extends JointOptions {
  readonly id: number;
  a: Body;
  b: Body | null;
  at: Vec;
  to: Vec;
  kind: 'pin' | 'rod' | 'rope';
  length: number;
  broken: boolean;
}
interface InnerJoint extends Joint {
  ix: number;
  iy: number;
}

export interface WorldOptions {
  gravity?: Vec;
  /** seconds of a step, default 1/60 */
  dt?: number;
  /** smaller ones inside each step: more for tall stacks and ropes */
  substeps?: number;
  /** points per metre: what is a small gap, slow, or resting depends on it; default 100 */
  scale?: number;
  sleep?: boolean;
}

export const createWorld = (o: WorldOptions = {}) => {
  const dt = o.dt ?? 1 / 60;
  const substeps = o.substeps ?? 4;
  const h = dt / substeps;
  const scale = o.scale ?? 100;
  const slop = 0.005 * scale;
  const gravity = { x: 0, y: 9.8 * scale, ...o.gravity };
  const canSleep = o.sleep ?? true;
  let bodies: Inner[] = [];
  let joints: InnerJoint[] = [];
  /** by the numbers of what touches, and in their order */
  const contacts = new Map<number, Contact>();
  let touches: Contact[] = [];
  /** all shapes from left to right */
  let row: Part[] = [];
  let hits: Hit[] = [];
  let ids = 1;
  let steps = 0;
  let looks = 0;

  const soft = (hertz: number, ratio: number) => {
    const w = 2 * Math.PI * hertz;
    const a1 = 2 * ratio + h * w;
    const a2 = h * w * a1;
    const a3 = 1 / (1 + a2);
    return { rate: w / a1, mass: a2 * a3, impulse: a3 };
  };
  const contactSoft = soft(Math.min(30, 0.25 / h), 10);
  const fixedSoft = soft(Math.min(60, 0.5 / h), 10);
  const jointSoft = soft(Math.min(60, 0.25 / h), 5);
  const hard = { rate: 0, mass: 1, impulse: 0 };

  const weigh = (b: Inner) => {
    let [area, mx, my, inertia] = [0, 0, 0, 0];
    for (const s of b.shapes) {
      const n = s.points.length;
      // the outline, and its round edge as a wider one
      const c = s.points.reduce((m, p) => ({ x: m.x + p.x / n, y: m.y + p.y / n }), { x: 0, y: 0 });
      let [a, i] = [Math.PI * s.radius * s.radius, 0.5 * Math.PI * s.radius ** 4];
      let [ax, ay] = [c.x * a, c.y * a];
      i += a * dot(c, c);
      for (let k = 0; n > 1 && k < n; k++) {
        const [p, q] = [s.points[k], s.points[(k + 1) % n]];
        const e = sub(q, p);
        const l = Math.sqrt(dot(e, e));
        if (n === 2 && k) break;
        const strip = (n === 2 ? 2 : 1) * l * s.radius;
        const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
        a += strip;
        ax += m.x * strip;
        ay += m.y * strip;
        i += strip * (dot(m, m) + (l * l) / 12);
        if (n > 2) {
          const part = cross(p, q) / 2;
          a += part;
          ax += (part * (p.x + q.x)) / 3;
          ay += (part * (p.y + q.y)) / 3;
          i += (part * (dot(p, p) + dot(p, q) + dot(q, q))) / 6;
        }
      }
      area += a;
      mx += ax;
      my += ay;
      inertia += i;
    }
    const still = b.fixed || b.driven;
    const middle = area > 0 && !still ? { x: mx / area, y: my / area } : { x: 0, y: 0 };
    b.middle = b.weight && !still ? { ...b.weight } : middle;
    b.mass = area * b.density;
    b.invMass = still || !b.mass ? 0 : 1 / b.mass;
    const off = sub(b.middle, middle);
    const around = (inertia - area * dot(middle, middle) + area * dot(off, off)) * b.density;
    b.invInertia = still || !b.turns || around <= 0 ? 0 : 1 / around;
    place(b);
    b.fresh = true;
    const old = b.parts;
    b.parts = b.shapes.map((shape, s) => {
      const lx = shape.points.map((p) => p.x - b.middle.x);
      const ly = shape.points.map((p) => p.y - b.middle.y);
      const n = lx.length;
      const [lnx, lny]: [number[], number[]] = [[], []];
      for (let i = 0; n > 1 && i < n; i++) {
        const [ex, ey] = [lx[(i + 1) % n] - lx[i], ly[(i + 1) % n] - ly[i]];
        const l = Math.sqrt(ex * ex + ey * ey);
        lnx.push(l < 1e-9 ? 0 : ey / l);
        lny.push(l < 1e-9 ? 0 : -ex / l);
      }
      const lmx = lx.reduce((a, v) => a + v, 0) / n;
      const lmy = ly.reduce((a, v) => a + v, 0) / n;
      const far = Math.sqrt(lx.reduce((a, v, i) => Math.max(a, (v - lmx) * (v - lmx) + (ly[i] - lmy) * (ly[i] - lmy)), 0));
      return { b, s, n, r: shape.radius, lx, ly, lnx, lny, x: lx.slice(), y: ly.slice(), nx: lnx.slice(), ny: lny.slice(), lmx, lmy, mx: 0, my: 0, round: far + shape.radius + 1e-6, x1: 0, y1: 0, x2: 0, y2: 0 };
    });
    if (old.length) row = row.filter((p) => p.b !== b);
    row.push(...b.parts);
  };
  /** the middle of the mass from the place, and the other way round */
  const place = (b: Inner) => {
    b.cx = b.x + b.turn.x * b.middle.x - b.turn.y * b.middle.y;
    b.cy = b.y + b.turn.y * b.middle.x + b.turn.x * b.middle.y;
  };
  const back = (b: Inner) => {
    b.x = b.cx - (b.turn.x * b.middle.x - b.turn.y * b.middle.y);
    b.y = b.cy - (b.turn.y * b.middle.x + b.turn.x * b.middle.y);
  };
  const out = (b: Body, p: Vec): Vec => ({ x: b.x + b.turn.x * p.x - b.turn.y * p.y, y: b.y + b.turn.y * p.x + b.turn.x * p.y });
  const inn = (b: Body, p: Vec): Vec => {
    const d = { x: p.x - b.x, y: p.y - b.y };
    return { x: b.turn.x * d.x + b.turn.y * d.y, y: -b.turn.y * d.x + b.turn.x * d.y };
  };
  const wake = (b: Body | null | undefined) => {
    if (!b) return;
    b.asleep = false;
    (b as Inner).still = 0;
  };
  /** what touches a body that isn't as it was */
  const wakeAround = (b: Body) => {
    for (const c of touches) if (c.a === b || c.b === b) wake(c.a === b ? c.b : c.a);
  };

  const nearest = (p: Vec, a: Vec, b: Vec) => {
    const e = sub(b, a);
    const l = dot(e, e);
    const t = l > 0 ? Math.max(0, Math.min(1, dot(sub(p, a), e) / l)) : 0;
    return { x: a.x + e.x * t, y: a.y + e.y * t };
  };

  // ---- where two shapes touch: a direction from the first to the second, one or two points with the gap between the
  // shapes (negative: inside). The answer is in `hit`; how many points there are is returned.
  const hit = { nx: 0, ny: 0, x0: 0, y0: 0, gap0: 0, id0: 0, x1: 0, y1: 0, gap1: 0, id1: 0 };
  /** two round ends, at px, py and qx, qy */
  const roundTouch = (px: number, py: number, qx: number, qy: number, ra: number, rb: number, id: number, far: number): number => {
    const dx = qx - px;
    const dy = qy - py;
    const l = Math.sqrt(dx * dx + dy * dy);
    const gap = l - ra - rb;
    if (gap > far) return 0;
    const nx = l > 1e-9 ? dx / l : 0;
    const ny = l > 1e-9 ? dy / l : -1;
    const m = ra + gap / 2;
    hit.nx = nx;
    hit.ny = ny;
    hit.x0 = px + nx * m;
    hit.y0 = py + ny * m;
    hit.gap0 = gap;
    hit.id0 = id;
    return 1;
  };
  /** the side of a that is farthest from b, and how far */
  let farGap = 0;
  const farthest = (a: Part, b: Part): number => {
    let side = 0;
    farGap = -Infinity;
    // first only the sides that look at the middle of the other one: if there is a gap, it is at one of them
    for (let all = 0; all < 2 && farGap <= 0; all++)
      for (let i = 0; i < a.n; i++) {
        const nx = a.nx[i];
        const ny = a.ny[i];
        if (nx === 0 && ny === 0) continue;
        const own = a.x[i] * nx + a.y[i] * ny;
        if (!all && b.mx * nx + b.my * ny <= own) continue;
        let least = Infinity;
        for (let k = 0; k < b.n; k++) {
          const d = b.x[k] * nx + b.y[k] * ny;
          if (d < least) least = d;
        }
        least -= own;
        if (least > farGap) {
          farGap = least;
          side = i;
        }
      }
    return side;
  };
  /** a shape with corners and a circle */
  const sideTouch = (a: Part, c: Part, far: number): number => {
    const x = c.x[0];
    const y = c.y[0];
    let side = 0;
    if (a.n > 2) {
      let best = -Infinity;
      for (let i = 0; i < a.n; i++) {
        const d = (x - a.x[i]) * a.nx[i] + (y - a.y[i]) * a.ny[i];
        if (d > best && (a.nx[i] !== 0 || a.ny[i] !== 0)) {
          best = d;
          side = i;
        }
      }
      if (best - a.r - c.r > far) return 0;
      if (best <= 0) {
        // the middle of the circle is inside
        const gap = best - a.r - c.r;
        const m = -best + a.r + gap / 2;
        hit.nx = a.nx[side];
        hit.ny = a.ny[side];
        hit.x0 = x + hit.nx * m;
        hit.y0 = y + hit.ny * m;
        hit.gap0 = gap;
        hit.id0 = 0;
        return 1;
      }
    }
    // the nearest place of that side
    const px = a.x[side];
    const py = a.y[side];
    const j = side + 1 === a.n ? 0 : side + 1;
    const ex = a.x[j] - px;
    const ey = a.y[j] - py;
    const l = ex * ex + ey * ey;
    let t = l > 0 ? ((x - px) * ex + (y - py) * ey) / l : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return roundTouch(px + ex * t, py + ey * t, x, y, a.r, c.r, 0, far);
  };
  const touch = (a: Part, b: Part, far: number): number => {
    if (a.n === 1) {
      if (b.n === 1) return roundTouch(a.x[0], a.y[0], b.x[0], b.y[0], a.r, b.r, 0, far);
      const n = sideTouch(b, a, far);
      hit.nx = -hit.nx;
      hit.ny = -hit.ny;
      return n;
    }
    if (b.n === 1) return sideTouch(a, b, far);
    const radii = a.r + b.r;
    const sideA = farthest(a, b);
    const gapA = farGap;
    if (gapA > radii + far) return 0;
    const sideB = farthest(b, a);
    const gapB = farGap;
    if (gapB > radii + far) return 0;
    // the sides that face each other
    const flip = gapB > gapA + 0.1 * slop;
    const ref = flip ? b : a;
    const inc = flip ? a : b;
    const i1 = flip ? sideB : sideA;
    const i2 = i1 + 1 === ref.n ? 0 : i1 + 1;
    const nx = ref.nx[i1];
    const ny = ref.ny[i1];
    let k1 = 0;
    let least = Infinity;
    for (let i = 0; i < inc.n; i++) {
      const d = inc.nx[i] * nx + inc.ny[i] * ny;
      if (d < least && (inc.nx[i] !== 0 || inc.ny[i] !== 0)) {
        least = d;
        k1 = i;
      }
    }
    const k2 = k1 + 1 === inc.n ? 0 : k1 + 1;
    const r1x = ref.x[i1];
    const r1y = ref.y[i1];
    const r2x = ref.x[i2];
    const r2y = ref.y[i2];
    const q1x = inc.x[k1];
    const q1y = inc.y[k1];
    const q2x = inc.x[k2];
    const q2y = inc.y[k2];
    // along the side: where the ends of the other one are
    const tx = -ny;
    const ty = nx;
    const lo0 = r1x * tx + r1y * ty;
    const hi0 = r2x * tx + r2y * ty;
    const lo = lo0 < hi0 ? lo0 : hi0;
    const hi = lo0 < hi0 ? hi0 : lo0;
    const d1 = q1x * tx + q1y * ty;
    const d2 = q2x * tx + q2y * ty;
    if (((gapA > gapB ? gapA : gapB) > 0.1 * slop && radii > 0) || a.n === 2 || b.n === 2) {
      // the nearest places of the two sides: are both of them corners?
      const ux = r2x - r1x;
      const uy = r2y - r1y;
      const vx = q2x - q1x;
      const vy = q2y - q1y;
      const wx = r1x - q1x;
      const wy = r1y - q1y;
      const uu = ux * ux + uy * uy;
      const vv = vx * vx + vy * vy;
      const uv = ux * vx + uy * vy;
      const uw = ux * wx + uy * wy;
      const vw = vx * wx + vy * wy;
      const det = uu * vv - uv * uv;
      let j = det > 1e-9 * uu * vv ? (uv * vw - uw * vv) / det : 0;
      j = j < 0 ? 0 : j > 1 ? 1 : j;
      let k = (uv * j + vw) / vv;
      if (k < 0 || k > 1) {
        k = k < 0 ? 0 : 1;
        j = (uv * k - uw) / uu;
        j = j < 0 ? 0 : j > 1 ? 1 : j;
      }
      const beside = d1 < lo ? d2 < lo : d1 > hi && d2 > hi;
      // sides that lie on each other are cut to each other below, even if their corners are at the same place
      if ((j === 0 || j === 1) && (k === 0 || k === 1) && (beside || (least > -0.999 && (gapA > gapB ? gapA : gapB) > 0.1 * slop))) {
        const px = j ? r2x : r1x;
        const py = j ? r2y : r1y;
        const qx = k ? q2x : q1x;
        const qy = k ? q2y : q1y;
        return flip ? roundTouch(qx, qy, px, py, a.r, b.r, 1, far) : roundTouch(px, py, qx, qy, a.r, b.r, 1, far);
      }
    }
    // cut to each other
    let count = 0;
    for (let e = 0; e < 2; e++) {
      const own = e ? d2 : d1;
      let k = e;
      if (own < lo || own > hi) {
        const want = own < lo ? lo : hi;
        k = Math.abs(d2 - d1) < 1e-9 ? 0 : (want - d1) / (d2 - d1);
        k = k < 0 ? 0 : k > 1 ? 1 : k;
      }
      const x = q1x + (q2x - q1x) * k;
      const y = q1y + (q2y - q1y) * k;
      const deep = (x - r1x) * nx + (y - r1y) * ny;
      const gap = deep - radii;
      if (gap > far) continue;
      const m = -deep + ref.r + gap / 2;
      const id = ((flip ? 1 : 0) * 4096 + i1 * 64 + k1) * 2 + e + 2;
      if (count++) {
        hit.x1 = x + nx * m;
        hit.y1 = y + ny * m;
        hit.gap1 = gap;
        hit.id1 = id;
      } else {
        hit.x0 = x + nx * m;
        hit.y0 = y + ny * m;
        hit.gap0 = gap;
        hit.id0 = id;
      }
    }
    hit.nx = flip ? -nx : nx;
    hit.ny = flip ? -ny : ny;
    return count;
  };

  /** the shapes of a body as they are now */
  const locate = (b: Inner) => {
    b.fresh = false;
    const { x: c, y: s } = b.turn;
    const { cx, cy } = b;
    // what moves fast is looked for earlier
    const vx = b.vx < 0 ? -b.vx : b.vx;
    const vy = b.vy < 0 ? -b.vy : b.vy;
    const m = 2 * slop + (vx > vy ? vx : vy) * dt;
    for (const p of b.parts) {
      let x1 = Infinity;
      let y1 = Infinity;
      let x2 = -Infinity;
      let y2 = -Infinity;
      for (let i = 0; i < p.n; i++) {
        const x = cx + c * p.lx[i] - s * p.ly[i];
        const y = cy + s * p.lx[i] + c * p.ly[i];
        p.x[i] = x;
        p.y[i] = y;
        if (x < x1) x1 = x;
        if (y < y1) y1 = y;
        if (x > x2) x2 = x;
        if (y > y2) y2 = y;
        if (p.n > 1) {
          p.nx[i] = c * p.lnx[i] - s * p.lny[i];
          p.ny[i] = s * p.lnx[i] + c * p.lny[i];
        }
      }
      p.mx = cx + c * p.lmx - s * p.lmy;
      p.my = cy + s * p.lmx + c * p.lmy;
      const far = p.r + m;
      p.x1 = x1 - far;
      p.y1 = y1 - far;
      p.x2 = x2 + far;
      p.y2 = y2 + far;
    }
  };
  /** puts a point of `hit` into a contact; the pushes of the last step go on if it is the same place */
  const setPoint = (c: Contact, p: Point, x: number, y: number, gap: number, id: number, normal: number, tangent: number) => {
    const { a, b } = c;
    p.rax = x - a.cx;
    p.ray = y - a.cy;
    p.rbx = x - b.cx;
    p.rby = y - b.cy;
    p.lax = a.turn.x * p.rax + a.turn.y * p.ray;
    p.lay = -a.turn.y * p.rax + a.turn.x * p.ray;
    p.lbx = b.turn.x * p.rbx + b.turn.y * p.rby;
    p.lby = -b.turn.y * p.rbx + b.turn.x * p.rby;
    p.gap = gap;
    p.id = id;
    p.normal = normal;
    p.tangent = tangent;
  };
  const rests = (b: Inner) => b.asleep || !b.invMass;
  const collide = () => {
    looks++;
    const linked = joints.length ? new Set(joints.filter((j) => !j.collide && j.b).map((j) => Math.min(j.a.id, j.b!.id) * 2097152 + Math.max(j.a.id, j.b!.id))) : null;
    for (const b of bodies) if (b.fresh || (!b.asleep && (b.invMass || b.driven))) locate(b);
    // from left to right; they are nearly in order since the last step
    for (let i = 1; i < row.length; i++) {
      const p = row[i];
      const x = p.x1;
      let k = i - 1;
      for (; k >= 0; k--) {
        const q = row[k];
        if (q.x1 < x || (q.x1 === x && (q.b.id < p.b.id || (q.b.id === p.b.id && q.s < p.s)))) break;
        row[k + 1] = q;
      }
      row[k + 1] = p;
    }
    let added = false;
    const count = row.length;
    for (let i = 0; i < count; i++) {
      const first = row[i];
      const { x2, y1, y2 } = first;
      const still = rests(first.b);
      for (let k = i + 1; k < count; k++) {
        const second = row[k];
        if (second.x1 > x2) break;
        if (y1 > second.y2 || second.y1 > y2 || first.b === second.b) continue;
        // what rests goes on touching
        if (still && rests(second.b) && !(first.b.sensor || second.b.sensor)) continue;
        const swap = first.b.id > second.b.id;
        const p = swap ? second : first;
        const q = swap ? first : second;
        const a = p.b;
        const b = q.b;
        const sensor = a.sensor || b.sensor;
        if (sensor && rests(a) && rests(b) && (a.invMass || b.invMass)) continue;
        if ((!a.invMass && !b.invMass && !sensor) || !(a.touches & b.group) || !(b.touches & a.group)) continue;
        if (linked && linked.has(a.id * 2097152 + b.id)) continue;
        const dvx = a.vx - b.vx;
        const dvy = a.vy - b.vy;
        const far = 4 * slop + ((dvx < 0 ? -dvx : dvx) + (dvy < 0 ? -dvy : dvy)) * dt;
        const mx = p.mx - q.mx;
        const my = p.my - q.my;
        const most = p.round + q.round + far;
        if (mx * mx + my * my > most * most) continue;
        const n = touch(p, q, far);
        if (!n || (sensor && hit.gap0 > 0 && (n < 2 || hit.gap1 > 0))) continue;
        const key = (a.id * 32 + p.s) * 2097152 * 32 + b.id * 32 + q.s;
        let c = contacts.get(key);
        if (!c) {
          c = { key, a, b, nx: 0, ny: 0, n: 0, p: newPoint(), q: newPoint(), friction: 0, bounce: 0, sensor, struck: false, seen: 0 };
          contacts.set(key, c);
          touches.push(c);
          added = true;
        }
        // the pushes of the last step
        const { id: id0, normal: normal0, tangent: tangent0 } = c.p;
        const { id: id1, normal: normal1, tangent: tangent1 } = c.q;
        const one = c.n > 0;
        const two = c.n > 1;
        c.nx = hit.nx;
        c.ny = hit.ny;
        c.n = n;
        c.friction = Math.sqrt(a.friction * b.friction);
        c.bounce = a.bounce > b.bounce ? a.bounce : b.bounce;
        c.sensor = sensor;
        c.seen = looks;
        const same0 = one && id0 === hit.id0 ? 1 : two && id1 === hit.id0 ? 2 : 0;
        setPoint(c, c.p, hit.x0, hit.y0, hit.gap0, hit.id0, same0 === 1 ? normal0 : same0 ? normal1 : 0, same0 === 1 ? tangent0 : same0 ? tangent1 : 0);
        if (n > 1) {
          const same1 = one && id0 === hit.id1 ? 1 : two && id1 === hit.id1 ? 2 : 0;
          setPoint(c, c.q, hit.x1, hit.y1, hit.gap1, hit.id1, same1 === 1 ? normal0 : same1 ? normal1 : 0, same1 === 1 ? tangent0 : same1 ? tangent1 : 0);
        }
        if (sensor) {
          if (!c.struck) {
            c.struck = true;
            tell(c, c.p, 0);
          }
        } else {
          if (a.asleep) wake(a);
          if (b.asleep) wake(b);
        }
      }
    }
    // those that are over; the others always in the same order
    let kept = 0;
    for (let i = 0; i < touches.length; i++) {
      const c = touches[i];
      if (c.seen === looks || (rests(c.a) && rests(c.b) && !(c.sensor && !c.a.invMass && !c.b.invMass))) touches[kept++] = c;
      else contacts.delete(c.key);
    }
    touches.length = kept;
    if (!added) return;
    for (let i = 1; i < kept; i++) {
      const c = touches[i];
      let k = i - 1;
      for (; k >= 0 && touches[k].key > c.key; k--) touches[k + 1] = touches[k];
      touches[k + 1] = c;
    }
  };
  const tell = (c: Contact, p: Point, speed: number) => hits.push({ a: c.a, b: c.b, x: c.a.cx + p.rax, y: c.a.cy + p.ray, speed, nx: c.nx, ny: c.ny });
  const close = (c: Contact) => c.n > 0 && (c.p.gap < slop || (c.n > 1 && c.q.gap < slop));
  const push = (a: Inner | null, b: Inner | null, ra: Vec, rb: Vec, x: number, y: number) => {
    if (a?.invMass) {
      a.vx -= x * a.invMass;
      a.vy -= y * a.invMass;
      a.spin -= a.invInertia * (ra.x * y - ra.y * x);
    }
    if (b?.invMass) {
      b.vx += x * b.invMass;
      b.vy += y * b.invMass;
      b.spin += b.invInertia * (rb.x * y - rb.y * x);
    }
  };

  const prepare = (list: Contact[]) => {
    for (let i = 0; i < list.length; i++) {
      const { a, b, nx, ny, n, p: first, q: second } = list[i];
      const m = a.invMass + b.invMass;
      for (let k = 0; k < n; k++) {
        const p = k ? second : first;
        const an = p.rax * ny - p.ray * nx;
        const bn = p.rbx * ny - p.rby * nx;
        const at = p.rax * nx + p.ray * ny;
        const bt = p.rbx * nx + p.rby * ny;
        p.massN = 1 / (m + an * an * a.invInertia + bn * bn * b.invInertia);
        p.massT = 1 / (m + at * at * a.invInertia + bt * bt * b.invInertia);
        p.speed = (b.vx - b.spin * p.rby - a.vx + a.spin * p.ray) * nx + (b.vy + b.spin * p.rbx - a.vy - a.spin * p.rax) * ny;
        p.most = 0;
      }
    }
  };
  const warm = (list: Contact[]) => {
    for (let i = 0; i < list.length; i++) {
      const { a, b, nx, ny, n, p: first, q: second } = list[i];
      for (let k = 0; k < n; k++) {
        const p = k ? second : first;
        const x = nx * p.normal - ny * p.tangent;
        const y = ny * p.normal + nx * p.tangent;
        if (a.invMass) {
          a.vx -= x * a.invMass;
          a.vy -= y * a.invMass;
          a.spin -= a.invInertia * (p.rax * y - p.ray * x);
        }
        if (b.invMass) {
          b.vx += x * b.invMass;
          b.vy += y * b.invMass;
          b.spin += b.invInertia * (p.rbx * y - p.rby * x);
        }
      }
    }
  };
  const solveContacts = (list: Contact[], bias: boolean) => {
    for (let i = 0; i < list.length; i++) {
      const { a, b, nx, ny, n, p: first, q: second, friction } = list[i];
      const ma = a.invMass;
      const mb = b.invMass;
      const ia = a.invInertia;
      const ib = b.invInertia;
      const soft = ma && mb ? contactSoft : fixedSoft;
      const ac = a.turn.x;
      const as = a.turn.y;
      const bc = b.turn.x;
      const bs = b.turn.y;
      const px = b.cx - a.cx;
      const py = b.cy - a.cy;
      let avx = a.vx;
      let avy = a.vy;
      let aspin = a.spin;
      let bvx = b.vx;
      let bvy = b.vy;
      let bspin = b.spin;
      for (let k = 0; k < n; k++) {
        const p = k ? second : first;
        // the gap now, from how the bodies have moved since they were looked at
        const dx = px + bc * p.lbx - bs * p.lby - ac * p.lax + as * p.lay;
        const dy = py + bs * p.lbx + bc * p.lby - as * p.lax - ac * p.lay;
        const gap = p.gap + dx * nx + dy * ny;
        let extra = 0;
        let mass = 1;
        let less = 0;
        if (gap > 0) extra = gap / h;
        else if (bias) {
          extra = gap + slop < 0 ? soft.rate * (gap + slop) : 0;
          if (extra < -4 * scale) extra = -4 * scale;
          mass = soft.mass;
          less = soft.impulse;
        }
        const { rax, ray, rbx, rby } = p;
        const vn = (bvx - bspin * rby - avx + aspin * ray) * nx + (bvy + bspin * rbx - avy - aspin * rax) * ny;
        let want = p.normal - p.massN * mass * (vn + extra) - less * p.normal;
        if (want < 0) want = 0;
        const d = want - p.normal;
        p.normal = want;
        if (want > p.most) p.most = want;
        const x = nx * d;
        const y = ny * d;
        avx -= x * ma;
        avy -= y * ma;
        aspin -= ia * (rax * y - ray * x);
        bvx += x * mb;
        bvy += y * mb;
        bspin += ib * (rbx * y - rby * x);
      }
      for (let k = 0; k < n; k++) {
        const p = k ? second : first;
        const { rax, ray, rbx, rby } = p;
        const vt = (bvy + bspin * rbx - avy - aspin * rax) * nx - (bvx - bspin * rby - avx + aspin * ray) * ny;
        const most = friction * p.normal;
        let want = p.tangent - p.massT * vt;
        want = want > most ? most : want < -most ? -most : want;
        const d = want - p.tangent;
        p.tangent = want;
        const x = -ny * d;
        const y = nx * d;
        avx -= x * ma;
        avy -= y * ma;
        aspin -= ia * (rax * y - ray * x);
        bvx += x * mb;
        bvy += y * mb;
        bspin += ib * (rbx * y - rby * x);
      }
      if (ma) {
        a.vx = avx;
        a.vy = avy;
        a.spin = aspin;
      }
      if (mb) {
        b.vx = bvx;
        b.vy = bvy;
        b.spin = bspin;
      }
    }
  };
  const solveJoints = (bias: boolean, first: boolean) => {
    for (const j of joints) {
      const [a, b] = [j.a as Inner, j.b as Inner | null];
      if ((a.asleep || !a.invMass) && (!b || b.asleep || !b.invMass)) continue;
      const ra = { x: a.turn.x * (j.at.x - a.middle.x) - a.turn.y * (j.at.y - a.middle.y), y: a.turn.y * (j.at.x - a.middle.x) + a.turn.x * (j.at.y - a.middle.y) };
      const rb = b ? { x: b.turn.x * (j.to.x - b.middle.x) - b.turn.y * (j.to.y - b.middle.y), y: b.turn.y * (j.to.x - b.middle.x) + b.turn.x * (j.to.y - b.middle.y) } : { x: 0, y: 0 };
      const d = { x: (b ? b.cx + rb.x : j.to.x) - a.cx - ra.x, y: (b ? b.cy + rb.y : j.to.y) - a.cy - ra.y };
      const [ma, ia, mb, ib] = [a.invMass, a.invInertia, b?.invMass ?? 0, b?.invInertia ?? 0];
      const s = j.spring ? soft(j.spring, j.damping ?? 0.7) : bias ? jointSoft : hard;
      if (j.kind === 'pin') {
        if (first) push(a, b, ra, rb, j.ix, j.iy);
        const vx = (b ? b.vx - b.spin * rb.y : 0) - a.vx + a.spin * ra.y;
        const vy = (b ? b.vy + b.spin * rb.x : 0) - a.vy - a.spin * ra.x;
        const k11 = ma + mb + ia * ra.y * ra.y + ib * rb.y * rb.y;
        const k12 = -ia * ra.x * ra.y - ib * rb.x * rb.y;
        const k22 = ma + mb + ia * ra.x * ra.x + ib * rb.x * rb.x;
        const det = k11 * k22 - k12 * k12;
        if (!det) continue;
        const [cx, cy] = [vx + s.rate * d.x, vy + s.rate * d.y];
        const x = (-s.mass * (k22 * cx - k12 * cy)) / det - s.impulse * j.ix;
        const y = (-s.mass * (k11 * cy - k12 * cx)) / det - s.impulse * j.iy;
        j.ix += x;
        j.iy += y;
        push(a, b, ra, rb, x, y);
      } else {
        const l = Math.sqrt(d.x * d.x + d.y * d.y);
        if (l < 1e-9) continue;
        const n = { x: d.x / l, y: d.y / l };
        const [an, bn] = [cross(ra, n), cross(rb, n)];
        const m = ma + mb + ia * an * an + ib * bn * bn;
        if (!m) continue;
        const far = l - j.length;
        if (first) push(a, b, ra, rb, n.x * j.ix, n.y * j.ix);
        const v = ((b ? b.vx - b.spin * rb.y : 0) - a.vx + a.spin * ra.y) * n.x + ((b ? b.vy + b.spin * rb.x : 0) - a.vy - a.spin * ra.x) * n.y;
        let i: number;
        if (j.kind === 'rope') {
          // it only pulls
          const [extra, mass, less] = far < 0 ? [far / h, 1, 0] : [s.rate * far, s.mass, s.impulse];
          const want = Math.min(0, j.ix - (mass * (v + extra)) / m - less * j.ix);
          i = want - j.ix;
        } else i = (-s.mass * (v + s.rate * far)) / m - s.impulse * j.ix;
        j.ix += i;
        push(a, b, ra, rb, n.x * i, n.y * i);
      }
    }
  };

  const top = (b: Inner): Inner => {
    let r = b;
    while (r.up) r = r.up;
    // the next one finds it sooner
    while (b !== r) {
      const next = b.up!;
      b.up = r;
      b = next;
    }
    return r;
  };
  const together = (a: Inner, b: Inner | null) => {
    if (!b || !a.invMass || !b.invMass) return;
    const x = top(a);
    const y = top(b);
    if (x === y) return;
    if (x.id > y.id) x.up = y;
    else y.up = x;
  };
  const rest = () => {
    // what touches or hangs together falls asleep together
    for (const b of bodies) {
      b.up = null;
      b.least = Infinity;
    }
    for (const c of touches) if (!c.sensor) together(c.a, c.b);
    for (const j of joints) together(j.a as Inner, j.b as Inner | null);
    const slow = 0.05 * scale * (0.05 * scale);
    for (const b of bodies) {
      if (!b.invMass) continue;
      b.still = b.vx * b.vx + b.vy * b.vy < slow && b.spin < 0.05 && b.spin > -0.05 ? b.still + dt : 0;
      const r = top(b);
      if (b.still < r.least) r.least = b.still;
    }
    for (const b of bodies) {
      if (!b.invMass) continue;
      const sleeps = top(b).least > 0.5;
      if (sleeps && !b.asleep) {
        b.vx = b.vy = b.spin = 0;
        b.fresh = true;
      }
      b.asleep = sleeps;
    }
  };

  const drop = (goes: (j: InnerJoint) => boolean) => {
    for (let gone = joints.filter(goes); gone.length; gone = joints.filter((j) => j.needs?.some((n) => !joints.includes(n as InnerJoint)))) {
      joints = joints.filter((j) => !gone.includes(j));
      for (const j of gone) {
        wake(j.a);
        wake(j.b);
      }
    }
  };

  const world = {
    gravity, dt, scale,
    /** all of them, in the order in which they were added */
    bodies: (): readonly Body[] => bodies,
    joints: (): readonly Joint[] => joints,
    /** what began to touch in the last step */
    hits: (): readonly Hit[] => hits,
    /** steps since the start */
    steps: () => steps,
    add: (b: BodyOptions): Body => {
      const angle = b.angle ?? 0;
      const body = {
        fixed: false, driven: false, density: 1, friction: 0.5, bounce: 0, vx: 0, vy: 0, spin: 0, drag: 0, spinDrag: 0, turns: true, gravity: 1, sensor: false, group: 1, touches: 0x7fffffff, data: undefined,
        ...b, id: ids++, angle, turn: turned(angle), mass: 0, asleep: b.asleep ?? false, invMass: 0, invInertia: 0, cx: 0, cy: 0, still: b.asleep ? 1 : 0, middle: { x: 0, y: 0 }, moved: { x: 0, y: 0, angle: 0 }, parts: [], fresh: true, up: null, least: 0,
      } as Inner;
      weigh(body);
      bodies.push(body);
      return body;
    },
    remove: (body: Body) => {
      bodies = bodies.filter((b) => b !== body);
      drop((j) => j.a === body || j.b === body);
      row = row.filter((p) => p.b !== body);
      wakeAround(body);
      touches = touches.filter((c) => (c.a !== body && c.b !== body) || !contacts.delete(c.key));
    },
    /** other shapes, for a body that grows or loses a part */
    reshape: (body: Body, shapes: BodyShape[]) => {
      body.shapes = shapes;
      weigh(body as Inner);
      wakeAround(body);
      wake(body);
    },
    /** puts a body somewhere at once */
    put: (body: Body, x: number, y: number, angle = body.angle) => {
      Object.assign(body, { x, y, angle, turn: turned(angle) });
      place(body as Inner);
      (body as Inner).fresh = true;
      wakeAround(body);
      wake(body);
    },
    /** a driven body goes there during the next step, and pushes what is in its way */
    move: (body: Body, x: number, y: number, angle = body.angle) => {
      body.vx = (x - body.x) / dt;
      body.vy = (y - body.y) / dt;
      body.spin = (angle - body.angle) / dt;
      (body as Inner).moved = { x, y, angle };
      wakeAround(body);
    },
    /** a push (mass × speed) at a place of the world, default at the middle */
    push: (body: Body, x: number, y: number, at?: Vec) => {
      const b = body as Inner;
      wake(b);
      push(null, b, { x: 0, y: 0 }, at ? { x: at.x - b.cx, y: at.y - b.cy } : { x: 0, y: 0 }, x, y);
    },
    wake,
    join: (j: JointOptions): Joint => {
      const b = j.b ?? null;
      const at = j.at ?? { x: 0, y: 0 };
      const to = j.to ?? (b ? { x: 0, y: 0 } : out(j.a, at));
      const [p, q] = [out(j.a, at), b ? out(b, to) : to];
      const joint: InnerJoint = { ...j, id: ids++, b, at, to, kind: j.kind ?? 'pin', length: j.length ?? Math.sqrt(dot(sub(p, q), sub(p, q))), broken: false, ix: 0, iy: 0 };
      joints.push(joint);
      wake(j.a);
      wake(b);
      return joint;
    },
    cut: (joint: Joint) => drop((j) => j === joint),
    /** place of a body's point in the world, and the other way round */
    toWorld: out,
    toBody: inn,
    /** the bodies under a point, the last added first */
    at: (x: number, y: number, slack = 0): Body[] =>
      bodies.filter((b) => b.shapes.some((s) => {
        const p = inn(b, { x, y });
        if (s.points.length > 2 && s.points.every((v, i) => cross(sub(s.points[(i + 1) % s.points.length], v), sub(p, v)) >= 0)) return true;
        return s.points.some((v, i) => {
          const q = nearest(p, v, s.points[(i + 1) % s.points.length]);
          return dot(sub(p, q), sub(p, q)) <= (s.radius + slack) ** 2;
        });
      })).reverse(),
    /** the first body on a line, where, and how far along (0 to 1) */
    ray: (from: Vec, to: Vec, wants: (b: Body) => boolean = () => true): { body: Body; x: number; y: number; nx: number; ny: number; t: number } | null => {
      let best: ReturnType<typeof world.ray> = null;
      for (const b of bodies) {
        if (!wants(b)) continue;
        const [p, q] = [inn(b, from), inn(b, to)];
        const d = sub(q, p);
        const take = (t: number, nx: number, ny: number) => {
          if (t < 0 || t > 1 || (best && best.t <= t)) return;
          best = { body: b, x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, nx: b.turn.x * nx - b.turn.y * ny, ny: b.turn.y * nx + b.turn.x * ny, t };
        };
        for (const s of b.shapes) {
          const n = s.points.length;
          for (const c of s.points) {
            // the round corners
            if (!s.radius) break;
            const m = sub(p, c);
            const [aa, bb, cc] = [dot(d, d), dot(m, d), dot(m, m) - s.radius * s.radius];
            const disc = bb * bb - aa * cc;
            if (disc < 0 || !aa || cc < 0) continue;
            const t = (-bb - Math.sqrt(disc)) / aa;
            take(t, (m.x + d.x * t) / s.radius, (m.y + d.y * t) / s.radius);
          }
          for (let i = 0; n > 1 && i < n; i++) {
            const [v, w] = [s.points[i], s.points[(i + 1) % n]];
            const e = sub(w, v);
            const l = Math.sqrt(dot(e, e)) || 1;
            const [nx, ny] = [e.y / l, -e.x / l];
            const down = d.x * nx + d.y * ny;
            if (down >= 0) continue;
            const t = ((v.x + nx * s.radius - p.x) * nx + (v.y + ny * s.radius - p.y) * ny) / down;
            const k = ((p.x + d.x * t - v.x) * e.x + (p.y + d.y * t - v.y) * e.y) / (l * l);
            if (k >= 0 && k <= 1) take(t, nx, ny);
          }
        }
      }
      return best;
    },
    /** are two bodies touching now? */
    touching: (a: Body, b?: Body): Body[] => {
      const list: Body[] = [];
      for (const c of touches) {
        const other = c.a === a ? c.b : c.b === a ? c.a : null;
        if (other && (!b || other === b) && close(c)) list.push(other);
      }
      return list;
    },
    /** all bodies that touch each other now, two by two, always in the same order: what may join, break, burn */
    pairs: (tell: (a: Body, b: Body) => void) => {
      let last: Contact | null = null;
      for (const c of touches.slice()) {
        if (!close(c) || (last && last.a === c.a && last.b === c.b)) continue;
        last = c;
        tell(c.a, c.b);
      }
    },
    /** everything rests */
    quiet: () => bodies.every((b) => !b.invMass || b.asleep),
    step: () => {
      steps++;
      hits = [];
      collide();
      const list: Contact[] = [];
      for (const c of touches) if (!c.sensor && !(rests(c.a) && rests(c.b))) list.push(c);
      prepare(list);
      const moving: Inner[] = [];
      const driven: Inner[] = [];
      for (const b of bodies) {
        if (b.invMass && !b.asleep) moving.push(b);
        else if (b.driven) driven.push(b);
      }
      const go = (b: Inner) => {
        b.cx += b.vx * h;
        b.cy += b.vy * h;
        const a = b.spin * h;
        const t = b.turn;
        const c = t.x - t.y * a;
        const s = t.y + t.x * a;
        const l = Math.sqrt(c * c + s * s);
        t.x = c / l;
        t.y = s / l;
        b.angle += a;
      };
      const gx = gravity.x * h;
      const gy = gravity.y * h;
      for (let i = 0; i < substeps; i++) {
        for (const b of moving) {
          const slower = 1 + b.drag * h;
          b.vx = (b.vx + gx * b.gravity) / slower;
          b.vy = (b.vy + gy * b.gravity) / slower;
          b.spin /= 1 + b.spinDrag * h;
        }
        warm(list);
        if (joints.length) solveJoints(true, true);
        solveContacts(list, true);
        for (const b of moving) go(b);
        for (const b of driven) go(b);
        if (joints.length) solveJoints(false, false);
        solveContacts(list, false);
      }
      for (const c of list) {
        if (!c.struck) {
          const p = c.p.most > 0 ? c.p : c.n > 1 && c.q.most > 0 ? c.q : null;
          if (p) {
            c.struck = true;
            tell(c, p, Math.max(0, -p.speed));
          }
        }
        if (!c.bounce) continue;
        const { a, b, nx, ny } = c;
        for (let k = 0; k < c.n; k++) {
          const p = k ? c.q : c.p;
          if (p.speed > -1 * scale || !p.most) continue;
          const vn = (b.vx - b.spin * p.rby - a.vx + a.spin * p.ray) * nx + (b.vy + b.spin * p.rbx - a.vy - a.spin * p.rax) * ny;
          const d = Math.max(0, p.normal - p.massN * (vn + c.bounce * p.speed)) - p.normal;
          p.normal += d;
          push(a, b, { x: p.rax, y: p.ray }, { x: p.rbx, y: p.rby }, nx * d, ny * d);
        }
      }
      for (const b of moving) back(b);
      for (const b of driven) {
        if (b.vx || b.vy || b.spin) Object.assign(b, { x: b.moved.x, y: b.moved.y, angle: b.moved.angle, turn: turned(b.moved.angle), vx: 0, vy: 0, spin: 0, fresh: true });
        place(b);
      }
      if (joints.length) {
        const torn = joints.filter((j) => j.strength && Math.sqrt(j.ix * j.ix + j.iy * j.iy) / h > j.strength);
        for (const j of torn) {
          j.broken = true;
          world.cut(j);
        }
      }
      if (canSleep) rest();
    },
    /** all numbers of the bodies and of what pushes them, to go on from there later (undo, a saved game) exactly as without the break: the same bodies and joints must be there */
    save: (): number[] => [
      steps, ...bodies.flatMap((b) => [b.id, b.x, b.y, b.angle, b.turn.x, b.turn.y, b.vx, b.vy, b.spin, b.asleep ? 1 : 0, b.still, b.cx, b.cy]),
      -1, ...touches.flatMap((c) => [c.a.id, c.b.id, c.key, c.nx, c.ny, c.n, c.struck ? 1 : 0, ...[c.p, c.q].flatMap((p) => [p.gap, p.id, p.normal, p.tangent])]),
      -1, ...joints.flatMap((j) => [j.id, j.ix, j.iy]),
    ],
    load: (numbers: readonly number[]) => {
      steps = numbers[0];
      let i = 1;
      const known = new Map(bodies.map((b) => [b.id, b]));
      for (; i < numbers.length && numbers[i] !== -1; i += 13) {
        const b = known.get(numbers[i]);
        if (!b) continue;
        [b.x, b.y, b.angle] = [numbers[i + 1], numbers[i + 2], numbers[i + 3]];
        b.turn = { x: numbers[i + 4], y: numbers[i + 5] };
        [b.vx, b.vy, b.spin, b.still] = [numbers[i + 6], numbers[i + 7], numbers[i + 8], numbers[i + 10]];
        b.asleep = numbers[i + 9] === 1;
        [b.cx, b.cy] = [numbers[i + 11], numbers[i + 12]];
        b.fresh = true;
      }
      contacts.clear();
      touches = [];
      for (i++; i < numbers.length && numbers[i] !== -1; i += 15) {
        const [a, b] = [known.get(numbers[i]), known.get(numbers[i + 1])];
        if (!a || !b) continue;
        const [p, q] = [7, 11].map((k) => ({ ...newPoint(), gap: numbers[i + k], id: numbers[i + k + 1], normal: numbers[i + k + 2], tangent: numbers[i + k + 3] }));
        const c: Contact = { key: numbers[i + 2], a, b, nx: numbers[i + 3], ny: numbers[i + 4], n: numbers[i + 5], p, q, friction: 0, bounce: 0, sensor: a.sensor || b.sensor, struck: numbers[i + 6] === 1, seen: 0 };
        contacts.set(c.key, c);
        touches.push(c);
      }
      for (const j of joints) j.ix = j.iy = 0;
      for (i++; i < numbers.length; i += 3) {
        const j = joints.find((x) => x.id === numbers[i]);
        if (j) [j.ix, j.iy] = [numbers[i + 1], numbers[i + 2]];
      }
    },
  };
  return world;
};
export type World2D = ReturnType<typeof createWorld>;

/**
 * A rope from one place to another, as a chain of small round bodies. Its bodies, from a to b: draw a smooth line through
 * them; world.remove(one) or world.cut(joint) cuts it.
 */
export const addRope = (world: World2D, o: { a: { body?: Body | null; at: Vec }; b: { body?: Body | null; at: Vec }; pieces?: number; radius?: number; slack?: number; density?: number; collide?: boolean }) => {
  const place = (e: { body?: Body | null; at: Vec }) => (e.body ? world.toWorld(e.body, e.at) : e.at);
  const [p, q] = [place(o.a), place(o.b)];
  const radius = o.radius ?? 3;
  const far = Math.sqrt((q.x - p.x) ** 2 + (q.y - p.y) ** 2);
  const n = o.pieces ?? Math.max(2, Math.round(far / (radius * 4)));
  const length = (far * (1 + (o.slack ?? 0))) / (n + 1);
  const bodies: Body[] = [];
  const joints: Joint[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1);
    bodies.push(world.add({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, shapes: [circle(radius)], density: o.density ?? 1, spinDrag: 2, drag: 0.3, ...(o.collide ? { touches: 0x7fffffff & ~2, group: 2 } : { touches: 0, group: 0 }) }));
  }
  const link = (a: Body, b: Body | null, at: Vec | undefined, to: Vec | undefined) => joints.push(world.join({ a, b, at, to, kind: 'rope', length }));
  link(bodies[0], o.a.body ?? null, undefined, o.a.at);
  for (let i = 1; i < n; i++) link(bodies[i], bodies[i - 1], undefined, undefined);
  link(bodies[n - 1], o.b.body ?? null, undefined, o.b.at);
  // a heavy thing on a light rope: the ends hold each other too, as long as it is whole
  const holder = o.a.body ?? o.b.body;
  if (holder) {
    const [at, other, to] = o.a.body ? [o.a.at, o.b.body ?? null, o.b.at] : [o.b.at, null, o.a.at];
    world.join({ a: holder, b: other, at, to, kind: 'rope', length: length * (n + 1), collide: true, needs: joints.slice() });
  }
  return { bodies, joints };
};
