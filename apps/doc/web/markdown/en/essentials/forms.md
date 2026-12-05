---
title: Forms
---

# Forms

## Controlled inputs

Give `value` a signal and write it back in `onInput`. The field isn't touched while its value is the same or while an input method is composing, and the caret stays where it is, so you may change the text while it is typed:

```tsx
import { createSignal } from 'lupine.web';

const Name = () => {
  const [name, setName] = createSignal('');
  return <input value={name} onInput={(e) => setName(e.currentTarget.value.toUpperCase())} />;
};
```

## createField

`createField` bundles these two attributes; the field itself is a signal:

```tsx
import { createField, createSignal, Show } from 'lupine.web';
import { Toast } from 'lupine.native.components';

const SignUp = () => {
  const email = createField('');
  const plan = createField('free');
  const note = createField('');
  const agree = createField(false);
  const [busy, setBusy] = createSignal(false);

  const error = () => (email() && !/^\S+@\S+$/.test(email()) ? 'Not a valid address' : '');

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    const res = await fetch('/api/sign-up', {
      method: 'POST',
      body: JSON.stringify({ email: email(), plan: plan(), note: note(), agree: agree() }),
    });
    setBusy(false);
    if (!res.ok) return Toast.error('Not saved');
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
        <input type='checkbox' {...agree.check} /> I agree
      </label>
      <button class='button-base' disabled={() => busy() || !agree() || !!error()}>
        Sign up
      </button>
    </form>
  );
};
```

- `field()` reads, `field.set(v)` writes.
- `{...field.input}` is for `input`, `textarea` and `select`, `{...field.check}` for check boxes.
- The value of an input is always a **string**; convert it when you save: `Number(age())`.
- Radio buttons: `checked={() => size() === 'm'}` with `onChange={() => size.set('m')}`.

## Many fields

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
        Save
      </button>
    </div>
  );
};
```

## Files

A file input can't be written by a program; read it in `onChange`:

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
