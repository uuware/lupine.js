---
title: 编辑器
---

# 编辑器

三个完整的编辑器，可以直接放进应用：

- **HEditor**：富文本（HTML）编辑器。
- **IEditor**：图片编辑器——裁剪、旋转、画笔、形状、文字、贴纸。
- **PEditor**：PDF 编辑器——画笔、形状、文字、增删页面。

也有完整的应用：[图片编辑器](../articles/lupine-image-editor)、[PDF 编辑器](../articles/lupine-pdf-editor)。

它们放进一个有尺寸的元素。PEditor 第一次使用时从 CDN 加载 pdf.js 4.10（cdnjs）和 pdf-lib（unpkg），并用 SRI 哈希校验；页面设置了 Content-Security-Policy 时，script-src 要允许这两个域名，worker-src 要允许 blob:（pdf.js 的 worker）：

```tsx
import { onCleanup, onMount } from 'lupine.web';
import { HEditor, IEditor, PEditor } from 'lupine.web.components';

const TextEditor = () => {
  let box: HTMLDivElement;
  let editor: HEditor | undefined;
  onMount(() => void (editor = HEditor.getEditor(box, '<p>Hello</p>')));
  return (
    <div>
      <div style='height: 500px' ref={(el) => (box = el)}></div>
      <button class='button-base' onClick={() => console.log(editor?.getHtml())}>
        保存
      </button>
    </div>
  );
};

const ImageEditor = () => {
  let box: HTMLDivElement;
  onMount(() => void IEditor.getEditor(box));
  return <div style='height: 600px' ref={(el) => (box = el)}></div>;
};

const PdfEditor = () => {
  let box: HTMLDivElement;
  onMount(() => {
    const editor = new PEditor(box, { pdfUrl: '/manual.pdf' });
    onCleanup(() => editor.destroy());
  });
  return <div style='height: 600px' ref={(el) => (box = el)}></div>;
};
```

HEditor 显示和编辑的 HTML 不含能运行的内容：`getEditor`、`setHtml`、`pasteHTML` 会去掉脚本、frame、表单、svg、`on*` 属性和 `javascript:` 链接（`cleanEditorHtml`），编辑区的 frame 也是沙盒，所以别人保存的文本在编辑者这里不会运行任何东西。链接对话框不接受 `javascript:` 链接。这只保护编辑器本身：显示已保存文本的页面仍要先清理，保存它的服务器也要清理，因为请求可以发送任意 HTML。
