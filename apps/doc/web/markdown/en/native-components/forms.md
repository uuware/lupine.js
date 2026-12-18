---
title: Forms
---

# Forms

## A form

`createForm` keeps the values and checks them. An error shows once its field has been changed (or left, see `showErrors` below), or after `validate()` or `submit()`.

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
| `text(name)` | `value`, `onChangeText`, `onBlur`, `error` and `ref` for a text field |
| `field(name)` | `value`, `onChange` and `error` for any other control |
| `value(name)` `set(name, v)` `values()` | read and write |
| `error(name)` | the message of a field that was changed (or after `validate()`) |
| `valid()` | are all values right (without showing errors; rules that answer later are not asked) |
| `validate()` | shows every error and goes to the first one; `true` if there are none |
| `validateAll()` | the same with the rules that answer later: a promise of `true` or `false` |
| `submit()` | `validateAll()`, then `onSubmit`; a promise of `true` when it went through |
| `setErrors({ name: message })` | messages of your own at fields, e.g. of the server; they go when the field is changed |
| `dirty()` | a value is not the one it started with |
| `checking()` `submitting()` | rules that answer later are running / `onSubmit` is running |
| `formError()` | the message of what `onSubmit` threw, else `''` |
| `anchor(name)` | the `ref` of a view around a control that isn't a text field, to scroll to it |
| `scroll()` | `ref` and `onScroll` for the `ScrollView` around the form |
| `reset()` | the first values, no errors |

`rules.required()`, `rules.email()`, `rules.pattern(regexp)`, `rules.min(n)`, `rules.max(n)` (`min`/`max`: of a number, or the length of a text), `rules.sameAs(name)` (the same as another field: a password typed again); the last argument of each is a message of your own. Except for `required`, an empty value passes. A rule of your own is a function of the value that returns what is wrong, or nothing: `(v: string) => v.includes(' ') && 'No spaces'`. Its second argument is all the values of the form.

Controls without a label (`Checkbox`, `Stepper`, `Chips`, `SegmentedControl` ...) don't show errors themselves: put them into a `Field` (`label`, `error`, `hint`).

<img src="/lupine.js/assets/doc/demo/form.png" width="320" alt="createForm">

A rule may also answer later, with a promise (is the name taken?), and the form may be sent with `submit()`:

```tsx
import { ScrollView, View } from 'lupine.native.core';
import { Button, col, createForm, PasswordField, rules, T, TextField } from 'lupine.native.components';
import { nameTaken, signUp } from './api'; // calls of your own to the server

export const Register = () => {
  const form = createForm(
    { user: '', mail: '', password: '', again: '' },
    {
      user: [rules.required(), rules.min(3), async (v: string) => (await nameTaken(v)) && 'Taken'],
      mail: [rules.required(), rules.email()],
      password: [rules.required(), rules.min(8)],
      again: [rules.required(), rules.sameAs('password')],
    },
    {
      showErrors: 'blur',
      onSubmit: async (values) => {
        const answer = await signUp(values); // what it throws is formError()
        if (answer.mailTaken) return { mail: 'Already registered' }; // shown at the field
      },
    }
  );
  return (
    <ScrollView {...form.scroll()} style={{ flex: 1 }}>
      <View style={{ gap: 14, padding: 16 }}>
        <TextField label='User name' {...form.text('user')} hint={() => (form.checking() ? 'checking…' : '')} />
        <TextField label='Email' keyboardType='email' {...form.text('mail')} />
        <PasswordField label='Password' {...form.text('password')} />
        <PasswordField label='Password again' {...form.text('again')} />
        <T kind='caption' style={{ color: col('error') }}>{form.formError}</T>
        <Button title='Sign up' kind='primary' block loading={form.submitting} disabled={() => !form.dirty()} onPress={() => void form.submit()} />
      </View>
    </ScrollView>
  );
};
```

The third argument of `createForm` has the options:

| Option | Meaning |
| --- | --- |
| `onSubmit(values)` | what `submit()` does with valid values. It may return (or resolve to) `{ name: message }`: errors of the server, shown at those fields. What it throws is shown by `formError()` |
| `showErrors` | `'change'` (default): an error shows once its field was changed; `'blur'`: once the field was left |

