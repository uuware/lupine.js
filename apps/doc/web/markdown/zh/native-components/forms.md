---
title: 表单
---

# 表单

## 一个表单

`createForm` 保存表单的值并检查它们。某个字段被修改过（或者离开过，见下面的 `showErrors`），或调用过 `validate()`、`submit()` 之后，它的错误才会显示。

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
| `text(name)` | 给文本框用的 `value`、`onChangeText`、`onBlur`、`error` 和 `ref` |
| `field(name)` | 给其他控件用的 `value`、`onChange` 和 `error` |
| `value(name)` `set(name, v)` `values()` | 读和写 |
| `error(name)` | 修改过的字段（或 `validate()` 之后）的错误信息 |
| `valid()` | 所有值是否都正确（不显示错误；不等待异步规则） |
| `validate()` | 显示所有错误，并跳到第一个错误；没有错误时返回 `true` |
| `validateAll()` | 同上，但也检查异步规则：返回 `true` 或 `false` 的 promise |
| `submit()` | 先 `validateAll()`，再调用 `onSubmit`；成功时返回 `true` 的 promise |
| `setErrors({ name: message })` | 给字段设置自己的错误信息，比如服务器返回的；字段一改就消失 |
| `dirty()` | 有值和初始值不同 |
| `checking()` `submitting()` | 异步规则正在检查 / `onSubmit` 正在运行 |
| `formError()` | `onSubmit` 抛出的错误信息，没有时为 `''` |
| `anchor(name)` | 放在非文本框控件外层 View 上的 `ref`，用来滚动到它 |
| `scroll()` | 给表单外层 `ScrollView` 用的 `ref` 和 `onScroll` |
| `reset()` | 恢复初始值，清除错误 |

`rules.required()`、`rules.email()`、`rules.pattern(regexp)`、`rules.min(n)`、`rules.max(n)`（`min`/`max` 用于数字，或文字的长度）、`rules.sameAs(name)`（和另一个字段相同，比如再输一次密码）；每个规则的最后一个参数可以是自定义的错误信息。除了 `required`，空值都算通过。自定义规则是一个接收值的函数，返回错误信息或什么都不返回：`(v: string) => v.includes(' ') && '不能有空格'`。它的第二个参数是表单的所有值。

没有标签的控件（`Checkbox`、`Stepper`、`Chips`、`SegmentedControl`……）自己不显示错误：把它们放进 `Field`（`label`、`error`、`hint`）。

<img src="/lupine.js/assets/doc/demo/form.png" width="320" alt="createForm">

规则也可以稍后才给出答案，返回一个 promise（比如用户名是否已被占用）；表单可以用 `submit()` 提交：

```tsx
import { ScrollView, View } from 'lupine.native.core';
import { Button, col, createForm, PasswordField, rules, T, TextField } from 'lupine.native.components';
import { nameTaken, signUp } from './api'; // 你自己请求服务器的函数

export const Register = () => {
  const form = createForm(
    { user: '', mail: '', password: '', again: '' },
    {
      user: [rules.required(), rules.min(3), async (v: string) => (await nameTaken(v)) && '已被占用'],
      mail: [rules.required(), rules.email()],
      password: [rules.required(), rules.min(8)],
      again: [rules.required(), rules.sameAs('password')],
    },
    {
      showErrors: 'blur',
      onSubmit: async (values) => {
        const answer = await signUp(values); // 抛出的错误显示在 formError() 里
        if (answer.mailTaken) return { mail: '这个邮箱已经注册过了' }; // 显示在这个字段下面
      },
    }
  );
  return (
    <ScrollView {...form.scroll()} style={{ flex: 1 }}>
      <View style={{ gap: 14, padding: 16 }}>
        <TextField label='用户名' {...form.text('user')} hint={() => (form.checking() ? '检查中…' : '')} />
        <TextField label='邮箱' keyboardType='email' {...form.text('mail')} />
        <PasswordField label='密码' {...form.text('password')} />
        <PasswordField label='再输一次密码' {...form.text('again')} />
        <T kind='caption' style={{ color: col('error') }}>{form.formError}</T>
        <Button title='注册' kind='primary' block loading={form.submitting} disabled={() => !form.dirty()} onPress={() => void form.submit()} />
      </View>
    </ScrollView>
  );
};
```

`createForm` 的第三个参数是选项：

