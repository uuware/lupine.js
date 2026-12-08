import { createSignal } from 'lupine.native.core';
import { DateRange, DateRangePicker, RangeCalendar } from '../../date-range';
import { formatDate, T } from '../../index';
import type { Example } from '../types';

const weekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
const show = (r: DateRange | null) => (r?.start ? `${formatDate(r.start)} – ${r.end ? formatDate(r.end) : '…'}` : '');

const DateRangeDemo = () => {
  const [stay, setStay] = createSignal<DateRange | null>({ start: new Date(2026, 2, 5), end: new Date(2026, 2, 8) });
  const [work, setWork] = createSignal<DateRange | null>(null);
  const [inline, setInline] = createSignal<DateRange | null>({ start: new Date(2026, 10, 10), end: new Date(2026, 10, 13) });
  return (
    <>
      <DateRangePicker testID='range' label='DateRangePicker' title='Stay' value={stay} onChange={setStay} presets />
      <DateRangePicker
        testID='range-limits' label='min, max, no weekends' placeholder='Working days in March or April 2026' value={work} onChange={setWork}
        min={new Date(2026, 2, 3)} max={new Date(2026, 3, 20)} disabledDate={weekend} weekStart={1}
        format={(d) => `${d.getMonth() + 1}/${d.getDate()}`} separator=' → '
      />
      <T kind='caption'>RangeCalendar</T>
      <RangeCalendar testID='rcal' value={inline} onChange={setInline} presets disabledDate={(d) => d.getDate() === 20} />
      <T kind='caption' testID='rcal-value'>{() => show(inline())}</T>
    </>
  );
};

export const pickersMore: Example[] = [{ id: 'date-range', title: 'DateRangePicker, RangeCalendar', render: DateRangeDemo }];
