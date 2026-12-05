---
title: 上传
---

# 上传

`uploadFile` 分块上传，失败自动重试，返回是否成功：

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
    setText(result === true ? '完成' : '失败');
  };
  return (
    <div>
      <input type='file' onChange={send} /> {text}
    </div>
  );
};
```

成功时返回 `true`，否则返回服务器的回答（`{ status, message }`），没有回答时是 `undefined`。选项：`chunkSize`（默认 200 KB，`setTransferChunkSize` 修改默认值）、`retries`（3）、`onRetry`，还有 `fetch`：自己的 fetch（header 里带 token、原生应用里的服务器地址）。`downloadFile(url, onPart)` 分块下载。两个都在 `lupine.core`，网页和原生应用都能用。
