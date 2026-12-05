---
title: createField
---

# createField

A signal that brings along the attributes of a form element:

```tsx
import { createField } from 'lupine.web';

const name = createField('');
const agree = createField(false);

const Form = () => (
  <div>
    <input {...name.input} />
    <input type='checkbox' {...agree.check} />
    <p>{() => `${name()} ${agree()}`}</p>
    <button onClick={() => name.set('')}>Clear</button>
  </div>
);
```

See [Forms](../essentials/forms).