| 选项 | 说明 |
| --- | --- |
| `onSubmit(values)` | `submit()` 拿到正确的值后做什么。它可以返回（或 resolve 为）`{ name: message }`：服务器给的错误，显示在对应字段下面。它抛出的错误由 `formError()` 显示 |
| `showErrors` | `'change'`（默认）：字段被修改后显示错误；`'blur'`：离开字段后才显示 |

异步规则在离开文本框时运行，`validateAll()` 和 `submit()` 也会运行它们；运行期间 `checking()` 为真。表单的 `ScrollView` 上有 `{...form.scroll()}` 时，`validate()`、`validateAll()` 和 `submit()` 会滚动到第一个有错误的字段，并把焦点放进去：文本框通过 `text(name)` 找到，其他控件要在外层 View 上加 `ref={form.anchor('agree')}`。

## 文本框

```tsx
import { createSignal, View } from 'lupine.native.core';
import { EditableLabel, PasswordField, SearchInput, TextField } from 'lupine.native.components';

export const Fields = () => {
  const [query, setQuery] = createSignal('');
  const [note, setNote] = createSignal('');
  const [site, setSite] = createSignal('');
  const [name, setName] = createSignal('未命名');
  return (
    <View style={{ gap: 12 }}>
      <SearchInput value={query} onChangeText={setQuery} />
      <TextField label='备注' multiline minRows={2} maxRows={5} clearable value={note} onChangeText={setNote} error={() => (note().length > 100 ? '太长了' : null)} hint='最多 100 个字符' />
      <TextField label='网站' prefix='https://' suffix='.com' value={site} onChangeText={setSite} />
      <TextField label='体重' keyboardType='decimal' suffix='kg' />
      <TextField floating label='邮箱' keyboardType='email' />
      <PasswordField label='密码' />
      <EditableLabel value={name} onSave={(v) => void setName(v)} required placeholder='点击编辑' />
    </View>
  );
};
```

`TextField` 接受 `TextInput` 的属性（`value`、`onChangeText`、`placeholder`、`keyboardType`、`multiline`、`secureTextEntry`……），另有 `label`、`error`、`hint`、`icon`、`clearable`、`prefix` 和 `suffix`（输入框前后的文字，比如 `'https://'`、`'kg'`，也可以是任意内容，比如一个小的 `PopupMenu`）、`right` 和 `containerStyle`。加上 `floating` 时，输入框为空时标签在框内，有焦点或有文字时移到边框上（placeholder 只在有焦点时显示）。`showError={false}` 时错误文字不显示在输入框下面，错误只改变输入框的颜色（默认 `true`）。`SearchInput` 是带搜索图标和清除按钮的 `TextField`，`PasswordField` 带一个显示密码的眼睛图标。`EditableLabel` 是一段文字，点击后变成输入框；`onSave` 可以返回 `false`（或返回它的 promise）来保留原来的文字。

<img src="/lupine.js/assets/doc/demo/floating.png" width="300" alt="TextField floating">

加上 `multiline` 时，输入框随文字增高，从 `minRows`（2）行到 `maxRows`（8）行，再多就滚动。高度来自文字实际的大小（`onContentSize`），换了字体也准确。

## 输入提示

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
      <Autocomplete label='水果' options={['苹果', '杏', '香蕉', '葡萄']} value={fruit} onChangeText={setFruit} clearable emptyText='没有这种水果' />
      <Autocomplete label='城市' icon={icons.mapPin} search={findCities} minChars={2} value={city} onChangeText={setCity} onSelect={(o) => console.log(o.value)} autoSelect />
    </>
  );
};
```

`Autocomplete` 是一个文本框，输入时在下面列出建议（下面放不下时显示在上面）；返回键和 Esc 会关闭列表。选中的建议传给 `onSelect`，它的 label 填进文本框。

| 属性 | 说明 |
| --- | --- |
| `options` | 文字或 `{ label, value?, description?, icon?, disabled? }`：只列出包含输入内容的选项，以它开头的排在前面 |
| `search(query)` | 代替 `options`：立即返回建议，或返回 promise（期间显示加载圈）；最后一次按键后等 `debounce` 毫秒（250）才运行 |
| `minChars` | 输入几个字后才显示建议（1；为 0 时获得焦点就列出全部） |
| `maxItems` `maxHeight` | 最多几条建议（8）、列表的高度（300，更多时可以滚动） |
| `filter(option, query)` | 代替“包含输入内容”的判断（用于 `options`） |
| `highlight` | 输入的部分加粗（默认 true） |
| `emptyText` | 没有匹配时显示的文字；没有它时列表隐藏 |
| `autoSelect` | 按回车选中第一条建议 |

另外还有文本框的属性：`value` 和 `onChangeText`（不给时自己保存文字）、`label`、`hint`、`error`、`icon`、`placeholder`、`clearable`、`disabled`、`autoFocus`、`keyboardType`、`returnKey`、`onSubmit`、`onFocus`、`onBlur`。

<img src="/lupine.js/assets/doc/demo/autocomplete.png" width="320" alt="Autocomplete">

## 验证码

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
        label='验证码'
        value={code}
        onChange={(c) => (setCode(c), setError(null))}
        onComplete={async (c) => setError((await checkCode(c)) ? null : '验证码不对')}
        error={error}
        shake
      />
      <OTP label='PIN 码' length={4} secure size='large' center />
    </>
  );
};
```

