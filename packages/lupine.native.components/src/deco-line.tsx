// DecoLine: a decorative line that moves (under a title, between sections): neon, a laser, a heart monitor, notes,
// lights, stripes, a twisted ribbon or rope, dotted lines. Any colours, any height.
import { appState, MaybeSignal, Style, Text, View, ViewStyle, windowInfo } from 'lupine.native.core';
import { Accessor, createEffect, createSignal, onCleanup, untrack } from 'lupine.core';
import { reduceMotion } from './motion';
import { val } from './ui';

/*
 * The lines step instead of moving: one clock takes every line one step on in its loop every STEP ms, all at once and
 * without transitions. On Android anything that moves redraws the whole window about 30 times a second; stepping
 * redraws it 3 times. So the looks are made for steps: soft patterns that move by a small part of themselves, lights
 * that go on and off where they are, no hard bar that jumps. And each step changes as few things as it can: a row that
 * moves as one, a few groups of dots, never a property of each piece.
 */
const STEP = 333;

const [steps, setSteps] = createSignal(0);
let users = 0;
let timer: ReturnType<typeof setInterval> | undefined;
/** the step of a line's loop (0, 1, 2 …): it goes on while `active`, else it stays where it is. One timer for all the lines */
const useStep = (active: Accessor<boolean>): Accessor<number> => {
  createEffect(() => {
    if (!active()) return;
    if (!users++) timer = setInterval(() => setSteps((n) => n + 1), STEP);
    onCleanup(() => {
      if (--users) return;
      clearInterval(timer);
      timer = undefined;
    });
  });
  let last = untrack(steps);
  return () => (active() ? (last = steps()) : last);
};

/* ------------------------------------------------------------------ colours */
type RGB = [number, number, number];
const rgbOf = (color: string): RGB | null => {
  const hex = color.match(/^#([0-9a-f]{3}|[0-9a-f]{6})(?![0-9a-f])/i);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((x) => x + x).join('') : hex[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
  }
  const fn = color.match(/^rgba?\(([^)]*)\)/i);
  if (fn) {
    const [r, g, b] = fn[1].split(/[\s,/]+/).map(parseFloat);
    if ([r, g, b].every((x) => !Number.isNaN(x))) return [r, g, b];
  }
  return null;
};
const css = ([r, g, b]: RGB, a = 1) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;
/** the colour with an alpha (a colour it can't read stays as it is) */
const alpha = (color: string, a: number) => {
  const rgb = rgbOf(color);
  return rgb ? css(rgb, a) : color;
};
/** the colour mixed with `to` by t (0–1) */
const mix = (color: string, to: RGB, t: number) => {
  const rgb = rgbOf(color);
  return rgb ? css(rgb.map((v, k) => v + (to[k] - v) * t) as RGB) : color;
};
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];
/** the colour at t (0–1) along the colours */
const along = (cols: string[], t: number) => {
  if (cols.length < 2) return cols[0];
  const rgbs = cols.map((x) => rgbOf(x) || ([128, 128, 128] as RGB));
  const at = Math.min(0.9999, Math.max(0, t)) * (rgbs.length - 1);
  const i = Math.floor(at);
  const f = at - i;
  return css(rgbs[i].map((v, k) => v + (rgbs[i + 1][k] - v) * f) as RGB);
};

/** the colours of the neon kinds when none are given (neon, neon-dash, neon-dash-short, dots-glow, dots-symbol), and two more sets of them */
export const neonColors = {
  spectrum: ['#ff2e63', '#ff8a00', '#ffe600', '#39ff14', '#00f0ff', '#2979ff', '#b14cff', '#ff3df2'],
  cool: ['#00f0ff', '#00b3ff', '#2979ff', '#6a5cff', '#b14cff', '#7c4dff', '#2979ff', '#00e5c0'],
  warm: ['#ff2e63', '#ff5a1f', '#ff9a00', '#ffd000', '#ff9a00', '#ff3df2', '#ff2e9a', '#ff5a1f'],
};
/** the colours of the other kinds when none are given */
const DEFAULT_COLORS = ['#ff5f8f', '#ffb03a', '#3fa9ff'];

