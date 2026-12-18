// The icons (24 x 24, strokes). Those of lupine are in lupine.core/icons (the same on a site of lupine.web), one
// export each, so a page has only those that it uses:
//   import * as icons from 'lupine.core/icons';
//   <Icon name={icons.home} />          the app's own: const mine = { mine: 'M4 4L20 20' };  <Icon name={mine} />
// addIcons({ check: 'M…' }) puts another icon in place of one of that name, also in the controls. A name alone
// (<Icon name='home' />) is one that addIcons has.
//
// How an icon looks (the same props as the Icon of lupine.web): a size (xs … xl or a number), the line (thin, bold),
// filled, two tones, a gradient, turned or mirrored, a glow or a shadow, in a circle or a square, with a badge; and
// moving: spin, pulse, beat, beatFade, fade, bounce, shake, wiggle, ring, flip, rays. IconStack lays icons over each
// other. Nothing moves when the system asks for less motion.

import { animate, Canvas, Child, createPath, deviceInfo, Easing, Icon as PathIcon, keyframes, MaybeSignal, Repeat, Style, Text, View, ViewStyle } from 'lupine.native.core';
import { createEffect, createMemo, createSignal, iconNegative, onCleanup, untrack } from 'lupine.core';
import type { IconDef } from 'lupine.core';
import { col } from './theme';

export type { IconDef };
/** a name of addIcons, or an icon */
export type IconName = string | IconDef;

const paths: { [name: string]: string } = {};
const warned = new Set<string>();

/** Icons by name, over those of the same name. */
export const addIcons = (...lists: IconDef[]) => {
  for (const list of lists)
    for (const name in list) {
      if (list[name].startsWith('<')) console.warn(`addIcons: "${name}" is svg; svgToPath of lupine.native.core makes its path data`);
      paths[name] = list[name];
    }
};

/** The path data of an icon: one that addIcons has, or the icon itself. */
export const iconPath = (icon: IconName | null | undefined): string => {
  if (!icon) return '';
  if (typeof icon === 'object') {
    for (const name in icon) return paths[name] ?? icon[name];
    return '';
  }
  const path = paths[icon];
  if (path === undefined && !warned.has(icon)) {
    warned.add(icon);
    console.warn(`Icon "${icon}" is not there: addIcons(icons.${icon.replace(/-(\w)/g, (_, c) => c.toUpperCase())}) (import * as icons from 'lupine.core/icons'), or an icon of the app`);
  }
  return path ?? '';
};

// ---- how it looks

type Box = Style<ViewStyle>;
type Color = MaybeSignal<string>;
const val = <T,>(v: MaybeSignal<T>): T => (typeof v === 'function' ? (v as () => T)() : v);

/** the sizes by name: xs 14, sm 18, md 22 (the default), lg 28, xl 36 */
export const iconSizes = { xs: 14, sm: 18, md: 22, lg: 28, xl: 36 } as const;
export type IconSize = number | keyof typeof iconSizes;
export const iconSize = (size: IconSize | undefined) => (typeof size === 'number' ? size : iconSizes[size ?? 'md']);
/** the line by name: thin 1.5, regular 2 (the default), bold 2.5 (in the 24 × 24 of the icon) */
export const iconStrokes = { thin: 1.5, regular: 2, bold: 2.5 } as const;
export type IconStroke = number | keyof typeof iconStrokes;

export type IconAnimation = 'spin' | 'pulse' | 'beat' | 'beatFade' | 'fade' | 'bounce' | 'shake' | 'wiggle' | 'ring' | 'flip' | 'rays';

