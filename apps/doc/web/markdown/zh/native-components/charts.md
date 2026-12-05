---
title: 图表
---

# 图表

画在 `Canvas` 上，颜色跟随明暗主题，点击或滑动显示数值，图例可以开关一组数据。数据是 signal 时自动更新。

```tsx
import { createSignal } from 'lupine.native.core';
import { AreaChart, BarChart, ChartData, ColumnChart, DonutChart, formatCompact, Gauge, HeatMap, LineChart, PieChart, RadarChart, ScatterChart, Sparkline } from 'lupine.native.components/charts';

const Charts = () => {
  const [data] = createSignal<ChartData>({
    categories: ['Q1', 'Q2', 'Q3', 'Q4'],
    series: [
      { name: '今年', values: [12, 19, null, 24] },
      { name: '去年', values: [10, 14, 13, 18] },
    ],
  });
  const slices = [{ label: 'A', value: 30 }, { label: 'B', value: 70 }];
  return (
    <>
      <LineChart title='销售' data={data} height={220} curved formatValue={(v) => formatCompact(v)} onSelect={(index) => console.log(index)} />
      <AreaChart data={data} stacked />
      <ColumnChart data={data} showValues />
      <BarChart data={data} />
      <PieChart data={slices} labels='percent' />
      <DonutChart data={slices} centerLabel='合计' />
      <Gauge value={72} min={0} max={100} label='km/h' bands={[{ to: 60, color: '#00b894' }, { to: 100, color: '#f47230' }]} needle />
      <RadarChart data={data} max={30} />
      <ScatterChart data={[{ name: 'A', points: [{ x: 1, y: 2, size: 4 }, { x: 3, y: 1 }] }]} xLabel='x' yLabel='y' />
      <HeatMap rows={['Mo', 'Tu']} columns={['1', '2', '3']} values={[[1, 2, 3], [4, 5, 6]]} />
      <Sparkline values={[1, 4, 2, 6]} kind='area' width={120} height={32} />
    </>
  );
};
```

共有：`title height aspectRatio colors legend showValues interactive formatValue onSelect animate`。自己的颜色：`setChartPalette({ light, dark })`。

带 `onChange` 的 `Gauge` 是一个旋钮：点或拖动来设置值（`step`，默认 1）：`<Gauge value={volume} min={0} max={100} onChange={setVolume} needle />`。