const fill = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } as const;
/** `cols`: the colours (1–8), each look goes round them; `width`: of the line */
type LineProps = { cols: string[]; height: number; width: number; active: Accessor<boolean>; symbol?: string };

const mod = (x: number, p: number) => ((x % p) + p) % p;
/** the colours and the first again, evenly from 0 to 100 % */
const roundStops = (cols: string[]) => [...cols, cols[0]].map((c, i): [string, number] => [c, (i * 100) / cols.length]);

/** the pale line of the colours under the lights of laser, heartbeat and notes */
const Track = ({ cols, height }: { cols: string[]; height: number }) => (
  <View style={{ ...fill, borderRadius: height / 2, backgroundImage: `linear-gradient(90deg, ${(cols.length > 1 ? cols : [cols[0], cols[0]]).map((x) => alpha(x, 0.28)).join(', ')})` }} />
);

/** how many tiles cover the line and one `period` more (what it steps along before it looks as it started) */
const tilesFor = (width: number, tile: number, period: number) => Math.ceil(width / tile) + Math.ceil(period / tile) + 1;

/** a row of the same tile that steps along by `shift(step)` px; `period` (a multiple of the tile) brings it back where it started */
const Scroll = (p: { width: number; tile: number; period: number; shift: (n: number) => number; height: number; step: Accessor<number>; children: (i: number) => any }) => {
  const count = tilesFor(p.width, p.tile, p.period);
  return (
    <View style={{ ...fill, borderRadius: p.height / 2, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', position: 'absolute', top: 0, bottom: 0, left: 0, width: count * p.tile, translateX: () => -mod(p.shift(p.step()), p.period) }}>
        {Array.from({ length: count }, (_, i) => p.children(i))}
      </View>
    </View>
  );
};

/** a pattern of colours across `tile` px (stops in %), repeated along the line in ONE view with one gradient, stepping
 *  along like Scroll */
const Band = (p: { width: number; tile: number; period: number; shift: (n: number) => number; height: number; step: Accessor<number>; stops: [string, number][] }) => {
  const reps = tilesFor(p.width, p.tile, p.period);
  const all = Array.from({ length: reps }, (_, r) => p.stops.map(([c, at]) => `${c} ${(((r + at / 100) / reps) * 100).toFixed(3)}%`)).flat();
  return (
    <View style={{ height: p.height, borderRadius: p.height / 2, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: reps * p.tile, backgroundImage: `linear-gradient(90deg, ${all.join(', ')})`, translateX: () => -mod(p.shift(p.step()), p.period) }} />
    </View>
  );
};

/** as high as `tall` (things above and below the line, which take room as any line does), the line in its middle */
const Tall = ({ tall, height, children }: { tall: number; height: number; children: any }) => (
  <View style={{ height: tall, justifyContent: 'center', overflow: 'hidden' }}>
    <View style={{ height }}>{children}</View>
  </View>
);

/* ------------------------------------------------------------------ the looks */

/** neon: a spectrum of the colours flows along (a third of a colour a step), a white core, a glow of the colour in the
 *  middle (few colours get the colours between them, so that it stays soft); `dash`: lit dashes so long (px), 10 px
 *  apart, each with its glow */
const neon = (dash?: number) => ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const colors = cols.length < 6 ? cols.flatMap((c, i) => [c, mix(c, rgbOf(cols[(i + 1) % cols.length]) || WHITE, 0.5)]) : cols;
  const band = dash ? dash + 10 : 45;
  const period = band * colors.length;
  const core = (inset: number) => (
    <View style={{ position: 'absolute', left: inset, right: inset, top: height / 2 - Math.max(0.5, height / 6), height: Math.max(1, height / 3), borderRadius: height, backgroundColor: 'rgba(255,255,255,0.55)' }} />
  );
  if (dash) {
    return (
      <View style={{ height }}>
        <Scroll width={width} tile={band} period={period} shift={(n) => n * (band / 3)} height={height} step={step}>
          {(i) => (
            <View style={{ width: dash, height, marginHorizontal: (band - dash) / 2, borderRadius: height / 2, backgroundColor: colors[i % colors.length], boxShadow: `0 0 6px ${colors[i % colors.length]}` }}>{core(Math.min(2, dash / 4))}</View>
          )}
        </Scroll>
      </View>
    );
  }
  const glow = () => colors[Math.floor(step() / 3 + colors.length / 2) % colors.length];
  return (
    <View style={{ height, borderRadius: height / 2, boxShadow: () => `0 0 7px ${glow()}` }}>
      <Band width={width} tile={period} period={period} shift={(n) => n * (band / 3)} height={height} step={step} stops={roundStops(colors)} />
      {core(2)}
    </View>
  );
};

/** laser: a pale line of the colours; a beam of them with a white head crosses it (5 % of the line a step), then a pause */
const Laser = ({ cols, height, active }: LineProps) => {
  const step = useStep(active);
  const [a, ...rest] = cols;
  const head = rest.length ? rest : [a];
  // the first colour fades in, the others up to the white head
  const beam = `linear-gradient(90deg, ${alpha(a, 0)} 0%, ${alpha(a, 0.55)} 35%, ${head.map((c, j) => `${c} ${head.length > 1 ? 72 + (18 * j) / (head.length - 1) : 90}%`).join(', ')}, #ffffff 100%)`;
  // its own width is half the line: -100 % … 200 % of it in steps of 10 %, then 6 steps out of sight
  const at = () => {
    const n = step() % 36;
    return n < 30 ? -100 + n * 10 : -100;
  };
  return (
    <View style={{ height, borderRadius: height / 2, overflow: 'hidden' }}>
      <Track cols={cols} height={height} />
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '50%', borderRadius: height / 2, backgroundImage: beam, translateX: () => `${at()}%` }} />
    </View>
  );
};