export interface IconProps {
  name: MaybeSignal<IconName>;
  size?: IconSize;
  /** of the text by default; of the primary color in a frame */
  color?: Color;
  /** filled with its color as a negative: what is inside its outline (a cross, dots, an arrow) shows what is under it;
   * an icon with no outline (arrows) in a circle */
  fill?: MaybeSignal<boolean>;
  strokeWidth?: IconStroke;
  /** a second, light tone of the same color (or of this one) inside */
  duotone?: boolean | string;
  /** the line in these colors, from one side to the other (gradientAngle: degrees, 0 left to right, default 135) */
  gradient?: string[];
  gradientAngle?: number;
  /** degrees */
  rotate?: MaybeSignal<number>;
  /** mirrored: left and right, top and bottom */
  flipH?: boolean;
  flipV?: boolean;
  /** a glow of this color (true: of its own) around the line */
  glow?: boolean | string;
  /** a soft shadow under it */
  shadow?: boolean | string;
  /** a circle, a square or a square with round corners behind it (frameColor, frameBorder, framePadding) */
  frame?: 'circle' | 'square' | 'rounded';
  frameColor?: Color;
  frameBorder?: Color;
  framePadding?: number;
  /** a red dot (true), or a number (more than 99: 99+) or a short text at the top right; 0, false, null: none */
  badge?: MaybeSignal<number | string | boolean | null | undefined>;
  badgeColor?: Color;
  /** moving: see IconAnimation. duration of one round, ms; iterations: how many rounds (default for ever) */
  animation?: MaybeSignal<IconAnimation | null | undefined>;
  duration?: number;
  delay?: number;
  iterations?: number;
  /** spin the other way */
  reverse?: boolean;
  paused?: MaybeSignal<boolean>;
  style?: Box;
  testID?: string;
}

/** x and y of path data (M L C Z, absolute: what svgToPath makes) through fx and fy */
export const transformPath = (d: string, fx: (x: number) => number, fy: (y: number) => number) => {
  let i = 0;
  return d.replace(/-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g, (n) => {
    const v = (i++ % 2 ? fy : fx)(parseFloat(n));
    return String(Math.round(v * 1000) / 1000);
  });
};

/** the user asks for less motion (read once) */
let still: boolean | undefined;
const lessMotion = () => (still ??= (() => {
  try {
    return deviceInfo().reduceMotion;
  } catch {
    return false;
  }
})());

const durations: { [a in IconAnimation]: number } = { spin: 1200, pulse: 1000, beat: 1200, beatFade: 1000, fade: 1200, bounce: 1000, shake: 1000, wiggle: 1200, ring: 1400, flip: 1600, rays: 1800 };

/**
 * An icon of lupine.core/icons, or the app's own ({ name: path data }), or a name of addIcons. 22 and the color of the
 * text by default.
 */
