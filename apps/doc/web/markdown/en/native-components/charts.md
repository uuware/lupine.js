---
title: Charts
---

# Charts

Charts are painted on a `Canvas`, in colors that suit light and dark themes. A touch shows the values, the legend switches series on and off, and when the data is a signal the chart follows it.

```tsx
import { createSignal } from 'lupine.native.core';
import { AreaChart, BarChart, ChartData, ColumnChart, formatCompact, LineChart } from 'lupine.native.components/charts';

export const Sales = () => {
  const [data] = createSignal<ChartData>({
    categories: ['Q1', 'Q2', 'Q3', 'Q4'],
    series: [
      { name: 'This year', values: [12000, 19000, null, 24000] }, // null: a gap
      { name: 'Last year', values: [10000, 14000, 13000, 18000] },
    ],
  });
  return (
    <>
      <LineChart title='Sales' data={data} height={220} curved formatValue={(v) => formatCompact(v)} onSelect={(index) => console.log(index)} />
      <AreaChart data={data} stacked />
      <ColumnChart data={data} showValues />
      <BarChart data={data} />
    </>
  );
};
```

<img src="/lupine.js/assets/doc/demo/line.png" width="240" alt="LineChart, AreaChart"> <img src="/lupine.js/assets/doc/demo/column.png" width="240" alt="ColumnChart, BarChart"> <img src="/lupine.js/assets/doc/demo/round.png" width="240" alt="PieChart, DonutChart"> <img src="/lupine.js/assets/doc/demo/gauge.png" width="240" alt="Gauge">

## All charts

| Chart | Data and own props |
| --- | --- |
| `LineChart` `AreaChart` `ColumnChart` `BarChart` | `data: { categories, series: { name, values, color? }[] }`; `stacked`, `curved`, `points`, `grid`, `zero`, `min`, `max`, `ticks`, `formatAxis` |
| `PieChart` `DonutChart` | `data: { label, value, color? }[]`; `labels` (`'percent'`, `'value'`, `'none'`), `inner`, `centerValue`, `centerLabel`, `startAngle` |
| `Gauge` | `value`, `min`, `max`, `label`, `color`, `bands: { to, color }[]`, `sweep` (240°), `needle`, `onChange`, `step` |
| `RadarChart` | `data` as a line chart (at least 3 categories: the axes); `max`, `levels`, `axis` |
| `ScatterChart` | `data: { name, points: { x, y, size?, label? }[], color? }[]`; `xLabel`, `yLabel`, `zero`, `ticks`, `radius` (bubbles with `size`) |
| `HeatMap` | `rows`, `columns`, `values[row][column]`; `min`, `max`, `color`, `diverging`, `cellHeight` |
| `Sparkline` | `values`, `kind` (`'line'`, `'area'`, `'column'`), `color`, `width`, `height`: a small chart without axes |

Every chart except `Sparkline` also takes:

| Prop | Meaning |
| --- | --- |
| `title` | above the chart |
| `height` / `aspectRatio` | its size |
| `colors` | the colors of the series |
| `legend` | default: with two or more series |
| `showValues` | numbers at the marks |
| `interactive` | a touch shows the values (default `true`) |
| `formatValue` | how numbers are written |
| `onSelect(index, series?)` | what was touched; `null` when nothing is |
| `animate` | ms of the animation at the start, 0 for none |
| `empty` | the text without data |
| `fontSize` `style` `testID` | |

## Round charts

```tsx
import { createSignal } from 'lupine.native.core';
import { DonutChart, Gauge, PieChart } from 'lupine.native.components/charts';

export const Shares = () => {
  const [volume, setVolume] = createSignal(40);
  const slices = [{ label: 'Rent', value: 900 }, { label: 'Food', value: 400 }, { label: 'Other', value: 300 }];
  return (
    <>
      <PieChart data={slices} labels='percent' />
      <DonutChart data={slices} centerLabel='Total' />
      <Gauge value={72} label='km/h' bands={[{ to: 60, color: '#00b894' }, { to: 100, color: '#f47230' }]} needle />
      <Gauge value={volume} min={0} max={100} onChange={setVolume} needle />
    </>
  );
};
```

With `onChange` a `Gauge` is a dial: touch or drag it to set the value in steps of `step` (default 1). With `sweep={359}` and `max={360}` it sets an angle.

## Scatter, heat map, radar

```tsx
import { HeatMap, RadarChart, ScatterChart, Sparkline } from 'lupine.native.components/charts';

export const More = () => (
  <>
    <ScatterChart data={[{ name: 'A', points: [{ x: 1, y: 2, size: 4 }, { x: 3, y: 1, size: 9 }] }]} xLabel='Price' yLabel='Sales' />
    <HeatMap rows={['Mon', 'Tue']} columns={['8', '12', '16']} values={[[1, 5, 3], [4, 2, 6]]} />
    <RadarChart data={{ categories: ['Speed', 'Power', 'Range'], series: [{ name: 'A', values: [8, 6, 9] }] }} max={10} />
    <Sparkline values={[1, 4, 2, 6, 5]} kind='area' width={120} height={32} />
  </>
);
```

## Colors and numbers

`setChartPalette({ light: [...], dark: [...] })` replaces the eight default colors of the series (chosen to stay apart for color-blind readers). `formatNumber(v, maxDecimals?)` writes 12,345.68, `formatCompact(v)` 15k or 2M, `formatPercent(fraction, decimals?)` 12.5%.

A line chart of thousands of values stays fast: the points are thinned to what the width can show.