/** heartbeat: a pale line of the colours with the beats of a heart monitor on it (a small and a tall blip, a colour a
 *  beat), moving left by a quarter of a beat a step */
const Heartbeat = ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const tile = 64;
  const tall = Math.max(5, height * 3);
  const n = cols.length;
  const count = tilesFor(width, tile, tile * n);
  // a blip `dy` up (−) or down (+) from the middle of the line
  const blip = (h: number, w: number, color: string, left: number, dy = 0) => (
    <View style={{ position: 'absolute', left, top: (height - h) / 2 + dy, width: w, height: h, borderRadius: w, backgroundColor: color, boxShadow: `0 0 4px ${color}` }} />
  );
  return (
    <Tall tall={tall} height={height}>
      <Track cols={cols} height={height} />
      {/* a colour a beat: n beats on (4n steps) it looks as it started */}
      <View style={{ position: 'absolute', top: 0, left: 0, width: count * tile, height, translateX: () => -mod(step(), 4 * n) * (tile / 4) }}>
        {Array.from({ length: count }, (_, i) => {
          const c = cols[i % n];
          const x = i * tile;
          // a beat of a heart monitor: a small rise, the tall spike, a dip below, a low wave after it
          return [blip(height * 1.6, 2, c, x + 20, -height * 0.4), blip(tall, 3, c, x + 27), blip(height * 1.8, 2, c, x + 33, height * 0.55), blip(height * 1.2, 4, c, x + 42, -height * 0.25)];
        })}
      </View>
    </Tall>
  );
};

/** notes: a pale line of the colours with coloured notes on it, up and down as in a tune; they bob a little (every
 *  other note up, the others down) and move left by half a note a step */
const NOTES = ['♪', '♫', '♬', '♩'];
const MELODY = [-3, 1, -1, 3, -2, 0, 2, -1];
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const Notes = ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const tall = 8 + height * 2;
  const size = Math.round(tall * 0.8);
  const tile = 22;
  const n = cols.length;
  // the colours, the notes (4) and the tune (8) come round together after `notes` notes (2 steps each)
  const notes = (8 * n) / gcd(8, n);
  const count = tilesFor(width, tile, tile * notes);
  const row = (odd: number) => (
    <View style={{ ...fill, translateY: () => (step() % 2 === odd ? 1 : -1) }}>
      {Array.from({ length: Math.ceil((count - odd) / 2) }, (_, j) => {
        const i = odd + j * 2;
        return <Text style={{ position: 'absolute', left: i * tile, width: tile, top: (height - tall) / 2 + MELODY[i % 8], fontSize: size, lineHeight: tall, fontWeight: '700', textAlign: 'center', color: cols[i % n] }}>{NOTES[i % 4]}</Text>;
      })}
    </View>
  );
  return (
    <Tall tall={tall} height={height}>
      <Track cols={cols} height={height} />
      <View style={{ position: 'absolute', top: 0, left: 0, width: count * tile, height, translateX: () => -mod(step(), 2 * notes) * (tile / 2) }}>
        {row(0)}
        {row(1)}
      </View>
    </Tall>
  );
};

