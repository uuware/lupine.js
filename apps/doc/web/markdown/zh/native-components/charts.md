---
title: 图表
---

# 图表

图表画在 `Canvas` 上，配色在浅色和深色主题下都合适。触摸会显示数值，图例可以开关数据系列；数据是 signal 时，图表会跟着变化。

```tsx
import { createSignal } from 'lupine.native.core';
import { AreaChart, BarChart, ChartData, ColumnChart, formatCompact, LineChart } from 'lupine.native.components/charts';

export const Sales = () => {
  const [data] = createSignal<ChartData>({
    categories: ['一季度', '二季度', '三季度', '四季度'],
    series: [
      { name: '今年', values: [12000, 19000, null, 24000] }, // null：断开
      { name: '去年', values: [10000, 14000, 13000, 18000] },
    ],
  });
  return (
    <>
      <LineChart title='销售额' data={data} height={220} curved formatValue={(v) => formatCompact(v)} onSelect={(index) => console.log(index)} />
      <AreaChart data={data} stacked />
      <ColumnChart data={data} showValues />
      <BarChart data={data} />
    </>
  );
};
```

<img src="/lupine.js/assets/doc/demo/line.png" width="240" alt="LineChart, AreaChart"> <img src="/lupine.js/assets/doc/demo/column.png" width="240" alt="ColumnChart, BarChart"> <img src="/lupine.js/assets/doc/demo/round.png" width="240" alt="PieChart, DonutChart"> <img src="/lupine.js/assets/doc/demo/gauge.png" width="240" alt="Gauge">

## 所有图表

| 图表 | 数据和专有属性 |
| --- | --- |
| `LineChart` `AreaChart` `ColumnChart` `BarChart` | `data: { categories, series: { name, values, color? }[] }`；`stacked`、`curved`、`points`、`grid`、`zero`、`min`、`max`、`ticks`、`formatAxis` |
| `PieChart` `DonutChart` | `data: { label, value, color? }[]`；`labels`（`'percent'`、`'value'`、`'none'`）、`inner`、`centerValue`、`centerLabel`、`startAngle` |
| `Gauge` | `value`、`min`、`max`、`label`、`color`、`bands: { to, color }[]`、`sweep`（240°）、`needle`、`onChange`、`step` |
| `RadarChart` | `data` 与折线图相同（至少 3 个分类，即各条轴）；`max`、`levels`、`axis` |
| `ScatterChart` | `data: { name, points: { x, y, size?, label? }[], color? }[]`；`xLabel`、`yLabel`、`zero`、`ticks`、`radius`（带 `size` 时为气泡） |
| `HeatMap` | `rows`、`columns`、`values[row][column]`；`min`、`max`、`color`、`diverging`、`cellHeight` |
| `Sparkline` | `values`、`kind`（`'line'`、`'area'`、`'column'`）、`color`、`width`、`height`：没有坐标轴的小图 |

除了 `Sparkline`，所有图表还接受：

| 属性 | 说明 |
| --- | --- |
| `title` | 图表上方的标题 |
| `height` / `aspectRatio` | 大小 |
| `colors` | 各数据系列的颜色 |
| `legend` | 默认在有两个或以上系列时显示 |
| `showValues` | 在图形上标出数值 |
| `interactive` | 触摸时显示数值（默认 `true`） |
| `formatValue` | 数值的写法 |
| `onSelect(index, series?)` | 被触摸的项；什么都没选时为 `null` |
| `animate` | 开始时动画的毫秒数，0 为不要动画 |
| `empty` | 没有数据时的文字 |
| `fontSize` `style` `testID` | |

## 圆形图表

```tsx
import { createSignal } from 'lupine.native.core';
import { DonutChart, Gauge, PieChart } from 'lupine.native.components/charts';

export const Shares = () => {
  const [volume, setVolume] = createSignal(40);
  const slices = [{ label: '房租', value: 900 }, { label: '餐饮', value: 400 }, { label: '其他', value: 300 }];
  return (
    <>
      <PieChart data={slices} labels='percent' />
      <DonutChart data={slices} centerLabel='合计' />
      <Gauge value={72} label='km/h' bands={[{ to: 60, color: '#00b894' }, { to: 100, color: '#f47230' }]} needle />
      <Gauge value={volume} min={0} max={100} onChange={setVolume} needle />
    </>
  );
};
```

给了 `onChange` 的 `Gauge` 是一个旋钮：触摸或拖动来设置数值，步长为 `step`（默认 1）。设 `sweep={359}` 和 `max={360}` 就可以用来设置角度。

## 散点图、热力图、雷达图

```tsx
import { HeatMap, RadarChart, ScatterChart, Sparkline } from 'lupine.native.components/charts';

export const More = () => (
  <>
    <ScatterChart data={[{ name: 'A', points: [{ x: 1, y: 2, size: 4 }, { x: 3, y: 1, size: 9 }] }]} xLabel='价格' yLabel='销量' />
    <HeatMap rows={['周一', '周二']} columns={['8', '12', '16']} values={[[1, 5, 3], [4, 2, 6]]} />
    <RadarChart data={{ categories: ['速度', '力量', '续航'], series: [{ name: 'A', values: [8, 6, 9] }] }} max={10} />
    <Sparkline values={[1, 4, 2, 6, 5]} kind='area' width={120} height={32} />
  </>
);
```

## 颜色和数字

`setChartPalette({ light: [...], dark: [...] })` 替换数据系列的八种默认颜色（默认颜色经过挑选，色盲读者也能区分）。`formatNumber(v, maxDecimals?)` 写成 12,345.68，`formatCompact(v)` 写成 15k 或 2M，`formatPercent(fraction, decimals?)` 写成 12.5%。

有几千个数值的折线图也很快：数据点会按宽度能显示的数量精简。
