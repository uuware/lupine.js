---
title: createField
---

# createField

一个 signal，同时带有表单元素的属性：

```tsx
import { createField } from 'lupine.web';

const name = createField('');
const agree = createField(false);

const Form = () => (
  <div>
    <input {...name.input} />
    <input type='checkbox' {...agree.check} />
    <p>{() => `${name()} ${agree()}`}</p>
    <button onClick={() => name.set('')}>清空</button>
  </div>
);
```

见 [表单](../essentials/forms)。