/** lights: a row of lights in the colours along the line; every third one is lit, and the lit ones chase along */
const Lights = ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const gap = 14;
  const w = Math.max(6, height * 1.6);
  const count = Math.ceil(width / gap);
  // a row of every third light, lit or dimmed as one (its glow too)
  const row = (k: number) => (
    <View style={{ ...fill, opacity: () => (step() % 3 === k ? 1 : 0.18) }}>
      {Array.from({ length: Math.ceil((count - k) / 3) }, (_, j) => {
        const i = k + j * 3;
        const color = along(cols, i / count);
        return <View style={{ position: 'absolute', left: i * gap, top: 0, width: w, height, borderRadius: height / 2, backgroundColor: color, boxShadow: `0 0 6px ${color}` }} />;
      })}
    </View>
  );
  return <View style={{ height, overflow: 'hidden' }}>{[0, 1, 2].map(row)}</View>;
};

/** stripes: slanted stripes of the colours (7 px each), a quarter of a tile a step */
const Stripes = ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const n = cols.length;
  const tile = Math.max(14, 7 * n);
  const grad = `linear-gradient(120deg, ${cols.map((c, k) => `${c} ${(k * 100) / n}%, ${c} ${((k + 1) * 100) / n}%`).join(', ')})`;
  return (
    <View style={{ height }}>
      <Scroll width={width} tile={tile} period={tile} shift={(s) => -(s * tile) / 4} height={height} step={step}>
        {() => <View style={{ width: tile, height, backgroundImage: grad }} />}
      </Scroll>
    </View>
  );
};

/** bands: soft bands of the colours (13 px each), a quarter of a tile a step */
const Bands = ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const tile = Math.round(13.3 * Math.max(2, cols.length));
  return <Band width={width} tile={tile} period={tile} shift={(n) => -(n * tile) / 4} height={height} step={step} stops={roundStops(cols)} />;
};

/** ribbon: wide bands of the colours (32 px each) with short blends between them, flowing left by a sixth of a tile a step */
const Ribbon = ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const n = cols.length;
  const tile = 32 * Math.max(2, n);
  const stops = cols.flatMap((c, k): [string, number][] => [[c, (k * 100) / n], [c, ((k + 0.65) * 100) / n]]);
  return <Band width={width} tile={tile} period={tile} shift={(s) => (s * tile) / 6} height={height} step={step} stops={[...stops, [cols[0], 100]]} />;
};

/** drift: one long, soft gradient of the colours (the line's width, then again) that drifts slowly (1/24 of it a step) */
const Drift = ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const tile = Math.max(320, Math.round(width));
  return <Band width={width} tile={tile} period={tile} shift={(n) => (n * tile) / 24} height={height} step={step} stops={roundStops(cols)} />;
};

/** a strand's shading across it: light on top, its colour, darker below (a round thing lit from above); `from`–`to`: the
 *  part of the view (in %) that is seen */
const tube = (color: string, from = 0, to = 100) => {
  const at = (t: number) => `${(from + (to - from) * t).toFixed(1)}%`;
  return `linear-gradient(180deg, ${mix(color, WHITE, 0.55)} ${at(0)}, ${mix(color, WHITE, 0.15)} ${at(0.3)}, ${color} ${at(0.55)}, ${mix(color, BLACK, 0.3)} ${at(1)})`;
};

