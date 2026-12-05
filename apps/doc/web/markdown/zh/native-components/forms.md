---
title: 表单
---

# 表单

## 一个表单

`createForm` 保存值和错误；错误在字段改动后或 `validate()` 后才显示。

```tsx
import { View } from 'lupine.native.core';
import { Button, Checkbox, createForm, DatePicker, Field, PasswordField, rules, SegmentedControl, Select, Stepper, TextField, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const SignUp = () => {
  const form = createForm(
    { email: '', password: '', plan: 'free', seats: 1, country: '', birthday: null as Date | null, agree: false },
    { email: [rules.required(), rules.email()], password: [rules.required(), rules.min(8)], country: rules.required(), agree: rules.required('请先同意') }
  );
  const submit = () => {
    if (form.validate()) Toast.success(JSON.stringify(form.values()));
  };
  return (
    <View style={{ gap: 14, padding: 16 }}>
      <TextField label='Email' icon={icons.user} keyboardType='email' {...form.text('email')} />
      <PasswordField label='密码' hint='至少 8 个字符' {...form.text('password')} />
      <SegmentedControl options={['free', 'pro']} {...form.field('plan')} />
      <Stepper min={1} max={10} {...form.field('seats')} />
      <Select label='国家' search options={['China', 'Germany', 'Japan']} {...form.field('country')} />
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

| | |
| --- | --- |
| `form.text(name)` `form.field(name)` | 文本框、其他控件的属性 |
| `form.value(name)` `form.set(name, v)` `form.values()` | |
| `form.error(name)` `form.valid()` `form.validate()` `form.reset()` | |
| `rules.required() email() pattern(re) min(n) max(n)` | 最后一个参数是自己的提示 |

没有标签的控件（`Checkbox`、`Stepper`、`Chips` 等）自己不显示错误，用 `Field` 包起来。除 `required` 外，规则对空文字都通过。

自己的规则是一个函数：接收值，返回错误文字；没有错误就什么也不返回。

## 单独使用

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Checkbox, Chips, EditableLabel, InputNumber, Radio, RadioGroup, RangeSlider, SearchInput, Stars, TagInput, TextField } from 'lupine.native.components';

const Controls = () => {
  const [text, setText] = createSignal('');
  const [count, setCount] = createSignal(1);
  const [tags, setTags] = createSignal(['red']);
  const [size, setSize] = createSignal<string | null>('m');
  const [range, setRange] = createSignal<readonly [number, number]>([20, 60]);
  const [stars, setStars] = createSignal(3);
  return (
    <View style={{ gap: 12 }}>
      <SearchInput value={text} onChangeText={setText} />
      <TextField label='备注' multiline clearable value={text} onChangeText={setText} error={() => (text().length > 100 ? '太长' : null)} />
      <InputNumber label='重量' unit='kg' value={count} onChange={setCount} min={0} max={200} step={0.5} />
      <TagInput label='标签' value={tags} onChange={setTags} max={5} />
      <RadioGroup options={[{ label: '中', value: 'm' }, { label: '大', value: 'l' }]} value={size} onChange={setSize} horizontal />
      <Radio on={() => size() === 'm'} onPress={() => setSize('m')} label='M' />
      <RangeSlider value={range} onChange={setRange} min={0} max={100} step={5} minDistance={10} format={(v) => `${v} €`} />
      <Stars value={stars} onChange={setStars} />
      <Checkbox value={() => count() > 0} onChange={(on) => setCount(on ? 1 : 0)} label='启用' />
      <EditableLabel value={text} onSave={(v) => void setText(v)} placeholder='点击编辑' required />
    </View>
  );
};
```

## Chips

```tsx
import { createSignal } from 'lupine.native.core';
import { Chips } from 'lupine.native.components';

const Filter = () => {
  const [chosen, setChosen] = createSignal<readonly string[]>([]);
  return <Chips multiple options={['A', 'B', 'C']} value={chosen} onChange={setChosen} />;
};
```

`Stars` 的 value 给数字（不是 signal）时，按下的值它自己记住：`<Stars value={item.level} onChange={(v) => (item.level = v)} />`。

键盘不会遮住输入框：`Screen` 里的内容会自动滚动；自己的页面用 `KeyboardScrollView`。