export const Icon = (p: IconProps) => {
  const s = iconSize(p.size);
  // filled: drawn on a canvas, the lines inside its outline taken away
  const filled = p.fill !== undefined && p.fill !== false;
  const simple =
    !filled && p.animation === undefined && !p.frame && p.badge === undefined && !p.gradient && !p.glow && !p.shadow && !p.duotone && !p.flipH && !p.flipV && p.strokeWidth === undefined && p.rotate === undefined;
  if (simple)
    return (
      <PathIcon
        testID={p.testID} path={() => iconPath(val(p.name))}
        style={{ width: s, height: s, color: p.color ?? col('text'), ...p.style }}
      />
    );

  const color = p.color ?? (p.frame ? col('primary') : col('text'));
  const stroke = p.strokeWidth === undefined ? undefined : typeof p.strokeWidth === 'number' ? p.strokeWidth : iconStrokes[p.strokeWidth];
  const mirrored = (d: string) => (p.flipH || p.flipV ? transformPath(d, (x) => (p.flipH ? 24 - x : x), (y) => (p.flipV ? 24 - y : y)) : d);

  // the motion: these change while it moves
  const [turn, setTurn] = createSignal(0);
  const [grow, setGrow] = createSignal(1);
  const [alpha, setAlpha] = createSignal(1);
  const [dx, setDx] = createSignal(0);
  const [dy, setDy] = createSignal(0);
  /** flip: the width of the icon, -1 to 1 */
  const [squash, setSquash] = createSignal(1);
  /** rays: 0 to 1 */
  const [ray, setRay] = createSignal(-1);
  const reset = () => {
    setTurn(0);
    setGrow(1);
    setAlpha(1);
    setDx(0);
    setDy(0);
    setSquash(1);
    setRay(-1);
  };
  const path = createMemo(() => {
    const d = mirrored(iconPath(val(p.name)));
    const k = squash();
    return k === 1 ? d : transformPath(d, (x) => 12 + (x - 12) * k, (y) => y);
  });
  /** an endless spin, pulse or fade: the platform moves it, with no JavaScript in its frames (the others are keyframes) */
  const repeat = createMemo((): Repeat | null => {
    const a = val(p.animation);
    if (!a || (p.paused !== undefined && val(p.paused)) || lessMotion() || p.iterations !== undefined || p.delay) return null;
    const duration = p.duration ?? durations[a];
    if (a === 'spin') return { prop: 'rotate', from: 0, to: p.reverse ? -360 : 360, duration };
    if (a === 'pulse') return { prop: 'scale', from: 1, to: 1.15, duration: duration / 2, alternate: true, easing: 'easeInOut' };
    if (a === 'fade') return { prop: 'opacity', from: 1, to: 0.3, duration: duration / 2, alternate: true, easing: 'easeInOut' };
    return null;
  });
  createEffect(() => {
    const a = val(p.animation);
    if (!a || (p.paused !== undefined && val(p.paused)) || lessMotion() || repeat()) return untrack(reset);
    const duration = p.duration ?? durations[a];
    const o = { duration, delay: p.delay, loop: p.iterations === undefined ? true : p.iterations, easing: Easing.easeInOut };
    const run = untrack(() => {
      const r = s / 2;
      switch (a) {
        case 'spin':
          return animate({ from: 0, to: p.reverse ? -360 : 360, ...o, easing: Easing.linear, onUpdate: setTurn });
        case 'pulse':
          return keyframes([1, 1.15, 1], { ...o, onUpdate: setGrow });
        case 'beat':
          return keyframes([1, 1.25, 1, 1.18, 1, 1], { ...o, times: [0, 0.14, 0.28, 0.42, 0.7, 1], onUpdate: setGrow });
        case 'beatFade':
          return keyframes([[1, 0.45], [1.125, 1], [1, 0.45]], { ...o, onUpdate: ([g, f]: number[]) => (setGrow(g), setAlpha(f)) });
        case 'fade':
          return keyframes([1, 0.3, 1], { ...o, onUpdate: setAlpha });
        case 'bounce':
          return keyframes([[0, 1], [0, 1], [-s * 0.45, 1.05], [0, 0.95], [-s * 0.12, 1], [0, 1], [0, 1]], {
            ...o, times: [0, 0.1, 0.3, 0.5, 0.57, 0.64, 1], onUpdate: ([y, g]: number[]) => (setDy(y), setGrow(g)),
          });
        case 'shake': {
          const d = s * 0.14;
          return keyframes([0, -d, d, -d, d, -d * 0.6, d * 0.6, 0, 0], { ...o, times: [0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.48, 0.56, 1], onUpdate: setDx });
        }
        case 'wiggle':
          return keyframes([0, 15, -13, 10, -8, 5, -3, 0, 0], { ...o, times: [0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.48, 0.56, 1], onUpdate: setTurn });
        case 'ring':
          // swings from its top, as a bell
          return keyframes([0, 22, -20, 16, -12, 8, -4, 0, 0], {
            ...o, times: [0, 0.07, 0.14, 0.21, 0.28, 0.35, 0.42, 0.5, 1],
            onUpdate: (deg: number) => {
              const t = (deg * Math.PI) / 180;
              // turning about its top: its middle moves so
              setTurn(deg);
              setDx(-r * Math.sin(t));
              setDy(r * (Math.cos(t) - 1));
            },
          });
        case 'flip':
          return animate({ from: 0, to: Math.PI * 2, ...o, easing: Easing.easeInOut, onUpdate: (t: number) => setSquash(Math.round(Math.cos(t) * 50) / 50) });
        case 'rays':
          return animate({ from: 0, to: 1, ...o, easing: Easing.linear, onUpdate: setRay });
      }
    });
    onCleanup(() => {
      run.stop();
      untrack(reset);
    });
  });

  const rotate = () => (p.rotate === undefined ? 0 : val(p.rotate)) + turn();
  const painted = !!(p.gradient || p.glow || p.shadow || filled);
  const negative = createMemo(() => (filled ? iconNegative(path()) : null));
  // a glow or a shadow goes beyond the icon
  const bleed = p.glow || p.shadow ? Math.ceil(s * 0.5) : 0;
  const glyph = (
    <View repeat={repeat} style={{ width: s, height: s, rotate, scale: grow, opacity: alpha, translateX: dx, translateY: dy }}>
      {p.duotone ? (
        <PathIcon path={path} fill style={{ position: 'absolute', left: 0, top: 0, width: s, height: s, opacity: 0.25, color: typeof p.duotone === 'string' ? p.duotone : color }} />
      ) : null}
      {painted ? (
        <Canvas
          style={{ position: 'absolute', left: -bleed, top: -bleed, width: s + bleed * 2, height: s + bleed * 2 }}
          draw={(ctx) => {
            const d = path();
            if (!d) return;
            const now = val(color);
            const k = s / 24;
            ctx.translate(bleed, bleed);
            ctx.scale(k, k);
            let paint: any = now;
            if (p.gradient?.length) {
              const a = ((p.gradientAngle ?? 135) * Math.PI) / 180;
              const half = 12 * (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a)));
              const [cx, cy] = [Math.cos(a) * half, Math.sin(a) * half];
              paint = ctx.createLinearGradient(12 - cx, 12 - cy, 12 + cx, 12 + cy);
              const list = p.gradient.length === 1 ? [p.gradient[0], p.gradient[0]] : p.gradient;
              list.forEach((c, i) => paint.addColorStop(i / (list.length - 1), c));
            }
            if (p.glow) {
              ctx.shadowColor = typeof p.glow === 'string' ? p.glow : p.gradient?.[0] ?? now;
              ctx.shadowBlur = s * 0.35;
            } else if (p.shadow) {
              ctx.shadowColor = typeof p.shadow === 'string' ? p.shadow : 'rgba(0,0,0,0.35)';
              ctx.shadowBlur = s * 0.18;
              ctx.shadowOffsetY = s * 0.08;
            }
            ctx.strokeStyle = paint;
            ctx.lineWidth = stroke ?? 2;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            const n = negative();
            if (!n || !val(p.fill)) return ctx.stroke(createPath(d));
            ctx.fillStyle = paint;
            ctx.fill(createPath(n.body));
            if (n.edge) ctx.stroke(createPath(n.edge));
            if (!n.cut) return;
            // the lines inside: taken away, without a shadow
            ctx.shadowColor = 'rgba(0,0,0,0)';
            ctx.shadowBlur = 0;
            ctx.globalCompositeOperation = 'destination-out';
            ctx.stroke(createPath(n.cut));
            ctx.globalCompositeOperation = 'source-over';
          }}
        />
      ) : (
        <PathIcon path={path} strokeWidth={stroke} style={{ position: 'absolute', left: 0, top: 0, width: s, height: s, color }} />
      )}
    </View>
  );

  const pad = p.frame ? p.framePadding ?? Math.round(s * 0.4) : 0;
  const box = s + pad * 2;
  const radius = p.frame === 'circle' ? box / 2 : p.frame === 'rounded' ? Math.round(box * 0.28) : 0;
  const badge = () => {
    const b = p.badge === undefined ? null : val(p.badge);
    return b === null || b === undefined || b === false || b === 0 || b === '' ? null : b;
  };
  const dot = () => badge() === true;
  const badgeText = () => {
    const b = badge();
    return b === null || b === true ? '' : typeof b === 'number' && b > 99 ? '99+' : String(b);
  };
  const raysOn = () => ray() >= 0;
  const reach = Math.round(box * 0.5);
  return (
    <View
      testID={p.testID}
      style={{
        width: box, height: box, alignItems: 'center', justifyContent: 'center', borderRadius: radius,
        ...(p.frame ? { backgroundColor: p.frameColor ?? col('primaryBg'), ...(p.frameBorder ? { borderWidth: 1, borderColor: p.frameBorder } : null) } : null),
        ...p.style,
      }}
    >
      {p.animation !== undefined ? (
        <Canvas
          style={{ position: 'absolute', left: -reach, top: -reach, width: box + reach * 2, height: box + reach * 2, opacity: () => (raysOn() ? 1 : 0) }}
          draw={(ctx, size) => {
            const t = ray();
            if (t < 0) return;
            // rays that go out from the icon and fade, turning slowly
            const [cx, cy] = [size.width / 2, size.height / 2];
            const n = 8;
            const from = box * 0.62 + t * box * 0.28;
            const length = box * 0.22 * (1 - t * 0.6);
            ctx.strokeStyle = val(color);
            ctx.lineCap = 'round';
            ctx.lineWidth = Math.max(1.5, s / 12);
            ctx.globalAlpha = Math.max(0, 1 - t);
            for (let i = 0; i < n; i++) {
              const a = (i / n) * Math.PI * 2 + t * 0.6;
              const [c, sn] = [Math.cos(a), Math.sin(a)];
              ctx.beginPath();
              ctx.moveTo(cx + c * from, cy + sn * from);
              ctx.lineTo(cx + c * (from + length), cy + sn * (from + length));
              ctx.stroke();
            }
          }}
        />
      ) : null}
      {glyph}
      {p.badge !== undefined ? (
        <View
          style={{
            position: 'absolute', top: () => (dot() ? Math.round(box * 0.04) : -Math.round(box * 0.18)), right: () => (dot() ? Math.round(box * 0.04) : -Math.round(box * 0.28)),
            // as wide as its text (an absolute view would be squeezed)
            width: () => (dot() ? Math.max(6, Math.round(s * 0.36)) : Math.max(16, badgeText().length * 6.5 + 8)), height: () => (dot() ? Math.max(6, Math.round(s * 0.36)) : 16), borderRadius: 8,
            alignItems: 'center', justifyContent: 'center', backgroundColor: p.badgeColor ?? col('error'), borderWidth: 1.5, borderColor: col('bg'),
            opacity: () => (badge() === null ? 0 : 1),
          }}
        >
          <Text testID={p.testID && `${p.testID}-badge`} numberOfLines={1} style={{ color: '#ffffff', fontSize: 10, fontWeight: '700' }}>{badgeText}</Text>
        </View>
      ) : null}
    </View>
  );
};

