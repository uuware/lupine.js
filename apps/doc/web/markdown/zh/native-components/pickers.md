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
| `Calendar` | 一个月：`value`、`onChange`、`min`、`max`、`weekStart`（0 周日，1 周一）、`marked`（日期下面的小圆点）、`marks`（圆点、角标、颜色，见下文）、`disabledDate`（不能选的日期）、`onMonthChange(year, month)`（切换到另一个月时调用，0 是一月） |
| `formatDate(date, mode?)` | 按当前语言、以选择器的格式写出日期 |

年、月、日的顺序和月份名称跟随语言（控件的文字，见[概览](overview)）。

<img src="/lupine.js/assets/doc/demo/datewheels.png" width="300" alt="DateWheels"> <img src="/lupine.js/assets/doc/demo/calendar.png" width="300" alt="Calendar">

在 `Calendar` 的日期上做标记：

```tsx
import { createSignal } from 'lupine.native.core';
import { Calendar, DayMark } from 'lupine.native.components';

const holidays = ['2026-10-1', '2026-10-2'];

export const Events = () => {
  const [day, setDay] = createSignal<Date | null>(new Date(2026, 9, 12));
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

`marks(day)` 返回一个 `DayMark` 或者什么都不返回：`dots`（圆点的颜色，最多 3 个；或者给数字，表示几个主色圆点），`badge`（右上角的短文字）和 `badgeColor`（默认错误色），`color`（数字的颜色：节假日），`background`（未选中时数字后面的背景），`disabled`。和 `marked` 一样，它读取的 signal 变化时会重新计算。

选择一段日期，有开始和结束：

```tsx
import { createSignal } from 'lupine.native.core';
import { DateRange, DateRangePicker, RangeCalendar } from 'lupine.native.components';

const weekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

export const Stay = () => {
  const [stay, setStay] = createSignal<DateRange | null>(null);
  const [work, setWork] = createSignal<DateRange | null>(null);
  return (
    <>
      <DateRangePicker label='入住' value={stay} onChange={setStay} presets min={new Date()} />
      <DateRangePicker label='工作日' value={work} onChange={setWork} disabledDate={weekend} weekStart={1} format={(d) => `${d.getMonth() + 1}/${d.getDate()}`} separator=' → ' />
      <RangeCalendar value={stay} onChange={setStay} presets />
    </>
  );
};
```

| 名称 | 说明 |
| --- | --- |
| `DateRangePicker` | 字段，点击后在面板里打开月历：`value`（`{ start, end }` 或 `null`）、`onChange`（点“完成”时调用；只点了开始日时，就是只有一天的范围）、`min`、`max`、`disabledDate`、`weekStart`、`presets`、`format`（把日期写成文字，默认用 `formatDate`）、`separator`（`' – '`） |
| `RangeCalendar` | 放在页面里的月历：`value`、`onChange`（每点一次调用一次：先是只有开始日、`end` 为 `null`，然后两者都有）、`min`、`max`、`disabledDate`、`weekStart`、`presets` |
| `presets` | `true`：月历上方显示“今天”“昨天”“最近 7 天”“最近 30 天”“本月”“上月”按钮；也可以是自己的 `{ label, range: () => ({ start, end }) }[]` |
| `presetRanges`、`pickRange`、`rangeDay`、`clampRange`、`sameRange` | 月历内部用到的计算，自己做日历时可以用 |

第一次点的是开始日，第二次点的是结束日（点了更早的日期时，两者互换），再点一次就重新开始。`disabledDate` 的日期不能点，但范围可以跨过它们。`DateRange` 里的两个日期都是当天零点。

<img src="/lupine.js/assets/doc/demo/date-range.png" width="300" alt="DateRangePicker">

## 月份、季度、年份

```tsx
import { createSignal } from 'lupine.native.core';
import { MonthGrid, MonthPicker, QuarterPicker, YearPicker } from 'lupine.native.components';