`OTP` 把一次性验证码或 PIN 码显示在一个个方框里，每格一个字符。输入时自动跳到下一格，删除时退回上一格；粘贴的验证码（“123 456”“G-123456”）会一次填满所有方框，长按也会粘贴剪贴板里的内容（`pasteOnLongPress`，默认 true）。

| 属性 | 说明 |
| --- | --- |
| `length` | 方框个数（6） |
| `value` `onChange` | 验证码；不给 `value` 时方框自己保存 |
| `onComplete(code)` | 所有方框都填满了 |
| `kind` | `'number'`（只能输数字，默认）或 `'text'`（字母和数字，转成大写，除非设了 `keepCase`） |
| `secure` | 用圆点代替字符 |
| `error` | `true` 让方框变红；是文字时还会显示在下面。`shake`：出错时方框会抖动 |
| `size` | `'small'`、`'medium'`（默认）、`'large'`，或一个方框的宽度；方框之间隔 `gap`（8） |
| `center` `disabled` `autoFocus` `label` `hint` | 和其他字段一样 |

`cleanCode(text, length, kind?)` 只保留文字里能放进方框的字符。

<img src="/lupine.js/assets/doc/demo/otp.png" width="320" alt="OTP">

## 数字键盘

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
      <KeypadField label='支付密码' secure random maxLength={6} value={pin} onChange={setPin} placeholder='6 位数字' />
    </>
  );
};

export const askId = async () => {
  const id = await openNumberKeyboard({ title: '身份证号', extraKey: 'X', maxLength: 18 }); // 取消时为 null
  if (id) console.log(id);
};
```

| 名称 | 属性 |
| --- | --- |
| `NumberKeyboard` | 放在页面里的数字键盘：`value` 加 `onChange`（按键会修改它），或者用 `onKey(key)` 接收每个按键（`'0'` 到 `'9'`、`'.'`、`'delete'`）；`onDone` 加一个“完成”键（`doneText`）；`random` 每次打乱数字的顺序（输密码时） |
| `openNumberKeyboard(options)` | 在底部面板里显示键盘，上方显示已输入的内容：`value`、`title`、`placeholder`、`secure`（显示圆点）、`random`；返回输入的文字，或 `null` |
| `KeypadField` | 点击后打开这个面板的字段：`value`、`onChange`、`label`、`error`、`hint`、`placeholder`、`title`、`secure`（值显示为圆点）、`random`、`disabled` |

三者都接受 `decimal`（小数点键；开头的 0 会被下一个数字替换）、`decimals`（小数位数）、`maxLength` 和 `extraKey`（左下角换成另一个键代替小数点，比如身份证号的 X）。`pressKey(value, key, options)` 是一个按键对值的作用。

## 输入格式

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
      <MaskInput label='电话' mask='(999) 999-9999' value={phone} onChange={(raw, text) => (setPhone(raw), console.log(text))} />
      <MaskInput label='卡号' mask='9999 9999 9999 9999' value={card} onChange={setCard} icon={icons.creditCard} />
      <MaskInput label='日期' mask='9999/99/99' placeholder='YYYY/MM/DD' value={date} onChange={setDate} />
    </>
  );
};

applyMask('(999) 999-9999', '5551'); // '(555) 1'
unmask('(999) 999-9999', '(555) 12'); // '55512'
```

