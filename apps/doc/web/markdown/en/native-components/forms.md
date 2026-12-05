---
title: Forms
---

# Forms

## A form

`createForm` keeps values and errors; an error is shown once its field has been changed or `validate()` was called.

```tsx
import { View } from 'lupine.native.core';
import { Button, Checkbox, createForm, DatePicker, Field, PasswordField, rules, SegmentedControl, Select, Stepper, TextField, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const SignUp = () => {
  const form = createForm(
    { email: '', password: '', plan: 'free', seats: 1, country: '', birthday: null as Date | null, agree: false },
    { email: [rules.required(), rules.email()], password: [rules.required(), rules.min(8)], country: rules.required(), agree: rules.required('Please agree') }
  );
  const submit = () => {
    if (form.validate()) Toast.success(JSON.stringify(form.values()));
  };
  return (
    <View style={{ gap: 14, padding: 16 }}>
      <TextField label='Email' icon={icons.user} keyboardType='email' {...form.text('email')} />
      <PasswordField label='Password' hint='8 characters or more' {...form.text('password')} />
      <SegmentedControl options={['free', 'pro']} {...form.field('plan')} />
      <Stepper min={1} max={10} {...form.field('seats')} />
      <Select label='Country' search options={['China', 'Germany', 'Japan']} {...form.field('country')} />
      <DatePicker label='Birthday' {...form.field('birthday')} />
      <Field error={() => form.error('agree')}>
        <Checkbox label='I agree' {...form.field('agree')} />
      </Field>
      <Button title='Sign up' kind='primary' block onPress={submit} />
      <Button title='Clear' onPress={form.reset} />
    </View>
  );
};
```

| | |
| --- | --- |
| `form.text(name)` `form.field(name)` | properties of text fields, of other controls |
| `form.value(name)` `form.set(name, v)` `form.values()` | |
| `form.error(name)` `form.valid()` `form.validate()` `form.reset()` | |
| `rules.required() email() pattern(re) min(n) max(n)` | their last argument is a message of your own |

Controls without a label (`Checkbox`, `Stepper`, `Chips` and so on) don't show errors themselves: put them into a `Field`. Except for `required`, an empty text passes the rules.

A rule of your own is a function of the value that returns what is wrong, or nothing.

## On their own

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
      <TextField label='Note' multiline clearable value={text} onChangeText={setText} error={() => (text().length > 100 ? 'Too long' : null)} />
      <InputNumber label='Weight' unit='kg' value={count} onChange={setCount} min={0} max={200} step={0.5} />
      <TagInput label='Tags' value={tags} onChange={setTags} max={5} />
      <RadioGroup options={[{ label: 'Medium', value: 'm' }, { label: 'Large', value: 'l' }]} value={size} onChange={setSize} horizontal />
      <Radio on={() => size() === 'm'} onPress={() => setSize('m')} label='M' />
      <RangeSlider value={range} onChange={setRange} min={0} max={100} step={5} minDistance={10} format={(v) => `${v} €`} />
      <Stars value={stars} onChange={setStars} />
      <Checkbox value={() => count() > 0} onChange={(on) => setCount(on ? 1 : 0)} label='On' />
      <EditableLabel value={text} onSave={(v) => void setText(v)} placeholder='Press to edit' required />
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

`Stars` with a number instead of a signal keeps what was pressed itself: `<Stars value={item.level} onChange={(v) => (item.level = v)} />`.

The keyboard doesn't cover fields: the content of a `Screen` scrolls by itself; for pages of your own there is `KeyboardScrollView`.