/** twist: a ribbon that twists: smooth lenses of the colours tip to tip, `long` times as long as high, shaded round; it
 *  runs left by `1 / speed` of a lens a step. A lens is where two big circles overlap: the one below (its top arc is
 *  the lens's bottom) clips the one above, so it needs no box of its own */
const twist = (long: number, speed: number) => ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const H = Math.max(3, Math.round(height * 1.75));
  const tile = Math.max(8, Math.round(H * long));
  const w = tile / 2;
  const h = H / 2;
  // the circle through both tips and the top (or bottom) of the lens
  const R = (w * w + h * h) / (2 * h);
  return (
    <View style={{ height: H }}>
      <Scroll width={width} tile={tile} period={tile * cols.length} shift={(n) => n * (tile / speed)} height={0} step={step}>
        {(i) => (
          <View style={{ position: 'absolute', left: i * tile + w - R, top: H - 2 * R, width: 2 * R, height: 2 * R, borderRadius: R, overflow: 'hidden' }}>
            <View style={{ position: 'absolute', left: 0, top: 2 * R - H, width: 2 * R, height: 2 * R, borderRadius: R, backgroundImage: tube(cols[i % cols.length], 0, (H / (2 * R)) * 100) }} />
          </View>
        )}
      </Scroll>
    </View>
  );
};

/** rope: strands of the colours twisted into one round rope (slanted, shaded round, each over the one before); it runs
 *  left by half a strand a step, so it seems to turn */
const Rope = ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const H = Math.max(4, Math.round(height * 2));
  const gap = Math.round(H * 0.8);
  const long = H * 2.1;
  const thick = H * 0.68;
  return (
    <View style={{ height: H, borderRadius: H / 2, overflow: 'hidden' }}>
      <Scroll width={width} tile={gap} period={gap * cols.length} shift={(n) => n * (gap / 2)} height={H} step={step}>
        {(i) => <View style={{ position: 'absolute', left: i * gap + (gap - long) / 2, top: (H - thick) / 2, width: long, height: thick, borderRadius: thick / 2, rotate: -38, backgroundImage: tube(cols[i % cols.length]) }} />}
      </Scroll>
    </View>
  );
};

/* ------------------------------------------------------------------ dotted lines */

/** the dots: `d` across (the line's height), one every `gap` px */
const dotsOf = (height: number) => {
  const d = Math.max(2, Math.round(height));
  return { d, gap: Math.round(d * 2.4) + 2 };
};
/** a dot in a row of them, `top` from the top of the row; `glow`: a neon glow of its colour */
const Dot = ({ d, gap, top, color, glow }: { d: number; gap: number; top: number; color: string; glow?: boolean }) => (
  <View style={{ width: d, height: d, marginHorizontal: (gap - d) / 2, marginTop: top, borderRadius: d / 2, backgroundColor: color, ...(glow ? { boxShadow: `0 0 ${d + 3}px ${color}` } : {}) }} />
);

/** dots-glow: glowing dots; the row moves one dot a step, so the dots stay where they are and their colours flow along */
const DotsGlow = ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const { d, gap } = dotsOf(height);
  const H = d + 8;
  return (
    <View style={{ height: H }}>
      <Scroll width={width} tile={gap} period={gap * cols.length} shift={(n) => n * gap} height={0} step={step}>
        {(i) => <Dot d={d} gap={gap} top={(H - d) / 2} color={cols[i % cols.length]} glow />}
      </Scroll>
    </View>
  );
};

/** dots-symbol: glowing diamonds, or any `symbol` (♥, ★, ♪ …) in the colours with a glow behind; the row moves one a
 *  step, so they stay where they are and their colours flow along (as dots-glow) */
