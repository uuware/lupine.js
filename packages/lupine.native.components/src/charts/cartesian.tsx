import { MaybeSignal } from 'lupine.native.core';
import { createMemo } from 'lupine.core';
import { blendColor, theme, val, withAlpha } from '../index';
import { chartColor, ChartFrame, ChartProps, dot, fit, Frame, gridLine, text, textWidth, tooltip, useHidden, useSelection } from './frame';
import { bands, clamp, extent, formatCompact, chartNumber, isNum, labelEvery, line, niceTicks, Point, scale, segments, stack, thin, Value } from './geometry';

export interface Series {
  name: string;
  /** one per category; null: a gap */
  values: Value[];
  color?: string;
  /** in a CompositeChart: how it is drawn, default 'line' */
  kind?: 'line' | 'area' | 'column';
}
export interface ChartData {
  categories: string[];
  series: Series[];
}

export interface CartesianProps extends ChartProps {
  data: MaybeSignal<ChartData>;
  stacked?: boolean;
  curved?: boolean;
  /** default: up to 30 categories */
  points?: boolean;
  grid?: boolean;
  /** the axis starts at 0; default except for lines */
  zero?: boolean;
  min?: number;
  max?: number;
  ticks?: number;
  formatAxis?: (v: number, step: number) => string;
}

type Kind = 'line' | 'area' | 'column' | 'bar' | 'composite';

/** color of the value axis: the zero line is stronger */
const gridColor = (f: Frame, v: number) => (v === 0 ? f.c.border : f.c.separator);

