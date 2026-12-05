import { animate, Canvas, CanvasSize, Context2D, Easing, gesture, Show, Style, Text, TouchEvent, View, ViewStyle } from 'lupine.native.core';
import { createSignal } from 'lupine.core';
import { col, Str, t, theme } from '../index';
import { Box, placeTooltip, Point } from './geometry';

export interface ChartProps {
  title?: Str;
  height?: number;
  aspectRatio?: number;
  colors?: string[];
  /** default: with two or more series */
  legend?: boolean;
  /** numbers at the marks */
  showValues?: boolean;
  /** touch shows the values, default true */
  interactive?: boolean;
  formatValue?: (v: number) => string;
  onSelect?: (index: number | null, series?: number) => void;
  /** milliseconds of the animation at the start, 0: none */
  animate?: number;
  empty?: Str;
  fontSize?: number;
  style?: Style<ViewStyle>;
  testID?: string;
}

/** Eight hues that remain apart for color-blind readers next to each other, for light and dark pages. */
const palette = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
};
export const setChartPalette = (p: { light: string[]; dark: string[] }) => void Object.assign(palette, p);
export const chartColor = (i: number, own?: string, colors?: string[]) => {
  const list = colors || palette[theme().mode];
  return own || list[i % list.length];
};

export type Selection = { index: number; series?: number } | null;
/** What is touched; again: nothing. */
export const useSelection = (p: ChartProps) => {
  const [selected, set] = createSignal<Selection>(null);
  const same = (a: Selection, b: Selection) => a?.index === b?.index && a?.series === b?.series;
  const select = (s: Selection) => {
    if (same(s, selected())) return;
    set(s);
    p.onSelect?.(s ? s.index : null, s?.series);
  };
  return { selected, select, toggle: (s: Selection) => select(same(s, selected()) ? null : s) };
};

/** Series that are switched off in the legend. */
export const useHidden = () => {
  const [hidden, setHidden] = createSignal<ReadonlySet<number>>(new Set());
  return {
    hidden,
    toggle: (i: number) =>
      setHidden((h) => {
        const next = new Set(h);
        if (!next.delete(i)) next.add(i);
        return next;
      }),
  };
};

/** 0 to 1 at the start. */
const useProgress = (ms = 600) => {
  const [progress, setProgress] = createSignal(ms ? 0 : 1);
  if (ms) animate({ from: 0, to: 1, duration: ms, easing: Easing.easeOut, onUpdate: setProgress });
  return progress;
};

export interface Frame extends CanvasSize {
  ctx: Context2D;
  /** 0 to 1 while the chart appears */
  progress: number;
  fontSize: number;
  c: ReturnType<typeof theme>['c'];
}
export interface LegendItem {
  label: string;
  color: string;
  hidden?: boolean;
}

/**
 * Title, canvas and legend. draw returns what is at a point. tap: touches select (again: nothing); scrub: a finger that
 * moves along selects too.
 */
export const ChartFrame = (
  p: ChartProps & {
    aspect: number;
    maxWidth?: number;
    legendItems?: () => LegendItem[];
    onLegend?: (i: number) => void;
    hasData: () => boolean;
    draw: (f: Frame) => ((p: Point) => Selection) | void;
    selection?: ReturnType<typeof useSelection>;
    scrub?: boolean;
    /** the fingers on the canvas instead of the selection (a gauge that is dragged); grabbed: no scroll view takes them */
    touch?: (e: TouchEvent) => void;
  }
) => {
  const progress = useProgress(p.animate);
  let hit: ((p: Point) => Selection) | void;
  const { selection } = p;
  const on = selection && p.interactive !== false;
  return (
    <View testID={p.testID} style={{ width: '100%', alignSelf: 'center', ...(p.maxWidth ? { maxWidth: p.maxWidth } : null), ...p.style }}>
      {p.title && <Text style={{ fontSize: 15, fontWeight: '600', color: col('text'), textAlign: 'center', marginBottom: 8 }}>{p.title}</Text>}
      <Show
        when={p.hasData}
        fallback={
          <View testID={p.testID && `${p.testID}-empty`} style={{ height: p.height ?? 140, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: col('hover') }}>
            <Text style={{ fontSize: 14, color: col('textTertiary') }}>{p.empty ?? (() => t('ln.empty', 'Nothing here'))}</Text>
          </View>
        }
      >
        <Canvas
          testID={p.testID && `${p.testID}-canvas`}
          style={{ width: '100%', ...(p.height ? { height: p.height } : { aspectRatio: p.aspectRatio ?? p.aspect }) }}
          draw={(ctx, size) => {
            const fontSize = p.fontSize ?? 11;
            ctx.font = `${fontSize}px sans-serif`;
            ctx.lineJoin = ctx.lineCap = 'round';
            hit = p.draw({ ctx, ...size, progress: progress(), fontSize, c: theme().c });
          }}
          grabTouches={!!p.touch}
          onTouch={
            p.touch ||
            (on
              ? gesture({
                  slop: 8,
                  onTap: (q) => selection.toggle(hit?.(q) || null),
                  onPan: p.scrub ? (q) => Math.abs(q.dx) >= Math.abs(q.dy) && selection.select(hit?.(q) || selection.selected()) : undefined,
                })
              : undefined)
          }
        />
      </Show>
      {p.legendItems && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4, marginTop: 8 }}>
          {() =>
            p.legendItems!().map((item, i) => (
              <View testID={p.testID && `${p.testID}-legend-${i}`} feedback={false} onPress={p.onLegend && (() => p.onLegend!(i))} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 3, paddingHorizontal: 6, opacity: item.hidden ? 0.4 : 1 }}>
                <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: item.color }} />
                <Text style={{ fontSize: 12, color: col('textSecondary') }}>{item.label}</Text>
              </View>
            ))
          }
        </View>
      )}
    </View>
  );
};

