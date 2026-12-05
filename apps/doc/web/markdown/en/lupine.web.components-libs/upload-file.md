---
title: Uploads
---

# Uploads

`uploadFile` sends a file in chunks, tries again when one fails, and answers whether it worked:

```tsx
import { createSignal, uploadFile } from 'lupine.core';

const Upload = () => {
  const [text, setText] = createSignal('');
  const send = async (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const result = await uploadFile(file, '/api/upload?name=' + encodeURIComponent(file.name), {
      onProgress: (fraction, chunk, total) => setText(`${Math.round(fraction * 100)}% (${chunk + 1} / ${total})`),
    });
    setText(result === true ? 'done' : 'failed');
  };
  return (
    <div>
      <input type='file' onChange={send} /> {text}
    </div>
  );
};
```

`true` when it worked, otherwise the answer of the server (`{ status, message }`), or `undefined` when there was none. Options: `chunkSize` (default 200 KB, `setTransferChunkSize` changes it), `retries` (3), `onRetry`, and `fetch` for a fetch of your own (a token in a header, the address of the server in a native app). `downloadFile(url, onPart)` gets a file in parts. Both are in `lupine.core`, for web pages and native apps.
