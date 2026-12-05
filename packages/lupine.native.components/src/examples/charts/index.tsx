import { createSignal, View } from 'lupine.native.core';
import { Button, T } from '../../index';
import { AreaChart, BarChart, ChartData, ColumnChart, DonutChart, Gauge, HeatMap, LineChart, PieChart, RadarChart, ScatterChart, Sparkline } from '../../charts';
import type { Example } from '../types';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const sales: ChartData = {
  categories: months,
  series: [
    { name: 'Tickets', values: [32, 41, 38, 55, 62, 78, 91, 88, 70, 59, 44, 51] },
    { name: 'Records', values: [21, 25, null, 30, 34, 29, 36, 41, 45, 40, 52, 66] },
  ],
};
const quarters: ChartData = {
  categories: ['Q1', 'Q2', 'Q3', 'Q4'],
  series: [
    { name: 'North', values: [12000, 15500, 18200, 14100] },
    { name: 'South', values: [9000, 11200, 9800, 16400] },
    { name: 'Export', values: [4000, -2500, 6100, 7200] },
  ],
};
const noise = (n: number) => {
  let v = 50;
  let seed = 7;
  return Array.from({ length: n }, () => (v += ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 4));
};
const long = noise(20000);

const Lines = () => {
  const [value, setValue] = createSignal('');
  return (
    <>
      <LineChart testID='line' title='Sold per month' data={sales} curved onSelect={(i) => setValue(i === null ? '' : months[i])} />
      <T kind='caption' testID='line-value'>{value}</T>
      <AreaChart data={sales} stacked height={170} points={false} curved />
    </>
  );
};
const Long = () => <LineChart testID='long-line' data={{ categories: long.map((_, i) => String(i)), series: [{ name: 'Value', values: long }] }} height={180} />;
const Columns = () => (
  <>
    <ColumnChart testID='column' title='Grouped' data={quarters} />
    <ColumnChart title='Stacked' data={quarters} stacked />
    <BarChart title='To the right' showValues data={{ categories: ['Banjo', 'Viola', 'Violoncello', 'Double bass with a long name'], series: [{ name: 'Players', values: [30, 12, 10, 8] }] }} />
  </>
);
const Round = () => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
    {[
      <PieChart testID='pie' data={[{ label: 'Rent', value: 42 }, { label: 'Food', value: 25 }, { label: 'Travel', value: 18 }, { label: 'Other', value: 15 }]} />,
      <DonutChart centerLabel='hours' data={[{ label: 'Practice', value: 22 }, { label: 'Lessons', value: 8 }, { label: 'Concerts', value: 5 }]} />,
    ].map((chart) => <View style={{ flexGrow: 1, width: 240 }}>{chart}</View>)}
  </View>
);
const Gauges = () => {
  const [v, setV] = createSignal(62);
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {[
          <Gauge value={v} label='Battery' />,
          <Gauge value={v} needle label='km/h' sweep={220} max={120} bands={[{ to: 50, color: '#00b894' }, { to: 90, color: '#f2a600' }, { to: 120, color: '#ec4647' }]} />,
        ].map((chart) => <View style={{ flexGrow: 1, width: 180 }}>{chart}</View>)}
      </View>
      <Button title='Another value' size='small' style={{ alignSelf: 'flex-start' }} onPress={() => setV((v() * 7 + 13) % 100)} />
    </>
  );
};
/** a gauge that a finger sets: a dial, and with sweep 359 an angle */
const Dials = () => {
  const [volume, setVolume] = createSignal(30);
  const [angle, setAngle] = createSignal(90);
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <View style={{ flexGrow: 1, width: 180 }}>
          <Gauge testID='dial' value={volume} onChange={setVolume} label='Volume' />
        </View>
        <View style={{ flexGrow: 1, width: 180 }}>
          <Gauge testID='angle' value={angle} onChange={setAngle} min={0} max={360} sweep={359} step={5} needle label='Angle' formatValue={(v) => `${v}°`} />
        </View>
      </View>
      <T kind='caption' testID='dial-value'>{() => `${volume()} ${angle()}`}</T>
    </>
  );
};
const Radar = () => <RadarChart testID='radar' data={{ categories: ['Tone', 'Rhythm', 'Reading', 'Memory', 'Speed', 'Style'], series: [{ name: 'This year', values: [8, 6, 9, 7, 5, 8] }, { name: 'Last year', values: [5, 6, 6, 4, 6, 5] }] }} />;
const Scatter = () => (
  <>
    <ScatterChart testID='scatter' xLabel='Height' yLabel='Weight' data={['A', 'B'].map((name, k) => ({ name, points: noise(40).map((v, i) => ({ x: 150 + i + (k ? 8 : 0), y: v + i * 0.6 - k * 8 })) }))} />
    <ScatterChart title='Bubbles' data={[{ name: 'Cities', points: [{ x: 10, y: 40, size: 9, label: 'Paris' }, { x: 25, y: 62, size: 14, label: 'Tokyo' }, { x: 38, y: 30, size: 4, label: 'Berlin' }, { x: 47, y: 55, size: 8, label: 'New York' }] }]} />
  </>
);
const Heat = () => (
  <>
    <HeatMap testID='heat' title='Practice' rows={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']} columns={Array.from({ length: 14 }, (_, i) => String(i + 8))} values={Array.from({ length: 7 }, (_, r) => Array.from({ length: 14 }, (_, c) => Math.round(Math.abs(Math.sin(r * 1.3 + c * 0.7)) * 60)))} cellHeight={22} />
    <HeatMap title='Around zero' diverging showValues rows={['A', 'B', 'C']} columns={['v', 'w', 'x', 'y', 'z']} values={[[-8, -3, 0, 2, 6], [4, 9, -2, null, -6], [0, 1, 2, -4, -9]]} cellHeight={34} />
  </>
);
const Sparks = () => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 20, alignItems: 'center' }}>
    <Sparkline values={noise(24)} />
    <Sparkline kind='area' values={noise(30)} color='#00b894' />
    <Sparkline kind='column' values={noise(12).map((v) => v - 44)} color='#6a4ce2' />
  </View>
);
const Empty = () => <LineChart testID='none' data={{ categories: [], series: [] }} />;

export const charts: Example[] = [
  { id: 'line', title: 'LineChart, AreaChart', render: Lines },
  { id: 'long-line', title: 'LineChart: 20000 values', render: Long },
  { id: 'column', title: 'ColumnChart, BarChart', render: Columns },
  { id: 'round', title: 'PieChart, DonutChart', render: Round },
  { id: 'gauge', title: 'Gauge', render: Gauges },
  {
    id: 'dial', title: 'Gauge: onChange, an angle', render: Dials,
    test: async (t) => {
      // a tap at the top: the middle of each
      for (const id of ['dial-canvas', 'angle-canvas']) {
        const w = Number(t.act(id, 'width'));
        t.touch(id, 'start', w / 2, 3);
        t.touch(id, 'end', w / 2, 3);
        await t.sleep(100);
      }
      t.check('Gauge: onChange (the top: the middle)', t.text('dial-value'), '50 180');
    },
  },
  { id: 'radar', title: 'RadarChart', render: Radar },
  { id: 'scatter', title: 'ScatterChart', render: Scatter },
  { id: 'heat', title: 'HeatMap', render: Heat },
  { id: 'spark', title: 'Sparkline', render: Sparks },
  { id: 'empty', title: 'No data', render: Empty },
];