const cartesian = (kind: Kind) => (p: CartesianProps) => {
  const data = () => val(p.data);
  const { hidden, toggle } = useHidden();
  const selection = useSelection(p);
  const format = p.formatValue ?? ((v: number) => chartNumber(v));
  const across = kind === 'bar';
  const kindOf = (s: Series) => (kind === 'composite' ? (s.kind ?? 'line') : kind);
  const isBar = (s: Series) => kindOf(s) === 'column' || kindOf(s) === 'bar';
  const color = (i: number) => chartColor(i, data().series[i].color, p.colors);

  // what doesn't depend on the size
  const model = createMemo(() => {
    const { categories, series } = data();
    const n = categories.length;
    const visible = series.map((_, i) => i).filter((i) => !hidden().has(i));
    // the bars, and the lines and areas over them (a composite chart has both, on one axis)
    const barList = visible.filter((i) => isBar(series[i]));
    const lineList = visible.filter((i) => !isBar(series[i]));
    const stackList = kind === 'composite' ? barList : visible;
    const stacked = p.stacked && kind !== 'line' && stackList.length ? stack(stackList.map((i) => series[i].values), n) : null;
    const values = stacked ? [stacked.min, stacked.max, ...(kind === 'composite' ? lineList.flatMap((i) => series[i].values) : [])] : visible.flatMap((i) => series[i].values);
    const zero = p.zero ?? (kind === 'composite' ? visible.some((i) => kindOf(series[i]) !== 'line') : kind !== 'line');
    const [low, high] = extent(values, { zero, min: p.min, max: p.max });
    const ticks = niceTicks(low, high, p.ticks ?? (across ? 4 : 5));
    const [min, max] = [p.min ?? ticks.min, p.max ?? ticks.max];
    const shown = ticks.ticks.filter((v) => v >= min - 1e-9 && v <= max + 1e-9);
    return { categories, series, n, visible, barList, lineList, stacked, min, max, ticks: shown, labels: shown.map((v) => (p.formatAxis ?? formatCompact)(v, ticks.step)) };
  });

  const draw = (f: Frame) => {
    const { ctx, width, height, fontSize, c } = f;
    const m = model();
    const { n, visible, barList, lineList } = m;
    const bars = barList.length > 0;
    // the stack of the lines (areas) unless it is that of the bars
    const lineStack = kind === 'composite' ? null : m.stacked;
    const names = (s: string[]) => (n > 200 ? s.filter((_, i) => i % Math.ceil(n / 200) === 0) : s);
    const nameWidth = Math.max(0, ...names(m.categories).map((s) => textWidth(f, s)));
    const left = across ? Math.min(nameWidth + 10, width * 0.38) : Math.max(16, ...m.labels.map((s) => textWidth(f, s))) + 8;
    const right = width - (across ? Math.max(8, textWidth(f, m.labels[m.labels.length - 1] || '') / 2 + 2, p.showValues ? Math.max(...visible.flatMap((i) => m.series[i].values.map((v) => (isNum(v) ? textWidth(f, format(v)) : 0)))) + 8 : 0) : 8);
    const top = fontSize / 2 + 4 + (p.showValues && !across ? fontSize + 4 : 0);
    const bottom = height - fontSize - 12;
    const b = across ? bands(n, top, bottom - top, 0.34, 26 * (p.stacked ? 1 : Math.max(1, barList.length))) : bands(n, left, right - left, 0.34, 36 * (p.stacked ? 1 : Math.max(1, barList.length || visible.length)));
    const at = across ? scale(m.min, m.max, left, right) : scale(m.min, m.max, bottom, top);
    const base = at(clamp(0, m.min, m.max));
    const grown = (v: number) => base + (at(v) - base) * f.progress;
    const chosen = selection.selected()?.index ?? -1;

    // axes
    if (chosen >= 0 && bars) {
      ctx.fillStyle = c.hover;
      if (across) ctx.fillRect(left, top + chosen * b.step, right - left, b.step);
      else ctx.fillRect(left + chosen * b.step, top, b.step, bottom - top);
    }
    m.ticks.forEach((v, i) => {
      const pos = at(v);
      if (p.grid !== false) across ? gridLine(f, pos, top, pos, bottom, gridColor(f, v)) : gridLine(f, left, pos, right, pos, gridColor(f, v));
      if (across) text(f, m.labels[i], pos, height - fontSize / 2 - 2, { align: 'center' });
      else text(f, m.labels[i], left - 6, pos, { align: 'right' });
    });
    const every = across ? labelEvery(b.step, fontSize, 2) : labelEvery(b.step, nameWidth);
    for (let i = 0; i < n; i += every) {
      if (across) text(f, fit(f, m.categories[i], left - 10), left - 6, b.center(i), { align: 'right' });
      else {
        const half = textWidth(f, m.categories[i]) / 2;
        text(f, m.categories[i], clamp(b.center(i), half + 1, width - half - 1), height - fontSize / 2 - 2, { align: 'center' });
      }
    }

    const labels: (() => void)[] = [];
    let anchor: Point = { x: 0, y: 0 };
    if (bars) {
      const count = m.stacked ? 1 : Math.max(1, barList.length);
      const gap = count > 1 && b.band / count > 6 ? 2 : 0;
      const size = (b.band - gap * (count - 1)) / count;
      const ends: number[] = [];
      barList.forEach((s, k) => {
        const { values } = m.series[s];
        for (let i = 0; i < n; i++) {
          const v = values[i];
          if (!isNum(v)) continue;
          const negative = v < 0;
          const [from, to] = m.stacked ? (negative ? [m.stacked.high[k][i], m.stacked.low[k][i]] : [m.stacked.low[k][i], m.stacked.high[k][i]]) : [0, v];
          const outer = !m.stacked || !barList.slice(k + 1).some((o) => (negative ? (m.series[o].values[i] ?? 0) < 0 : (m.series[o].values[i] ?? 0) > 0));
          let a = m.stacked ? grown(from) : base;
          const z = grown(to);
          // a gap between the parts of a stack
          if (m.stacked && from !== 0 && Math.abs(z - a) > 3) a += Math.sign(z - a) * 2;
          const cross = b.start(i) + (m.stacked ? 0 : k * (size + gap));
          const [x, y, w, h] = across ? [Math.min(a, z), cross, Math.abs(z - a), size] : [cross, Math.min(a, z), size, Math.abs(z - a)];
          if (i === chosen) ends.push(z);
          const r = outer ? Math.min(4, w / 2, h / 2) : 0;
          const own = color(s);
          ctx.fillStyle = chosen >= 0 && chosen !== i ? blendColor(own, c.bgElevated, 0.45) : own;
          ctx.beginPath();
          ctx.roundRect(x, y, w, h, across ? (negative ? [r, 0, 0, r] : [0, r, r, 0]) : negative ? [0, 0, r, r] : [r, r, 0, 0]);
          ctx.fill();
          if (p.showValues && outer && f.progress === 1) {
            const s = format(to);
            labels.push(() => (across ? text(f, s, negative ? x - 4 : x + w + 4, y + h / 2, { align: negative ? 'right' : 'left' }) : text(f, s, x + w / 2, negative ? y + h + fontSize / 2 + 3 : y - fontSize / 2 - 3, { align: 'center' })));
          }
        }
      });
      anchor = across ? { x: Math.max(base, ...ends), y: b.center(chosen) } : { x: b.center(chosen) + b.band / 2, y: Math.min(base, ...ends) + 14 };
    }
    if (lineList.length) {
      const points = p.points ?? n <= 30;
      const x = (i: number) => (n === 1 ? (left + right) / 2 : b.center(i));
      const tops = lineList.map((s, k) => (lineStack ? lineStack.high[k].map((v, i) => ({ x: x(i), y: at(v) })) : m.series[s].values.map((v, i) => (isNum(v) ? { x: x(i), y: at(v) } : null))));
      if (chosen >= 0 && !bars) gridLine(f, x(chosen), top, x(chosen), bottom, c.textTertiary);
      // from the left to the right at the start
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, f.progress === 1 ? width : left + (right - left) * f.progress, height);
      ctx.clip();
      lineList.forEach((s, k) => {
        const own = color(s);
        const path = thin(tops[k], Math.max(50, Math.round(right - left)));
        if (kindOf(m.series[s]) === 'area') {
          ctx.fillStyle = withAlpha(own, lineStack ? 0.7 : 0.14);
          const under = lineStack ? thin(lineStack.low[k].map((v, i) => ({ x: x(i), y: at(v) })), Math.max(50, Math.round(right - left))) : null;
          for (const run of segments(path)) {
            ctx.beginPath();
            line(ctx, run, p.curved);
            if (under) line(ctx, (under as Point[]).slice().reverse(), p.curved, false);
            else {
              ctx.lineTo(run[run.length - 1].x, base);
              ctx.lineTo(run[0].x, base);
            }
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.strokeStyle = own;
        ctx.lineWidth = path.length > 1000 ? 1 : 2;
        for (const run of segments(path)) {
          ctx.beginPath();
          line(ctx, run, p.curved);
          if (run.length > 1) ctx.stroke();
          // a value between two gaps is no line
          else if (!points) dot(f, run[0].x, run[0].y, 3, own);
        }
      });
      lineList.forEach((s, k) => {
        const own = color(s);
        tops[k].forEach((q, i) => {
          if (!q) return;
          if (i === chosen) dot(f, q.x, q.y, 5, own);
          else if (points) dot(f, q.x, q.y, 3.5, own);
          if (p.showValues) labels.push(() => text(f, format(lineStack ? lineStack.high[k][i] : m.series[s].values[i]!), q.x, q.y - fontSize, { align: 'center' }));
        });
      });
      ctx.restore();
      if (f.progress < 1) labels.length = 0;
      const ys = tops.flatMap((t) => (t[chosen] ? [t[chosen]!.y] : []));
      if (!bars) anchor = { x: x(chosen), y: ys.length ? Math.min(...ys) : (top + bottom) / 2 };
      else if (ys.length) anchor = { x: anchor.x, y: Math.min(anchor.y, ...ys.map((y) => y + 14)) };
    }
    labels.forEach((show) => show());
    if (chosen >= 0 && chosen < n) {
      const rows = visible.map((s) => ({ color: color(s), text: `${m.series[s].name}: ${isNum(m.series[s].values[chosen]) ? format(m.series[s].values[chosen]!) : '–'}` }));
      tooltip(f, anchor, m.categories[chosen], rows);
    }
    return (q: Point) => (q.x < left - 4 || q.x > right + 4 || q.y < top - 4 || q.y > bottom + 4 ? null : { index: b.at(across ? q.y : q.x) });
  };

  const legend = p.legend ?? data().series.length > 1;
  return (
    <ChartFrame
      {...p}
      aspect={across ? clamp(12 / Math.max(1, data().categories.length), 1.2, 3) : 16 / 9}
      hasData={() => data().categories.length > 0 && data().series.some((s) => s.values.some(isNum))}
      legendItems={legend ? () => data().series.map((s, i) => ({ label: s.name, color: color(i), hidden: hidden().has(i) })) : undefined}
      onLegend={toggle}
      selection={selection}
      scrub={!across}
      draw={draw}
    />
  );
};

export const LineChart = /* @__PURE__ */ cartesian('line');
export const AreaChart = /* @__PURE__ */ cartesian('area');
/** upright bars */
export const ColumnChart = /* @__PURE__ */ cartesian('column');
/** bars to the right */
export const BarChart = /* @__PURE__ */ cartesian('bar');
/** Columns, lines and areas over the same categories, on one value axis: each series has its kind (default 'line'); stacked stacks the columns */
export const CompositeChart = /* @__PURE__ */ cartesian('composite');

/** A line without axes, for a row or a card. */
export const Sparkline = (p: { values: MaybeSignal<Value[]>; kind?: 'line' | 'area' | 'column'; color?: string; width?: number; height?: number; testID?: string }) => (
  <ChartFrame
    animate={0} height={p.height ?? 32} aspect={3} testID={p.testID} style={{ width: p.width ?? 96, alignSelf: 'auto' }}
    hasData={() => true}
    draw={(f) => {
      const { ctx, width, height } = f;
      const values = val(p.values);
      const own = chartColor(0, p.color);
      const [low, high] = extent(values, { zero: p.kind === 'column' });
      const y = scale(low, high === low ? low + 1 : high, height - 3, 3);
      if (p.kind === 'column') {
        const b = bands(values.length, 0, width, 0.25);
        values.forEach((v, i) => {
          if (!isNum(v)) return;
          ctx.fillStyle = i === values.length - 1 ? own : blendColor(own, theme().c.bgElevated, 0.5);
          ctx.fillRect(b.start(i), Math.min(y(v), y(0)), b.band, Math.max(1, Math.abs(y(v) - y(0))));
        });
        return;
      }
      const x = scale(0, Math.max(1, values.length - 1), 3, width - 5);
      const points = values.map((v, i) => (isNum(v) ? { x: x(i), y: y(v) } : null));
      for (const run of segments(thin(points, Math.max(20, width)))) {
        if (p.kind === 'area') {
          ctx.fillStyle = withAlpha(own, 0.14);
          ctx.beginPath();
          line(ctx, run);
          ctx.lineTo(run[run.length - 1].x, height);
          ctx.lineTo(run[0].x, height);
          ctx.fill();
        }
        ctx.strokeStyle = own;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        line(ctx, run);
        ctx.stroke();
      }
      const last = points[points.length - 1];
      if (!last) return;
      ctx.fillStyle = own;
      ctx.beginPath();
      ctx.arc(last.x, last.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }}
  />
);
