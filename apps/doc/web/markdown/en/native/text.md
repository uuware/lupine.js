---
title: Text and inputs
---

# Text and inputs

## Text

| | |
| --- | --- |
| `numberOfLines` | at most so many lines, with … at the end |
| `selectable` | can be selected and copied |
| `heading` | 1 to 6: on the web an `<h1>`…`<h6>` (search engines, screen readers); the same look; elsewhere nothing |
| `onPress` | also for a part inside |

Styles: `color fontSize fontWeight fontStyle fontFamily lineHeight letterSpacing textDecorationLine textAlign`, and `textGradient: 'linear-gradient(90deg, #1677ff, #ff2d55)'` (the letters painted with a gradient; it may wrap and be selected). A nested `Text` may change color, size, weight, style, family, decoration and background.

```tsx
import { createSignal, Text } from 'lupine.native.core';

const Price = () => {
  const [price] = createSignal(12);
  return (
    <Text style={{ fontSize: 14, lineHeight: 20 }}>
      Price: <Text style={{ fontSize: 24, fontWeight: '700', color: '#e5383b' }}>{price}</Text> €
    </Text>
  );
};
```

## TextInput

```tsx
import { createSignal, Handle, TextInput, View } from 'lupine.native.core';

const Login = () => {
  const [user, setUser] = createSignal('');
  const [password, setPassword] = createSignal('');
  let second: Handle;
  return (
    <View style={{ gap: 8 }}>
      <TextInput value={user} onChangeText={setUser} placeholder='Email' keyboardType='email' returnKey='next' onSubmit={() => second.focus()} />
      <TextInput ref={(h) => (second = h)} value={password} onChangeText={setPassword} secureTextEntry returnKey='go' onSubmit={() => console.log(user())} />
      <TextInput multiline maxLength={500} style={{ height: 120 }} />
    </View>
  );
};
```

- Controlled: `value` is a signal and `onChangeText` writes it back. The text may be changed while it is typed (upper case, say); the caret stays, and input methods aren't disturbed.
- `keyboardType`: `default`, `number` (digits), `decimal` (also a sign and a point), `email`; `returnKey`: `done search send next go`.
- `autoFocus`, `editable`, `onFocus`, `onBlur`, `placeholderColor`.
- `onContentSize({ width, height })`: the size of the text of a `multiline` field, when it changes, for a field that grows with its text.
- `bare`: without frame and background, for a look of your own.
- A tap beside a field closes the keyboard. What the keyboard covers is part of `insets().bottom`; `KeyboardScrollView` (`lupine.native.components`) scrolls the focused field out from under it.

Fields with labels, errors and the look of the theme, forms and checks: [Form components](../native-components/forms).

## Fonts

Each weight is a file with a name of its own:

```tsx
import { loadFont, Text } from 'lupine.native.core';
import regular from './Inter-Regular.ttf';
import bold from './Inter-Bold.ttf';

// before runApp, or anywhere: texts that are shown already are laid out again
Promise.all([loadFont('Inter', regular), loadFont('Inter-Bold', bold)]);

const Title = () => <Text style={{ fontFamily: 'Inter-Bold', fontSize: 24 }}>Hello</Text>;
```

It may be a web address, too (it is kept for the next start). Texts that are shown already are laid out again. Canvases know it as well: `ctx.font = '20px Inter'`.

## Measuring

```ts
import { measureText } from 'lupine.native.core';

const width = measureText('Hello', '600 16px sans-serif').width;
```
