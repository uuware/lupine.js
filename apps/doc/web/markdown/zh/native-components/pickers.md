---
title: 选择器
---

# 选择器

选择器是一个字段，点击后从底部弹出面板。它们都接受 `label`、`error`、`hint`、`placeholder`、`title`（面板标题，默认用标签）、`disabled` 和 `testID`，和[表单](forms)里的字段一样。

## 日期和时间

```tsx
import { createSignal } from 'lupine.native.core';
import { Calendar, DatePicker, DateTimePicker, formatDate, pickDate, T, TimePicker } from 'lupine.native.components';

export const When = () => {
  const [day, setDay] = createSignal<Date | null>(null);
  return (
    <>
      <DatePicker label='日期' value={day} onChange={setDay} min={new Date(2000, 0, 1)} />
      <TimePicker label='时间' value={day} onChange={setDay} minuteStep={5} />
      <DateTimePicker label='开始' value={day} onChange={setDay} />
      <Calendar value={day} onChange={setDay} weekStart={1} marked={(d) => d.getDate() === 1} />
      <T>{() => (day() ? formatDate(day()!, 'datetime') : '')}</T>
    </>
  );
};

export const ask = async () => {
  const date = await pickDate({ mode: 'datetime', title: '开始', minuteStep: 15 }); // 取消时为 null
  if (date) console.log(formatDate(date, 'datetime'));
};
```

| 名称 | 说明 |
| --- | --- |
| `DatePicker` `TimePicker` `DateTimePicker` | 字段：`value`（`Date \| null`）、`onChange`、`min`、`max`、`minuteStep` |
| `pickDate({ value?, mode?, title?, min?, max?, minuteStep? })` | 只弹出面板；返回 `Date` 或 `null` |
| `DateWheels` | 放在页面里的滚轮：`value`、`onChange`、`mode`（`'date'`、`'time'`、`'datetime'`）、`min`、`max`、`minuteStep` |
| `Calendar` | 一个月：`value`、`onChange`、`min`、`max`、`weekStart`（0 周日，1 周一）、`marked`（日期下面的小圆点，会跟着其中读取的 signal 更新）、`onMonthChange(year, month)`（切换到另一个月时调用，0 是一月） |
| `formatDate(date, mode?)` | 按当前语言、以选择器的格式写出日期 |

年、月、日的顺序和月份名称跟随语言（控件的文字，见[概览](overview)）。

<img src="/lupine.js/assets/doc/demo/datewheels.png" width="300" alt="DateWheels"> <img src="/lupine.js/assets/doc/demo/calendar.png" width="300" alt="Calendar">

## 滚轮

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
      <Picker label='尺码和颜色' columns={[sizes, (values) => (values[0] === 'S' ? ['red'] : ['red', 'blue'])]} value={both} onChange={setBoth} />
    </>
  );
};
```

`Wheel` 是一列可以转动的选项（`options`、`value`、`onChange`、`width`）；把一个或几个放进 `Wheels`，它提供后面的高亮条。`Picker` 是面板里有多个滚轮的字段：`columns` 是选项列表，或者是接收前面已选值的函数（依赖前一列的列）；`separator` 用来连接字段里显示的文字（默认空格）。

## 多级选择

```tsx
import { createSignal } from 'lupine.native.core';
import { Cascader, CascaderOption } from 'lupine.native.components';

const places: CascaderOption<string>[] = [
  { label: '广东', value: 'gd', children: [{ label: '广州', value: 'gz' }, { label: '深圳', value: 'sz' }] },
  { label: '北京', value: 'bj' },
];

export const Place = () => {
  const [path, setPath] = createSignal<readonly string[]>([]);
  return (
    <Cascader
      label='地区'
      options={places}
      value={path}
      onChange={setPath}
      load={async (path) => (path[0] === 'bj' ? [{ label: '海淀区', value: 'hd' }] : [])}
    />
  );
};
```

用于有层级的值，例如省、市、区。面板里每一级是一个标签。没有 `children` 的选项就是终点，除非给了 `load`：它返回该路径下的子选项（返回 `[]` 表示结束）。`separator` 连接字段里显示的文字（默认 `' / '`）。

## 颜色

```tsx
import { createSignal } from 'lupine.native.core';
import { ColorField, ColorGrid, ColorPicker, pickColor } from 'lupine.native.components';

export const Paint = () => {
  const [color, setColor] = createSignal('#1677ff');
  return (
    <>
      <ColorField label='颜色' value={color} onChange={setColor} alpha />
      <ColorGrid value={color} onChange={setColor} size={32} />
      <ColorPicker value={color} onChange={setColor} />
    </>
  );
};

export const ask = async () => {
  const color = await pickColor({ value: '#ff0000', title: '颜色' }); // 取消时为 null
  console.log(color);
};
```

`ColorGrid` 是一格格的色块（`colors`，默认 `swatches`；`size`）。`ColorPicker` 是色块加上色相、饱和度、亮度滑块，加 `alpha` 还有透明度，以及一个输入十六进制颜色的框。`ColorField` 显示颜色，点击后在面板里打开取色器；`pickColor` 只打开面板。`hexToHsl` 和 `hslToHex` 用于颜色换算。

## 自己做选择器

`openSheet` 打开一个面板，带标题、“取消”，给了 `done` 时还有“完成”按钮。它返回所选的值，关闭时返回 `null`：

```tsx
import { createSignal } from 'lupine.native.core';
import { openSheet, Stepper, T } from 'lupine.native.components';

export const askCount = () => {
  const [count, setCount] = createSignal(1);
  return openSheet({
    title: '数量',
    done: count, // “完成”返回 count()
    render: () => (
      <>
        <T kind='caption' style={{ textAlign: 'center' }}>要几个？</T>
        <Stepper value={count} onChange={setCount} min={1} />
      </>
    ),
  }); // Promise<number | null>
};
```

`openSheet` 的选项：`title`、`done`、`doneText`、`scroll`（内容可以比窗口高）、`testID`，以及 `render(close)`；在里面调用 `close(value)` 就会返回这个值，就像点了一个选项。把字段做成 `SelectBox`（见[表单](forms)），外观就和其他选择器一致。
