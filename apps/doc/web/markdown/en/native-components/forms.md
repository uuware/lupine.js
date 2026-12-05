---
title: Forms
---

# Forms

## A form

`createForm` keeps the values and checks them. An error shows once its field has been changed, or after `validate()`.

```tsx
import { View } from 'lupine.native.core';
import { Button, Checkbox, createForm, DatePicker, Field, PasswordField, rules, SegmentedControl, Select, Stepper, TextField, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const SignUp = () => {
  const form = createForm(
    { email: '', password: '', plan: 'free', seats: 1, country: '', birthday: null as Date | null, agree: false },
    { email: [rules.required(), rules.email()], password: [rules.required(), rules.min(8)], country: rules.required(), agree: rules.required('Please agree') }
  );
  const submit = () => {
    if (form.validate()) Toast.success(JSON.stringify(form.values()));
  };
  return (
    <View style={{ gap: 14, padding: 16 }}>
      <TextField label='Email' icon={icons.mail} keyboardType='email' {...form.text('email')} />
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

| `form.` | Meaning |
| --- | --- |
| `text(name)` | `value`, `onChangeText` and `error` for a text field |
| `field(name)` | `value`, `onChange` and `error` for any other control |
| `value(name)` `set(name, v)` `values()` | read and write |
| `error(name)` | the message of a field that was changed (or after `validate()`) |
| `valid()` | are all values right (without showing errors) |
| `validate()` | shows every error; `true` if there are none |
| `reset()` | the first values, no errors |

`rules.required()`, `rules.email()`, `rules.pattern(regexp)`, `rules.min(n)`, `rules.max(n)` (`min`/`max`: of a number, or the length of a text); the last argument of each is a message of your own. Except for `required`, an empty value passes. A rule of your own is a function of the value that returns what is wrong, or nothing: `(v: string) => v.includes(' ') && 'No spaces'`.

Controls without a label (`Checkbox`, `Stepper`, `Chips`, `SegmentedControl` ...) don't show errors themselves: put them into a `Field` (`label`, `error`, `hint`).

<img src="/lupine.js/assets/doc/demo/form.png" width="320" alt="createForm">

## Text fields

```tsx
import { createSignal, View } from 'lupine.native.core';
import { EditableLabel, PasswordField, SearchInput, TextField } from 'lupine.native.components';

export const Fields = () => {
  const [query, setQuery] = createSignal('');
  const [note, setNote] = createSignal('');
  const [name, setName] = createSignal('Untitled');
  return (
    <View style={{ gap: 12 }}>
      <SearchInput value={query} onChangeText={setQuery} />
      <TextField label='Note' multiline clearable value={note} onChangeText={setNote} error={() => (note().length > 100 ? 'Too long' : null)} hint='Up to 100 characters' />
      <PasswordField label='Password' />
      <EditableLabel value={name} onSave={(v) => void setName(v)} required placeholder='Press to edit' />
    </View>
  );
};
```

`TextField` takes the props of `TextInput` (`value`, `onChangeText`, `placeholder`, `keyboardType`, `multiline`, `secureTextEntry` ...) plus `label`, `error`, `hint`, `icon`, `clearable`, `right` and `containerStyle`. `SearchInput` is a `TextField` with a search icon and a clear button, `PasswordField` one with an eye to show the password. `EditableLabel` is a text that becomes an input when pressed; `onSave` may return `false` (or a promise of it) to keep the old text.

## Numbers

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
      <InputNumber label='Weight' unit='kg' value={weight} onChange={setWeight} min={0} max={200} step={0.5} />
      <RangeSlider value={range} onChange={setRange} min={0} max={100} step={5} minDistance={10} format={(v) => `${v} €`} />
    </>
  );
};
```

`Stepper`: `value`, `onChange`, `min`, `max`, `step`, `format`. `InputNumber` is a field to type into with − and + (`label`, `unit`, `error`, `hint`, `min`, `max`, `step`); what isn't a number is dropped when the field is left. `RangeSlider` has two thumbs: `value` (`[from, to]`), `onChange`, `min` (0), `max` (100), `step`, `minDistance`, `format` (labels above), `onEnd`. A single slider is `Slider` of lupine.native.core.

## Choices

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
      <Checkbox value={on} onChange={setOn} label='Remember me' />
      <RadioGroup options={[{ label: 'Medium', value: 'm' }, { label: 'Large', value: 'l' }]} value={size} onChange={setSize} horizontal />
      <Radio on={() => size() === 's'} onPress={() => setSize('s')} label='Small' />
      <SegmentedControl options={[{ label: 'List', value: 'list' }, { label: 'Grid', value: 'grid' }]} value={view} onChange={setView} />
      <Chips multiple options={['Red', 'Green', 'Blue']} value={tags} onChange={setTags} />
      <Stars value={stars} onChange={setStars} size={28} />
    </View>
  );
};
```

`options` of `RadioGroup`, `SegmentedControl`, `Chips` and `Select` are values (`['a', 'b']`) or `{ label, value, icon?, disabled? }`. `Chips` picks one (`value` a value) or, with `multiple`, several (`value` an array). `Checkbox` and `Radio` take `label`, `disabled` and children. `Stars` with a plain number instead of a signal keeps the pressed value itself: `<Stars value={item.level} onChange={(v) => save(v)} />`.

## Tags

```tsx
import { createSignal } from 'lupine.native.core';
import { TagInput } from 'lupine.native.components';

export const Tags = () => {
  const [tags, setTags] = createSignal<readonly string[]>(['red']);
  return <TagInput label='Tags' value={tags} onChange={setTags} max={5} validate={(tag) => tag.length <= 20} />;
};
```

Enter or a comma adds what was typed; the same tag twice is ignored. Also `placeholder`, `error`, `hint`.

## Select

```tsx
import { createSignal } from 'lupine.native.core';
import { Select } from 'lupine.native.components';

export const Languages = () => {
  const [one, setOne] = createSignal<string | null>(null);
  const [some, setSome] = createSignal<readonly string[]>([]);
  const options = [{ label: 'English', value: 'en' }, { label: '中文', value: 'zh' }, { label: '日本語', value: 'ja' }];
  return (
    <>
      <Select label='Language' options={options} value={one} onChange={setOne} placeholder='Choose' />
      <Select label='Spoken' multiple search options={options} value={some} onChange={setSome} />
    </>
  );
};
```

The options open in a sheet from the bottom; `search` adds a field above them, `multiple` a Done button. Also `title`, `error`, `hint`, `disabled`. More pickers (wheels, dates, colors, levels): [Pickers](pickers).

## Parts for controls of your own

| Name | Meaning |
| --- | --- |
| `Field` | label above, error or hint below any control |
| `InputBox` | the frame of an input (`focused`, `error`, `disabled`, `onPress`) |
| `SelectBox` | a field that shows `text()` and calls `onPress`: the base of `Select` and the pickers |
| `toOptions(list)` | values or options → `{ label, value }[]` |
| `clamp(v, min, max)`, `snapTo(v, min, max, step)` | numbers for sliders and steppers |
| `trackGesture`, `trackThumb` | the touch handling and the thumb of `RangeSlider` |

<img src="/lupine.js/assets/doc/demo/choices.png" width="280" alt="Checkbox, RadioGroup"> <img src="/lupine.js/assets/doc/demo/numbers.png" width="280" alt="Stepper, InputNumber"> <img src="/lupine.js/assets/doc/demo/range.png" width="280" alt="RangeSlider">
