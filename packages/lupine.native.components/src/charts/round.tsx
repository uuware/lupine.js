import { MaybeSignal } from 'lupine.native.core';
import { createMemo } from 'lupine.core';
import { contrastText, val, withAlpha } from '../index';
import { ChartData } from './cartesian';
import { chartColor, ChartFrame, ChartProps, fit, Frame, text, textWidth, tooltip, useHidden, useSelection } from './frame';
import { clamp, extent, formatCompact, formatNumber, formatPercent, isNum, niceTicks, pieAngles, Point, polar, radians, toPolar } from './geometry';

/** a part of a disc or a ring */
const arc = ({ ctx }: Frame, cx: number, cy: number, r: number, inner: number, start: number, end: number) => {
  ctx.beginPath();
  if (end - start >= 360) {
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath();
    if (inner > 0) {
      ctx.moveTo(cx + inner, cy);
      ctx.arc(cx, cy, inner, Math.PI * 2, 0, true);
      ctx.closePath();
    }
    return;
  }
  ctx.arc(cx, cy, r, radians(start), radians(end));
  if (inner > 0) ctx.arc(cx, cy, inner, radians(end), radians(start), true);
  else ctx.lineTo(cx, cy);
  ctx.closePath();
};

// ---- pie

export interface Slice {
  label: string;
  value: number;
  color?: string;
}
export interface PieChartProps extends ChartProps {
  data: MaybeSignal<Slice[]>;
  /** share of the radius, default 0 (DonutChart 0.62) */
  inner?: number;
  labels?: 'percent' | 'value' | 'none';
  /** in the hole; default: the sum */
  centerValue?: string;
  centerLabel?: string;
  startAngle?: number;
}