const DotsSymbol = ({ cols, height, width, active, symbol }: LineProps) => {
  const step = useStep(active);
  const n = cols.length;
  if (!symbol) {
    // a square on its corner, a little bigger than a dot (its corners show), and room between them
    const side = Math.max(4, Math.round(height * 1.25));
    const across = Math.ceil(side * Math.SQRT2);
    const gap = across * 2 + 2;
    const H = across + 8;
    return (
      <View style={{ height: H }}>
        <Scroll width={width} tile={gap} period={gap * n} shift={(k) => k * gap} height={0} step={step}>
          {(i) => {
            const color = cols[i % n];
            return (
              <View style={{ width: gap, height: H }}>
                <View style={{ position: 'absolute', left: (gap - side) / 2, top: (H - side) / 2, width: side, height: side, rotate: 45, borderRadius: 1, backgroundColor: color, boxShadow: `0 0 ${Math.round(side * 0.8)}px ${color}` }} />
              </View>
            );
          }}
        </Scroll>
      </View>
    );
  }
  // a symbol as high as about 2.5 times the line, its glow a small soft dot of its colour behind it
  const size = Math.max(8, Math.round(height * 2.5));
  const gap = Math.round(size * 1.5) + 2;
  const H = size + 6;
  const halo = Math.round(size * 0.4);
  return (
    <View style={{ height: H }}>
      <Scroll width={width} tile={gap} period={gap * n} shift={(k) => k * gap} height={0} step={step}>
        {(i) => {
          const color = cols[i % n];
          return (
            <View style={{ width: gap, height: H }}>
              <View style={{ position: 'absolute', left: (gap - halo) / 2, top: (H - halo) / 2, width: halo, height: halo, borderRadius: halo / 2, backgroundColor: alpha(color, 0.5), boxShadow: `0 0 ${size}px ${color}` }} />
              <Text style={{ position: 'absolute', left: 0, width: gap, top: 0, height: H, fontSize: size, lineHeight: H, textAlign: 'center', color }}>{symbol}</Text>
            </View>
          );
        }}
      </Scroll>
    </View>
  );
};

/** dots-scroll: the dots in a wave (as dense as dots-wave: 6 dots a wave) that runs right as one, half a dot a step;
 *  the colours go with it (dots-wave: the dots only rise and fall) */
const DotsScroll = ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const { d, gap } = dotsOf(height);
  const L = 6;
  const A = Math.max(2, d * 0.8);
  const H = Math.ceil(d + 2 * A);
  const n = cols.length;
  // the wave and the colours both come back after this many dots
  let back = L;
  while (back % n) back += L;
  return (
    <View style={{ height: H }}>
      <Scroll width={width} tile={gap} period={gap * back} shift={(k) => -(k * gap) / 2} height={0} step={step}>
        {(i) => <Dot d={d} gap={gap} top={(H - d) / 2 - A * Math.sin((i / L) * 2 * Math.PI)} color={cols[i % n]} />}
      </Scroll>
    </View>
  );
};

/** dots-comet: pale dots of the colours; a comet of them (a white head with a glow, a tail that fades) slides over them
 *  two dots a step, then a short pause */
const DotsComet = ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const { d, gap } = dotsOf(height);
  const H = d + 8;
  const n = cols.length;
  const count = Math.ceil(width / gap);
  const tail = 8;
  // from all of it before the line to all of it past the end, two dots a step, then 4 steps of nothing
  const run = Math.ceil((count + tail) / 2) + 4;
  const at = () => (Math.min(step() % run, run - 4) * 2 - tail) * gap;
  return (
    <View style={{ height: H, overflow: 'hidden' }}>
      <View style={{ ...fill, flexDirection: 'row' }}>
        {Array.from({ length: count }, (_, i) => <Dot d={d} gap={gap} top={(H - d) / 2} color={alpha(cols[i % n], 0.3)} />)}
      </View>
      <View style={{ position: 'absolute', top: 0, left: 0, height: H, flexDirection: 'row', translateX: at }}>
        {Array.from({ length: tail }, (_, j) => (
          <View style={{ opacity: j === tail - 1 ? 1 : (j + 1) / tail }}>
            <Dot d={d} gap={gap} top={(H - d) / 2} color={j === tail - 1 ? '#ffffff' : cols[j % n]} glow={j >= tail - 3} />
          </View>
        ))}
      </View>
    </View>
  );
};

/** dots-wave: dots of the colours rising and falling in a wave that runs right (six groups of every sixth dot, each a
 *  phase of the wave, so a step moves six things) */
