import { createSignal, Text, View } from 'lupine.native.core';
import {
  Button, Checkbox, Chips, col, CopyButton, createForm, EditableLabel, IconButton, InputNumber, PasswordField, Progress, ProgressRing, RadioGroup, RangeSlider, rules, SearchInput, SegmentedControl, Select, Skeleton, Stars, Stepper, T,
  TagInput, TextField, Toast,
} from '../../index';
import type { Example } from '../types';
import * as icons from 'lupine.core/icons';

export { pickers } from './pickers';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14 } as const;
const between = { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' } as const;

const Buttons = () => {
  const [loading, setLoading] = createSignal(false);
  const [bold, setBold] = createSignal(false);
  const [playing, setPlaying] = createSignal(false);
  const [liked, setLiked] = createSignal(false);
  const load = () => {
    setLoading(true);
    setTimeout(() => setLoading(false), 1500);
  };
  return (
    <>
      <View style={row}>
        <Button kind='primary' title='Primary' onPress={() => Toast.info('Primary')} />
        <Button title='Secondary' />
        <Button kind='outline' title='Outline' />
        <Button kind='ghost' title='Ghost' />
        <Button kind='destructive' title='Delete' icon={icons.trash} />
      </View>
      <View style={row}>
        <Button size='small' title='Small' />
        <Button size='large' title='Large' icon={icons.download} />
        <Button title='Loading' loading={loading} onPress={load} />
        <Button title='Disabled' disabled />
      </View>
      <T kind='caption'>selected: it stays pressed</T>
      <View style={row}>
        <Button testID='bold' title='Bold' selected={bold} onPress={() => setBold(!bold())} />
        <Button testID='play' kind='primary' title={() => (playing() ? 'Pause' : 'Play')} icon={() => (playing() ? icons.pause : icons.play)} selected={playing} onPress={() => setPlaying(!playing())} />
        <IconButton testID='like' name={icons.heart} selected={liked} onPress={() => setLiked(!liked())} />
        <IconButton name={icons.shareNodes} onPress={() => Toast.info('Share')} />
      </View>
      <T kind='caption' testID='buttons-value'>{() => `${bold()} ${playing()} ${liked()}`}</T>
    </>
  );
};

const Segments = () => {
  const [v, setV] = createSignal('week');
  return (
    <>
      <SegmentedControl testID='seg' options={['day', 'week', 'month', 'year']} value={v} onChange={setV} />
      <T kind='caption' testID='seg-value'>{v}</T>
    </>
  );
};

const Numbers = () => {
  const [a, setA] = createSignal(2);
  const [b, setB] = createSignal(20);
  return (
    <>
      <View style={between}><T>Stepper</T><Stepper testID='stepper' value={a} onChange={setA} min={0} max={5} /></View>
      <View style={between}><T>Stepper, half</T><Stepper value={() => a() / 2} onChange={(v) => setA(v * 2)} min={0} max={2.5} step={0.5} format={(v) => `${v.toFixed(1)} h`} /></View>
      <InputNumber testID='number' label='InputNumber' unit='kg' value={b} onChange={setB} min={0} max={100} step={5} />
    </>
  );
};

const ChipsDemo = () => {
  const [one, setOne] = createSignal<string | null>('M');
  const [many, setMany] = createSignal<readonly string[]>(['tea']);
  return (
    <>
      <Chips testID='size' options={['S', 'M', 'L', 'XL']} value={one} onChange={setOne} />
      <Chips testID='drinks' multiple options={[{ label: 'Tea', value: 'tea', icon: icons.heart }, { label: 'Coffee', value: 'coffee' }, { label: 'Juice', value: 'juice' }, { label: 'Water', value: 'water' }]} value={many} onChange={setMany} />
      <T kind='caption' testID='chips-value'>{() => `${one()} ${many().join(' ')}`}</T>
    </>
  );
};

const Choices = () => {
  const [on, setOn] = createSignal(true);
  const [plan, setPlan] = createSignal<string | null>('free');
  return (
    <>
      <View style={row}>
        <Checkbox testID='check' label='Checkbox' value={on} onChange={setOn} />
        <Checkbox label='disabled' value={on} onChange={setOn} disabled />
      </View>
      <RadioGroup testID='plan' horizontal options={[{ label: 'Free', value: 'free' }, { label: 'Pro', value: 'pro' }, { label: 'Team', value: 'team', disabled: true }]} value={plan} onChange={setPlan} />
      <T kind='caption' testID='choice-value'>{() => `${on()} ${plan()}`}</T>
    </>
  );
};

const Fields = () => {
  const [q, setQ] = createSignal('');
  const [pass, setPass] = createSignal('secret');
  const [name, setName] = createSignal('Ada Lovelace');
  return (
    <>
      <SearchInput testID='search' value={q} onChangeText={setQ} />
      <TextField label='TextField' hint='with an icon and a hint' icon={icons.user} value={name} onChangeText={setName} clearable testID='field' />
      <PasswordField testID='password' label='PasswordField' value={pass} onChangeText={setPass} />
      <View style={between}><T>EditableLabel</T><EditableLabel testID='label' value={name} onSave={setName} required /></View>
    </>
  );
};

const Tags = () => {
  const [tags, setTags] = createSignal(['signals', 'native']);
  return <TagInput testID='tags' label='TagInput' hint='Enter or a comma adds one' value={tags} onChange={setTags} max={6} />;
};

export const fruits = ['Apple', 'Banana', 'Cherry', 'Date', 'Elderberry', 'Fig', 'Grape', 'Honeydew', 'Kiwi', 'Lemon', 'Mango', 'Nectarine', 'Orange', 'Papaya', 'Quince', 'Raspberry'];
const Selects = () => {
  const [one, setOne] = createSignal<string | null>(null);
  const [many, setMany] = createSignal<readonly string[]>(['Fig', 'Kiwi']);
  return (
    <>
      <Select testID='select' label='Select' options={fruits} value={one} onChange={setOne} />
      <Select testID='multi' label='Select, several' multiple search options={fruits} value={many} onChange={setMany} />
    </>
  );
};

const FormDemo = () => {
  const form = createForm({ name: '', mail: 'ada@', age: 16, terms: false }, { name: rules.required(), mail: [rules.required(), rules.email()], age: rules.min(18), terms: rules.required() });
  return (
    <>
      <TextField testID='form-name' label='Name *' {...form.text('name')} />
      <TextField testID='form-mail' label='Email *' keyboardType='email' {...form.text('mail')} />
      <View style={between}><T>Age</T><Stepper testID='form-age' {...form.field('age')} min={0} /></View>
      <T kind='caption' style={{ color: col('error') }}>{() => form.error('age')}</T>
      <Checkbox testID='form-terms' label='I agree' {...form.field('terms')} />
      <View style={row}>
        <Button testID='form-send' kind='primary' title='Send' onPress={() => (form.validate() ? Toast.success(JSON.stringify(form.values())) : Toast.error('Not complete'))} />
        <Button testID='form-reset' title='Reset' onPress={form.reset} />
      </View>
    </>
  );
};

/** createForm with rules that look at other fields or answer later, a submit that waits, and errors of the server */
const SignUpDemo = () => {
  const [done, setDone] = createSignal('');
  const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const form = createForm(
    { user: '', mail: '', password: '', again: '' },
    {
      user: [rules.required(), rules.min(3), async (v: string) => (await wait(300), v === 'admin' && 'Taken')],
      mail: [rules.required(), rules.email()],
      password: [rules.required(), rules.min(8)],
      again: [rules.required(), rules.sameAs('password')],
    },
    {
      showErrors: 'blur',
      onSubmit: async (v) => {
        await wait(600);
        if (v.mail === 'taken@example.com') return { mail: 'Already registered' };
        setDone(`welcome ${v.user}`);
      },
    },
  );
  return (
    <>
      <TextField testID='su-user' label='User name' {...form.text('user')} hint={() => (form.checking() ? 'checking…' : '')} />
      <TextField testID='su-mail' label='Email' keyboardType='email' {...form.text('mail')} />
      <PasswordField testID='su-password' label='Password' {...form.text('password')} />
      <PasswordField testID='su-again' label='Password again' {...form.text('again')} />
      <View style={row}>
        <Button testID='su-send' kind='primary' title='Sign up' loading={form.submitting} onPress={() => void form.submit()} />
        <Button testID='su-reset' title='Reset' onPress={() => (form.reset(), setDone(''))} />
        <T kind='caption' testID='su-dirty'>{() => (form.dirty() ? 'changed' : 'unchanged')}</T>
      </View>
      <T testID='su-done'>{() => done() || ' '}</T>
    </>
  );
};

const RangeDemo = () => {
  const [v, setV] = createSignal<readonly [number, number]>([20, 70]);
  return (
    <>
      <RangeSlider testID='range' value={v} onChange={setV} min={0} max={100} step={5} minDistance={10} format={(n) => `$${n}`} />
      <T kind='caption' testID='range-value'>{() => v().join(' – ')}</T>
    </>
  );
};

const ProgressDemo = () => {
  const [v, setV] = createSignal(0.35);
  return (
    <>
      <Progress testID='progress' value={v} />
      <View style={{ ...row, justifyContent: 'space-between' }}>
        <ProgressRing value={v}><Text style={{ fontSize: 14, fontWeight: '600', color: col('text') }}>{() => `${Math.round(v() * 100)}%`}</Text></ProgressRing>
        <ProgressRing value={v} size={48} width={10} color={col('success')} />
        <ProgressRing value={v} size={32} width={3} color={col('warning')} />
        <Button testID='progress-more' size='small' title='+ 15 %' onPress={() => setV(v() >= 1 ? 0 : Math.min(1, v() + 0.15))} />
      </View>
    </>
  );
};

const StarsDemo = () => {
  const [v, setV] = createSignal(3);
  const [last, setLast] = createSignal(0);
  return (
    <>
      <View style={row}><Stars testID='stars' size={30} value={v} onChange={setV} /><T testID='stars-value'>{v}</T></View>
      <View style={row}><Stars testID='stars-own' value={2} onChange={setLast} /><T testID='stars-last'>{last}</T></View>
      <View style={row}><Stars value={3.6} size={16} /><T kind='caption'>3.6</T><Stars value={4} max={4} size={16} color='#ff2d55' /></View>
    </>
  );
};

const Loading = () => (
  <View style={{ flexDirection: 'row', gap: 12 }}>
    <Skeleton width={48} height={48} radius={24} />
    <View style={{ flex: 1, gap: 10, justifyContent: 'center' }}><Skeleton width='60%' /><Skeleton /></View>
  </View>
);

const Copy = () => (
  <View style={row}>
    <T style={{ fontFamily: 'monospace' }}>npm i lupine.js</T>
    <CopyButton testID='copy' text='npm i lupine.js' label='Copy' />
    <CopyButton text='npm i lupine.js' />
  </View>
);

export const forms: Example[] = [
  {
    id: 'buttons', title: 'Button, IconButton', render: Buttons,
    test: async (t) => {
      await t.click('bold');
      await t.click('play');
      await t.click('like');
      await t.click('like');
      t.check('Button, IconButton: selected', t.text('buttons-value'), 'true true false');
      t.check('Button: the title follows', t.text('play-title'), 'Pause');
    },
  },
  { id: 'segmented', title: 'SegmentedControl', render: Segments },
  { id: 'numbers', title: 'Stepper, InputNumber', render: Numbers },
  { id: 'chips', title: 'Chips', render: ChipsDemo },
  { id: 'choices', title: 'Checkbox, RadioGroup', render: Choices },
  { id: 'fields', title: 'SearchInput, TextField, PasswordField, EditableLabel', render: Fields },
  { id: 'tags', title: 'TagInput', render: Tags },
  { id: 'select', title: 'Select', render: Selects },
  { id: 'form', title: 'createForm', render: FormDemo },
  { id: 'signup', title: 'createForm: async rules, sameAs, submit, errors of the server', render: SignUpDemo },
  { id: 'range', title: 'RangeSlider', render: RangeDemo },
  { id: 'progress', title: 'Progress, ProgressRing', render: ProgressDemo },
  { id: 'stars', title: 'Stars', render: StarsDemo },
  { id: 'skeleton', title: 'Skeleton', render: Loading },
  { id: 'copy', title: 'CopyButton', render: Copy },
];