// ---- pieces

export const text = (f: Frame, s: string, x: number, y: number, o: { align?: 'left' | 'center' | 'right'; color?: string; size?: number; bold?: boolean; middle?: boolean } = {}) => {
  const { ctx } = f;
  ctx.font = `${o.bold ? 'bold ' : ''}${o.size ?? f.fontSize}px sans-serif`;
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = o.middle === false ? 'alphabetic' : 'middle';
  ctx.fillStyle = o.color ?? f.c.textSecondary;
  ctx.fillText(s, x, y);
};
export const textWidth = (f: Frame, s: string, size = f.fontSize, bold = false) => {
  f.ctx.font = `${bold ? 'bold ' : ''}${size}px sans-serif`;
  return f.ctx.measureText(s).width;
};
/** with … at the end if it is too long */
export const fit = (f: Frame, s: string, width: number) => {
  if (textWidth(f, s) <= width) return s;
  const chars = [...s];
  while (chars.length > 1 && textWidth(f, chars.join('') + '…') > width) chars.pop();
  return chars.join('') + '…';
};
export const gridLine = (f: Frame, x0: number, y0: number, x1: number, y1: number, color: string) => {
  f.ctx.strokeStyle = color;
  f.ctx.lineWidth = 1;
  f.ctx.beginPath();
  f.ctx.moveTo(Math.round(x0) + (x0 === x1 ? 0.5 : 0), Math.round(y0) + (y0 === y1 ? 0.5 : 0));
  f.ctx.lineTo(Math.round(x1) + (x0 === x1 ? 0.5 : 0), Math.round(y1) + (y0 === y1 ? 0.5 : 0));
  f.ctx.stroke();
};
export const dot = (f: Frame, x: number, y: number, r: number, color: string, ring = f.c.bgElevated) => {
  f.ctx.fillStyle = ring;
  f.ctx.beginPath();
  f.ctx.arc(x, y, r + 2, 0, Math.PI * 2);
  f.ctx.fill();
  f.ctx.fillStyle = color;
  f.ctx.beginPath();
  f.ctx.arc(x, y, r, 0, Math.PI * 2);
  f.ctx.fill();
};

export const tooltip = (f: Frame, anchor: Point, title: string | undefined, rows: { color?: string; text: string }[], bounds: Box = { x: 0, y: 0, w: f.width, h: f.height }) => {
  const { ctx, fontSize, c } = f;
  const lineHeight = Math.round(fontSize * 1.5);
  const pad = 9;
  const swatch = (r: { color?: string }) => (r.color ? 14 : 0);
  const w = Math.ceil(Math.max(title ? textWidth(f, title, fontSize, true) : 0, ...rows.map((r) => swatch(r) + textWidth(f, r.text)))) + pad * 2;
  const h = (rows.length + (title ? 1 : 0)) * lineHeight + pad * 2 - 4;
  const { x, y } = placeTooltip(anchor, w, h, bounds);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = c.bgElevated;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = c.separator;
  ctx.lineWidth = 1;
  ctx.stroke();
  let at = y + pad - 2 + lineHeight / 2;
  if (title) {
    text(f, title, x + pad, at, { bold: true, color: c.text });
    at += lineHeight;
  }
  for (const r of rows) {
    if (r.color) {
      ctx.fillStyle = r.color;
      ctx.beginPath();
      ctx.roundRect(x + pad, at - 4.5, 9, 9, 2);
      ctx.fill();
    }
    text(f, r.text, x + pad + swatch(r), at, { color: c.text });
    at += lineHeight;
  }
};