`MaskInput` 是会按格式整理输入内容的文本框。`mask` 里 `9` 代表一个数字，`a` 代表一个字母，`*` 两者都行；其余字符由输入框自动加上。`value` 保存原始字符，`onChange(raw, text)` 收到原始字符和整理后的文字。其他属性和 `TextField` 相同，但没有 `onChangeText` 和 `maxLength`。`applyMask(mask, raw)` 和 `unmask(mask, text)` 在两者之间转换。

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

## 刻度滑块和旋钮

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
      <RangeSlider value={price} onChange={setPrice} step={5} bubble='always' marks={[{ value: 0, label: '免费' }, { value: 50 }, { value: 100, label: '100 元' }]} format={(v) => `${v} 元`} />
      <View style={{ flexDirection: 'row', gap: 28 }}>
        <Knob value={volume} onChange={setVolume} label='音量' />
        <Knob mode='turn' size={80} min={-50} max={50} value={pan} onChange={setPan} label='声道' color={col('warning')} />
      </View>
    </>
  );
};
```

`MarkSlider` 是画在组件里的单滑块（不是平台的 `Slider`）：`value`、`onChange`、`min`（0）、`max`（100）、`step`、`color`、`disabled`、`onEnd`。它和 `RangeSlider` 还接受：

| 属性 | 说明 |
| --- | --- |
| `marks` | 轨道下方的刻度：`[0, 50, 100]`（文字由 `format` 决定），或 `{ value, label? }`（没有 label 时只有刻度线） |
| `ticks` | 每一步一个小刻度（最多 100 个） |
| `bubble` | 拖动时在滑块上方显示数值（`true`），或 `'always'` 一直显示 |
| `format(value)` | 数值的文字 |

`Knob` 是旋钮：一段圆弧表示当前值，中间是数字和 `label`。属性：`value`、`onChange`、`min`（0）、`max`（100）、`step`（1）、`size`（96）、`mode`（`'drag'` 默认：向上或向右拖动变大，拖 `travel` px（200）走完整个范围；`'turn'`：手指在旋钮周围的位置就是值）、`format`、`color`、`disabled`、`onEnd`。

<img src="/lupine.js/assets/doc/demo/sliders-knob.png" width="300" alt="MarkSlider、带刻度的 RangeSlider、Knob、Stars">

`SeekBar` 是播放进度条（录音、乐曲）：细细一条，填到当前位置，带一个小圆点。手指按下后它会变粗、圆点变大，并跟着手指走；松手时才跳转（`onSeek`），页面把触摸拿去滚动时不跳转。`onMove` 告诉手指所在的位置（松手时为 `null`），可在拖动时显示那里的时间。

```tsx
<SeekBar value={() => position() / length} onMove={(v) => setUnder(v)} onSeek={(v) => seek(v * length)} />
```

属性：`value`（0..1）、`onSeek`、`onMove`、`color`、`trackColor`、`knobColor`、`glow`（圆点周围的光晕颜色）、`thin` / `thick`（平时和按下时的粗细：3、8）、`knob` / `knobActive`（10、16；`knob={0}`：平时不显示圆点）、`height`（24，接收手指的高度）、`disabled`。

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

`RadioGroup`、`SegmentedControl`、`Chips` 和 `Select` 的 `options` 可以是值（`['a', 'b']`），也可以是 `{ label, value, icon?, disabled? }`。`Chips` 选一个（`value` 是一个值），加上 `multiple` 可以选多个（`value` 是数组）。`Checkbox` 和 `Radio` 接受 `label`、`disabled` 和子元素。`Stars` 的 `value` 给普通数字而不是 signal 时，它自己记住点击的值：`<Stars value={item.level} onChange={(v) => save(v)} />`。也可以用手指（或鼠标）在星星上拖动。加上 `allowHalf` 时点星星的左半边算半颗，`icon` 换成别的形状（`icons.heart`），`readonly` 只显示不接受点击。

## 选项组和选项卡片

```tsx
import { createSignal } from 'lupine.native.core';
import { CheckboxCard, CheckboxGroup, RadioGroup } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const plans = [
  { label: '基础版', value: 'basic', description: '1 个用户，10 GB', icon: icons.user },
  { label: '团队版', value: 'team', description: '最多 10 个用户，1 TB', icon: icons.users },
  { label: '企业版', value: 'company', description: '不限人数，不限容量', disabled: true },
];