export const PieChart = (p: PieChartProps) => {
  const data = () => val(p.data);
  const { hidden, toggle } = useHidden();
  const selection = useSelection(p);
  const format = p.formatValue ?? ((v: number) => formatNumber(v));
  const color = (i: number) => chartColor(i, data()[i].color, p.colors);
  const angles = createMemo(() => pieAngles(data().map((d, i) => (hidden().has(i) ? 0 : d.value)), p.startAngle));
  const draw = (f: Frame) => {
    const { ctx, width, height, fontSize, c } = f;
    const [cx, cy] = [width / 2, height / 2];
    const r = Math.max(4, Math.min(width, height) / 2 - 10);
    const inner = r * clamp(p.inner ?? 0, 0, 0.9);
    const chosen = selection.selected()?.index ?? -1;
    const from = p.startAngle ?? 0;
    for (const a of angles()) {
      const out = a.index === chosen && angles().length > 1 ? polar(0, 0, 6, a.mid) : { x: 0, y: 0 };
      const turn = (angle: number) => from + (angle - from) * f.progress;
      arc(f, cx + out.x, cy + out.y, r, inner, turn(a.start), turn(a.end));
      ctx.fillStyle = color(a.index);
      ctx.fill();
      if (angles().length > 1) {
        ctx.strokeStyle = c.bgElevated;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      const kind = p.labels ?? 'percent';
      if (kind === 'none' || a.fraction < 0.05 || f.progress < 1) continue;
      const s = kind === 'percent' ? formatPercent(a.fraction, 0) : format(a.value);
      const q = polar(cx + out.x, cy + out.y, inner > 0 ? (r + inner) / 2 : r * 0.64, a.mid);
      const room = inner > 0 ? r - inner : 2 * r * 0.64 * Math.sin(Math.min(Math.PI / 2, a.fraction * Math.PI));
      if (textWidth(f, s, fontSize, true) < room - 6) text(f, s, q.x, q.y, { align: 'center', bold: true, color: contrastText(color(a.index)) });
    }
    const slice = angles().find((a) => a.index === chosen);
    if (inner > 0) {
      const big = slice ? format(slice.value) : (p.centerValue ?? format(angles().reduce((sum, a) => sum + a.value, 0)));
      const small = slice ? data()[chosen].label : p.centerLabel;
      const size = Math.min(inner * 0.46, (inner * 1.6) / Math.max(1, textWidth(f, big, 1, true)));
      text(f, big, cx, cy - (small ? fontSize * 0.7 : 0), { align: 'center', bold: true, size, color: c.text });
      if (small) text(f, fit(f, small, inner * 1.7), cx, cy + size / 2 + 2, { align: 'center', size: fontSize + 1 });
    } else if (slice) {
      tooltip(f, polar(cx, cy, r * 0.7, slice.mid), data()[chosen].label, [{ color: color(chosen), text: `${format(slice.value)} (${formatPercent(slice.fraction)})` }]);
    }
    return (q: Point) => {
      const at = toPolar(cx, cy, q);
      const a = at.r > r + 8 || at.r < inner - 4 ? undefined : angles().find((x) => (at.angle - from + 360) % 360 >= x.start - from && (at.angle - from + 360) % 360 < x.end - from);
      return a ? { index: a.index } : null;
    };
  };
  return (
    <ChartFrame
      {...p} aspect={1.4} maxWidth={440} draw={draw} selection={selection} hasData={() => data().some((d) => d.value > 0)} onLegend={toggle}
      legendItems={p.legend === false ? undefined : () => data().map((d, i) => ({ label: d.label, color: color(i), hidden: hidden().has(i) }))}
    />
  );
};
/** A ring with the sum, or what is touched, in the middle. */
export const DonutChart = (p: PieChartProps) => <PieChart inner={0.62} {...p} />;

// ---- gauge

export interface GaugeProps extends ChartProps {
  value: MaybeSignal<number>;
  min?: number;
  max?: number;
  label?: string;
  color?: string;
  /** colored ranges, in order */
  bands?: { to: number; color: string }[];
  /** degrees, default 240 */
  sweep?: number;
  needle?: boolean;
  /** a finger (or the mouse) sets the value: the gauge is a control (with sweep 359 and max 360: an angle) */
  onChange?: (value: number) => void;
  /** the values that onChange gives, default 1 */
  step?: number;
}

export const Gauge = (p: GaugeProps) => {
  const [min, max, sweep] = [p.min ?? 0, p.max ?? 100, clamp(p.sweep ?? 240, 60, 359)];
  const format = p.formatValue ?? ((v: number) => formatNumber(v));
  const angle = (v: number) => -sweep / 2 + ((clamp(v, min, max) - min) / (max - min)) * sweep;
  let centre = { x: 0, y: 0 };
  /** the value at a point: its angle from the top, clockwise; in the gap at the bottom, the nearer end */
  const valueAt = (x: number, y: number) => {
    let degrees = (Math.atan2(x - centre.x, centre.y - y) * 180) / Math.PI;
    if (Math.abs(degrees) > sweep / 2) degrees = degrees > 0 ? sweep / 2 : -sweep / 2;
    const step = p.step ?? 1;
    return clamp(min + Math.round((((degrees + sweep / 2) / sweep) * (max - min)) / step) * step, min, max);
  };
  const touch = p.onChange
    ? (e: { type: string; point: { x: number; y: number } }) => {
        if (e.type !== 'start' && e.type !== 'move') return;
        const v = valueAt(e.point.x, e.point.y);
        if (v !== val(p.value)) p.onChange!(v);
      }
    : undefined;
  const draw = (f: Frame) => {
    const { ctx, width, height, fontSize, c } = f;
    const v = val(p.value);
    // how far it reaches below its centre
    const below = Math.max(p.needle ? 0.42 : 0, -Math.cos((sweep / 2) * (Math.PI / 180)));
    const r = Math.max(10, Math.min((width - 16) / 2, (height - 12 - fontSize * 2 - (p.needle && p.label ? fontSize + 8 : 0)) / (1 + below)));
    const [cx, cy] = [width / 2, 8 + r];
    centre = { x: cx, y: cy };
    const thick = r * 0.17;
    const own = p.color ?? (!p.needle && p.bands ? (p.bands.find((b) => v <= b.to) ?? p.bands[p.bands.length - 1]).color : chartColor(0, undefined, p.colors));
    arc(f, cx, cy, r, r - thick, -sweep / 2, sweep / 2);
    ctx.fillStyle = c.separator;
    ctx.fill();
    let from = min;
    for (const b of p.bands || []) {
      arc(f, cx, cy, p.needle ? r : r - thick - 3, p.needle ? r - thick : r - thick - 7, angle(from), angle(b.to));
      ctx.fillStyle = b.color;
      ctx.fill();
      from = b.to;
    }
    const end = -sweep / 2 + (angle(v) + sweep / 2) * f.progress;
    if (p.needle) {
      const tip = polar(cx, cy, r - thick / 2, end);
      ctx.strokeStyle = ctx.fillStyle = c.text;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (end > -sweep / 2) {
      arc(f, cx, cy, r, r - thick, -sweep / 2, end);
      ctx.fillStyle = own;
      ctx.fill();
    }
    const size = clamp(r * (p.needle ? 0.26 : 0.42), fontSize + 4, 44);
    const y = p.needle ? cy + 14 + size / 2 : cy;
    text(f, format(v), cx, y, { align: 'center', bold: true, size, color: c.text });
    if (p.label) text(f, p.label, cx, y + size / 2 + fontSize * 0.8, { align: 'center', size: fontSize + 1 });
    for (const [value, degrees] of [[min, -sweep / 2], [max, sweep / 2]]) {
      const q = polar(cx, cy, r - thick / 2, degrees);
      text(f, format(value), q.x, q.y + thick / 2 + fontSize, { align: 'center', color: c.textTertiary });
    }
  };
  return <ChartFrame {...p} aspect={sweep > 180 ? 1.25 : 1.7} maxWidth={340} draw={draw} hasData={() => true} touch={touch} animate={p.onChange ? 0 : p.animate} />;
};

// ---- radar

export interface RadarChartProps extends ChartProps {
  /** categories: the axes, at least 3 */
  data: MaybeSignal<ChartData>;
  max?: number;
  levels?: number;
  /** numbers at the rings */
  axis?: boolean;
}

export const RadarChart = (p: RadarChartProps) => {
  const data = () => val(p.data);
  const { hidden, toggle } = useHidden();
  const selection = useSelection(p);
  const format = p.formatValue ?? ((v: number) => formatNumber(v));
  const color = (i: number) => chartColor(i, data().series[i].color, p.colors);
  const draw = (f: Frame) => {
    const { ctx, width, height, fontSize, c } = f;
    const { categories, series } = data();
    const n = categories.length;
    const visible = series.map((_, i) => i).filter((i) => !hidden().has(i));
    const ticks = niceTicks(0, p.max ?? (extent(visible.flatMap((i) => series[i].values), { zero: true })[1] || 1), p.levels ?? 4);
    const max = p.max ?? ticks.max;
    const labelWidth = Math.min(width * 0.24, Math.max(...categories.map((a) => textWidth(f, a))));
    const [cx, cy] = [width / 2, height / 2];
    const r = Math.max(10, Math.min(width / 2 - labelWidth - 12, height / 2 - fontSize - 10));
    const chosen = selection.selected()?.index ?? -1;
    const corner = (i: number, distance: number) => polar(cx, cy, distance, (360 / n) * i);
    const polygon = (points: Point[]) => {
      ctx.beginPath();
      points.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
      ctx.closePath();
    };
    for (const v of ticks.ticks.filter((t) => t > 0 && t <= max + 1e-9)) {
      polygon(categories.map((_, i) => corner(i, (r * v) / max)));
      ctx.strokeStyle = c.separator;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    categories.forEach((name, i) => {
      const end = corner(i, r);
      ctx.strokeStyle = i === chosen ? c.textTertiary : c.separator;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
      const q = corner(i, r + 9);
      const middle = Math.abs(q.x - cx) < 4;
      text(f, fit(f, name, labelWidth + 4), q.x, middle ? q.y + (q.y < cy ? -fontSize / 2 + 2 : fontSize / 2 - 2) : q.y, { align: middle ? 'center' : q.x > cx ? 'left' : 'right', color: i === chosen ? c.text : c.textSecondary, bold: i === chosen });
    });
    for (const s of visible) {
      const own = color(s);
      const points = categories.map((_, i) => corner(i, (clamp(series[s].values[i] || 0, 0, max) / max) * r * f.progress));
      polygon(points);
      ctx.fillStyle = withAlpha(own, 0.14);
      ctx.fill();
      ctx.strokeStyle = own;
      ctx.lineWidth = 2;
      ctx.stroke();
      points.forEach((q, i) => {
        ctx.fillStyle = own;
        ctx.beginPath();
        ctx.arc(q.x, q.y, i === chosen ? 5 : 3, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    if (p.axis) for (const v of ticks.ticks.filter((t) => t > 0 && t <= max)) text(f, formatCompact(v, ticks.step), cx + 4, cy - (r * v) / max + fontSize * 0.7, { size: fontSize - 1, color: c.textTertiary });
    if (chosen >= 0) tooltip(f, corner(chosen, r * 0.5), categories[chosen], visible.map((s) => ({ color: color(s), text: `${series[s].name}: ${isNum(series[s].values[chosen]) ? format(series[s].values[chosen]!) : '–'}` })));
    return (q: Point) => {
      const at = toPolar(cx, cy, q);
      return at.r > r + 24 ? null : { index: Math.round(at.angle / (360 / n)) % n };
    };
  };
  return (
    <ChartFrame
      {...p} aspect={1.3} maxWidth={520} draw={draw} selection={selection} scrub hasData={() => data().categories.length > 2 && data().series.length > 0} onLegend={toggle}
      legendItems={(p.legend ?? data().series.length > 1) ? () => data().series.map((s, i) => ({ label: s.name, color: color(i), hidden: hidden().has(i) })) : undefined}
    />
  );
};

