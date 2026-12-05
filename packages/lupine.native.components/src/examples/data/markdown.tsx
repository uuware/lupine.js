import { createSignal } from 'lupine.native.core';
import { T } from '../../index';
import { Html, Markdown } from '../../markdown';
import type { Example } from '../types';

const text = `# Markdown

A paragraph with **bold**, *italic*, ~~old~~ words, \`code\` and a [link](https://uuware.com/).

## Lists

- one
- two with **bold**
  1. first
  2. second
- [x] done
- [ ] to do

> A quote
> of two lines

\`\`\`ts
const [count, setCount] = createSignal(0);
setCount(count() + 1);
\`\`\`

| Instrument | Strings | Lowest |
|:-----------|:-------:|-------:|
| Banjo      |    4    |     G3 |
| Guitar     |    6    |     E2 |

---

![missing](asset:/none.png)
`;
const html = `<h3>HTML</h3><p>The same from <b>HTML</b>: <i>italic</i>, <u>underlined</u>, <code>code</code> and <a href="https://uuware.com/">links</a>.</p>
<ol><li>one</li><li>two<ul><li>inside</li></ul></li></ol><blockquote>5 &lt; 6 &amp; 7</blockquote><pre>a
  b</pre>`;

const Demo1 = () => {
  const [link, setLink] = createSignal('');
  return (
    <>
      <Markdown testID='markdown' text={text} fontSize={15} onLink={setLink} />
      <T kind='caption' testID='markdown-link'>{link}</T>
    </>
  );
};

export const documents: Example[] = [
  { id: 'markdown', title: 'Markdown', render: Demo1 },
  { id: 'html', title: 'Html', render: () => <Html html={html} fontSize={15} /> },
];
