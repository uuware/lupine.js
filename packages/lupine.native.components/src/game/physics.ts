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
  /** 1: as the others; 0: floats */
  gravity?: number;
  /** touches are reported, nothing is pushed */
  sensor?: boolean;
  /** bits: what it is, and what it touches */
  group?: number;
  touches?: number;
  /** anything of the game */
  data?: any;
}
export interface Body extends Required<Omit<BodyOptions, 'angle' | 'shapes'>> {
  readonly id: number;
  shapes: BodyShape[];
  angle: number;
  /** cos and sin of the angle */
  turn: Vec;
  mass: number;
  asleep: boolean;
}
interface Inner extends Body {
  invMass: number;
  invInertia: number;
  cx: number;
  cy: number;
  still: number;
  /** the middle of its mass in its own coordinates */
  middle: Vec;
  moved: Vec & { angle: number };
}
interface Point {
  /** from the middle of the body, in its own coordinates and in the world */
  la: Vec;
  lb: Vec;
  ra: Vec;
  rb: Vec;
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
  a: Inner;
  b: Inner;
  nx: number;
  ny: number;
  points: Point[];
  friction: number;
  bounce: number;
  sensor: boolean;
  /** it has been told */
  struck: boolean;
}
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
  let contacts = new Map<number, Contact>();
  let hits: Hit[] = [];
  let ids = 1;
  let steps = 0;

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
    b.middle = area > 0 && !still ? { x: mx / area, y: my / area } : { x: 0, y: 0 };
    b.mass = area * b.density;
    b.invMass = still || !b.mass ? 0 : 1 / b.mass;
    const around = (inertia - area * dot(b.middle, b.middle)) * b.density;
    b.invInertia = still || !b.turns || around <= 0 ? 0 : 1 / around;
    place(b);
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

  // ---- where two shapes touch: a normal from a to b, one or two points with the gap between the shapes (negative: inside)
  type Touch = { nx: number; ny: number; points: { x: number; y: number; gap: number; id: number }[] } | null;
  const nearest = (p: Vec, a: Vec, b: Vec) => {
    const e = sub(b, a);
    const l = dot(e, e);
    const t = l > 0 ? Math.max(0, Math.min(1, dot(sub(p, a), e) / l)) : 0;
    return { x: a.x + e.x * t, y: a.y + e.y * t };
  };
  const roundTouch = (p: Vec, q: Vec, ra: number, rb: number, id: number, far: number): Touch => {
    const d = sub(q, p);
    const l = Math.sqrt(dot(d, d));
    if (l - ra - rb > far) return null;
    const n = l > 1e-9 ? { x: d.x / l, y: d.y / l } : { x: 0, y: -1 };
    const gap = l - ra - rb;
    const m = ra + gap / 2;
    return { nx: n.x, ny: n.y, points: [{ x: p.x + n.x * m, y: p.y + n.y * m, gap, id }] };
  };
  /** the side of a that is farthest from b */
  const farthest = (a: Vec[], b: Vec[]) => {
    let best = { gap: -Infinity, side: 0, nx: 0, ny: 0 };
    for (let i = 0; i < a.length; i++) {
      const [p, q] = [a[i], a[(i + 1) % a.length]];
      const e = sub(q, p);
      const l = Math.sqrt(dot(e, e));
      if (l < 1e-9) continue;
      const n = { x: e.y / l, y: -e.x / l };
      let least = Infinity;
      for (const v of b) least = Math.min(least, (v.x - p.x) * n.x + (v.y - p.y) * n.y);
      if (least > best.gap) best = { gap: least, side: i, nx: n.x, ny: n.y };
    }
    return best;
  };
  const touch = (a: Vec[], ra: number, b: Vec[], rb: number, far: number): Touch => {
    if (a.length === 1 && b.length === 1) return roundTouch(a[0], b[0], ra, rb, 0, far);
    if (a.length === 1 || b.length === 1) {
      const flip = a.length === 1;
      const [poly, rp, c, rc] = flip ? [b, rb, a[0], ra] : [a, ra, b[0], rb];
      let t: Touch;
      const best = poly.length > 2 ? farthest(poly, [c]) : null;
      if (best && best.gap <= 0) {
        // the middle of the circle is inside
        const gap = best.gap - rp - rc;
        const m = -best.gap + rp + gap / 2;
        t = { nx: best.nx, ny: best.ny, points: [{ x: c.x + best.nx * m, y: c.y + best.ny * m, gap, id: 0 }] };
      } else {
        let [q, least, id] = [poly[0], Infinity, 0];
        for (let i = 0; i < (poly.length === 2 ? 1 : poly.length); i++) {
          const p = nearest(c, poly[i], poly[(i + 1) % poly.length]);
          const d = dot(sub(c, p), sub(c, p));
          if (d < least) [q, least, id] = [p, d, i];
        }
        t = roundTouch(q, c, rp, rc, id, far);
      }
      return t && flip ? { ...t, nx: -t.nx, ny: -t.ny } : t;
    }
    const [sa, sb] = [farthest(a, b), farthest(b, a)];
    if (sa.gap > ra + rb + far || sb.gap > ra + rb + far) return null;
    // corners that are nearer to each other than to a side
    if ((ra + rb > 0 && Math.max(sa.gap, sb.gap) > 0.1 * slop) || a.length === 2 || b.length === 2) {
      let best: { p: Vec; q: Vec; d: number; corners: boolean } | null = null;
      const look = (v: Vec, list: Vec[], swap: boolean) => {
        for (let i = 0; i < (list.length === 2 ? 1 : list.length); i++) {
          const [s, e] = [list[i], list[(i + 1) % list.length]];
          const p = nearest(v, s, e);
          const d = dot(sub(v, p), sub(v, p));
          if (!best || d < best.d - 1e-9) best = { p: swap ? p : v, q: swap ? v : p, d, corners: (p.x === s.x && p.y === s.y) || (p.x === e.x && p.y === e.y) };
        }
      };
      for (const v of a) look(v, b, false);
      for (const v of b) look(v, a, true);
      const { p, q, d, corners } = best!;
      if (corners && d > 1e-12 && Math.max(sa.gap, sb.gap) > 0) return roundTouch(p, q, ra, rb, 100, far);
    }
    // the sides that face each other, cut to each other
    const flip = sb.gap > sa.gap + 0.1 * slop;
    const [ref, inc, best, rr, ri] = flip ? [b, a, sb, rb, ra] : [a, b, sa, ra, rb];
    const n = { x: best.nx, y: best.ny };
    const [r1, r2] = [ref[best.side], ref[(best.side + 1) % ref.length]];
    let [side, least] = [0, Infinity];
    for (let i = 0; i < inc.length; i++) {
      const e = sub(inc[(i + 1) % inc.length], inc[i]);
      const l = Math.sqrt(dot(e, e)) || 1;
      const d = (e.y * n.x - e.x * n.y) / l;
      if (d < least) [side, least] = [i, d];
    }
    const [i1, i2] = [inc[side], inc[(side + 1) % inc.length]];
    const t = { x: -n.y, y: n.x };
    const [lo, hi] = [dot(r1, t), dot(r2, t)].sort((x, y) => x - y);
    const [d1, d2] = [dot(i1, t), dot(i2, t)];
    const cut = (want: number) => (Math.abs(d2 - d1) < 1e-9 ? 0 : Math.max(0, Math.min(1, (want - d1) / (d2 - d1))));
    const ends = [
      { k: d1 < lo ? cut(lo) : d1 > hi ? cut(hi) : 0, id: 0 },
      { k: d2 < lo ? cut(lo) : d2 > hi ? cut(hi) : 1, id: 1 },
    ];
    const points = [];
    for (const { k, id } of ends) {
      const p = { x: i1.x + (i2.x - i1.x) * k, y: i1.y + (i2.y - i1.y) * k };
      const deep = dot(sub(p, r1), n);
      const gap = deep - rr - ri;
      if (gap > far) continue;
      const m = -deep + rr + gap / 2;
      points.push({ x: p.x + n.x * m, y: p.y + n.y * m, gap, id: (flip ? 200 : 0) + best.side * 8 + side * 2 + id });
    }
    if (!points.length) return null;
    return { nx: flip ? -n.x : n.x, ny: flip ? -n.y : n.y, points };
  };

  const collide = () => {
    const linked = new Set(joints.filter((j) => !j.collide && j.b).map((j) => Math.min(j.a.id, j.b!.id) * 2097152 + Math.max(j.a.id, j.b!.id)));
    // in the world, with a box around each
    interface Part {
      b: Inner;
      s: number;
      points: Vec[];
      r: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }
    const parts: Part[] = [];
    for (const b of bodies)
      b.shapes.forEach((shape, s) => {
        const points = shape.points.map((p) => out(b, p));
        const r = shape.radius;
        // what moves fast is looked for earlier
        const m = 2 * slop + Math.max(Math.abs(b.vx), Math.abs(b.vy)) * dt;
        let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const p of points) {
          x1 = Math.min(x1, p.x);
          y1 = Math.min(y1, p.y);
          x2 = Math.max(x2, p.x);
          y2 = Math.max(y2, p.y);
        }
        parts.push({ b, s, points, r, x1: x1 - r - m, y1: y1 - r - m, x2: x2 + r + m, y2: y2 + r + m });
      });
    parts.sort((p, q) => p.x1 - q.x1 || p.b.id - q.b.id || p.s - q.s);
    const next = new Map<number, Contact>();
    const found: [number, Contact][] = [];
    for (let i = 0; i < parts.length; i++)
      for (let k = i + 1; k < parts.length && parts[k].x1 <= parts[i].x2; k++) {
        let [p, q] = [parts[i], parts[k]];
        if (p.b === q.b || p.y1 > q.y2 || q.y1 > p.y2) continue;
        if (p.b.id > q.b.id) [p, q] = [q, p];
        const [a, b] = [p.b, q.b];
        if ((!a.invMass && !b.invMass && !(a.sensor || b.sensor)) || !(a.touches & b.group) || !(b.touches & a.group)) continue;
        if ((a.asleep || !a.invMass) && (b.asleep || !b.invMass)) {
          const key = (a.id * 32 + p.s) * 2097152 * 32 + b.id * 32 + q.s;
          const old = contacts.get(key);
          if (old) found.push([key, old]);
          continue;
        }
        if (linked.has(a.id * 2097152 + b.id)) continue;
        const far = 4 * slop + (Math.abs(a.vx - b.vx) + Math.abs(a.vy - b.vy)) * dt;
        if (p.points.length === 1 && q.points.length === 1 && (p.points[0].x - q.points[0].x) ** 2 + (p.points[0].y - q.points[0].y) ** 2 > (p.r + q.r + far) ** 2) continue;
        const t = touch(p.points, p.r, q.points, q.r, far);
        if (!t) continue;
        const key = (a.id * 32 + p.s) * 2097152 * 32 + b.id * 32 + q.s;
        const old = contacts.get(key);
        const sensor = a.sensor || b.sensor;
        const contact: Contact = { a, b, nx: t.nx, ny: t.ny, points: [], friction: Math.sqrt(a.friction * b.friction), bounce: Math.max(a.bounce, b.bounce), sensor, struck: old?.struck ?? false };
        for (const { x, y, gap, id } of t.points) {
          if (sensor && gap > 0) continue;
          const [ra, rb] = [{ x: x - a.cx, y: y - a.cy }, { x: x - b.cx, y: y - b.cy }];
          const same = old?.points.find((o) => o.id === id);
          contact.points.push({
            ra, rb, gap, id,
            la: { x: a.turn.x * ra.x + a.turn.y * ra.y, y: -a.turn.y * ra.x + a.turn.x * ra.y },
            lb: { x: b.turn.x * rb.x + b.turn.y * rb.y, y: -b.turn.y * rb.x + b.turn.x * rb.y },
            normal: same?.normal ?? 0, tangent: same?.tangent ?? 0, most: 0, massN: 0, massT: 0, speed: 0,
          });
        }
        if (!contact.points.length) continue;
        if (sensor && !contact.struck) {
          contact.struck = true;
          tell(contact, contact.points[0], 0);
        } else if (!sensor) {
          if (a.asleep) wake(a);
          if (b.asleep) wake(b);
        }
        found.push([key, contact]);
      }
    // always in the same order
    found.sort((x, y) => x[0] - y[0]);
    for (const [key, c] of found) next.set(key, c);
    contacts = next;
  };
  const tell = (c: Contact, p: Point, speed: number) => hits.push({ a: c.a, b: c.b, x: c.a.cx + p.ra.x, y: c.a.cy + p.ra.y, speed, nx: c.nx, ny: c.ny });
  const speedAt = (c: Contact, p: Point): Vec => ({
    x: c.b.vx - c.b.spin * p.rb.y - c.a.vx + c.a.spin * p.ra.y,
    y: c.b.vy + c.b.spin * p.rb.x - c.a.vy - c.a.spin * p.ra.x,
  });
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
    for (const c of list)
      for (const p of c.points) {
        const m = c.a.invMass + c.b.invMass;
        const [an, bn] = [cross(p.ra, { x: c.nx, y: c.ny }), cross(p.rb, { x: c.nx, y: c.ny })];
        const [at, bt] = [cross(p.ra, { x: -c.ny, y: c.nx }), cross(p.rb, { x: -c.ny, y: c.nx })];
        p.massN = 1 / (m + an * an * c.a.invInertia + bn * bn * c.b.invInertia);
        p.massT = 1 / (m + at * at * c.a.invInertia + bt * bt * c.b.invInertia);
        const v = speedAt(c, p);
        p.speed = v.x * c.nx + v.y * c.ny;
        p.most = 0;
      }
  };
  const warm = (list: Contact[]) => {
    for (const c of list) for (const p of c.points) push(c.a, c.b, p.ra, p.rb, c.nx * p.normal - c.ny * p.tangent, c.ny * p.normal + c.nx * p.tangent);
  };
  const solveContacts = (list: Contact[], bias: boolean) => {
    for (const c of list) {
      const s = c.a.invMass && c.b.invMass ? contactSoft : fixedSoft;
      for (const p of c.points) {
        // the gap now, from how the bodies have moved since they were looked at
        const dx = c.b.cx + c.b.turn.x * p.lb.x - c.b.turn.y * p.lb.y - c.a.cx - c.a.turn.x * p.la.x + c.a.turn.y * p.la.y;
        const dy = c.b.cy + c.b.turn.y * p.lb.x + c.b.turn.x * p.lb.y - c.a.cy - c.a.turn.y * p.la.x - c.a.turn.x * p.la.y;
        const gap = p.gap + dx * c.nx + dy * c.ny;
        let [extra, mass, less] = [0, 1, 0];
        if (gap > 0) extra = gap / h;
        else if (bias) [extra, mass, less] = [Math.max(s.rate * Math.min(0, gap + slop), -4 * scale), s.mass, s.impulse];
        const v = speedAt(c, p);
        const vn = v.x * c.nx + v.y * c.ny;
        const want = Math.max(0, p.normal - p.massN * mass * (vn + extra) - less * p.normal);
        const d = want - p.normal;
        p.normal = want;
        p.most = Math.max(p.most, want);
        push(c.a, c.b, p.ra, p.rb, c.nx * d, c.ny * d);
      }
      for (const p of c.points) {
        const v = speedAt(c, p);
        const vt = -v.x * c.ny + v.y * c.nx;
        const most = c.friction * p.normal;
        const want = Math.max(-most, Math.min(most, p.tangent - p.massT * vt));
        const d = want - p.tangent;
        p.tangent = want;
        push(c.a, c.b, p.ra, p.rb, -c.ny * d, c.nx * d);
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

  const rest = () => {
    // what touches or hangs together falls asleep together
    const parent = new Map<Inner, Inner>();
    const root = (b: Inner): Inner => {
      let r = b;
      while (parent.has(r)) r = parent.get(r)!;
      return r;
    };
    const join = (a: Inner, b: Inner | null) => {
      if (!b || !a.invMass || !b.invMass) return;
      const [x, y] = [root(a), root(b)];
      if (x !== y) parent.set(x.id > y.id ? x : y, x.id > y.id ? y : x);
    };
    for (const c of contacts.values()) if (!c.sensor) join(c.a, c.b);
    for (const j of joints) join(j.a as Inner, j.b as Inner | null);
    const least = new Map<Inner, number>();
    for (const b of bodies) {
      if (!b.invMass) continue;
      const slow = b.vx * b.vx + b.vy * b.vy < (0.05 * scale) ** 2 && Math.abs(b.spin) < 0.05;
      b.still = slow ? b.still + dt : 0;
      const r = root(b);
      least.set(r, Math.min(least.get(r) ?? Infinity, b.still));
    }
    for (const b of bodies) {
      if (!b.invMass) continue;
      const sleeps = least.get(root(b))! > 0.5;
      if (sleeps && !b.asleep) [b.vx, b.vy, b.spin] = [0, 0, 0];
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
        ...b, id: ids++, angle, turn: turned(angle), mass: 0, asleep: false, invMass: 0, invInertia: 0, cx: 0, cy: 0, still: 0, middle: { x: 0, y: 0 }, moved: { x: 0, y: 0, angle: 0 },
      } as Inner;
      weigh(body);
      bodies.push(body);
      return body;
    },
    remove: (body: Body) => {
      bodies = bodies.filter((b) => b !== body);
      drop((j) => j.a === body || j.b === body);
      for (const [key, c] of contacts)
        if (c.a === body || c.b === body) {
          wake(c.a);
          wake(c.b);
          contacts.delete(key);
        }
    },
    /** other shapes, for a body that grows or loses a part */
    reshape: (body: Body, shapes: BodyShape[]) => {
      body.shapes = shapes;
      weigh(body as Inner);
      wake(body);
    },
    /** puts a body somewhere at once */
    put: (body: Body, x: number, y: number, angle = body.angle) => {
      Object.assign(body, { x, y, angle, turn: turned(angle) });
      place(body as Inner);
      for (const c of contacts.values()) if (c.a === body || c.b === body) wake(c.a === body ? c.b : c.a);
      wake(body);
    },
    /** a driven body goes there during the next step, and pushes what is in its way */
    move: (body: Body, x: number, y: number, angle = body.angle) => {
      body.vx = (x - body.x) / dt;
      body.vy = (y - body.y) / dt;
      body.spin = (angle - body.angle) / dt;
      (body as Inner).moved = { x, y, angle };
      for (const c of contacts.values()) if (c.a === body || c.b === body) wake(c.a === body ? c.b : c.a);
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
      for (const c of contacts.values()) {
        const other = c.a === a ? c.b : c.b === a ? c.a : null;
        if (other && (!b || other === b) && c.points.some((p) => p.gap < slop)) list.push(other);
      }
      return list;
    },
    /** everything rests */
    quiet: () => bodies.every((b) => !b.invMass || b.asleep),
    step: () => {
      steps++;
      hits = [];
      collide();
      const list = [...contacts.values()].filter((c) => !c.sensor && !((c.a.asleep || !c.a.invMass) && (c.b.asleep || !c.b.invMass)));
      prepare(list);
      const moving = bodies.filter((b) => b.invMass && !b.asleep);
      const driven = bodies.filter((b) => b.driven);
      for (let i = 0; i < substeps; i++) {
        for (const b of moving) {
          b.vx = (b.vx + gravity.x * b.gravity * h) / (1 + b.drag * h);
          b.vy = (b.vy + gravity.y * b.gravity * h) / (1 + b.drag * h);
          b.spin /= 1 + b.spinDrag * h;
        }
        warm(list);
        solveJoints(true, true);
        solveContacts(list, true);
        for (const b of [...moving, ...driven]) {
          b.cx += b.vx * h;
          b.cy += b.vy * h;
          const a = b.spin * h;
          const c = b.turn.x - b.turn.y * a;
          const s = b.turn.y + b.turn.x * a;
          const l = Math.sqrt(c * c + s * s);
          b.turn = { x: c / l, y: s / l };
          b.angle += a;
        }
        solveJoints(false, false);
        solveContacts(list, false);
      }
      for (const c of list) {
        if (!c.struck) {
          const p = c.points.find((p) => p.most > 0);
          if (p) {
            c.struck = true;
            tell(c, p, Math.max(0, -p.speed));
          }
        }
        if (!c.bounce) continue;
        for (const p of c.points) {
          if (p.speed > -1 * scale || !p.most) continue;
          const v = speedAt(c, p);
          const d = Math.max(0, p.normal - p.massN * (v.x * c.nx + v.y * c.ny + c.bounce * p.speed)) - p.normal;
          p.normal += d;
          push(c.a, c.b, p.ra, p.rb, c.nx * d, c.ny * d);
        }
      }
      for (const b of moving) back(b);
      for (const b of driven) {
        if (b.vx || b.vy || b.spin) Object.assign(b, { x: b.moved.x, y: b.moved.y, angle: b.moved.angle, turn: turned(b.moved.angle), vx: 0, vy: 0, spin: 0 });
        place(b);
      }
      const torn = joints.filter((j) => j.strength && Math.sqrt(j.ix * j.ix + j.iy * j.iy) / h > j.strength);
      for (const j of torn) {
        j.broken = true;
        world.cut(j);
      }
      if (canSleep) rest();
    },
    /** all numbers of the bodies, to go on from there later (undo, a saved game): the same bodies and joints must be there */
    save: (): number[] => [steps, ...bodies.flatMap((b) => [b.id, b.x, b.y, b.angle, b.turn.x, b.turn.y, b.vx, b.vy, b.spin, b.asleep ? 1 : 0, b.still])],
    load: (numbers: readonly number[]) => {
      steps = numbers[0];
      for (let i = 1; i + 10 < numbers.length + 1; i += 11) {
        const b = bodies.find((x) => x.id === numbers[i]);
        if (!b) continue;
        [b.x, b.y, b.angle] = [numbers[i + 1], numbers[i + 2], numbers[i + 3]];
        b.turn = { x: numbers[i + 4], y: numbers[i + 5] };
        [b.vx, b.vy, b.spin, b.still] = [numbers[i + 6], numbers[i + 7], numbers[i + 8], numbers[i + 10]];
        b.asleep = numbers[i + 9] === 1;
        place(b);
      }
      contacts.clear();
      for (const j of joints) [j.ix, j.iy] = [0, 0];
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