export const Plan = () => {
  const [langs, setLangs] = createSignal<readonly string[]>(['ts']);
  const [plan, setPlan] = createSignal<string | null>('basic');
  const [backup, setBackup] = createSignal(false);
  return (
    <>
      <CheckboxGroup options={[{ label: 'TypeScript', value: 'ts' }, { label: 'Rust', value: 'rust' }, { label: 'Go', value: 'go' }]} value={langs} onChange={setLangs} min={1} max={2} />
      <RadioGroup cards options={plans} value={plan} onChange={setPlan} />
      <CheckboxCard title='备份' description='每天夜里' icon={icons.cloud} value={backup} onChange={setBackup} />
    </>
  );
};
```

`CheckboxGroup` 是一组复选框：`options`、`value`（数组，按选项的顺序）、`onChange`、`horizontal`，以及 `min` / `max`（最少、最多能勾几个；到了限制，其余的就不能点了）。加上 `cards` 时，`CheckboxGroup` 和 `RadioGroup` 把每个选项显示成一张卡片，带上它的 `description` 和 `icon`。

单独的卡片：`CheckboxCard`（`value`、`onChange`）和 `RadioCard`（`on`、`onPress`）接受 `title`、`description`、`icon`、`disabled`、`style` 和子元素。两者都是 `ChoiceCard`，它角上的标记 `mark` 可以是 `'check'`、`'radio'` 或 `'none'`。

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

const food = [
  { label: '苹果', value: 'apple', group: '水果' },
  { label: '香蕉', value: 'banana', group: '水果' },
  { label: '羽衣甘蓝', value: 'kale', group: '蔬菜', description: '深绿色的叶子' },
  { label: '大米', value: 'rice', group: '谷物' },
];

export const Languages = () => {
  const [one, setOne] = createSignal<string | null>(null);
  const [some, setSome] = createSignal<readonly string[]>([]);
  const [meals, setMeals] = createSignal<readonly string[]>(['banana', 'kale']);
  const options = [{ label: 'English', value: 'en' }, { label: '中文', value: 'zh' }, { label: '日本語', value: 'ja' }];
  return (
    <>
      <Select label='语言' options={options} value={one} onChange={setOne} placeholder='请选择' />
      <Select label='会说的语言' multiple search options={options} value={some} onChange={setSome} />
      <Select label='食物' multiple tags options={food} value={meals} onChange={setMeals} />
    </>
  );
};
```

选项显示在从底部弹出的面板里；`search` 在上方加一个搜索框，`multiple` 加一个“完成”按钮。带 `group` 的选项归到以它为标题的分组下（分组按第一次出现的顺序排列），`description` 是标签下面的第二行文字。多选时，`tags` 把选中的项显示成字段里带 x 的小标签。另有 `title`、`error`、`hint`、`disabled`。更多选择器（滚轮、日期、颜色、多级）见[选择器](pickers)。

## 树形选择

```tsx
import { createSignal } from 'lupine.native.core';
import { TreeNode, TreeSelect } from 'lupine.native.components';

const places: TreeNode[] = [
  { key: 'eu', label: '欧洲', items: [{ key: 'fr', label: '法国' }, { key: 'de', label: '德国' }] },
  { key: 'as', label: '亚洲', items: [{ key: 'jp', label: '日本' }, { key: 'cn', label: '中国', items: [{ key: 'bj', label: '北京' }, { key: 'sh', label: '上海' }] }] },
];

export const Regions = () => {
  const [one, setOne] = createSignal<string | null>('sh');
  const [many, setMany] = createSignal<readonly string[]>(['fr', 'de']);
  return (
    <>
      <TreeSelect label='城市' items={places} value={one} onChange={setOne} leafOnly />
      <TreeSelect label='国家' multiple tags items={places} value={many} onChange={setMany} />
    </>
  );
};
```

`TreeSelect` 在底部面板里显示一棵 [`Tree`](data) 的节点。不加 `multiple` 时选一个节点（`leafOnly`：只能选没有子节点的），`onChange` 收到它的 key 和节点本身。加 `multiple` 时节点带复选框：`value` 保存被勾选的叶子节点的 key，勾选一个节点会勾选它的子节点，`tags` 把选中的显示成标签（叶子全被勾选的节点合成一个）。另有 `label`、`error`、`hint`、`placeholder`、`title`、`disabled`。

