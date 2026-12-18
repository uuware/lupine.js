---
title: Pickers
---

# Pickers

A picker is a field that opens a sheet from the bottom. All of them take `label`, `error`, `hint`, `placeholder`, `title` (of the sheet, default the label), `disabled` and `testID`, like the fields in [Forms](forms).

## Dates and times

```tsx
import { createSignal } from 'lupine.native.core';
import { Calendar, DatePicker, DateTimePicker, formatDate, pickDate, T, TimePicker } from 'lupine.native.components';

export const When = () => {
  const [day, setDay] = createSignal<Date | null>(null);
  return (
    <>
      <DatePicker label='Date' value={day} onChange={setDay} min={new Date(2000, 0, 1)} />
      <TimePicker label='Time' value={day} onChange={setDay} minuteStep={5} />
      <DateTimePicker label='Start' value={day} onChange={setDay} />
      <Calendar value={day} onChange={setDay} weekStart={1} marked={(d) => d.getDate() === 1} />
      <T>{() => (day() ? formatDate(day()!, 'datetime') : '')}</T>
    </>
  );
};

export const ask = async () => {
  const date = await pickDate({ mode: 'datetime', title: 'Start', minuteStep: 15 }); // null if cancelled
  if (date) console.log(formatDate(date, 'datetime'));
};
```

| Name | Meaning |
| --- | --- |
| `DatePicker` `TimePicker` `DateTimePicker` | fields: `value` (`Date \| null`), `onChange`, `min`, `max`, `minuteStep` |
| `pickDate({ value?, mode?, title?, min?, max?, minuteStep? })` | the sheet alone; a `Date`, or `null` |
| `DateWheels` | the wheels inside a page: `value`, `onChange`, `mode` (`'date'`, `'time'`, `'datetime'`), `min`, `max`, `minuteStep` |
| `Calendar` | a month: `value`, `onChange`, `min`, `max`, `weekStart` (0 Sunday, 1 Monday), `marked` (a dot under a day), `marks` (dots, a badge, colors; see below), `disabledDate` (days that can't be chosen), `onMonthChange(year, month)` (another month is shown; 0 is January) |
| `formatDate(date, mode?)` | the date as the pickers show it, in the current language |

The order of year, month and day and the names of months follow the language (texts of the controls, see [Overview](overview)).

<img src="/lupine.js/assets/doc/demo/datewheels.png" width="300" alt="DateWheels"> <img src="/lupine.js/assets/doc/demo/calendar.png" width="300" alt="Calendar">

Marks on the days of a `Calendar`:

```tsx
import { createSignal } from 'lupine.native.core';
import { Calendar, DayMark } from 'lupine.native.components';

const holidays = ['2026-11-3', '2026-11-23'];

export const Events = () => {
  const [day, setDay] = createSignal<Date | null>(new Date(2026, 10, 12));
  const marks = (d: Date): DayMark | null => {
    if (holidays.includes(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`)) return { color: '#e03131', background: 'rgba(224,49,49,0.12)' };
    if (d.getDate() === 5) return { dots: ['#1677ff', '#34c759', '#ff9500'] };
    if (d.getDate() === 10) return { dots: 1, badge: '3' };
    if (d.getDate() === 26) return { disabled: true };
    return null;
  };
  return <Calendar value={day} onChange={setDay} weekStart={1} marks={marks} disabledDate={(d) => d.getDay() === 0} />;
};
```

`marks(day)` returns a `DayMark` or nothing: `dots` (their colors, up to 3, or so many in the primary color), `badge` (a short text at the top right) with `badgeColor` (default the error color), `color` (of the number: a holiday), `background` (behind the number when it isn't chosen) and `disabled`. Like `marked`, it is read again when the signals it reads change.

Two days, a start and an end:

```tsx
import { createSignal } from 'lupine.native.core';
import { DateRange, DateRangePicker, RangeCalendar } from 'lupine.native.components';

const weekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

