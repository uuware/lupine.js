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
| `Calendar` | a month: `value`, `onChange`, `min`, `max`, `weekStart` (0 Sunday, 1 Monday), `marked` (a dot under a day; it follows the signals it reads), `onMonthChange(year, month)` (another month is shown; 0 is January) |
| `formatDate(date, mode?)` | the date as the pickers show it, in the current language |

The order of year, month and day and the names of months follow the language (texts of the controls, see [Overview](overview)).

<img src="/lupine.js/assets/doc/demo/datewheels.png" width="300" alt="DateWheels"> <img src="/lupine.js/assets/doc/demo/calendar.png" width="300" alt="Calendar">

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
