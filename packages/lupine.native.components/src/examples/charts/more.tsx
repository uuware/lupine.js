import { createSignal, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { T } from '../../index';
import { BarsList, CompositeChart, FunnelChart, RadialBarChart } from '../../charts';
import type { Example } from '../types';

const Composite = () => {
  const [value, setValue] = createSignal('');
  return (
    <>
      <CompositeChart
        testID='composite' title='Orders and visits' onSelect={(i) => setValue(i === null ? '' : String(i))}
        data={{
          categories: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
          series: [
            { name: 'Orders', kind: 'column', values: [42, 51, 38, 64, 72, 95, 81] },
            { name: 'Returns', kind: 'column', values: [6, 9, 4, 8, 11, 14, 10] },
            { name: 'Visits (×10)', kind: 'line', values: [55, 62, 49, 71, 80, 104, 92] },
          ],
        }}
      />
      <T kind='caption' testID='composite-value'>{value}</T>
      <CompositeChart
        title='Stacked, with an area' stacked height={180} curved
        data={{ categories: ['Q1', 'Q2', 'Q3', 'Q4'], series: [{ name: 'Target', kind: 'area', values: [30, 40, 45, 60] }, { name: 'Shop', kind: 'column', values: [12, 18, 20, 26] }, { name: 'Online', kind: 'column', values: [14, 19, 27, 31] }] }}
      />
    </>
  );
};

const Funnel = () => {
  const stages = [{ label: 'Visits', value: 12400 }, { label: 'Product page', value: 7300 }, { label: 'Cart', value: 2900 }, { label: 'Checkout', value: 1500 }, { label: 'Paid', value: 1180 }];
  return (
    <>
      <FunnelChart testID='funnel' title='Sales funnel' data={stages} />
      <FunnelChart shape='bars' height={150} data={stages.slice(0, 3)} />
    </>
  );
};

const Radial = () => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
    <View style={{ flexGrow: 1, width: 240 }}>
      <RadialBarChart testID='radial' title='Goals' max={100} showValues formatValue={(v) => `${v}%`} data={[{ label: 'Move', value: 82 }, { label: 'Exercise', value: 64 }, { label: 'Stand', value: 45 }, { label: 'Sleep', value: 91 }]} />
    </View>
    <View style={{ flexGrow: 1, width: 240 }}>
      <RadialBarChart sweep={360} inner={0.45} data={[{ label: 'Disk', value: 71 }, { label: 'Memory', value: 48 }, { label: 'CPU', value: 23 }]} max={100} />
    </View>
  </View>
);

const List = () => {
  const [picked, setPicked] = createSignal('');
  return (
    <>
      <BarsList
        testID='bars' labelTitle='Page' valueTitle='Visits' onPress={(item) => setPicked(item.label)}
        data={[{ label: '/home', value: 4820, icon: icons.home }, { label: '/pricing', value: 1290, icon: icons.tag }, { label: '/docs/getting-started', value: 2670, icon: icons.book }, { label: '/blog', value: 760, icon: icons.newspaper }]}
      />
      <T kind='caption' testID='bars-value'>{picked}</T>
      <BarsList sort={false} color='#00b894' formatValue={(v) => `${v}%`} max={100} data={[{ label: 'Chrome', value: 64 }, { label: 'Safari', value: 19 }, { label: 'Firefox', value: 7 }]} />
    </>
  );
};

export const chartsMore: Example[] = [
  { id: 'composite', title: 'CompositeChart: columns and lines', render: Composite },
  { id: 'funnel', title: 'FunnelChart', render: Funnel },
  { id: 'radial', title: 'RadialBarChart', render: Radial },
  { id: 'bars-list', title: 'BarsList', render: List },
];
