---
title: 表单
---

# 表单

把每个输入框绑定到一个 signal，用基于这些 signal 的函数检查数据，再提交给 API。

```tsx
import { createField, createSignal, Show } from 'lupine.web';

export const SignUp = () => {
  const email = createField('');
  const plan = createField('free');
  const agree = createField(false);
  const [tried, setTried] = createSignal(false);
  const [message, setMessage] = createSignal('');

  const emailError = () => (!/^\S+@\S+\.\S+$/.test(email()) ? '请输入邮箱地址' : '');
  const valid = () => !emailError() && agree();

  const submit = async (e: Event) => {
    e.preventDefault();
    setTried(true);
    if (!valid()) return;
    const response = await fetch('/api/sign-up', {
      method: 'POST',
      body: JSON.stringify({ email: email(), plan: plan() }),
    });
    const json = await response.json();
    setMessage(json.status === 'ok' ? '谢谢' : json.message || '保存失败');
  };

  return (
    <form onSubmit={submit}>
      <input type='email' placeholder='邮箱' {...email.input} />
      <Show when={() => tried() && emailError()}>
        <p class='error'>{emailError}</p>
      </Show>
      <select {...plan.input}>
        <option value='free'>免费版</option>
        <option value='pro'>专业版</option>
      </select>
      <label>
        <input type='checkbox' {...agree.check} /> 我同意
      </label>
      <button type='submit'>注册</button>
      <p>{message}</p>
    </form>
  );
};
```

## 绑定 signal 的输入框

把 signal（或函数）交给 `value`，在 `onInput` 中写回：

```tsx
import { createSignal } from 'lupine.web';

const Name = () => {
  const [name, setName] = createSignal('');
  return (
    <div>
      <input value={name} onInput={(e) => setName(e.currentTarget.value)} />
      <p>{() => `你好，${name()}`}</p>
    </div>
  );
};
```

渲染器只在值不同时才写入输入框；输入法（中文、日文 ...）正在组字时不写入；光标位置保持不变。所以可以在用户输入时修改文字，例如 `setName(value.toUpperCase())`。

## createField

`createField(initial)` 是一个 signal，附带绑定它所需的属性：

| 成员 | |
| --- | --- |
| `field()` | 当前值 |
| `field.set(value)` | 写入（也可以 `field.set((old) => ...)`） |
| `{...field.input}` | `value` 和 `onInput`，用于 `<input>`、`<textarea>`、`<select>` |
| `{...field.check}` | `checked` 和 `onChange`，用于 `<input type='checkbox'>` |

- 输入框的值是字符串，使用时再转换：`Number(age())`。
- 单选按钮：`checked={() => size() === 'm'}` 加 `onChange={() => size.set('m')}`。
- 字段较多时，放进一个对象，再从对象生成数据。

```tsx
import { createField } from 'lupine.web';

const Profile = (props: { user: { name: string; city: string } }) => {
  const fields = { name: createField(props.user.name), city: createField(props.user.city) };
  const values = () => ({ name: fields.name(), city: fields.city() });
  const changed = () => JSON.stringify(values()) !== JSON.stringify(props.user);
  return (
    <div>
      {Object.entries(fields).map(([label, field]) => (
        <label>
          {label} <input {...field.input} />
        </label>
      ))}
      <button disabled={() => !changed()}>保存</button>
    </div>
  );
};
```

## 校验

一条规则就是一个返回错误文字（或 `''`）的函数。它跟随所读取的字段，所以用户输入时，提示和按钮会随之更新：

```tsx
const password = createField('');
const repeat = createField('');
const passwordError = () => (password().length < 8 ? '至少 8 个字符' : '');
const repeatError = () => (repeat() !== password() ? '两次输入的密码不一致' : '');

<button disabled={() => !!passwordError() || !!repeatError()}>保存</button>;
```

- 等用户操作之后再显示错误：提交时设置一个 `tried` signal（如上例），或者每个字段在 `onBlur` 时设置一个。
- HTML 自带的属性（`required`、`type='email'`、`minLength`）同样有效，浏览器在提交时检查。
- 服务器必须重新检查每个值：请求可以发送任何内容。

## 提交给 API

用 `fetch` 发送 JSON，或者用页面的 `fetchData`，它在服务器渲染时也能用（[服务器端渲染](ssr)）：

```tsx
import { getRenderPageProps } from 'lupine.web';

const save = async (data: { title: string; body: string }) => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData('/api/notes/save', data);
  return result?.json?.status === 'ok';
};
```

对象类型的 body 会以 JSON 发送，API 路由从请求中读取它（[路由](../lupine.api/routes)）。发送期间用一个 `busy` signal 禁用按钮，避免重复提交。

## 文件

代码无法给文件输入框赋值，要在 `onChange` 中读取。lupine.core 的 `uploadFile` 分块发送文件并报告进度：

```tsx
import { createSignal, uploadFile } from 'lupine.web';

const Upload = () => {
  const [state, setState] = createSignal('');
  const send = async (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const result = await uploadFile(file, `/api/upload?name=${encodeURIComponent(file.name)}`, {
      onProgress: (fraction) => setState(`${Math.round(fraction * 100)}%`),
    });
    setState(result === true ? '完成' : '失败');
  };
  return (
    <div>
      <input type='file' onChange={send} /> {state}
    </div>
  );
};
```

`uploadFile` 返回 `true`；服务器的回答不是 ok 时返回那个回答；没有回答时返回 `undefined`。选项：`chunkSize`（200 KB）、`retries`（3）、`onRetry`、`fetch`。见 [工具](../lupine.web.components/utilities)。

## 表单组件

需要带标签和错误提示的输入框、选择器、开关、滑块，以及带规则的表单对象时，在页面中使用 lupine.native.components 的组件：`createForm`、`rules`、`TextField`、`Select`、`DatePicker`、`Checkbox` ...（[表单](../native-components/forms)、[选择器](../native-components/pickers)）。它们在原生应用中外观相同。

另见：[Signal](../essentials/signals)、[服务器端渲染](ssr)。
