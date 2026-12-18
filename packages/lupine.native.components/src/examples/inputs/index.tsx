import { createSignal, Image, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import {
  Button, Calendar, Checkbox, CheckboxGroup, col, Cropper, CropperHandle, CropRect, DayMark, formatDate, Knob, KeypadField, MarkSlider, MaskInput, MonthGrid, MonthPicker, NumberKeyboard, Progress,
  ProgressRing, QuarterPicker, RadioGroup, RangeSlider, SeekBar, SegmentedControl, Select, Signature, SignatureHandle, SkeletonPreset, Skeleton, Stars, T, TreeNode, TreeSelect, YearPicker,
} from '../../index';
import { usePictures } from '../overlays/pictures';
import type { Example } from '../types';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14 } as const;

// ---- forms

const KeyboardDemo = () => {
  const [amount, setAmount] = createSignal('');
  const [pin, setPin] = createSignal('');
  const [id, setId] = createSignal('');
  return (
    <>
      <T kind='caption'>a panel: decimal, 2 decimals</T>
      <T testID='nk-value' style={{ fontSize: 22, fontWeight: '600' }}>{() => amount() || '0'}</T>
      <View style={{ borderRadius: 10, overflow: 'hidden' }}>
        <NumberKeyboard testID='nk' decimal decimals={2} maxLength={9} value={amount} onChange={setAmount} />
      </View>
      <KeypadField testID='nk-pin' label='PIN (random keys, in a sheet)' secure random maxLength={6} value={pin} onChange={setPin} placeholder='6 digits' />
      <T kind='caption' testID='nk-pin-value'>{pin}</T>
      <KeypadField testID='nk-id' label='extraKey X' extraKey='X' maxLength={10} value={id} onChange={setId} />
    </>
  );
};

const MaskDemo = () => {
  const [phone, setPhone] = createSignal('');
  const [card, setCard] = createSignal('4242424242424242');
  const [date, setDate] = createSignal('');
  const [code, setCode] = createSignal('');
  return (
    <>
      <MaskInput testID='mask-phone' label='Phone' mask='(999) 999-9999' value={phone} onChange={setPhone} />
      <T kind='caption' testID='mask-phone-raw'>{() => `raw: ${phone()}`}</T>
      <MaskInput testID='mask-card' label='Card' mask='9999 9999 9999 9999' value={card} onChange={setCard} icon={icons.creditCard} />
      <MaskInput testID='mask-date' label='Date' mask='99/99/9999' placeholder='MM/DD/YYYY' value={date} onChange={setDate} />
      <MaskInput label='Letters and digits' mask='aa-9999' value={code} onChange={setCode} />
    </>
  );
};

const food = [
  { label: 'Apple', value: 'apple', group: 'Fruit' },
  { label: 'Banana', value: 'banana', group: 'Fruit' },
  { label: 'Cherry', value: 'cherry', group: 'Fruit' },
  { label: 'Carrot', value: 'carrot', group: 'Vegetables' },
  { label: 'Kale', value: 'kale', group: 'Vegetables', description: 'Dark green leaves' },
  { label: 'Rice', value: 'rice', group: 'Grains' },
  { label: 'Oats', value: 'oats', group: 'Grains' },
];
const SelectMoreDemo = () => {
  const [one, setOne] = createSignal<string | null>(null);
  const [many, setMany] = createSignal<readonly string[]>(['banana', 'kale']);
  return (
    <>
      <Select testID='sg' label='Groups' options={food} value={one} onChange={setOne} />
      <Select testID='sg-tags' label='Several, as tags' multiple tags search options={food} value={many} onChange={setMany} />
      <T kind='caption' testID='sg-tags-value'>{() => many().join(',')}</T>
    </>
  );
};

const places: TreeNode[] = [
  { key: 'eu', label: 'Europe', items: [{ key: 'fr', label: 'France' }, { key: 'de', label: 'Germany' }, { key: 'it', label: 'Italy' }] },
  { key: 'as', label: 'Asia', items: [{ key: 'jp', label: 'Japan' }, { key: 'cn', label: 'China', items: [{ key: 'bj', label: 'Beijing' }, { key: 'sh', label: 'Shanghai' }] }] },
  { key: 'other', label: 'Elsewhere' },
];
const TreeSelectDemo = () => {
  const [one, setOne] = createSignal<string | null>('sh');
  const [many, setMany] = createSignal<readonly string[]>(['fr', 'de', 'it', 'jp']);
  return (
    <>
      <TreeSelect testID='ts' label='One node' items={places} value={one} onChange={setOne} />
      <TreeSelect testID='ts-many' label='Several (checking a node checks its children)' multiple tags items={places} value={many} onChange={setMany} />
      <T kind='caption' testID='ts-many-value'>{() => many().join(',')}</T>
    </>
  );
};