## 签名和裁剪

```tsx
import { createSignal } from 'lupine.native.core';
import { Button, Cropper, CropperHandle, Signature, SignatureHandle } from 'lupine.native.components';

export const Sign = () => {
  let pad: SignatureHandle;
  return (
    <>
      <Signature ref={(h) => (pad = h)} height={180} onChange={(strokes) => console.log(strokes.length)} />
      <Button title='保存' onPress={async () => console.log(pad.isEmpty() ? '空的' : await pad.toPng({ background: '#ffffff' }))} />
    </>
  );
};

export const Photo = (p: { photo: string }) => {
  let cropper: CropperHandle;
  return (
    <>
      <Cropper src={p.photo} shape='circle' height={260} ref={(h) => (cropper = h)} onChange={(rect) => console.log(rect)} />
      <Button title='使用' onPress={async () => console.log(await cropper.toPng({ width: 160 }))} />
    </>
  );
};
```

`Signature` 是用手指或鼠标签名的画板，右上角有撤销和清除（`toolbar={false}`：不要它们）。属性：`penColor`（默认文字颜色）、`penWidth`（2.5）、`height`（200）、`placeholder`、`disabled`、`onChange(strokes)`、`ref`。句柄有 `clear()`、`undo()`、`isEmpty()`、`strokes()`、`toPath()`（SVG 路径数据）、`toSvg({ color?, background? })`（完整的 SVG 文件）和 `toPng({ color?, background?, scale? })`（data: URL，每点 2 像素）。

`Cropper` 在取景框下显示一张图片。手指按在框上拖动的是框，拖动框的四角改变大小，按在框外拖动的是图片；两指、触控板缩放、双击或下方的滑块（`zoomBar={false}`：不要滑块）缩放图片。属性：`src`、`shape`（`'rect'` 默认，`'circle'` 用于头像）、`aspect`（矩形的宽高比，1）、`keepAspect`（true；`false` 时拖动四角也改变宽高比；圆形总是保持）、`height`（320）、`maxZoom`（4）、`onChange(rect)`、`ref`。`CropRect` 是 `{ x, y, width, height }`，单位是图片的像素；句柄有 `rect()`、`frame()`（框在视图中的位置）、`toPng({ width? })`（data: URL；圆形时四角透明）和 `reset()`。`resizeFrame` 和 `moveFrame` 是它调整框用的纯函数。

<img src="/lupine.js/assets/doc/demo/signature.png" width="300" alt="Signature"> <img src="/lupine.js/assets/doc/demo/cropper.png" width="300" alt="Cropper">

## 电话号码

```tsx
import { createSignal } from 'lupine.native.core';
import { isValidPhone, parsePhone, PhoneInput } from 'lupine.native.components';

export const Contact = () => {
  const [phone, setPhone] = createSignal('');
  const [ok, setOk] = createSignal(true);
  return (
    <PhoneInput
      label='电话' value={phone} defaultCountry='US' preferred={['US', 'GB', 'CN']}
      onChange={(value, info) => (setPhone(value), setOk(info.valid || !info.national))}
      error={() => (ok() ? undefined : '不是这个国家的电话号码')}
    />
  );
};

parsePhone('+44 20 7946 0958'); // { country: { code: 'GB', dial: '44', … }, national: '2079460958' }
isValidPhone('+12025550123'); // true
```

`PhoneInput` 是前面带一个国家按钮（国旗和区号）的文本框；点这个按钮会打开带搜索框的国家列表。它的 `value` 是 E.164 格式（`'+8613800138000'`），`onChange(value, { country, national, valid })` 同时给出国家和国内号码；另有 `defaultCountry`、`countries`（只列出这些）、`preferred`（这些排在前面）、`label`、`error`、`hint`、`placeholder`、`disabled`。号码按所在国家的习惯分组显示。`pickCountry({ value, countries, preferred, title })` 单独打开国家列表，返回 ISO 代码；`parsePhone(value, prefer?)`（国家，和 `countryOf(code)` 给出的一样，以及国内号码）、`formatPhone(national, country)`、`phoneValue(country, national)`（E.164）、`isValidPhone(value)` 和 `flagOf(code)` 是它的组成部分。Windows 不显示国旗，国家按钮上显示的是 ISO 代码。

<img src="/lupine.js/assets/doc/demo/phone.png" width="300" alt="PhoneInput">

## 表情

