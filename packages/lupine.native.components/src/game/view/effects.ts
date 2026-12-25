import type { Context2D } from 'lupine.native.core';
import { ease } from '../logic/easing';

// What a game answers to a touch: sparks, rings, numbers that fly up, a shaking board. All of it is drawn on the canvas of
// the game (in its coordinates), and only while something is there.

export interface Sparks {
  count?: number;
  colors?: readonly string[];
  /** from, to */
  size?: [number, number];
  /** points per second */
  speed?: [number, number];
  /** degrees: -90 is up; spread: to both sides, 180 is all around */
  angle?: number;
  spread?: number;
  gravity?: number;
  /** ms */
  life?: [number, number];
  shape?: 'circle' | 'square' | 'star' | ((ctx: Context2D, size: number) => void);
}
interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  turn: number;
  spin: number;
  size: number;
  color: string;
  age: number;
  life: number;
  gravity: number;
  shape: NonNullable<Sparks['shape']>;
}
interface Label {
  x: number;
  y: number;
  text: string;
  color: string;
  edge: string;
  size: number;
  age: number;
  life: number;
  rise: number;
}
interface Ring {
  x: number;
  y: number;
  from: number;
  to: number;
  color: string;
  width: number;
  age: number;
  life: number;
}

/**
 *   const effects = createEffects({ font: 'Lilita One' });
 *   effects.sparks(x, y, { colors: ['#ffd84d'] }); effects.label(x, y, '+30'); effects.ring(x, y); effects.shake(6);
 *   createLoop({ running: effects.active, frame: (dt) => effects.update(dt) })
 *   draw: ctx.translate(effects.offset().x, effects.offset().y); … the board …; effects.draw(ctx);
 * active is read again when `changed` is called: pass the setter of a signal that your loop looks at. calm: no shaking and
 * few sparks (reduceMotion).
 */
export const createEffects = (o: { font?: string; calm?: () => boolean; changed?: (active: boolean) => void; most?: number } = {}) => {
  let sparks: Spark[] = [];
  let labels: Label[] = [];
  let rings: Ring[] = [];
  let shaking = { force: 0, age: 0, life: 1 };
  let on = false;
  // chance of its own: it must not disturb that of the rules
  const between = ([a, b]: readonly [number, number]) => a + Math.random() * (b - a);
  const check = () => {
    const now = sparks.length + labels.length + rings.length > 0 || shaking.age < shaking.life * (shaking.force ? 1 : 0);
    if (now === on) return;
    on = now;
    o.changed?.(now);
  };
  return {
    active: () => on,
    sparks: (x: number, y: number, p: Sparks = {}) => {
      const count = Math.min((p.count ?? 14) * (o.calm?.() ? 0.3 : 1), (o.most ?? 400) - sparks.length);
      for (let i = 0; i < count; i++) {
        const a = (((p.angle ?? -90) + (Math.random() * 2 - 1) * (p.spread ?? 180)) * Math.PI) / 180;
        const v = between(p.speed ?? [60, 260]);
        const colors = p.colors ?? ['#ffffff'];
        sparks.push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, turn: Math.random() * 6, spin: (Math.random() - 0.5) * 14, size: between(p.size ?? [4, 9]), color: colors[Math.floor(Math.random() * colors.length)],
          age: 0, life: between(p.life ?? [350, 700]), gravity: p.gravity ?? 500, shape: p.shape ?? 'circle',
        });
      }
      check();
    },
    /** a text that flies up */
    label: (x: number, y: number, text: string, p: { color?: string; edge?: string; size?: number; life?: number; rise?: number } = {}) => {
      labels.push({ x, y, text, color: p.color ?? '#ffffff', edge: p.edge ?? 'rgba(20,16,50,0.75)', size: p.size ?? 26, age: 0, life: p.life ?? 900, rise: p.rise ?? 46 });
      check();
    },
    ring: (x: number, y: number, p: { from?: number; to?: number; color?: string; width?: number; life?: number } = {}) => {
      rings.push({ x, y, from: p.from ?? 8, to: p.to ?? 60, color: p.color ?? '#ffffff', width: p.width ?? 6, age: 0, life: p.life ?? 380 });
      check();
    },
    /** force: points at the start */
    shake: (force = 6, life = 320) => {
      if (o.calm?.()) return;
      shaking = { force, age: 0, life };
      check();
    },
    offset: () => {
      const t = shaking.age / shaking.life;
      if (t >= 1 || !shaking.force) return { x: 0, y: 0 };
      const f = shaking.force * (1 - t) ** 2;
      return { x: Math.sin(shaking.age * 0.09) * f, y: Math.cos(shaking.age * 0.113) * f };
    },
    update: (dt: number) => {
      const s = dt / 1000;
      const slow = Math.exp(-2.2 * s);
      for (const p of sparks) {
        p.age += dt;
        p.vx *= slow;
        p.vy = p.vy * slow + p.gravity * s;
        p.x += p.vx * s;
        p.y += p.vy * s;
        p.turn += p.spin * s;
      }
      for (const l of labels) l.age += dt;
      for (const r of rings) r.age += dt;
      shaking.age += dt;
      sparks = sparks.filter((p) => p.age < p.life);
      labels = labels.filter((l) => l.age < l.life);
      rings = rings.filter((r) => r.age < r.life);
      check();
    },
    draw: (ctx: Context2D) => {
      for (const r of rings) {
        const t = r.age / r.life;
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = Math.max(0.5, r.width * (1 - t));
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.from + (r.to - r.from) * ease.out(t), 0, Math.PI * 2);
        ctx.stroke();
      }
      for (const p of sparks) {
        const t = p.age / p.life;
        const size = p.size * (1 - t * t);
        ctx.globalAlpha = Math.min(1, (1 - t) * 3);
        ctx.fillStyle = p.color;
        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(p.x, p.y, size / 2, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.turn);
        if (typeof p.shape === 'function') p.shape(ctx, size);
        else if (p.shape === 'square') ctx.fillRect(-size / 2, -size / 2, size, size);
        else {
          ctx.beginPath();
          for (let i = 0; i < 10; i++) {
            const [a, d] = [-Math.PI / 2 + (i * Math.PI) / 5, i % 2 ? size * 0.3 : size * 0.68];
            if (i) ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
            else ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
          }
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      for (const l of labels) {
        const t = l.age / l.life;
        const grow = t < 0.25 ? ease.outBack(t / 0.25) : 1;
        ctx.globalAlpha = Math.min(1, (1 - t) * 3);
        ctx.font = `700 ${Math.max(1, l.size * grow)}px ${o.font ? `'${o.font}', ` : ''}sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = l.size * 0.2;
        ctx.strokeStyle = l.edge;
        const y = l.y - l.rise * ease.out(t);
        ctx.strokeText(l.text, l.x, y);
        ctx.fillStyle = l.color;
        ctx.fillText(l.text, l.x, y);
      }
      ctx.globalAlpha = 1;
    },
    clear: () => {
      [sparks, labels, rings, shaking.force] = [[], [], [], 0];
      check();
    },
  };
};
export type Effects = ReturnType<typeof createEffects>;
