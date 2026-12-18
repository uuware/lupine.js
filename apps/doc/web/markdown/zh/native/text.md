---
title: 文字与输入
---

# 文字与输入

## Text

| | |
| --- | --- |
| `numberOfLines` | 最多几行，多的用 … 结尾 |
| `selectable` | 可以选择复制 |
| `heading` | 1 到 6：在 web 上是 `<h1>`…`<h6>`（搜索引擎、读屏软件），样子不变；其它平台没有作用 |
| `onPress` | 点击（嵌套的部分也可以） |

样式：`color fontSize fontWeight fontStyle fontFamily lineHeight letterSpacing textDecorationLine textAlign`，以及 `textGradient: 'linear-gradient(90deg, #1677ff, #ff2d55)'`（文字用渐变色填充，照样能换行、能选中）。嵌套的 `Text` 可以改颜色、大小、粗细、斜体、字体、装饰线和背景色。

```tsx
import { createSignal, Text } from 'lupine.native.core';

const Price = () => {
  const [price] = createSignal(12);
  return (
    <Text style={{ fontSize: 14, lineHeight: 20 }}>
      价格: <Text style={{ fontSize: 24, fontWeight: '700', color: '#e5383b' }}>{price}</Text> €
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

- 受控：`value` 是 signal，`onChangeText` 写回，可以在输入时改写（例如转大写），光标保留，不打断输入法。
- `keyboardType`：`default`、`number`（数字）、`decimal`（还有正负号和小数点）、`email`；`returnKey`：`done search send next go`。
- `onContentSize({ width, height })`：`multiline` 输入框里文字的大小，变化时调用，用来让输入框随文字增高。
- `autoFocus`、`editable`、`onFocus`、`onBlur`、`placeholderColor`。
- `bare`：没有自己的边框和背景，用来做自己的外观。
- 点击输入框以外的地方会收起键盘。键盘遮住的高度在 `insets().bottom` 里；`KeyboardScrollView`（`lupine.native.components`）会把焦点所在的输入框滚到可见处。

带标签、错误提示和主题外观的输入框、表单和校验见 [表单组件](../native-components/forms)。

## 字体

每个粗细是一个文件，用自己的名字：

```tsx
import { loadFont, Text } from 'lupine.native.core';
import regular from './Inter-Regular.ttf';
import bold from './Inter-Bold.ttf';

// 在 runApp 之前或任何地方调用：已经显示的文字会重新排版
Promise.all([loadFont('Inter', regular), loadFont('Inter-Bold', bold)]);

const Title = () => <Text style={{ fontFamily: 'Inter-Bold', fontSize: 24 }}>Hello</Text>;
```

也可以是网址（会缓存）。已经显示的文字会重新排版；画布里同样可用：`ctx.font = '20px Inter'`。

## 测量

```ts
import { measureText } from 'lupine.native.core';

const width = measureText('Hello', '600 16px sans-serif').width;
```