export const Stay = () => {
  const [stay, setStay] = createSignal<DateRange | null>(null);
  const [work, setWork] = createSignal<DateRange | null>(null);
  return (
    <>
      <DateRangePicker label='Stay' value={stay} onChange={setStay} presets min={new Date()} />
      <DateRangePicker label='Working days' value={work} onChange={setWork} disabledDate={weekend} weekStart={1} format={(d) => `${d.getMonth() + 1}/${d.getDate()}`} separator=' → ' />
      <RangeCalendar value={stay} onChange={setStay} presets />
    </>
  );
};
```

| Name | Meaning |
| --- | --- |
| `DateRangePicker` | a field that opens a month in a sheet: `value` (`{ start, end }` or `null`), `onChange` (when Done is pressed; a start alone is a range of one day), `min`, `max`, `disabledDate`, `weekStart`, `presets`, `format` (a day as text, default `formatDate`), `separator` (`' – '`) |
| `RangeCalendar` | the month inside a page: `value`, `onChange` (after each tap: first the start with the end `null`, then both), `min`, `max`, `disabledDate`, `weekStart`, `presets` |
| `presets` | `true`: buttons above the month for Today, Yesterday, Last 7 days, Last 30 days, This month and Last month; or your own `{ label, range: () => ({ start, end }) }[]` |
| `presetRanges`, `pickRange`, `rangeDay`, `clampRange`, `sameRange` | what the calendar computes with, for calendars of your own |

The first tap is the start, the second the end (an earlier day: they change places), the next one starts again. Days of `disabledDate` can't be tapped, but a range may go over them. A `DateRange` is two days at midnight.

<img src="/lupine.js/assets/doc/demo/date-range.png" width="300" alt="DateRangePicker">

## Months, quarters, years

```tsx
import { createSignal } from 'lupine.native.core';
import { MonthGrid, MonthPicker, QuarterPicker, YearPicker } from 'lupine.native.components';

export const Report = () => {
  const [month, setMonth] = createSignal<Date | null>(new Date(2026, 2, 1));
  const [quarter, setQuarter] = createSignal<Date | null>(null);
  const [year, setYear] = createSignal<Date | null>(null);
  return (
    <>
      <MonthPicker label='Month' value={month} onChange={setMonth} />
      <QuarterPicker label='Quarter' value={quarter} onChange={setQuarter} />
      <YearPicker label='Year' value={year} onChange={setYear} min={new Date(2000, 0, 1)} max={new Date(2030, 11, 31)} />
      <MonthGrid value={month} onChange={setMonth} min={new Date(2026, 3, 1)} />
    </>
  );
};
```

| Name | Meaning |
| --- | --- |
| `MonthPicker` `QuarterPicker` `YearPicker` | fields that open the grid in a sheet: `value` (`Date \| null`), `onChange`, `min`, `max` |
| `MonthGrid` `QuarterGrid` `YearGrid` | the grid inside a page: the 12 months of a year, its 4 quarters, or 12 years at a time |
| `PeriodGrid` | the same with `kind` (`'month'`, `'quarter'`, `'year'`) |
| `formatPeriod(date, kind)`, `periodOf(date, kind)` | "March 2026", "Q1 2026"; the first day of the period and of the next one |

The value is the first day of the period. Periods that end before `min` or start after `max` can't be chosen.

## Wheels

```tsx
import { createSignal } from 'lupine.native.core';
import { Picker, Wheel, Wheels } from 'lupine.native.components';

const sizes = ['S', 'M', 'L'];

export const Size = () => {
  const [size, setSize] = createSignal('M');
  const [both, setBoth] = createSignal<readonly string[]>(['M', 'red']);
  return (
    <>
      <Wheels>
        <Wheel options={sizes} value={size} onChange={setSize} />
      </Wheels>
      <Picker label='Size and color' columns={[sizes, (values) => (values[0] === 'S' ? ['red'] : ['red', 'blue'])]} value={both} onChange={setBoth} />
    </>
  );
};
```

`Wheel` is one column that turns (`options`, `value`, `onChange`, `width`); put one or more into `Wheels`, the band behind them. `Picker` is a field with several wheels in a sheet: `columns` are lists of options, or functions of the values chosen so far (a column that depends on the one before), `separator` joins the labels in the field (default a space).

## Several levels

```tsx
import { createSignal } from 'lupine.native.core';
import { Cascader, CascaderOption } from 'lupine.native.components';

const places: CascaderOption<string>[] = [
  { label: 'Germany', value: 'de', children: [{ label: 'Berlin', value: 'berlin' }, { label: 'Hamburg', value: 'hamburg' }] },
  { label: 'Japan', value: 'jp' },
];

