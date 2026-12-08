import { MaybeSignal, Style, Text, View, ViewStyle } from 'lupine.native.core';
import { blendColor, col, contrastText, Icon, IconName, Str, t, theme, val, withAlpha } from '../index';
import { chartColor, ChartFrame, ChartProps, fit, Frame, text, textWidth, tooltip, useHidden, useSelection } from './frame';
import { clamp, chartNumber, formatPercent, funnelStages, isNum, Point, radians, rings, toPolar } from './geometry';
import type { Slice } from './round';

// ---- funnel

export interface FunnelChartProps extends ChartProps {
  /** the stages, from the top */
  data: MaybeSignal<Slice[]>;
  /** the narrowest stage, a share of the widest; default 0.1 */
  minWidth?: number;
  /** each stage narrows to the next one (the default), or bars: each as wide as its value */
  shape?: 'funnel' | 'bars';
}

/** Stages that become fewer (visits, sign-ups, orders): the value and its share of the first in each, the share of the stage before when touched. */
export const FunnelChart = (p: FunnelChartProps) => {
  const data = () => val(p.data);
  const selection = useSelection(p);
  const format = p.formatValue ?? ((v: number) => chartNumber(v));
  const color = (i: number) => chartColor(i, data()[i].color, p.colors);
  const draw = (f: Frame) => {
    const { ctx, width, height, fontSize, c } = f;
    const items = data();
    const labelWidth = Math.min(width * 0.32, Math.max(...items.map((d) => textWidth(f, d.label)))) + 12;
    const area = width - labelWidth - 2;
    const cx = labelWidth + area / 2;
    const stages = funnelStages(items.map((d) => d.value), { width: area, height: height - 2, gap: 3, minWidth: area * (p.minWidth ?? 0.1), narrow: p.shape !== 'bars' });
    const chosen = selection.selected()?.index ?? -1;
    for (const s of stages) {
      const [top, bottom] = [s.top * f.progress, s.bottom * f.progress];
      const y = s.y + 1;
      const own = color(s.index);
      ctx.fillStyle = chosen >= 0 && chosen !== s.index ? blendColor(own, c.bgElevated, 0.45) : own;
      ctx.beginPath();
      if (p.shape === 'bars') ctx.roundRect(cx - top / 2, y, top, s.h, 4);
      else {
        ctx.moveTo(cx - top / 2, y);
        ctx.lineTo(cx + top / 2, y);
        ctx.lineTo(cx + bottom / 2, y + s.h);
        ctx.lineTo(cx - bottom / 2, y + s.h);
        ctx.closePath();
      }
      ctx.fill();
      text(f, fit(f, items[s.index].label, labelWidth - 12), labelWidth - 10, y + s.h / 2, { align: 'right', color: s.index === chosen ? c.text : c.textSecondary, bold: s.index === chosen });
      if (f.progress < 1) continue;
      // inside (as wide as the middle of the stage), or right of it; without the share if neither has room
      const inside = (top + bottom) / 2 - 12;
      const outside = width - (cx + (top + bottom) / 4) - 8;
      const full = s.index === 0 ? format(s.value) : `${format(s.value)} · ${formatPercent(s.ofFirst, 0)}`;
      for (const label of [full, format(s.value)]) {
        if (textWidth(f, label, fontSize, true) <= inside) {
          text(f, label, cx, y + s.h / 2, { align: 'center', bold: true, color: contrastText(own) });
          break;
        }
        if (textWidth(f, label) <= outside) {
          text(f, label, width - outside, y + s.h / 2, { color: c.textSecondary });
          break;
        }
      }
    }
    const s = stages[chosen];
    if (s) {
      const rows = [{ color: color(chosen), text: `${format(s.value)} (${formatPercent(s.ofFirst)})` }];
      if (chosen > 0) rows.push({ color: '', text: t('ln.ofPrevious', '{p} of the step before', { p: formatPercent(s.ofPrevious) }) });
      tooltip(f, { x: cx + s.top / 4, y: s.y + s.h / 2 }, items[chosen].label, rows);
    }
    return (q: Point) => {
      const hit = stages.find((x) => q.y >= x.y - 2 && q.y <= x.y + x.h + 2);
      return hit ? { index: hit.index } : null;
    };
  };
  return (
    <ChartFrame
      {...p} aspect={clamp(6 / Math.max(1, data().length), 1.1, 2.4)} maxWidth={640} draw={draw} selection={selection} scrub
      hasData={() => data().some((d) => isNum(d.value) && d.value > 0)}
    />
  );
};

// ---- radial bars

export interface RadialBarChartProps extends ChartProps {
  /** one ring each, from the outside in */
  data: MaybeSignal<Slice[]>;
  /** the value of a whole ring, default the largest value */
  max?: number;
  /** degrees of a whole ring, default 270: the names are in the space that is left */
  sweep?: number;
  /** the empty middle, a share of the radius; default 0.3 */
  inner?: number;
}