```tsx
import { createSignal } from 'lupine.native.core';
import { Button, EmojiPicker, pickEmoji, T } from 'lupine.native.components';

export const React = () => {
  const [last, setLast] = createSignal('');
  return (
    <>
      <EmojiPicker onSelect={(e) => setLast(e.emoji ?? e.name)} />
      <Button title='在面板里选' onPress={async () => setLast((await pickEmoji())?.emoji ?? '')} />
      <T>{last}</T>
    </>
  );
};
```

`EmojiPicker` 有搜索框（用英文单词搜索）、最近用过的表情、肤色，每个分类一个标签页；`onSelect({ emoji, name, uri })`（`custom` 的表情才有 `uri`）。属性：`recent`、`skinTones`、`search`（都默认 true）、`categories`（只要这些：`smileys`、`people`、`nature`、`food`、`activity`、`travel`、`objects`、`symbols`、`flags`）、`custom`（`{ name, uri }`：应用自己的图片，放在单独的标签页里，标题是 `customTitle`）、`size`（40）、`height`（260）。`pickEmoji()` 在底部面板里显示它。`searchEmoji(query, max?)`、`recentEmoji()`、`addRecentEmoji(e)` 和 `clearRecentEmoji()` 是它的组成部分；最近用过的表情和肤色保存在 `storage` 里。

<img src="/lupine.js/assets/doc/demo/emojipicker.png" width="300" alt="EmojiPicker">

## 问卷

```tsx
import { Question, Questionnaire, T } from 'lupine.native.components';

const questions: Question[] = [
  { id: 'nps', type: 'scale', title: '你有多大可能向朋友推荐我们？', min: 0, max: 10, labels: ['不太可能', '非常可能'], required: true },
  { id: 'why', type: 'text', title: '我们哪里可以做得更好？', multiline: true, when: (a) => typeof a.nps === 'number' && a.nps <= 6 },
  { id: 'use', type: 'multiple', title: '你用它来做什么？', options: ['工作', '学习', '音乐'], min: 1, required: true },
  { id: 'news', type: 'yesno', title: '有新版本时要通知你吗？' },
];

export const Survey = () => <Questionnaire questions={questions} onSubmit={async (answers) => console.log(answers)} done={<T>谢谢！</T>} />;
```

一个 `Question` 有 `id`、`type`（`'single'`、`'multiple'`、`'scale'`、`'rating'`（星级）、`'yesno'`、`'text'`）、`title`、`description`、`required`、`options`（single、multiple）、`min` 和 `max`（量表的范围；multiple 要选几项）、`labels`（量表两端的文字）、`placeholder`、`multiline`，以及 `when(answers)`：只有它返回 true 时才问这个问题。`Questionnaire` 一次显示一个问题，带进度条、“上一步”和“下一步”（`paged={false}`：全部放在一页里）；必答的问题没有回答或选得太少时，会显示错误，不能继续。属性：`questions`、`value` 加 `onChange`（或由它自己保存）、`onSubmit(answers)`（可以是 async：按钮会等它完成）、`submitText`、`done`（提交之后显示）。答案里只有问过的问题。`visibleQuestions(questions, answers)` 和 `questionError(question, answer)` 是它的组成部分。

<img src="/lupine.js/assets/doc/demo/questionnaire.png" width="300" alt="Questionnaire">

## 自己做控件用的部件

| 名称 | 说明 |
| --- | --- |
| `Field` | 任意控件上方的标签、下方的错误或提示 |
| `InputBox` | 输入框的外框（`focused`、`error`、`disabled`、`onPress`） |
| `SelectBox` | 显示 `text()`（或 `tags()`：带 x 的小标签）并在点击时调用 `onPress` 的字段：`Select` 和各种选择器的基础 |
| `toOptions(list)` | 值或选项 → `{ label, value }[]` |
| `clamp(v, min, max)`、`snapTo(v, min, max, step)` | 滑块和步进器用的数字处理 |
| `trackGesture`、`trackThumb` | `RangeSlider` 的触摸处理和滑块 |

<img src="/lupine.js/assets/doc/demo/choices.png" width="280" alt="Checkbox, RadioGroup"> <img src="/lupine.js/assets/doc/demo/numbers.png" width="280" alt="Stepper, InputNumber"> <img src="/lupine.js/assets/doc/demo/range.png" width="280" alt="RangeSlider">