/** where a layer of IconStack sits */
export type IconPlace = 'center' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type IconLayer = IconProps & { place?: IconPlace; offset?: [number, number] };

/**
 * Icons over each other, the first at the bottom: a circle with a check in it, a camera with a line across, a file
 * with a small mark at a corner. Each layer is an Icon (size: of the stack by default) with a place and an offset.
 */
export const IconStack = (p: { size?: IconSize; layers: IconLayer[]; style?: Box; testID?: string; children?: Child }) => {
  const s = iconSize(p.size);
  const align = (place: IconPlace | undefined): Box => {
    const [v, h] = (place ?? 'center').split('-');
    const side = (x: string | undefined) => (x === 'top' || x === 'left' ? 'flex-start' : x === 'bottom' || x === 'right' ? 'flex-end' : 'center');
    return place === 'center' || !place ? { alignItems: 'center', justifyContent: 'center' } : { justifyContent: side(v), alignItems: side(h) };
  };
  return (
    <View testID={p.testID} style={{ width: s, height: s, ...p.style }}>
      {p.layers.map((l) => {
        const { place, offset, ...icon } = l;
        return (
          <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, ...align(place), translateX: offset?.[0] ?? 0, translateY: offset?.[1] ?? 0 }}>
            <Icon {...icon} size={icon.size ?? s} />
          </View>
        );
      })}
      {p.children}
    </View>
  );
};
