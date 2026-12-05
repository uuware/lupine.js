---
title: Charts
---

# Charts

Painted on a `Canvas`, in colors for light and dark. A touch shows the values, the legend switches series. If the data is a signal, the chart follows it.

```tsx
import { createSignal } from 'lupine.native.core';
import { AreaChart, BarChart, ChartData, ColumnChart, DonutChart, formatCompact, Gauge, HeatMap, LineChart, PieChart, RadarChart, ScatterChart, Sparkline } from 'lupine.native.components/charts';

const Charts = () => {
  const [data] = createSignal<ChartData>({
    categories: ['Q1', 'Q2', 'Q3', 'Q4'],
    series: [
      { name: 'This year', values: [12, 19, null, 24] },
      { name: 'Last year', values: [10, 14, 13, 18] },
    ],
  });
  const slices = [{ label: 'A', value: 30 }, { label: 'B', value: 70 }];
  return (
    <>
      <LineChart title='Sales' data={data} height={220} curved formatValue={(v) => formatCompact(v)} onSelect={(index) => console.log(index)} />
      <AreaChart data={data} stacked />
      <ColumnChart data={data} showValues />
      <BarChart data={data} />
      <PieChart data={slices} labels='percent' />
      <DonutChart data={slices} centerLabel='Total' />
      <Gauge value={72} min={0} max={100} label='km/h' bands={[{ to: 60, color: '#00b894' }, { to: 100, color: '#f47230' }]} needle />
      <RadarChart data={data} max={30} />
      <ScatterChart data={[{ name: 'A', points: [{ x: 1, y: 2, size: 4 }, { x: 3, y: 1 }] }]} xLabel='x' yLabel='y' />
      <HeatMap rows={['Mo', 'Tu']} columns={['1', '2', '3']} values={[[1, 2, 3], [4, 5, 6]]} />
      <Sparkline values={[1, 4, 2, 6]} kind='area' width={120} height={32} />
    </>
  );
};
```

All have `title height aspectRatio colors legend showValues interactive formatValue onSelect animate`. For colors of your own: `setChartPalette({ light, dark })`.

`Gauge` with `onChange` is a dial: touch or drag it to set the value (`step`, default 1): `<Gauge value={volume} min={0} max={100} onChange={setVolume} needle />`.