const plans = [
  { label: 'Basic', value: 'basic', description: '1 user, 10 GB', icon: icons.user },
  { label: 'Team', value: 'team', description: 'Up to 10 users, 1 TB', icon: icons.users },
  { label: 'Company', value: 'company', description: 'Everyone, no limits', icon: icons.building, disabled: true },
];
const GroupsDemo = () => {
  const [langs, setLangs] = createSignal<readonly string[]>(['ts']);
  const [days, setDays] = createSignal<readonly string[]>(['Mon', 'Wed']);
  const [plan, setPlan] = createSignal<string | null>('basic');
  const [extras, setExtras] = createSignal<readonly string[]>([]);
  return (
    <>
      <T kind='caption'>CheckboxGroup: min 1, max 2</T>
      <CheckboxGroup testID='cbg' options={[{ label: 'TypeScript', value: 'ts' }, { label: 'Rust', value: 'rust' }, { label: 'Go', value: 'go' }]} value={langs} onChange={setLangs} min={1} max={2} />
      <T kind='caption' testID='cbg-value'>{() => langs().join(',')}</T>
      <CheckboxGroup horizontal options={['Mon', 'Tue', 'Wed', 'Thu', 'Fri']} value={days} onChange={setDays} />
      <T kind='caption'>RadioGroup cards</T>
      <RadioGroup testID='rcards' cards options={plans} value={plan} onChange={setPlan} />
      <T kind='caption'>CheckboxGroup cards, horizontal</T>
      <CheckboxGroup
        testID='ccards' cards horizontal value={extras} onChange={setExtras}
        options={[{ label: 'Backup', value: 'backup', icon: icons.cloud, description: 'Every night' }, { label: 'Support', value: 'support', icon: icons.headphones, description: '24 hours' }]}
      />
      <T kind='caption' testID='cards-value'>{() => `${plan()} ${extras().join(',')}`}</T>
    </>
  );
};

const SliderMarksDemo = () => {
  const [v, setV] = createSignal(40);
  const [r, setR] = createSignal<readonly [number, number]>([20, 60]);
  const [t, setT] = createSignal(37);
  return (
    <>
      <MarkSlider testID='ms' value={v} onChange={setV} step={10} ticks bubble marks={[0, 50, 100]} format={(n) => `${n}%`} />
      <T kind='caption' testID='ms-value'>{() => String(v())}</T>
      <RangeSlider testID='ms-range' value={r} onChange={setR} step={5} bubble='always' marks={[{ value: 0, label: 'Free' }, { value: 50 }, { value: 100, label: '$100' }]} format={(n) => `$${n}`} />
      <T kind='caption' testID='ms-range-value'>{() => r().join(' – ')}</T>
      <MarkSlider value={t} onChange={setT} min={16} max={40} step={0.5} color={col('error')} marks={[16, 28, 40]} format={(n) => `${n}°`} bubble />
    </>
  );
};

const SeekBarDemo = () => {
  const length = 225; // seconds
  const [at, setAt] = createSignal(64);
  const [under, setUnder] = createSignal<number | null>(null);
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  return (
    <>
      <SeekBar testID='seek' value={() => at() / length} onMove={(v) => setUnder(v === null ? null : v * length)} onSeek={(v) => setAt(v * length)} />
      <T kind='caption' testID='seek-time'>{() => `${clock(under() ?? at())} / ${clock(length)}`}</T>
      <SeekBar value={() => at() / length} onSeek={(v) => setAt(v * length)} thin={2} thick={6} knob={0} knobActive={14} color={col('warning')} glow='rgba(255,170,0,0.6)' />
    </>
  );
};

const KnobDemo = () => {
  const [volume, setVolume] = createSignal(30);
  const [pan, setPan] = createSignal(0);
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 28, alignItems: 'center' }}>
        <Knob testID='knob' value={volume} onChange={setVolume} label='Volume' />
        <Knob testID='knob-turn' mode='turn' size={80} min={-50} max={50} value={pan} onChange={setPan} label='Pan' color={col('warning')} />
        <Knob value={7} onChange={() => {}} min={0} max={10} size={56} disabled />
      </View>
      <T kind='caption' testID='knob-values'>{() => `${volume()} ${pan()}`}</T>
    </>
  );
};

