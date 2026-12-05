---
title: 表单
---

# 表单

## 受控输入

`value` 传 signal，`onInput` 写回。值相同时不写入，正在用输入法组字时不打断，光标位置保留，所以可以放心地在输入过程中改写：

```tsx
import { createSignal } from 'lupine.web';

const Name = () => {
  const [name, setName] = createSignal('');
  return <input value={name} onInput={(e) => setName(e.currentTarget.value.toUpperCase())} />;
};
```

## createField

`createField` 把这两个属性包起来，它本身就是一个 signal：

```tsx
import { createField, createSignal, Show } from 'lupine.web';
import { Toast } from 'lupine.native.components';

const SignUp = () => {
  const email = createField('');
  const plan = createField('free');
  const note = createField('');
  const agree = createField(false);
  const [busy, setBusy] = createSignal(false);

  const error = () => (email() && !/^\S+@\S+$/.test(email()) ? '邮箱格式不对' : '');

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    const res = await fetch('/api/sign-up', {
      method: 'POST',
      body: JSON.stringify({ email: email(), plan: plan(), note: note(), agree: agree() }),
    });
    setBusy(false);
    if (!res.ok) return Toast.error('保存失败');
    email.set('');
    note.set('');
  };

  return (
    <form onSubmit={submit}>
      <input class='input-base' type='email' {...email.input} />
      <Show when={error}>
        <p class='error'>{error}</p>
      </Show>
      <select class='input-base' {...plan.input}>
        <option value='free'>Free</option>
        <option value='pro'>Pro</option>
      </select>
      <textarea class='input-base' {...note.input}></textarea>
      <label>
        <input type='checkbox' {...agree.check} /> 我同意
      </label>
      <button class='button-base' disabled={() => busy() || !agree() || !!error()}>
        注册
      </button>
    </form>
  );
};
```

- `field()` 读，`field.set(v)` 写。
- `{...field.input}` 用于 `input`、`textarea`、`select`；`{...field.check}` 用于复选框。
- 输入框的值总是**字符串**，需要数字时在保存时转换：`Number(age())`。
- 单选：`checked={() => size() === 'm'}` 加 `onChange={() => size.set('m')}`。

## 一组字段

```tsx
const ProfileForm = (props: { user: { name: string; city: string; age: number } }) => {
  const { user } = props;
  const fields = { name: createField(user.name), city: createField(user.city), age: createField(user.age) };
  const values = () => ({ name: fields.name(), city: fields.city(), age: Number(fields.age()) });
  const changed = () => JSON.stringify(values()) !== JSON.stringify(user);
  return (
    <div>
      {Object.entries(fields).map(([label, field]) => (
        <label>
          {label} <input class='input-base' {...field.input} />
        </label>
      ))}
      <button class='button-base' disabled={() => !changed()} onClick={() => console.log(values())}>
        保存
      </button>
    </div>
  );
};
```

## 文件

文件输入框不能由程序写入，用 `onChange` 读取即可：

```tsx
import { createSignal, uploadFile } from 'lupine.core';

const Upload = () => {
  const [percent, setPercent] = createSignal(0);
  const send = async (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (file) await uploadFile(file, `/api/upload?name=${encodeURIComponent(file.name)}`, { onProgress: (p) => setPercent(Math.round(p * 100)) });
  };
  return (
    <div>
      <input type='file' onChange={send} /> {() => `${percent()}%`}
    </div>
  );
};
```