A rule that answers later runs when its text field is left and in `validateAll()` and `submit()`; `checking()` is true meanwhile. `validate()`, `validateAll()` and `submit()` scroll to the first field with an error and put the focus in it, when the form has `{...form.scroll()}` on its `ScrollView`; text fields are found by `text(name)`, other controls by a view around them with `ref={form.anchor('agree')}`.

## Text fields

```tsx
import { createSignal, View } from 'lupine.native.core';
import { EditableLabel, PasswordField, SearchInput, TextField } from 'lupine.native.components';

export const Fields = () => {
  const [query, setQuery] = createSignal('');
  const [note, setNote] = createSignal('');
  const [site, setSite] = createSignal('');
  const [name, setName] = createSignal('Untitled');
  return (
    <View style={{ gap: 12 }}>
      <SearchInput value={query} onChangeText={setQuery} />
      <TextField label='Note' multiline minRows={2} maxRows={5} clearable value={note} onChangeText={setNote} error={() => (note().length > 100 ? 'Too long' : null)} hint='Up to 100 characters' />
      <TextField label='Website' prefix='https://' suffix='.com' value={site} onChangeText={setSite} />
      <TextField label='Weight' keyboardType='decimal' suffix='kg' />
      <TextField floating label='E-Mail' keyboardType='email' />
      <PasswordField label='Password' />
      <EditableLabel value={name} onSave={(v) => void setName(v)} required placeholder='Press to edit' />
    </View>
  );
};
```

`TextField` takes the props of `TextInput` (`value`, `onChangeText`, `placeholder`, `keyboardType`, `multiline`, `secureTextEntry` ...) plus `label`, `error`, `hint`, `icon`, `clearable`, `prefix` and `suffix` (a text before or after the input, such as `'https://'` or `'kg'`, or anything, such as a little `PopupMenu`), `right` and `containerStyle`. With `floating` the label is in the field while it is empty and moves onto its border when it has the focus or a text (the placeholder shows only with the focus). `showError={false}` keeps the text of an error from below the field: the error only colors it (default `true`). `SearchInput` is a `TextField` with a search icon and a clear button, `PasswordField` one with an eye to show the password. `EditableLabel` is a text that becomes an input when pressed; `onSave` may return `false` (or a promise of it) to keep the old text.

<img src="/lupine.js/assets/doc/demo/floating.png" width="300" alt="TextField floating">

With `multiline` the field grows with its text from `minRows` (2) to `maxRows` (8) lines, then it scrolls. The height comes from the size of its text (`onContentSize`), so it is right for any font.

## Suggestions

```tsx
import { createSignal } from 'lupine.native.core';
import { Autocomplete } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { findCities } from './api'; // (query) => Promise<{ label, value, description }[]>

export const Places = () => {
  const [fruit, setFruit] = createSignal('');
  const [city, setCity] = createSignal('');
  return (
    <>
      <Autocomplete label='Fruit' options={['Apple', 'Apricot', 'Banana', 'Grape']} value={fruit} onChangeText={setFruit} clearable emptyText='No such fruit' />
      <Autocomplete label='City' icon={icons.mapPin} search={findCities} minChars={2} value={city} onChangeText={setCity} onSelect={(o) => console.log(o.value)} autoSelect />
    </>
  );
};
```

`Autocomplete` is a text field with suggestions under it (over it when there is no room below); the back button and Escape close them. A chosen suggestion goes to `onSelect` and its label into the field.

| Prop | Meaning |
| --- | --- |
| `options` | texts or `{ label, value?, description?, icon?, disabled? }`: those that have the typed text, the ones that start with it first |
| `search(query)` | instead of `options`: the suggestions now or as a promise (a spinner meanwhile), `debounce` ms after the last key (250) |
| `minChars` | letters before suggestions show (1; 0: all of them on focus) |
| `maxItems` `maxHeight` | at most so many suggestions (8), the height of the list (300; more scrolls) |
| `filter(option, query)` | another test than "has the text" (with `options`) |
| `highlight` | the typed part in bold (default true) |
| `emptyText` | shown when nothing matches; without it the list hides |
| `autoSelect` | Enter takes the first suggestion |

Also the props of a text field: `value` with `onChangeText` (without them it keeps its own text), `label`, `hint`, `error`, `icon`, `placeholder`, `clearable`, `disabled`, `autoFocus`, `keyboardType`, `returnKey`, `onSubmit`, `onFocus`, `onBlur`.