/** Values as rings around one centre (goals, shares of a whole), named at their start. */
export const RadialBarChart = (p: RadialBarChartProps) => {
  const data = () => val(p.data);
  const { hidden, toggle } = useHidden();
  const selection = useSelection(p);
  const format = p.formatValue ?? ((v: number) => chartNumber(v));
  const color = (i: number) => chartColor(i, data()[i].color, p.colors);
  const sweep = clamp(p.sweep ?? 270, 90, 360);
  // with a whole circle there is no room for the names: a legend
  const names = sweep <= 300;
  const draw = (f: Frame) => {
    const { ctx, width, height, fontSize, c } = f;
    const items = data();
    const visible = items.map((_, i) => i).filter((i) => !hidden().has(i));
    const max = p.max ?? Math.max(1e-9, ...visible.map((i) => (isNum(items[i].value) ? items[i].value : 0)));
    const [cx, cy] = [width / 2, height / 2];
    const radius = Math.max(10, Math.min(width, height) / 2 - 4);
    const list = rings(visible.length, radius, radius * clamp(p.inner ?? 0.3, 0, 0.9));
    const chosen = selection.selected()?.index ?? -1;
    ctx.lineCap = 'round';
    visible.forEach((i, k) => {
      const { r, width: w } = list[k];
      const own = color(i);
      ctx.lineWidth = w;
      ctx.strokeStyle = withAlpha(own, theme().mode === 'dark' ? 0.22 : 0.14);
      ctx.beginPath();
      ctx.arc(cx, cy, r, radians(0), radians(sweep));
      ctx.stroke();
      const part = clamp((items[i].value || 0) / max, 0, 1) * f.progress;
      if (part > 0) {
        ctx.strokeStyle = chosen >= 0 && chosen !== i ? blendColor(own, c.bgElevated, 0.45) : own;
        ctx.beginPath();
        ctx.arc(cx, cy, r, radians(0), radians(Math.max(0.5, sweep * part)));
        ctx.stroke();
      }
      if (names) {
        const s = p.showValues ? `${items[i].label} ${format(items[i].value)}` : items[i].label;
        text(f, fit(f, s, Math.max(20, cx - 12)), cx - 8, cy - r, { align: 'right', size: clamp(w * 0.62, 9, fontSize + 1), color: i === chosen ? c.text : c.textSecondary, bold: i === chosen });
      }
    });
    if (chosen >= 0 && !hidden().has(chosen)) {
      const k = visible.indexOf(chosen);
      tooltip(f, { x: cx, y: cy - list[k].r }, items[chosen].label, [{ color: color(chosen), text: `${format(items[chosen].value)} (${formatPercent((items[chosen].value || 0) / max)})` }]);
    }
    return (q: Point) => {
      const at = toPolar(cx, cy, q);
      const k = list.findIndex((x) => Math.abs(at.r - x.r) <= x.step / 2);
      return k >= 0 ? { index: visible[k] } : null;
    };
  };
  return (
    <ChartFrame
      {...p} aspect={1.25} maxWidth={420} draw={draw} selection={selection} onLegend={toggle}
      hasData={() => data().some((d) => isNum(d.value) && d.value > 0)}
      legendItems={(p.legend ?? !names) ? () => data().map((d, i) => ({ label: d.label, color: color(i), hidden: hidden().has(i) })) : undefined}
    />
  );
};

// ---- a list of bars

export interface BarsListItem {
  label: string;
  value: number;
  color?: string;
  icon?: IconName;
}
export interface BarsListProps {
  data: MaybeSignal<readonly BarsListItem[]>;
  /** the value of a whole bar, default the largest */
  max?: number;
  /** the largest first, default true */
  sort?: boolean;
  formatValue?: (v: number) => string;
  /** of all bars, default the first color of the charts */
  color?: string;
  /** over the labels and the values */
  labelTitle?: Str;
  valueTitle?: Str;
  /** height of a bar, default 32 */
  barHeight?: number;
  onPress?: (item: BarsListItem, index: number) => void;
  style?: Style<ViewStyle>;
  testID?: string;
}

/** Labels in bars as long as their values, with the values at the right: pages visited, sources, countries. */
export const BarsList = (p: BarsListProps) => {
  const format = p.formatValue ?? ((v: number) => chartNumber(v));
  const items = () => {
    const list = val(p.data).map((item, index) => ({ item, index }));
    return p.sort === false ? list : list.sort((a, b) => (b.item.value || 0) - (a.item.value || 0));
  };
  const max = () => p.max ?? Math.max(1e-9, ...val(p.data).map((d) => d.value || 0));
  const h = p.barHeight ?? 32;
  return (
    <View testID={p.testID} style={{ gap: 6, ...p.style }}>
      {(p.labelTitle || p.valueTitle) && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 2 }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: col('textSecondary') }}>{p.labelTitle ?? ''}</Text>
          <Text style={{ fontSize: 12, fontWeight: '600', color: col('textSecondary') }}>{p.valueTitle ?? ''}</Text>
        </View>
      )}
      {() =>
        items().map(({ item, index }, i) => {
          const own = () => chartColor(0, item.color ?? p.color);
          const part = clamp((item.value || 0) / max(), 0, 1);
          return (
            <View testID={p.testID && `${p.testID}-${i}`} feedback={!!p.onPress} onPress={p.onPress && (() => p.onPress!(item, index))} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, height: h, justifyContent: 'center' }}>
                <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.round(part * 1000) / 10}%`, minWidth: 3, borderRadius: 6, backgroundColor: () => withAlpha(own(), theme().mode === 'dark' ? 0.4 : 0.22) }} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10 }}>
                  {item.icon && <Icon name={item.icon} size={15} color={col('textSecondary')} />}
                  <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 14, color: col('text') }}>{item.label}</Text>
                </View>
              </View>
              <Text testID={p.testID && `${p.testID}-${i}-value`} style={{ minWidth: 36, textAlign: 'right', fontSize: 14, fontWeight: '600', color: col('text') }}>{format(item.value)}</Text>
            </View>
          );
        })
      }
    </View>
  );
};
