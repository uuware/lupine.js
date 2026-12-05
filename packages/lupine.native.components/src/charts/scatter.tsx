import { MaybeSignal } from 'lupine.native.core';
import { createMemo } from 'lupine.core';
import { blendColor, contrastText, val, withAlpha } from '../index';
import { chartColor, ChartFrame, ChartProps, fit, Frame, gridLine, text, textWidth, tooltip, useHidden, useSelection } from './frame';
import { clamp, extent, formatCompact, formatNumber, isNum, labelEvery, niceTicks, Point, scale, Value } from './geometry';

export interface ScatterPoint {
  x: number;
  y: number;
  /** of a bubble */
  size?: number;
  label?: string;
}
export interface ScatterChartProps extends ChartProps {
  data: MaybeSignal<{ name: string; points: ScatterPoint[]; color?: string }[]>;
  zero?: boolean;
  xLabel?: string;
  yLabel?: string;
  ticks?: number;
  /** of a point, default 4.5; of the largest bubble, default 18 */
  radius?: number;
}

export const ScatterChart = (p: ScatterChartProps) => {
  const data = () => val(p.data);
  const { hidden, toggle } = useHidden();
  const selection = useSelection(p);
  const format = p.formatValue ?? ((v: number) => formatNumber(v));
  const color = (i: number) => chartColor(i, data()[i].color, p.colors);
  const model = createMemo(() => {
    const visible = data().map((_, i) => i).filter((i) => !hidden().has(i));
    const all = visible.flatMap((s) => data()[s].points);
    const bubbles = all.some((q) => isNum(q.size));
    const axis = (values: number[]) => {
      const [low, high] = extent(values, { zero: p.zero });
      const room = bubbles ? (high - low) * 0.1 : 0; // for the bubbles at the edges
      return niceTicks(low - room, high + room, p.ticks);
    };
    return { visible, bubbles, x: axis(all.map((q) => q.x)), y: axis(all.map((q) => q.y)), maxSize: Math.max(1e-9, ...all.map((q) => q.size ?? 0)) };
  });
  const draw = (f: Frame) => {
    const { ctx, width, height, fontSize, c } = f;
    const m = model();
    const yLabels = m.y.ticks.map((v) => formatCompact(v, m.y.step));
    const left = Math.max(16, ...yLabels.map((s) => textWidth(f, s))) + 8 + (p.yLabel ? fontSize + 4 : 0);
    const right = width - Math.max(8, textWidth(f, formatCompact(m.x.max, m.x.step)) / 2 + 2);
    const top = fontSize / 2 + 4;
    const bottom = height - fontSize - 12 - (p.xLabel ? fontSize + 4 : 0);
    const x = scale(m.x.min, m.x.max, left, right);
    const y = scale(m.y.min, m.y.max, bottom, top);
    m.y.ticks.forEach((v, i) => {
      gridLine(f, left, y(v), right, y(v), v === 0 ? c.border : c.separator);
      text(f, yLabels[i], left - 6, y(v), { align: 'right' });
    });
    const every = labelEvery((right - left) / Math.max(1, m.x.ticks.length - 1), Math.max(...m.x.ticks.map((v) => textWidth(f, formatCompact(v, m.x.step)))));
    m.x.ticks.forEach((v, i) => {
      gridLine(f, x(v), top, x(v), bottom, v === 0 ? c.border : c.separator);
      if (i % every === 0) text(f, formatCompact(v, m.x.step), x(v), bottom + fontSize, { align: 'center' });
    });
    if (p.xLabel) text(f, p.xLabel, (left + right) / 2, height - fontSize / 2 - 2, { align: 'center' });
    if (p.yLabel) {
      ctx.save();
      ctx.translate(fontSize / 2 + 1, (top + bottom) / 2);
      ctx.rotate(-Math.PI / 2);
      text(f, p.yLabel, 0, 0, { align: 'center' });
      ctx.restore();
    }
    const r = (q: ScatterPoint) => (m.bubbles ? Math.max(3, Math.sqrt((q.size ?? 0) / m.maxSize) * (p.radius ?? 18)) : (p.radius ?? 4.5)) * f.progress;
    const chosen = selection.selected();
    for (const s of m.visible) {
      const { points } = data()[s];
      ctx.fillStyle = m.bubbles ? withAlpha(color(s), 0.7) : color(s);
      ctx.strokeStyle = c.bgElevated;
      ctx.lineWidth = points.length > 400 ? 0.5 : 1.5;
      for (const q of points) {
        ctx.beginPath();
        ctx.arc(x(q.x), y(q.y), r(q), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    const q = chosen && m.visible.includes(chosen.series!) ? data()[chosen.series!].points[chosen.index] : undefined;
    if (q) {
      ctx.strokeStyle = c.text;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x(q.x), y(q.y), r(q) + 1, 0, Math.PI * 2);
      ctx.stroke();
      const row = (name: string, v: number) => ({ text: `${name}: ${format(v)}` });
      tooltip(f, { x: x(q.x) + r(q), y: y(q.y) }, q.label ?? data()[chosen!.series!].name, [{ ...row(p.xLabel ?? 'x', q.x), color: color(chosen!.series!) }, row(p.yLabel ?? 'y', q.y), ...(isNum(q.size) ? [row('size', q.size)] : [])]);
    }
    return (at: Point) => {
      let best: { index: number; series: number } | null = null;
      let distance = 22;
      for (const s of m.visible)
        data()[s].points.forEach((o, index) => {
          const d = Math.hypot(x(o.x) - at.x, y(o.y) - at.y) - (m.bubbles ? r(o) : 0);
          if (d < distance) [best, distance] = [{ index, series: s }, d];
        });
      return best;
    };
  };
  return (
    <ChartFrame
      {...p} aspect={1.6} draw={draw} selection={selection} scrub hasData={() => data().some((s) => s.points.length)} onLegend={toggle}
      legendItems={(p.legend ?? data().length > 1) ? () => data().map((s, i) => ({ label: s.name, color: color(i), hidden: hidden().has(i) })) : undefined}
    />
  );
};

// ---- heat map

export interface HeatMapProps extends ChartProps {
  rows: string[];
  columns: string[];
  /** values[row][column] */
  values: MaybeSignal<Value[][]>;
  min?: number;
  max?: number;
  /** one hue: from near the background to this color */
  color?: string;
  /** two hues around 0 */
  diverging?: boolean;
  /** height of a cell; default: they fill the chart */
  cellHeight?: number;
}

export const HeatMap = (p: HeatMapProps) => {
  const values = () => val(p.values);
  const selection = useSelection(p);
  const format = p.formatValue ?? ((v: number) => formatNumber(v));
  const draw = (f: Frame) => {
    const { ctx, width, height, fontSize, c } = f;
    const [low, high] = extent(values().flat(), p);
    const limit = Math.max(Math.abs(low), Math.abs(high)) || 1;
    const own = chartColor(0, p.color, p.colors);
    const ground = blendColor(c.bgElevated, c.text, 0.05);
    const paint = (v: number) =>
      p.diverging ? blendColor(ground, v < 0 ? chartColor(7, undefined, p.colors) : own, clamp(Math.abs(v) / limit, 0, 1) * 0.9 + 0.04) : blendColor(ground, own, 0.06 + 0.94 * clamp(high === low ? 1 : (v - low) / (high - low), 0, 1));
    const left = Math.min(width * 0.3, Math.max(0, ...p.rows.map((s) => textWidth(f, s))) + 8);
    const bottom = height - fontSize - 10;
    const [w, h] = [(width - left) / p.columns.length, bottom / p.rows.length];
    const gap = Math.min(2, w * 0.15, h * 0.15);
    const radius = Math.min(4, w / 5, h / 5);
    const chosen = selection.selected()?.index ?? -1;
    p.rows.forEach((name, r) => {
      if (r % labelEvery(h, fontSize, 1) === 0) text(f, fit(f, name, left - 8), left - 8, (r + 0.5) * h, { align: 'right' });
      p.columns.forEach((_, k) => {
        const v = values()[r]?.[k];
        const [x, y] = [left + k * w, r * h];
        // from the top left corner at the start
        const shown = clamp(f.progress * 2 - (r / p.rows.length + k / p.columns.length) / 2, 0, 1);
        ctx.fillStyle = isNum(v) ? blendColor(ground, paint(v), shown) : ground;
        ctx.beginPath();
        ctx.roundRect(x + gap / 2, y + gap / 2, w - gap, h - gap, radius);
        ctx.fill();
        if (r * p.columns.length + k === chosen) {
          ctx.strokeStyle = c.text;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        if (p.showValues && isNum(v) && shown === 1 && textWidth(f, format(v)) < w - 4) text(f, format(v), x + w / 2, y + h / 2, { align: 'center', color: contrastText(paint(v)) });
      });
    });
    const every = labelEvery(w, Math.max(...p.columns.map((s) => textWidth(f, s))), 4);
    p.columns.forEach((name, k) => k % every === 0 && text(f, name, left + (k + 0.5) * w, height - fontSize / 2 - 2, { align: 'center' }));
    const [r, k] = [Math.floor(chosen / p.columns.length), chosen % p.columns.length];
    if (chosen >= 0) tooltip(f, { x: left + (k + 1) * w - 4, y: (r + 0.5) * h }, `${p.rows[r]} · ${p.columns[k]}`, [{ text: isNum(values()[r]?.[k]) ? format(values()[r][k]!) : '–' }]);
    return (q: Point) => (q.x < left || q.y > bottom || q.x >= width || q.y < 0 ? null : { index: Math.floor(q.y / h) * p.columns.length + Math.floor((q.x - left) / w) });
  };
  return <ChartFrame {...p} height={p.height ?? (p.cellHeight ? p.cellHeight * p.rows.length + 24 : undefined)} aspect={1.8} draw={draw} selection={selection} scrub hasData={() => values().length > 0} />;
};
