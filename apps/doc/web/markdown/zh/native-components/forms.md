---
title: 表单
---

# 表单

## 一个表单

`createForm` 保存表单的值并检查它们。某个字段被修改过，或调用过 `validate()` 之后，它的错误才会显示。

```tsx
import { View } from 'lupine.native.core';
import { Button, Checkbox, createForm, DatePicker, Field, PasswordField, rules, SegmentedControl, Select, Stepper, TextField, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const SignUp = () => {
  const form = createForm(
    { email: '', password: '', plan: 'free', seats: 1, country: '', birthday: null as Date | null, agree: false },
    { email: [rules.required(), rules.email()], password: [rules.required(), rules.min(8)], country: rules.required(), agree: rules.required('请先同意') }
  );
  const submit = () => {
    if (form.validate()) Toast.success(JSON.stringify(form.values()));
  };
  return (
    <View style={{ gap: 14, padding: 16 }}>
      <TextField label='邮箱' icon={icons.mail} keyboardType='email' {...form.text('email')} />
      <PasswordField label='密码' hint='至少 8 个字符' {...form.text('password')} />
      <SegmentedControl options={['free', 'pro']} {...form.field('plan')} />
      <Stepper min={1} max={10} {...form.field('seats')} />
      <Select label='国家' search options={['中国', '德国', '日本']} {...form.field('country')} />
      <DatePicker label='生日' {...form.field('birthday')} />
      <Field error={() => form.error('agree')}>
        <Checkbox label='我同意' {...form.field('agree')} />
      </Field>
      <Button title='注册' kind='primary' block onPress={submit} />
      <Button title='清空' onPress={form.reset} />
    </View>
  );
};
```

| `form.` | 说明 |
| --- | --- |
| `text(name)` | 给文本框用的 `value`、`onChangeText` 和 `error` |
| `field(name)` | 给其他控件用的 `value`、`onChange` 和 `error` |
| `value(name)` `set(name, v)` `values()` | 读和写 |
| `error(name)` | 修改过的字段（或 `validate()` 之后）的错误信息 |
| `valid()` | 所有值是否都正确（不显示错误） |
| `validate()` | 显示所有错误；没有错误时返回 `true` |
| `reset()` | 恢复初始值，清除错误 |

`rules.required()`、`rules.email()`、`rules.pattern(regexp)`、`rules.min(n)`、`rules.max(n)`（`min`/`max` 用于数字，或文字的长度）；每个规则的最后一个参数可以是自定义的错误信息。除了 `required`，空值都算通过。自定义规则是一个接收值的函数，返回错误信息或什么都不返回：`(v: string) => v.includes(' ') && '不能有空格'`。

没有标签的控件（`Checkbox`、`Stepper`、`Chips`、`SegmentedControl`……）自己不显示错误：把它们放进 `Field`（`label`、`error`、`hint`）。

<img src="/lupine.js/assets/doc/demo/form.png" width="320" alt="createForm">

## 文本框

```tsx
import { createSignal, View } from 'lupine.native.core';
import { EditableLabel, PasswordField, SearchInput, TextField } from 'lupine.native.components';

export const Fields = () => {
  const [query, setQuery] = createSignal('');
  const [note, setNote] = createSignal('');
  const [name, setName] = createSignal('未命名');
  return (
    <View style={{ gap: 12 }}>
      <SearchInput value={query} onChangeText={setQuery} />
      <TextField label='备注' multiline clearable value={note} onChangeText={setNote} error={() => (note().length > 100 ? '太长了' : null)} hint='最多 100 个字符' />
      <PasswordField label='密码' />
      <EditableLabel value={name} onSave={(v) => void setName(v)} required placeholder='点击编辑' />
    </View>
  );
};
```

`TextField` 接受 `TextInput` 的属性（`value`、`onChangeText`、`placeholder`、`keyboardType`、`multiline`、`secureTextEntry`……），另有 `label`、`error`、`hint`、`icon`、`clearable`、`right` 和 `containerStyle`。`SearchInput` 是带搜索图标和清除按钮的 `TextField`，`PasswordField` 带一个显示密码的眼睛图标。`EditableLabel` 是一段文字，点击后变成输入框；`onSave` 可以返回 `false`（或返回它的 promise）来保留原来的文字。

## 数字

```tsx
import { createSignal } from 'lupine.native.core';
import { InputNumber, RangeSlider, Stepper } from 'lupine.native.components';

export const Numbers = () => {
  const [count, setCount] = createSignal(1);
  const [weight, setWeight] = createSignal(70);
  const [range, setRange] = createSignal<readonly [number, number]>([20, 60]);
  return (
    <>
      <Stepper value={count} onChange={setCount} min={0} max={10} />
      <InputNumber label='体重' unit='kg' value={weight} onChange={setWeight} min={0} max={200} step={0.5} />
      <RangeSlider value={range} onChange={setRange} min={0} max={100} step={5} minDistance={10} format={(v) => `${v} 元`} />
    </>
  );
};
```

