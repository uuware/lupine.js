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
| `CompositeChart` | 数据和折线图相同，每个系列有自己的 `kind`（`'line'` 默认、`'area'`、`'column'`）：柱、线和面积画在同一组分类、同一根数值轴上；`stacked` 让柱子堆叠。也接受折线图的属性 |
| `FunnelChart` | `data: { label, value, color? }[]`（从上到下的各个阶段）；`shape`（`'funnel'`：每段收窄到下一段，`'bars'`：每段的宽度对应它的值），`minWidth`（最窄的一段占最宽一段的比例：0.1） |
| `RadialBarChart` | `data: { label, value, color? }[]`（每项一个圆环，从外到内）；`max`（一整圈代表的值，默认最大值），`sweep`（270°：名称写在剩下的空隙里），`inner`（中间空出的部分，半径的 0.3） |
| `Sparkline` | `values`、`kind`（`'line'`、`'area'`、`'column'`）、`color`、`width`、`height`：没有坐标轴的小图 |

除了 `Sparkline`（以及下文的 `BarsList`），所有图表还接受：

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

## 组合图、漏斗图、环形条图、条形列表

```tsx
import { BarsList, CompositeChart, FunnelChart, RadialBarChart } from 'lupine.native.components/charts';
import * as icons from 'lupine.core/icons';

export const Shop = () => (
  <>
    <CompositeChart
      title='订单和访问量'
      data={{
        categories: ['周一', '周二', '周三', '周四', '周五'],
        series: [
          { name: '订单', kind: 'column', values: [42, 51, 38, 64, 72] },
          { name: '退货', kind: 'column', values: [6, 9, 4, 8, 11] },
          { name: '访问量（×10）', kind: 'line', values: [55, 62, 49, 71, 80] },
        ],
      }}
    />
    <FunnelChart title='销售漏斗' data={[{ label: '访问', value: 12400 }, { label: '加入购物车', value: 2900 }, { label: '已支付', value: 1180 }]} />
    <RadialBarChart title='目标' max={100} showValues formatValue={(v) => `${v}%`} data={[{ label: '活动', value: 82 }, { label: '锻炼', value: 64 }, { label: '睡眠', value: 91 }]} />
    <BarsList
      labelTitle='页面'
      valueTitle='访问量'
      data={[{ label: '/home', value: 4820, icon: icons.home }, { label: '/pricing', value: 1290, icon: icons.tag }, { label: '/blog', value: 760 }]}
      onPress={(item) => console.log(item.label)}
    />
  </>
);
```

`FunnelChart` 的每一段显示它的值和占第一段的比例，点击时显示它占上一段的比例。`BarsList` 不画在画布上：它是一行行标签，标签后面的条形长度对应数值，数值显示在右侧（页面、来源、国家）。它的属性：`data`（`label`、`value`、`color`、`icon`），`max`（一整条代表的值，默认最大值），`sort`（大的在前，默认 true），`formatValue`，`color`（默认图表的第一种颜色），`labelTitle` 和 `valueTitle`（两列的标题），`barHeight`（32），`onPress(item, index)`，`style`。

<img src="/lupine.js/assets/doc/demo/composite-chart.png" width="300" alt="CompositeChart">

## 颜色和数字

`setChartPalette({ light: [...], dark: [...] })` 替换数据系列的八种默认颜色（默认颜色经过挑选，色盲读者也能区分）。`formatCompact(v)` 写成 15k 或 2M，`formatPercent(fraction, decimals?)` 写成 12.5%。

有几千个数值的折线图也很快：数据点会按宽度能显示的数量精简。
