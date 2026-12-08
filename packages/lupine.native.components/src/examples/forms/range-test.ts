import { formatDate } from '../../pickers';
import { check, click, exists, openGroup, shot, showDemo, text, until } from '../tester';

const f = (m: number, d: number) => formatDate(new Date(2026, m, d));

export const testPickersMore = async () => {
  await openGroup('pickers');
  await showDemo('date-range');

  // ---- DateRangePicker
  check('DateRangePicker: the value', text('range-text'), `${f(2, 5)} – ${f(2, 8)}`);
  await click('range', 500);
  check('DateRangePicker: a sheet', await until(() => exists('range-calendar-10'), 2000), true);
  await click('range-calendar-10');
  check('DateRangePicker: the start', text('range-sheet-value').startsWith(`${f(2, 10)} – `));
  await click('range-calendar-14');
  check('DateRangePicker: the end', text('range-sheet-value'), `${f(2, 10)} – ${f(2, 14)}`);
  await shot('date-range-sheet', 300);
  await click('range-sheet-done', 500);
  check('DateRangePicker: chosen', text('range-text'), `${f(2, 10)} – ${f(2, 14)}`);
  await click('range', 500);
  await until(() => exists('range-calendar-20'), 2000);
  await click('range-calendar-20');
  await click('range-sheet-cancel', 500);
  check('DateRangePicker: cancelled', text('range-text'), `${f(2, 10)} – ${f(2, 14)}`);

  // min (March 3), max (April 20), no weekends; it opens in April (today is later than max)
  await click('range-limits', 500);
  await until(() => exists('range-limits-calendar-previous'), 2000);
  await click('range-limits-calendar-previous', 150);
  const empty = text('range-limits-sheet-value');
  await click('range-limits-calendar-2'); // before min
  await click('range-limits-calendar-7'); // a Saturday
  check('DateRangePicker: days that cannot be chosen', text('range-limits-sheet-value'), empty);
  await click('range-limits-calendar-4');
  await click('range-limits-calendar-6');
  await click('range-limits-sheet-done', 500);
  check('DateRangePicker: format, separator', text('range-limits-text'), '3/4 → 3/6');

  // ---- RangeCalendar
  check('RangeCalendar', text('rcal-value'), `${f(10, 10)} – ${f(10, 13)}`);
  await click('rcal-3');
  check('RangeCalendar: the start', text('rcal-value'), `${f(10, 3)} – …`);
  await click('rcal-9');
  check('RangeCalendar: the end', text('rcal-value'), `${f(10, 3)} – ${f(10, 9)}`);
  await click('rcal-20');
  check('RangeCalendar: a disabled day', text('rcal-value'), `${f(10, 3)} – ${f(10, 9)}`);
  await click('rcal-25');
  await click('rcal-21');
  check('RangeCalendar: an earlier end changes places', text('rcal-value'), `${f(10, 21)} – ${f(10, 25)}`);
  await shot('range-calendar', 300);
  await click('rcal-preset-0', 150);
  const today = formatDate(new Date());
  check('RangeCalendar: a preset (today)', text('rcal-value'), `${today} – ${today}`);
};