`Stepper`：`value`、`onChange`、`min`、`max`、`step`、`format`。`InputNumber` 是可以输入的数字框，两边有 − 和 +（`label`、`unit`、`error`、`hint`、`min`、`max`、`step`）；离开输入框时，不是数字的内容会被丢掉。`RangeSlider` 有两个滑块：`value`（`[from, to]`）、`onChange`、`min`（0）、`max`（100）、`step`、`minDistance`、`format`（上方的标签）、`onEnd`。单个滑块用 lupine.native.core 的 `Slider`。

## 选项

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Checkbox, Chips, Radio, RadioGroup, SegmentedControl, Stars } from 'lupine.native.components';

export const Choices = () => {
  const [on, setOn] = createSignal(true);
  const [size, setSize] = createSignal<string | null>('m');
  const [view, setView] = createSignal('list');
  const [tags, setTags] = createSignal<readonly string[]>([]);
  const [stars, setStars] = createSignal(3);
  return (
    <View style={{ gap: 12 }}>
      <Checkbox value={on} onChange={setOn} label='记住我' />
      <RadioGroup options={[{ label: '中', value: 'm' }, { label: '大', value: 'l' }]} value={size} onChange={setSize} horizontal />
      <Radio on={() => size() === 's'} onPress={() => setSize('s')} label='小' />
      <SegmentedControl options={[{ label: '列表', value: 'list' }, { label: '网格', value: 'grid' }]} value={view} onChange={setView} />
      <Chips multiple options={['红', '绿', '蓝']} value={tags} onChange={setTags} />
      <Stars value={stars} onChange={setStars} size={28} />
    </View>
  );
};
```

`RadioGroup`、`SegmentedControl`、`Chips` 和 `Select` 的 `options` 可以是值（`['a', 'b']`），也可以是 `{ label, value, icon?, disabled? }`。`Chips` 选一个（`value` 是一个值），加上 `multiple` 可以选多个（`value` 是数组）。`Checkbox` 和 `Radio` 接受 `label`、`disabled` 和子元素。`Stars` 的 `value` 给普通数字而不是 signal 时，它自己记住点击的值：`<Stars value={item.level} onChange={(v) => save(v)} />`。

## 标签

```tsx
import { createSignal } from 'lupine.native.core';
import { TagInput } from 'lupine.native.components';

export const Tags = () => {
  const [tags, setTags] = createSignal<readonly string[]>(['红色']);
  return <TagInput label='标签' value={tags} onChange={setTags} max={5} validate={(tag) => tag.length <= 20} />;
};
```

回车或逗号（包括中文逗号、顿号）会把输入的内容加为标签；重复的标签会被忽略。另有 `placeholder`、`error`、`hint`。

## 下拉选择

```tsx
import { createSignal } from 'lupine.native.core';
import { Select } from 'lupine.native.components';

export const Languages = () => {
  const [one, setOne] = createSignal<string | null>(null);
  const [some, setSome] = createSignal<readonly string[]>([]);
  const options = [{ label: 'English', value: 'en' }, { label: '中文', value: 'zh' }, { label: '日本語', value: 'ja' }];
  return (
    <>
      <Select label='语言' options={options} value={one} onChange={setOne} placeholder='请选择' />
      <Select label='会说的语言' multiple search options={options} value={some} onChange={setSome} />
    </>
  );
};
```

选项显示在从底部弹出的面板里；`search` 在上方加一个搜索框，`multiple` 加一个“完成”按钮。另有 `title`、`error`、`hint`、`disabled`。更多选择器（滚轮、日期、颜色、多级）见[选择器](pickers)。

## 自己做控件用的部件

| 名称 | 说明 |
| --- | --- |
| `Field` | 任意控件上方的标签、下方的错误或提示 |
| `InputBox` | 输入框的外框（`focused`、`error`、`disabled`、`onPress`） |
| `SelectBox` | 显示 `text()` 并在点击时调用 `onPress` 的字段：`Select` 和各种选择器的基础 |
| `toOptions(list)` | 值或选项 → `{ label, value }[]` |
| `clamp(v, min, max)`、`snapTo(v, min, max, step)` | 滑块和步进器用的数字处理 |
| `trackGesture`、`trackThumb` | `RangeSlider` 的触摸处理和滑块 |

<img src="/lupine.js/assets/doc/demo/choices.png" width="280" alt="Checkbox, RadioGroup"> <img src="/lupine.js/assets/doc/demo/numbers.png" width="280" alt="Stepper, InputNumber"> <img src="/lupine.js/assets/doc/demo/range.png" width="280" alt="RangeSlider">