export const Place = () => {
  const [path, setPath] = createSignal<readonly string[]>([]);
  return (
    <Cascader
      label='Place'
      options={places}
      value={path}
      onChange={setPath}
      load={async (path) => (path[0] === 'jp' ? [{ label: 'Tokyo', value: 'tokyo' }] : [])}
    />
  );
};
```

A value on several levels, such as country, province, city. The sheet has a tab per level. An option without `children` ends the path, unless `load` is given: it returns the children of that path (`[]` ends it). `separator` joins the labels in the field (default `' / '`).

## Colors

```tsx
import { createSignal } from 'lupine.native.core';
import { ColorField, ColorGrid, ColorPicker, pickColor } from 'lupine.native.components';

export const Paint = () => {
  const [color, setColor] = createSignal('#1677ff');
  return (
    <>
      <ColorField label='Color' value={color} onChange={setColor} alpha />
      <ColorGrid value={color} onChange={setColor} size={32} />
      <ColorPicker value={color} onChange={setColor} />
    </>
  );
};

export const ask = async () => {
  const color = await pickColor({ value: '#ff0000', title: 'Color' }); // null if cancelled
  console.log(color);
};
```

`ColorGrid` is a grid of swatches (`colors`, default `swatches`; `size`), `ColorPicker` the swatches with sliders for hue, saturation, lightness and, with `alpha`, opacity, and a field for the hex code. `ColorField` shows the color and opens the picker in a sheet; `pickColor` opens the sheet alone. `hexToHsl` and `hslToHex` convert colors.

## Gradients

```tsx
import { createSignal } from 'lupine.native.core';
import { editGradient, GradientEditor, gradientCss, GradientItem, GradientValue, pickGradient } from 'lupine.native.components';

export const Editor = () => {
  const [g, setG] = createSignal<GradientValue>({ angle: 90, stops: [{ color: '#ff5f6d', at: 0 }, { color: '#ffc371', at: 100 }] });
  return <GradientEditor value={g()} onChange={setG} />;
};

const list: GradientItem[] = [{ id: 1, name: 'Sunset', css: 'linear-gradient(90deg, #ff5f6d 0%, #ffc371 100%)' }];

export const choose = async () => {
  const made = await editGradient({ title: 'Background' }); // null if cancelled
  if (made) console.log(gradientCss(made));
  const chosen = await pickGradient({
    load: async (search) => list.filter((g) => g.name.includes(search)),
    onSave: async ({ id, name, css }) => {
      const item = { id: id ?? Date.now(), name, css };
      list.push(item); // or save it on the server
      return item;
    },
    onRemove: async (item) => (list.splice(list.indexOf(item), 1), true),
  });
  console.log(chosen?.css);
};
```

`GradientEditor` makes a linear gradient: its name (`named`), how it looks on a light and on a dark background, its colours on a bar (drag one along, tap one to choose it, + and the bin add and remove; the first and the last stay at the ends; `maxStops`, 8), the colour of the chosen one (`ColorPicker`) and its angle. `editGradient` opens it in a sheet and answers the gradient, or `null`.

`pickGradient` opens a sheet with a list of gradients to choose one: with a search, and with `onSave` and `onRemove` new ones, changes (in `editGradient`) and deletes (after a question). `load(search)` gives the list; `onSave` gets `{ id, name, css, value }` (no `id`: a new one) and answers what was saved, or `null`; `onRemove` answers `true` when it was deleted. `selected` marks the one chosen now.

Colours of a theme: `presets` are buttons that put a value such as `var(--primary-bg-color)` in the chosen place, and `resolve(color, mode)` tells what it is in `'light'` and `'dark'` (for the samples and the list). `parseGradient(css)` reads a CSS linear-gradient into `{ angle, stops }` (a colour alone is two stops of it), `gradientCss(value)` writes one.

## A picker of your own

`openSheet` opens a sheet with a title, Cancel and, with `done`, a Done button. It answers with the value, or `null` when it was closed:

```tsx
import { createSignal } from 'lupine.native.core';
import { openSheet, Stepper, T } from 'lupine.native.components';

export const askCount = () => {
  const [count, setCount] = createSignal(1);
  return openSheet({
    title: 'Count',
    done: count, // Done answers with count()
    render: () => (
      <>
        <T kind='caption' style={{ textAlign: 'center' }}>How many?</T>
        <Stepper value={count} onChange={setCount} min={1} />
      </>
    ),
  }); // Promise<number | null>
};
```

`openSheet` options: `title`, `done`, `doneText`, `scroll` (the content may be taller than the window), `testID`, and `render(close)`; `close(value)` answers from inside, as a tap on an option would. Put the field into a `SelectBox` (see [Forms](forms)) to make it look like the other pickers.