export const Report = () => {
  const [month, setMonth] = createSignal<Date | null>(new Date(2026, 2, 1));
  const [quarter, setQuarter] = createSignal<Date | null>(null);
  const [year, setYear] = createSignal<Date | null>(null);
  return (
    <>
      <MonthPicker label='月份' value={month} onChange={setMonth} />
      <QuarterPicker label='季度' value={quarter} onChange={setQuarter} />
      <YearPicker label='年份' value={year} onChange={setYear} min={new Date(2000, 0, 1)} max={new Date(2030, 11, 31)} />
      <MonthGrid value={month} onChange={setMonth} min={new Date(2026, 3, 1)} />
    </>
  );
};
```

| 名称 | 说明 |
| --- | --- |
| `MonthPicker` `QuarterPicker` `YearPicker` | 在底部面板里打开网格的字段：`value`（`Date \| null`）、`onChange`、`min`、`max` |
| `MonthGrid` `QuarterGrid` `YearGrid` | 放在页面里的网格：一年的 12 个月、4 个季度，或者一次 12 个年份 |
| `PeriodGrid` | 同上，用 `kind`（`'month'`、`'quarter'`、`'year'`）指定 |
| `formatPeriod(date, kind)`、`periodOf(date, kind)` | 显示为“2026年3月”“2026年第1季度”这样的文字；这个时段及下一个时段的第一天 |

值是这个时段的第一天。在 `min` 之前结束或在 `max` 之后开始的时段不能选。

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

## 渐变色

```tsx
import { createSignal } from 'lupine.native.core';
import { editGradient, GradientEditor, gradientCss, GradientItem, GradientValue, pickGradient } from 'lupine.native.components';

export const Editor = () => {
  const [g, setG] = createSignal<GradientValue>({ angle: 90, stops: [{ color: '#ff5f6d', at: 0 }, { color: '#ffc371', at: 100 }] });
  return <GradientEditor value={g()} onChange={setG} />;
};

const list: GradientItem[] = [{ id: 1, name: 'Sunset', css: 'linear-gradient(90deg, #ff5f6d 0%, #ffc371 100%)' }];

export const choose = async () => {
  const made = await editGradient({ title: '背景色' }); // 取消时为 null
  if (made) console.log(gradientCss(made));
  const chosen = await pickGradient({
    load: async (search) => list.filter((g) => g.name.includes(search)),
    onSave: async ({ id, name, css }) => {
      const item = { id: id ?? Date.now(), name, css };
      list.push(item); // 或者保存到服务器
      return item;
    },
    onRemove: async (item) => (list.splice(list.indexOf(item), 1), true),
  });
  console.log(chosen?.css);
};
```

`GradientEditor` 用来编辑线性渐变：名称（`named`）、在浅色和深色背景上的效果、颜色条上的各个颜色（拖动可移动位置，点按可选中，用 + 和垃圾桶添加、删除；第一个和最后一个固定在两端；`maxStops` 默认 8）、选中颜色的取色器（`ColorPicker`）以及角度。`editGradient` 在从底部弹出的面板里打开它，返回编辑好的渐变，取消时返回 `null`。

`pickGradient` 打开一个渐变色列表面板供选择：可以搜索；给了 `onSave` 和 `onRemove` 时，还能新建、修改（在 `editGradient` 里）和删除（会先确认）。`load(search)` 提供列表；`onSave` 收到 `{ id, name, css, value }`（没有 `id` 表示新建），返回保存后的项，失败时返回 `null`；`onRemove` 删除成功时返回 `true`。`selected` 标出当前选中的那一个。

主题颜色：`presets` 是一组按钮，把 `var(--primary-bg-color)` 这样的值放到选中的位置；`resolve(color, mode)` 告诉组件它在 `'light'` 和 `'dark'` 下实际是什么颜色（用于预览和列表）。`parseGradient(css)` 把 CSS 线性渐变解析成 `{ angle, stops }`（单个颜色解析成两个相同的颜色点），`gradientCss(value)` 则生成 CSS。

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