<img src="/lupine.js/assets/doc/demo/autocomplete.png" width="320" alt="Autocomplete">

## Codes

```tsx
import { createSignal } from 'lupine.native.core';
import { OTP } from 'lupine.native.components';
import { checkCode } from './api'; // (code) => Promise<boolean>

export const Verify = () => {
  const [code, setCode] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  return (
    <>
      <OTP
        label='Verification code'
        value={code}
        onChange={(c) => (setCode(c), setError(null))}
        onComplete={async (c) => setError((await checkCode(c)) ? null : 'Wrong code')}
        error={error}
        shake
      />
      <OTP label='PIN' length={4} secure size='large' center />
    </>
  );
};
```

`OTP` shows a one-time code or a PIN in boxes, one character each. Typing goes to the next box and deleting back; a pasted code ("123 456", "G-123456") fills all of them, and a long press pastes what is on the clipboard (`pasteOnLongPress`, default true).

| Prop | Meaning |
| --- | --- |
| `length` | boxes (6) |
| `value` `onChange` | the code; without `value` the boxes keep their own |
| `onComplete(code)` | every box is filled |
| `kind` | `'number'` (digits, the default) or `'text'` (letters and digits, in upper case unless `keepCase`) |
| `secure` | dots instead of the characters |
| `error` | `true` makes the boxes red; a text is also shown under them. `shake`: they shake when it comes |
| `size` | `'small'`, `'medium'` (default), `'large'`, or the width of a box; `gap` (8) between them |
| `center` `disabled` `autoFocus` `label` `hint` | as in other fields |

`cleanCode(text, length, kind?)` keeps of a text what may be in the boxes.

<img src="/lupine.js/assets/doc/demo/otp.png" width="320" alt="OTP">

## Number keys

```tsx
import { createSignal } from 'lupine.native.core';
import { KeypadField, NumberKeyboard, openNumberKeyboard, T } from 'lupine.native.components';

export const Pay = () => {
  const [amount, setAmount] = createSignal('');
  const [pin, setPin] = createSignal('');
  return (
    <>
      <T style={{ fontSize: 22 }}>{() => amount() || '0'}</T>
      <NumberKeyboard decimal decimals={2} maxLength={9} value={amount} onChange={setAmount} onDone={() => console.log(amount())} />
      <KeypadField label='PIN' secure random maxLength={6} value={pin} onChange={setPin} placeholder='6 digits' />
    </>
  );
};

export const askId = async () => {
  const id = await openNumberKeyboard({ title: 'ID number', extraKey: 'X', maxLength: 18 }); // null if cancelled
  if (id) console.log(id);
};
```

| Name | Props |
| --- | --- |
| `NumberKeyboard` | keys for numbers, in the page: `value` with `onChange` (the keys change it), or `onKey(key)` for every key (`'0'` to `'9'`, `'.'`, `'delete'`); `onDone` adds a Done key (`doneText`); `random` puts the digits in another order each time (a PIN) |
| `openNumberKeyboard(options)` | the keys in a sheet, with what is typed above them: `value`, `title`, `placeholder`, `secure` (dots), `random`; the text, or `null` |
| `KeypadField` | a field that opens that sheet: `value`, `onChange`, `label`, `error`, `hint`, `placeholder`, `title`, `secure` (its value as dots), `random`, `disabled` |

All three take `decimal` (a point key; a leading 0 is replaced by the next digit), `decimals` (digits after the point), `maxLength` and `extraKey` (another key at the bottom left instead of the point, such as the X of an ID number). `pressKey(value, key, options)` is what a key does to a value.

## Masks

```tsx
import { createSignal } from 'lupine.native.core';
import { applyMask, MaskInput, unmask } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Payment = () => {
  const [phone, setPhone] = createSignal('');
  const [card, setCard] = createSignal('');
  const [date, setDate] = createSignal('');
  return (
    <>
      <MaskInput label='Phone' mask='(999) 999-9999' value={phone} onChange={(raw, text) => (setPhone(raw), console.log(text))} />
      <MaskInput label='Card' mask='9999 9999 9999 9999' value={card} onChange={setCard} icon={icons.creditCard} />
      <MaskInput label='Date' mask='99/99/9999' placeholder='MM/DD/YYYY' value={date} onChange={setDate} />
    </>
  );
};

applyMask('(999) 999-9999', '5551'); // '(555) 1'
unmask('(999) 999-9999', '(555) 12'); // '55512'
```

