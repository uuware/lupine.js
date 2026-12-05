---
title: Pickers
---

# Pickers

## Dates and times

```tsx
import { createSignal } from 'lupine.native.core';
import { Calendar, DatePicker, DateTimePicker, formatDate, pickDate, T, TimePicker } from 'lupine.native.components';

const When = () => {
  const [day, setDay] = createSignal<Date | null>(null);
  return (
    <>
      <DatePicker label='Date' value={day} onChange={setDay} min={new Date(2000, 0, 1)} />
      <TimePicker label='Time' value={day} onChange={setDay} minuteStep={5} />
      <DateTimePicker value={day} onChange={setDay} />
      <Calendar value={day} onChange={setDay} weekStart={1} marked={(d) => d.getDate() === 1} />
      <T>{() => (day() ? formatDate(day()!, 'datetime') : '')}</T>
    </>
  );
};

const ask = async () => {
  const date = await pickDate({ mode: 'datetime', title: 'Start' }); // null if cancelled
  console.log(date);
};
```

## Wheels

```tsx
import { createSignal } from 'lupine.native.core';
import { Picker, Wheel, Wheels } from 'lupine.native.components';

const sizes = ['S', 'M', 'L'];
const Size = () => {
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

## Several levels

```tsx
import { createSignal } from 'lupine.native.core';
import { Cascader } from 'lupine.native.components';

const Place = () => {
  const [path, setPath] = createSignal<readonly string[]>([]);
  return (
    <Cascader
      label='Place'
      options={[{ label: 'Germany', value: 'de', children: [{ label: 'Berlin', value: 'b' }] }, { label: 'Japan', value: 'jp' }]}
      value={path}
      onChange={setPath}
      load={async (path) => [{ label: `${path.join('/')} 1`, value: '1', children: [] }]}
    />
  );
};
```

## Colors

```tsx
import { createSignal } from 'lupine.native.core';
import { ColorField, ColorGrid, pickColor } from 'lupine.native.components';

const Paint = () => {
  const [color, setColor] = createSignal('#1677ff');
  return (
    <>
      <ColorField label='Color' value={color} onChange={setColor} alpha />
      <ColorGrid value={color} onChange={setColor} size={32} />
    </>
  );
};
const ask = () => pickColor({ value: '#ff0000', title: 'Color' });
```

## A picker of your own

```tsx
import { createSignal } from 'lupine.native.core';
import { openSheet, Stepper, T } from 'lupine.native.components';

const askCount = () => {
  const [count, setCount] = createSignal(1);
  return openSheet({
    title: 'Count',
    done: count,
    render: () => (
      <>
        <T kind='caption'>Choose</T>
        <Stepper value={count} onChange={setCount} min={1} />
      </>
    ),
  }); // Promise<number | null>
};
```