const StarsMoreDemo = () => {
  const [v, setV] = createSignal(2.5);
  const [likes, setLikes] = createSignal(3);
  return (
    <>
      <View style={row}><Stars testID='half' allowHalf size={30} value={v} onChange={setV} /><T testID='half-value'>{() => String(v())}</T></View>
      <View style={row}><Stars testID='hearts' icon={icons.heart} color='#ff2d55' value={likes} onChange={setLikes} /><T testID='hearts-value'>{() => String(likes())}</T></View>
      <View style={row}><Stars testID='ro' readonly value={4.3} onChange={() => setV(0)} size={18} /><T kind='caption'>readonly 4.3</T></View>
    </>
  );
};

const SignatureDemo = () => {
  let pad: SignatureHandle;
  const [out, setOut] = createSignal('');
  const [png, setPng] = createSignal('');
  return (
    <>
      <Signature testID='sign' ref={(h) => (pad = h)} onChange={(s) => setOut(`${s.length} strokes`)} />
      <View style={row}>
        <Button testID='sign-svg' size='small' title='SVG path' onPress={() => setOut(`${pad.isEmpty() ? 'empty' : 'path'} ${pad.toPath().length}`)} />
        <Button testID='sign-png' size='small' title='PNG' onPress={() => void pad.toPng({ color: '#000000', background: '#ffffff' }).then(setPng)} />
      </View>
      <T kind='caption' testID='sign-out'>{out}</T>
      {() => (png() ? <Image testID='sign-image' src={png()} resizeMode='contain' style={{ width: 180, height: 60, borderWidth: 1, borderColor: col('border') }} /> : null)}
    </>
  );
};

const CropperDemo = () => {
  const pictures = usePictures();
  const [shape, setShape] = createSignal<'circle' | 'rect'>('circle');
  const [keep, setKeep] = createSignal(true);
  const [rect, setRect] = createSignal<CropRect | null>(null);
  const [out, setOut] = createSignal('');
  let cropper: CropperHandle;
  const show = (r: CropRect | null) => (r ? `${r.x},${r.y} ${r.width}×${r.height}` : '');
  return (
    <>
      <SegmentedControl testID='crop-shape' options={[{ label: 'Avatar', value: 'circle' }, { label: '16:9', value: 'rect' }]} value={shape} onChange={(s) => (setShape(s), setRect(null), setOut(''))} />
      {() => {
        const circle = shape() === 'circle';
        return <Cropper testID='crop' src={() => pictures()[1] ?? ''} shape={circle ? 'circle' : 'rect'} aspect={circle ? 1 : 16 / 9} keepAspect={keep} height={260} ref={(h) => (cropper = h)} onChange={setRect} />;
      }}
      {() => (shape() === 'rect' ? <Checkbox testID='crop-keep' label='Keep the aspect (16:9)' value={keep} onChange={setKeep} /> : null)}
      <T kind='caption' style={{ color: col('textTertiary') }}>Drag the frame or its corners; outside it the picture moves. Two fingers, a pinch of a trackpad or ctrl + the wheel zoom.</T>
      <View style={row}>
        <Button testID='crop-go' size='small' title='Crop' onPress={() => (setRect(cropper.rect()), void cropper.toPng({ width: 160 }).then(setOut))} />
        <Button testID='crop-reset' size='small' title='Reset' onPress={() => cropper.reset()} />
      </View>
      <T kind='caption' testID='crop-rect'>{() => show(rect())}</T>
      {() => (out() ? <Image testID='crop-image' src={out()} style={{ width: 80, height: shape() === 'circle' ? 80 : 45 }} /> : null)}
    </>
  );
};

// ---- pickers

const PeriodDemo = () => {
  const [month, setMonth] = createSignal<Date | null>(new Date(2026, 2, 1));
  const [quarter, setQuarter] = createSignal<Date | null>(null);
  const [year, setYear] = createSignal<Date | null>(new Date(2026, 0, 1));
  const [inline, setInline] = createSignal<Date | null>(new Date(2026, 4, 1));
  return (
    <>
      <MonthPicker testID='mp' label='MonthPicker' value={month} onChange={setMonth} />
      <QuarterPicker testID='qp' label='QuarterPicker' value={quarter} onChange={setQuarter} />
      <YearPicker testID='yp' label='YearPicker (2000 – 2030)' value={year} onChange={setYear} min={new Date(2000, 0, 1)} max={new Date(2030, 11, 31)} />
      <T kind='caption'>MonthGrid, not before April 2026</T>
      <MonthGrid testID='mg' value={inline} onChange={setInline} min={new Date(2026, 3, 1)} />
      <T kind='caption' testID='mg-value'>{() => (inline() ? formatDate(inline()!) : '')}</T>
    </>
  );
};