`MaskInput` is a text field that formats what is typed. In the `mask`, `9` is a digit, `a` a letter and `*` either; the rest is added by the field. `value` holds the raw characters, `onChange(raw, text)` gets them and the formatted text. The other props are those of `TextField`, except `onChangeText` and `maxLength`. `applyMask(mask, raw)` and `unmask(mask, text)` convert between the two.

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

## Sliders and knobs

```tsx
import { createSignal, View } from 'lupine.native.core';
import { col, Knob, MarkSlider, RangeSlider } from 'lupine.native.components';

export const Mixer = () => {
  const [level, setLevel] = createSignal(40);
  const [price, setPrice] = createSignal<readonly [number, number]>([20, 60]);
  const [volume, setVolume] = createSignal(30);
  const [pan, setPan] = createSignal(0);
  return (
    <>
      <MarkSlider value={level} onChange={setLevel} step={10} ticks bubble marks={[0, 50, 100]} format={(v) => `${v}%`} />
      <RangeSlider value={price} onChange={setPrice} step={5} bubble='always' marks={[{ value: 0, label: 'Free' }, { value: 50 }, { value: 100, label: '$100' }]} format={(v) => `$${v}`} />
      <View style={{ flexDirection: 'row', gap: 28 }}>
        <Knob value={volume} onChange={setVolume} label='Volume' />
        <Knob mode='turn' size={80} min={-50} max={50} value={pan} onChange={setPan} label='Pan' color={col('warning')} />
      </View>
    </>
  );
};
```

`MarkSlider` is one thumb on a track that the components draw (not the `Slider` of the platform): `value`, `onChange`, `min` (0), `max` (100), `step`, `color`, `disabled`, `onEnd`. It and `RangeSlider` also take:

| Prop | Meaning |
| --- | --- |
| `marks` | values under the track: `[0, 50, 100]` (their text from `format`), or `{ value, label? }` (without a label only a tick) |
| `ticks` | a small tick at every step (up to 100 of them) |
| `bubble` | the value above the thumb while it is moved (`true`), or `'always'` |
| `format(value)` | the text of a value |

`Knob` is a rotary control: an arc shows the value, the number and `label` are in the middle. Props: `value`, `onChange`, `min` (0), `max` (100), `step` (1), `size` (96), `mode` (`'drag'`, the default: up or to the right makes it more, `travel` px (200) for the whole range; `'turn'`: the value is where the finger is around it), `format`, `color`, `disabled`, `onEnd`.

<img src="/lupine.js/assets/doc/demo/sliders-knob.png" width="300" alt="MarkSlider, RangeSlider with marks, Knob, Stars">

`SeekBar` is the track of something that plays (a recording, a piece): thin, filled up to where it is, a small knob. Under the finger it grows (a thicker track, a bigger knob) and follows the finger; it seeks only when the finger is let go (`onSeek`), and not at all when the page takes the touch to scroll. `onMove` tells where the finger is (`null` when it is let go), to show the time there meanwhile.

```tsx
<SeekBar value={() => position() / length} onMove={(v) => setUnder(v)} onSeek={(v) => seek(v * length)} />
```

Props: `value` (0..1), `onSeek`, `onMove`, `color`, `trackColor`, `knobColor`, `glow` (a color around the knob), `thin` / `thick` (the track at rest and under the finger: 3, 8), `knob` / `knobActive` (10, 16; `knob={0}`: no knob at rest), `height` (24, what takes the finger), `disabled`.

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

`options` of `RadioGroup`, `SegmentedControl`, `Chips` and `Select` are values (`['a', 'b']`) or `{ label, value, icon?, disabled? }`. `Chips` picks one (`value` a value) or, with `multiple`, several (`value` an array). `Checkbox` and `Radio` take `label`, `disabled` and children. `Stars` with a plain number instead of a signal keeps the pressed value itself: `<Stars value={item.level} onChange={(v) => save(v)} />`. A finger (or the mouse) can also slide along the stars. With `allowHalf` the left half of a star is half of it, `icon` gives another shape (`icons.heart`), and `readonly` shows the value without taking presses.

