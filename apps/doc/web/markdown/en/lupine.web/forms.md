---
title: Forms
---

# Forms

Bind each input to a signal, check the values with functions of those signals, and send them to the API.

```tsx
import { createField, createSignal, Show } from 'lupine.web';

export const SignUp = () => {
  const email = createField('');
  const plan = createField('free');
  const agree = createField(false);
  const [tried, setTried] = createSignal(false);
  const [message, setMessage] = createSignal('');

  const emailError = () => (!/^\S+@\S+\.\S+$/.test(email()) ? 'Enter an email address' : '');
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
    setMessage(json.status === 'ok' ? 'Thank you' : json.message || 'Not saved');
  };

  return (
    <form onSubmit={submit}>
      <input type='email' placeholder='Email' {...email.input} />
      <Show when={() => tried() && emailError()}>
        <p class='error'>{emailError}</p>
      </Show>
      <select {...plan.input}>
        <option value='free'>Free</option>
        <option value='pro'>Pro</option>
      </select>
      <label>
        <input type='checkbox' {...agree.check} /> I agree
      </label>
      <button type='submit'>Sign up</button>
      <p>{message}</p>
    </form>
  );
};
```

## Inputs bound to signals

Give `value` a signal (or a function) and write it back in `onInput`:

```tsx
import { createSignal } from 'lupine.web';

const Name = () => {
  const [name, setName] = createSignal('');
  return (
    <div>
      <input value={name} onInput={(e) => setName(e.currentTarget.value)} />
      <p>{() => `Hello ${name()}`}</p>
    </div>
  );
};
```

The renderer writes a new value into the field only when it differs, not while an input method (Chinese, Japanese ...) is composing, and keeps the caret where it was. So you may change the text while the user types, for example `setName(value.toUpperCase())`.

## createField

`createField(initial)` is a signal with the attributes that bind it:

| Member | |
| --- | --- |
| `field()` | the value |
| `field.set(value)` | writes it (also `field.set((old) => ...)`) |
| `{...field.input}` | `value` and `onInput`, for `<input>`, `<textarea>` and `<select>` |
| `{...field.check}` | `checked` and `onChange`, for `<input type='checkbox'>` |

- The value of an input is a string; convert it when you use it: `Number(age())`.
- Radio buttons: `checked={() => size() === 'm'}` and `onChange={() => size.set('m')}`.
- Many fields: keep them in an object and build the data from it.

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
      <button disabled={() => !changed()}>Save</button>
    </div>
  );
};
```

## Validation

A rule is a function that returns an error text, or `''`. It follows the fields that it reads, so the message and the button update while the user types:

```tsx
const password = createField('');
const repeat = createField('');
const passwordError = () => (password().length < 8 ? 'At least 8 characters' : '');
const repeatError = () => (repeat() !== password() ? 'The passwords differ' : '');

<button disabled={() => !!passwordError() || !!repeatError()}>Save</button>;
```

- Show errors only after the user has done something: a `tried` signal set on submit (as above), or one per field set in `onBlur`.
- The attributes of HTML (`required`, `type='email'`, `minLength`) also work; the browser checks them on submit.
- The server must check every value again: a request can send anything.

## Sending to the API

Send JSON with `fetch`, or with `fetchData` of the page, which also works while the server renders ([SSR](ssr#data)):

```tsx
import { getRenderPageProps } from 'lupine.web';

const save = async (data: { title: string; body: string }) => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData('/api/notes/save', data);
  return result?.json?.status === 'ok';
};
```

An object body is sent as JSON; the API route reads it from the request ([Routes](../lupine.api/routes)). While it is sent, disable the button with a `busy` signal so that it isn't sent twice.

## Files

A file input can't be set by code; read it in `onChange`. `uploadFile` of lupine.core sends it in parts and reports the progress:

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
    setState(result === true ? 'Done' : 'Failed');
  };
  return (
    <div>
      <input type='file' onChange={send} /> {state}
    </div>
  );
};
```

`uploadFile` returns `true`, the answer of the server when it wasn't ok, or `undefined`. Options: `chunkSize` (200 KB), `retries` (3), `onRetry`, `fetch`. See [Utilities](../lupine.web.components/utilities).

## Form components

For text fields with labels and errors, pickers, switches, sliders and a form object with rules, use the components of lupine.native.components in the page: `createForm`, `rules`, `TextField`, `Select`, `DatePicker`, `Checkbox` ... ([Forms](../native-components/forms), [Pickers](../native-components/pickers)). They look the same in native apps.

See also: [Signals](../essentials/signals), [SSR](ssr).