const holidays: { [day: string]: string } = { '2026-11-3': 'Culture Day', '2026-11-23': 'Labor Day' };
const CalendarMarksDemo = () => {
  const [d, setD] = createSignal<Date | null>(new Date(2026, 10, 12));
  const [busy, setBusy] = createSignal(true);
  const marks = (x: Date): DayMark | null => {
    const n = x.getDate();
    if (holidays[`${x.getFullYear()}-${x.getMonth() + 1}-${n}`]) return { color: '#e03131', background: 'rgba(224,49,49,0.12)' };
    if (!busy()) return null;
    if (n === 5) return { dots: ['#1677ff', '#34c759', '#ff9500'] };
    if (n === 10) return { dots: 1, badge: '3' };
    if (n === 18) return { dots: ['#ff2d55'], badge: 'new', badgeColor: '#7048e8' };
    if (n === 26) return { disabled: true };
    return null;
  };
  return (
    <>
      <Calendar testID='cm' value={d} onChange={setD} weekStart={1} marks={marks} disabledDate={(x) => x.getDay() === 0} />
      <Checkbox testID='cm-busy' label='Events (the marks are read again)' value={busy} onChange={setBusy} />
      <T kind='caption' testID='cm-value'>{() => (d() ? formatDate(d()!) : '')}</T>
    </>
  );
};

// ---- display

const SkeletonMoreDemo = () => {
  const [loading, setLoading] = createSignal(true);
  return (
    <>
      <Checkbox testID='sk-loading' label='Loading' value={loading} onChange={setLoading} />
      <SkeletonPreset testID='sk-avatar' kind='avatar' lines={2} animation='shimmer' loading={loading}>
        <T testID='sk-done'>Ada Lovelace wrote the first program.</T>
      </SkeletonPreset>
      <SkeletonPreset kind='list' rows={2} animation='shimmer' />
      <SkeletonPreset kind='card' lines={2} />
      <View style={row}>
        <Skeleton circle width={32} animation='shimmer' />
        <Skeleton width={120} height={20} radius={10} animation='none' />
      </View>
    </>
  );
};

const ProgressMoreDemo = () => {
  const [v, setV] = createSignal(0.45);
  return (
    <>
      <Progress testID='pm-striped' value={v} striped animated />
      <Progress testID='pm-inside' value={v} showValue='inside' color={col('success')} />
      <Progress testID='pm-after' value={v} showValue />
      <Progress testID='pm-steps' value={v} steps={5} showValue format={(n) => `${Math.round(n * 5)} / 5`} />
      <View style={row}>
        <ProgressRing testID='pm-ring' value={v} showValue size={72} />
        <ProgressRing value={v} showValue size={48} width={5} color={col('warning')} />
      </View>
      <View style={row}>
        <Button testID='pm-less' size='small' title='−10%' onPress={() => setV(Math.max(0, +(v() - 0.1).toFixed(2)))} />
        <Button testID='pm-more' size='small' title='+10%' onPress={() => setV(Math.min(1, +(v() + 0.1).toFixed(2)))} />
      </View>
    </>
  );
};

export const inputsForms: Example[] = [
  { id: 'numkeys', title: 'NumberKeyboard, KeypadField', render: KeyboardDemo },
  { id: 'mask-input', title: 'MaskInput', render: MaskDemo },
  { id: 'select-groups', title: 'Select: groups, tags', render: SelectMoreDemo },
  { id: 'tree-select', title: 'TreeSelect', render: TreeSelectDemo },
  { id: 'checkbox-group', title: 'CheckboxGroup, CheckboxCard, RadioCard', render: GroupsDemo },
  { id: 'mark-slider', title: 'MarkSlider, RangeSlider marks', render: SliderMarksDemo },
  { id: 'seek-bar', title: 'SeekBar: thicker under the finger', render: SeekBarDemo },
  { id: 'knob', title: 'Knob', render: KnobDemo },
  { id: 'stars-more', title: 'Stars: half, icons, readonly', render: StarsMoreDemo },
  { id: 'signature', title: 'Signature', render: SignatureDemo },
  { id: 'cropper', title: 'Cropper', render: CropperDemo },
];
export const inputsPickers: Example[] = [
  { id: 'month-year', title: 'MonthPicker, QuarterPicker, YearPicker, MonthGrid', render: PeriodDemo },
  { id: 'calendar-marks', title: 'Calendar: marks, badges, disabled days', render: CalendarMarksDemo },
];
export const inputsDisplay: Example[] = [
  { id: 'skeleton-more', title: 'Skeleton: shimmer, SkeletonPreset', render: SkeletonMoreDemo },
  { id: 'progress-more', title: 'Progress: striped, text, steps', render: ProgressMoreDemo },
];