const DotsWave = ({ cols, height, width, active }: LineProps) => {
  const step = useStep(active);
  const { d, gap } = dotsOf(height);
  const A = Math.max(2, d * 0.8);
  const H = Math.ceil(d + 2 * A);
  const n = cols.length;
  const K = 6;
  const count = Math.ceil(width / gap);
  return (
    <View style={{ height: H, overflow: 'hidden' }}>
      {Array.from({ length: K }, (_, g) => (
        <View style={{ ...fill, translateY: () => -A * Math.sin(((g - step()) / K) * 2 * Math.PI) }}>
          {Array.from({ length: Math.ceil((count - g) / K) }, (_, j) => {
            const i = g + j * K;
            return <View style={{ position: 'absolute', left: i * gap + (gap - d) / 2, top: (H - d) / 2, width: d, height: d, borderRadius: d / 2, backgroundColor: cols[i % n] }} />;
          })}
        </View>
      ))}
    </View>
  );
};

/* ------------------------------------------------------------------ the line */

const LOOKS = {
  neon: neon(),
  'neon-dash': neon(26),
  'neon-dash-short': neon(9),
  laser: Laser,
  heartbeat: Heartbeat,
  notes: Notes,
  lights: Lights,
  stripes: Stripes,
  bands: Bands,
  ribbon: Ribbon,
  drift: Drift,
  // lenses 48 and 16 px long at the height of 4
  twist: twist(48 / 7, 8),
  'twist-short': twist(16 / 7, 4),
  rope: Rope,
  'dots-glow': DotsGlow,
  'dots-symbol': DotsSymbol,
  'dots-scroll': DotsScroll,
  'dots-comet': DotsComet,
  'dots-wave': DotsWave,
};
export type DecoLineKind = keyof typeof LOOKS;
/** every kind, in the order of the docs */
export const decoLineKinds = Object.keys(LOOKS) as DecoLineKind[];
/** the kinds that glow with neonColors.spectrum when they are given no colours */
const NEON_KINDS: DecoLineKind[] = ['neon', 'neon-dash', 'neon-dash-short', 'dots-glow', 'dots-symbol'];

export interface DecoLineProps {
  kind: DecoLineKind;
  /** its colours (1 to 8; more are left out): each kind goes round them. Default: neonColors.spectrum for neon,
   *  the dashes, dots-glow and dots-symbol, three colours for the others */
  colors?: string[];
  /** how thick the line is, px (default 4); notes, heartbeat, twist, rope and the dots are as high as they need around
   *  it, and take that room */
  height?: number;
  /** false stops it where it is (its page is not on the screen, ...). It also stops while the app is in the background,
   *  and doesn't move when the system asks for less motion */
  running?: MaybeSignal<boolean>;
  /** the box: margins, ... It is as wide as its parent */
  style?: Style<ViewStyle>;
  /** dots-symbol: what it draws instead of diamonds, one character or so (♥, ★, ♪ …; emoji keep their own colours) */
  symbol?: string;
  testID?: string;
}

/**
 * A decorative line that moves: under a title, between parts of a page. It steps (3 times a second, all lines at once)
 * instead of moving smoothly, which keeps it light on phones; each step changes only a few things.
 */
export const DecoLine = (p: DecoLineProps) => {
  const Look = LOOKS[p.kind];
  if (!Look) return null;
  const given = (p.colors ?? []).filter(Boolean).slice(0, 8);
  const cols = given.length ? given : NEON_KINDS.includes(p.kind) ? neonColors.spectrum : DEFAULT_COLORS;
  const height = Math.max(1, p.height ?? 4);
  const active = () => (p.running === undefined || !!val(p.running)) && appState() === 'active' && !reduceMotion();
  // the window's width until the line is laid out, then its own (once more only if it differs)
  const [width, setWidth] = createSignal(Math.round(untrack(() => windowInfo().width)));
  return (
    <View testID={p.testID} style={p.style} onLayout={(l) => l.width > 0 && Math.abs(l.width - untrack(width)) > 1 && setWidth(Math.round(l.width))}>
      {() => {
        const w = width();
        return untrack(() => <Look cols={cols} height={height} width={w} active={active} symbol={p.symbol} />);
      }}
    </View>
  );
};
