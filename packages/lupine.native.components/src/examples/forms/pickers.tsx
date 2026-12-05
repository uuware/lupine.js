import { createSignal } from 'lupine.native.core';
import { Calendar, Cascader, CascaderOption, ColorField, ColorPicker, DatePicker, DateTimePicker, DateWheels, formatDate, Picker, T, TimePicker, Wheel, Wheels } from '../../index';
import type { Example } from '../types';

const WheelDemo = () => {
  const [v, setV] = createSignal(5);
  return (
    <>
      <Wheels><Wheel testID='wheel' width={120} options={Array.from({ length: 40 }, (_, i) => i)} value={v} onChange={setV} /></Wheels>
      <T kind='caption' testID='wheel-value'>{v}</T>
    </>
  );
};

const PickerDemo = () => {
  const [v, setV] = createSignal<readonly string[]>(['M', 'blue']);
  return <Picker testID='picker' label='Picker' columns={[['S', 'M', 'L'], ([size]) => (size === 'L' ? ['black'] : ['red', 'green', 'blue', 'black'])]} value={v} onChange={setV} separator=', ' />;
};

const Dates = () => {
  const [d, setD] = createSignal<Date | null>(new Date(2026, 2, 5, 9, 30));
  return (
    <>
      <DatePicker testID='date' label='DatePicker' value={d} onChange={setD} />
      <TimePicker testID='time' label='TimePicker' value={d} onChange={setD} minuteStep={5} />
      <DateTimePicker testID='datetime' label='DateTimePicker' value={d} onChange={setD} />
    </>
  );
};

const Inline = () => {
  const [d, setD] = createSignal(new Date(2026, 0, 31));
  return (
    <>
      <DateWheels testID='inline' value={d} onChange={setD} />
      <T kind='caption' testID='inline-value'>{() => formatDate(d())}</T>
    </>
  );
};

const CalendarDemo = () => {
  const [d, setD] = createSignal<Date | null>(new Date(2026, 10, 18));
  return (
    <>
      <Calendar testID='calendar' value={d} onChange={setD} weekStart={1} min={new Date(2026, 10, 3)} marked={(x) => x.getDate() % 9 === 0} />
      <T kind='caption' testID='calendar-value'>{() => (d() ? formatDate(d()!) : '')}</T>
    </>
  );
};

const Colors = () => {
  const [c, setC] = createSignal('#1e88e5');
  return (
    <>
      <ColorPicker testID='color' alpha value={c} onChange={setC} />
      <ColorField testID='color-field' label='ColorField' value={c} onChange={setC} />
    </>
  );
};

const places: CascaderOption<string>[] = [
  { label: '浙江', value: 'zj', children: [{ label: '杭州', value: 'hz', children: [{ label: '西湖区', value: 'xh' }, { label: '余杭区', value: 'yh' }] }, { label: '宁波', value: 'nb', children: [{ label: '海曙区', value: 'hs' }] }] },
  { label: '東京都', value: 'tk', children: [{ label: '渋谷区', value: 'sb' }, { label: '新宿区', value: 'sj' }] },
  { label: 'loaded later', value: 'later' },
];
const CascaderDemo = () => {
  const [v, setV] = createSignal<readonly string[]>(['zj', 'hz', 'xh']);
  const load = async (path: string[]) => {
    await new Promise((done) => setTimeout(done, 600));
    return path.length < 2 ? ['one', 'two'].map((x) => ({ label: `${path[path.length - 1]} ${x}`, value: x })) : [];
  };
  return <Cascader testID='cascader' label='Cascader' options={places} value={v} onChange={setV} load={load} />;
};

export const pickers: Example[] = [
  { id: 'wheel', title: 'Wheel', render: WheelDemo },
  { id: 'picker', title: 'Picker', render: PickerDemo },
  { id: 'dates', title: 'DatePicker, TimePicker, DateTimePicker', render: Dates },
  { id: 'datewheels', title: 'DateWheels', render: Inline },
  { id: 'calendar', title: 'Calendar', render: CalendarDemo },
  { id: 'cascader', title: 'Cascader', render: CascaderDemo },
  { id: 'color', title: 'ColorPicker, ColorField', render: Colors },
];