## Groups and cards

```tsx
import { createSignal } from 'lupine.native.core';
import { CheckboxCard, CheckboxGroup, RadioGroup } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const plans = [
  { label: 'Basic', value: 'basic', description: '1 user, 10 GB', icon: icons.user },
  { label: 'Team', value: 'team', description: 'Up to 10 users, 1 TB', icon: icons.users },
  { label: 'Company', value: 'company', description: 'Everyone, no limits', disabled: true },
];

export const Plan = () => {
  const [langs, setLangs] = createSignal<readonly string[]>(['ts']);
  const [plan, setPlan] = createSignal<string | null>('basic');
  const [backup, setBackup] = createSignal(false);
  return (
    <>
      <CheckboxGroup options={[{ label: 'TypeScript', value: 'ts' }, { label: 'Rust', value: 'rust' }, { label: 'Go', value: 'go' }]} value={langs} onChange={setLangs} min={1} max={2} />
      <RadioGroup cards options={plans} value={plan} onChange={setPlan} />
      <CheckboxCard title='Backup' description='Every night' icon={icons.cloud} value={backup} onChange={setBackup} />
    </>
  );
};
```

`CheckboxGroup` is a list of check boxes: `options`, `value` (an array, in the order of the options), `onChange`, `horizontal`, and `min` / `max` (how many may be checked; the others can't be pressed then). With `cards`, `CheckboxGroup` and `RadioGroup` show each option as a card with its `description` and `icon`.

A card alone: `CheckboxCard` (`value`, `onChange`) and `RadioCard` (`on`, `onPress`) take `title`, `description`, `icon`, `disabled`, `style` and children. Both are a `ChoiceCard`, whose `mark` in the corner is `'check'`, `'radio'` or `'none'`.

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

const food = [
  { label: 'Apple', value: 'apple', group: 'Fruit' },
  { label: 'Banana', value: 'banana', group: 'Fruit' },
  { label: 'Kale', value: 'kale', group: 'Vegetables', description: 'Dark green leaves' },
  { label: 'Rice', value: 'rice', group: 'Grains' },
];

export const Languages = () => {
  const [one, setOne] = createSignal<string | null>(null);
  const [some, setSome] = createSignal<readonly string[]>([]);
  const [meals, setMeals] = createSignal<readonly string[]>(['banana', 'kale']);
  const options = [{ label: 'English', value: 'en' }, { label: '中文', value: 'zh' }, { label: '日本語', value: 'ja' }];
  return (
    <>
      <Select label='Language' options={options} value={one} onChange={setOne} placeholder='Choose' />
      <Select label='Spoken' multiple search options={options} value={some} onChange={setSome} />
      <Select label='Food' multiple tags options={food} value={meals} onChange={setMeals} />
    </>
  );
};
```

The options open in a sheet from the bottom; `search` adds a field above them, `multiple` a Done button. Options with a `group` are under a header with that text (the groups in the order in which they first come), and a `description` is a second line under the label. With `multiple`, `tags` shows the chosen ones as small tags in the field, each with an x. Also `title`, `error`, `hint`, `disabled`. More pickers (wheels, dates, colors, levels): [Pickers](pickers).

## A tree select

```tsx
import { createSignal } from 'lupine.native.core';
import { TreeNode, TreeSelect } from 'lupine.native.components';

const places: TreeNode[] = [
  { key: 'eu', label: 'Europe', items: [{ key: 'fr', label: 'France' }, { key: 'de', label: 'Germany' }] },
  { key: 'as', label: 'Asia', items: [{ key: 'jp', label: 'Japan' }, { key: 'cn', label: 'China', items: [{ key: 'bj', label: 'Beijing' }, { key: 'sh', label: 'Shanghai' }] }] },
];

export const Regions = () => {
  const [one, setOne] = createSignal<string | null>('sh');
  const [many, setMany] = createSignal<readonly string[]>(['fr', 'de']);
  return (
    <>
      <TreeSelect label='City' items={places} value={one} onChange={setOne} leafOnly />
      <TreeSelect label='Countries' multiple tags items={places} value={many} onChange={setMany} />
    </>
  );
};
```

`TreeSelect` opens the nodes of a [`Tree`](data) in a sheet. Without `multiple` it picks one node (`leafOnly`: only one without children) and `onChange` gets its key and the node. With `multiple` the nodes have check boxes: `value` holds the keys of the checked leaves, checking a node checks its children, and `tags` shows the chosen ones as tags (a node whose leaves are all checked as one). Also `label`, `error`, `hint`, `placeholder`, `title`, `disabled`.

## Signatures and cropping

```tsx
import { createSignal } from 'lupine.native.core';
import { Button, Cropper, CropperHandle, Signature, SignatureHandle } from 'lupine.native.components';

export const Sign = () => {
  let pad: SignatureHandle;
  return (
    <>
      <Signature ref={(h) => (pad = h)} height={180} onChange={(strokes) => console.log(strokes.length)} />
      <Button title='Save' onPress={async () => console.log(pad.isEmpty() ? 'empty' : await pad.toPng({ background: '#ffffff' }))} />
    </>
  );
};

export const Photo = (p: { photo: string }) => {
  let cropper: CropperHandle;
  return (
    <>
      <Cropper src={p.photo} shape='circle' height={260} ref={(h) => (cropper = h)} onChange={(rect) => console.log(rect)} />
      <Button title='Use it' onPress={async () => console.log(await cropper.toPng({ width: 160 }))} />
    </>
  );
};
```

`Signature` is a pad to sign on with a finger or the mouse, with undo and clear at the top right (`toolbar={false}`: without them). Props: `penColor` (the text color), `penWidth` (2.5), `height` (200), `placeholder`, `disabled`, `onChange(strokes)`, `ref`. The handle has `clear()`, `undo()`, `isEmpty()`, `strokes()`, `toPath()` (SVG path data), `toSvg({ color?, background? })` (a whole SVG file) and `toPng({ color?, background?, scale? })` (a data: URL, 2 pixels per point).

`Cropper` shows a picture under a frame. A finger on the frame moves the frame, its corners resize it, and a finger elsewhere moves the picture; two fingers, a trackpad zoom, a double tap or the slider below it (`zoomBar={false}`: without) zoom the picture. Props: `src`, `shape` (`'rect'` default, `'circle'` for avatars), `aspect` (width / height of the rectangle, 1), `keepAspect` (true; `false`: the corners change the aspect too; a circle always keeps it), `height` (320), `maxZoom` (4), `onChange(rect)`, `ref`. A `CropRect` is `{ x, y, width, height }` in pixels of the picture; the handle has `rect()`, `frame()` (the frame in the view), `toPng({ width? })` (a data: URL; a circle has transparent corners) and `reset()`. `resizeFrame` and `moveFrame` are the pure functions it uses for the frame.

<img src="/lupine.js/assets/doc/demo/signature.png" width="300" alt="Signature"> <img src="/lupine.js/assets/doc/demo/cropper.png" width="300" alt="Cropper">

## Phone numbers

```tsx
import { createSignal } from 'lupine.native.core';
import { isValidPhone, parsePhone, PhoneInput } from 'lupine.native.components';

export const Contact = () => {
  const [phone, setPhone] = createSignal('');
  const [ok, setOk] = createSignal(true);
  return (
    <PhoneInput
      label='Phone' value={phone} defaultCountry='US' preferred={['US', 'GB', 'CN']}
      onChange={(value, info) => (setPhone(value), setOk(info.valid || !info.national))}
      error={() => (ok() ? undefined : 'Not a phone number of that country')}
    />
  );
};

parsePhone('+44 20 7946 0958'); // { country: { code: 'GB', dial: '44', … }, national: '2079460958' }
isValidPhone('+12025550123'); // true
```

`PhoneInput` is a text field with a country button before it (the flag and the code); a press opens the countries with a search. Its `value` is in E.164 (`'+8613800138000'`), `onChange(value, { country, national, valid })` gives the country and the national number as well; `defaultCountry`, `countries` (only these), `preferred` (these first), `label`, `error`, `hint`, `placeholder`, `disabled`. The number is grouped as it is usual in its country. `pickCountry({ value, countries, preferred, title })` opens the list alone and answers with an ISO code; `parsePhone(value, prefer?)` (the country, as `countryOf(code)` gives it, and the national number), `formatPhone(national, country)`, `phoneValue(country, national)` (E.164), `isValidPhone(value)` and `flagOf(code)` are the parts. On Windows, which draws no flags, the country button shows the ISO code.

<img src="/lupine.js/assets/doc/demo/phone.png" width="300" alt="PhoneInput">

## Emoji

```tsx
import { createSignal } from 'lupine.native.core';
import { Button, EmojiPicker, pickEmoji, T } from 'lupine.native.components';

export const React = () => {
  const [last, setLast] = createSignal('');
  return (
    <>
      <EmojiPicker onSelect={(e) => setLast(e.emoji ?? e.name)} />
      <Button title='In a sheet' onPress={async () => setLast((await pickEmoji())?.emoji ?? '')} />
      <T>{last}</T>
    </>
  );
};
```

`EmojiPicker` has a search (in English words), the ones used lately, skin tones and a tab for each category; `onSelect({ emoji, name, uri })` (`uri` for `custom` ones). Props: `recent`, `skinTones`, `search` (each default true), `categories` (only these: `smileys`, `people`, `nature`, `food`, `activity`, `travel`, `objects`, `symbols`, `flags`), `custom` (`{ name, uri }`: pictures of the app, a tab of their own, `customTitle`), `size` (40), `height` (260). `pickEmoji()` shows it in a sheet. `searchEmoji(query, max?)`, `recentEmoji()`, `addRecentEmoji(e)` and `clearRecentEmoji()` are the parts; the recent ones and the tone are kept in `storage`.

<img src="/lupine.js/assets/doc/demo/emojipicker.png" width="300" alt="EmojiPicker">

## Questionnaires

```tsx
import { Question, Questionnaire, T } from 'lupine.native.components';

const questions: Question[] = [
  { id: 'nps', type: 'scale', title: 'How likely are you to recommend us?', min: 0, max: 10, labels: ['Not likely', 'Very likely'], required: true },
  { id: 'why', type: 'text', title: 'What could we do better?', multiline: true, when: (a) => typeof a.nps === 'number' && a.nps <= 6 },
  { id: 'use', type: 'multiple', title: 'What do you use it for?', options: ['Work', 'School', 'Music'], min: 1, required: true },
  { id: 'news', type: 'yesno', title: 'Shall we write to you about new versions?' },
];

export const Survey = () => <Questionnaire questions={questions} onSubmit={async (answers) => console.log(answers)} done={<T>Thank you!</T>} />;
```

A `Question` has `id`, `type` (`'single'`, `'multiple'`, `'scale'`, `'rating'` (stars), `'yesno'`, `'text'`), `title`, `description`, `required`, `options` (single, multiple), `min` and `max` (a scale; how many of multiple), `labels` (the words at both ends of a scale), `placeholder`, `multiline`, and `when(answers)`: it is asked only when that is true. `Questionnaire` shows one question at a time with a progress bar, Back and Next (`paged={false}`: all in one page); a required question or too few choices stop it with an error. Props: `questions`, `value` with `onChange` (or kept inside), `onSubmit(answers)` (may be async: the button waits), `submitText`, `done` (shown afterwards). Only the questions that were asked are in the answers. `visibleQuestions(questions, answers)` and `questionError(question, answer)` are the parts.

<img src="/lupine.js/assets/doc/demo/questionnaire.png" width="300" alt="Questionnaire">

## Parts for controls of your own

| Name | Meaning |
| --- | --- |
| `Field` | label above, error or hint below any control |
| `InputBox` | the frame of an input (`focused`, `error`, `disabled`, `onPress`) |
| `SelectBox` | a field that shows `text()` (or `tags()`: small tags with an x) and calls `onPress`: the base of `Select` and the pickers |
| `toOptions(list)` | values or options → `{ label, value }[]` |
| `clamp(v, min, max)`, `snapTo(v, min, max, step)` | numbers for sliders and steppers |
| `trackGesture`, `trackThumb` | the touch handling and the thumb of `RangeSlider` |

<img src="/lupine.js/assets/doc/demo/choices.png" width="280" alt="Checkbox, RadioGroup"> <img src="/lupine.js/assets/doc/demo/numbers.png" width="280" alt="Stepper, InputNumber"> <img src="/lupine.js/assets/doc/demo/range.png" width="280" alt="RangeSlider">
