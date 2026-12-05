---
title: 编辑器
---

# 编辑器

三个编辑器和一个查看器。每个编辑器都会填满一个有尺寸的元素；要在 `onMount` 中创建，此时元素已经在页面里（不会在服务器上运行）。

```tsx
import { onCleanup, onMount } from 'lupine.web';
import { HEditor, IEditor, PEditor } from 'lupine.web.components';

export const TextEditor = (props: { html: string; onSave: (html: string) => void }) => {
  let box!: HTMLDivElement;
  let editor: HEditor | undefined;
  onMount(() => (editor = HEditor.getEditor(box, props.html)));
  return (
    <div>
      <div style={{ height: '400px' }} ref={(el) => (box = el)}></div>
      <button onClick={() => editor && props.onSave(editor.getHtml())}>保存</button>
    </div>
  );
};

export const ImageEditor = () => {
  let box!: HTMLDivElement;
  onMount(() => IEditor.getEditor(box, { imageSrc: '/photos/cat.jpg' }));
  return <div style={{ height: '600px' }} ref={(el) => (box = el)}></div>;
};

export const PdfEditor = () => {
  let box!: HTMLDivElement;
  onMount(() => {
    const editor = new PEditor(box, { pdfUrl: '/manual.pdf' });
    onCleanup(() => editor.destroy());
  });
  return <div style={{ height: '600px' }} ref={(el) => (box = el)}></div>;
};
```

它们都在 [/demo](/lupine.js/demo) 页面的“Web pages only”分组中。

## HEditor：富文本

<img src="/lupine.js/assets/doc/demo/heditor.png" width="560" alt="HEditor 和它的工具栏">

`HEditor.getEditor(element, html?, buttons?, lang?)` 在元素（或选择器）中创建编辑器；元素里已有编辑器时直接返回它。文字在一个沙箱 iframe 中编辑。

| 方法 | |
| --- | --- |
| `getHtml()` | 文字的 HTML |
| `setHtml(html)` | 替换文字 |
| `pasteHTML(html)` | 在光标处插入 HTML |
| `reset(html?)` | 用这段文字重新开始 |
| `execCommand(command, args?)` | 浏览器的编辑命令（`bold`、`insertImage` ...） |
| `HEditor.getEditorById(id)` | 按元素的 `_eid` 属性取得编辑器 |

工具栏有以下按钮；把按钮 id 作为 `buttons` 传入，可以只显示其中一部分，并按传入的顺序排列：

| 分组 | 按钮 id |
| --- | --- |
| font | `fontsize` |
| basic | `bold` `italic` `underline` `strikethrough` `left` `center` `right` `justify` `ol` `ul` `indent` `outdent` `removeformat` |
| color | `textColor` `backColor` |
| image | `image` |
| link | `link` `unlink` |
| html | `html`（编辑源码） |
| undo | `undo` `redo` |

```tsx
HEditor.getEditor(box, '<p>简短的笔记</p>', ['bold', 'italic', 'ul', 'link', 'undo', 'redo']);
```

对所有编辑器生效的设置，在创建编辑器之前调用一次：

| | |
| --- | --- |
| `HEditor.setLang(HEditorLangCn)` | 工具栏的文字（默认 `HEditorLangEn`），也可以传自己的 `{ key: text }` |
| `HEditor.setIconColor(color)` | 工具栏图标的颜色 |
| `HEditor.setPickupImageHook(hook)` | 图片按钮的行为：`hook(callback)` 选择或上传图片，然后调用 `callback(url)` |
| `HEditor.addPlugin(name, plugin)` | 添加一组自己的按钮（`HEditorPluginProps`） |

```tsx
import { uploadFile } from 'lupine.web';
import { HEditor } from 'lupine.web.components';

HEditor.setPickupImageHook((done) => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (file && (await uploadFile(file, `/api/images?name=${encodeURIComponent(file.name)}`)) === true) done(`/images/${file.name}`);
  };
  input.click();
});
```

没有设置 hook 时，图片按钮只会弹出一条提示。

**安全。** `getEditor`、`setHtml`、`reset` 和 `pasteHTML` 会去掉脚本、iframe、表单、SVG、`on...` 属性和 `javascript:` 链接（`cleanEditorHtml(html)`），而且编辑用的 iframe 不运行脚本。别人保存的文字，在编辑它的人这里什么也不会执行。这只保护编辑器本身：显示已保存 HTML 的页面也要先清理，保存它的服务器同样要清理，因为请求可以发送任意 HTML。`isSafeEditorUrl(url)` 是检查链接用的函数。

## IEditor：图片

<img src="/lupine.js/assets/ieditor-text.png" width="560" alt="IEditor：添加文字气泡">

`IEditor.getEditor(element, { imageSrc? })` 创建一个填满元素的图片编辑器。没有 `imageSrc` 时从空白画布开始；用户可以用上传按钮打开文件，也可以粘贴图片。

工具栏：撤销/重做、打开图片、下载（PNG、JPEG 或 WebP）、缩放、旋转和翻转、调整尺寸、平移、选择并复制一块区域、裁剪、画笔、马赛克、橡皮擦、文字、贴纸、颜色调整、圆角、相框。

| 方法 | |
| --- | --- |
| `loadImageFromUrl(src)` | 打开一张图片 |
| `undo()` `redo()` | |

编辑结果通过下载按钮保存。部分选项用 lupine.native.components 的 `ActionSheet` 显示，所以页面要导入 `lupine.native.core/web`。

## PEditor：PDF

<img src="/lupine.js/assets/peditor-text.png" width="560" alt="PEditor：页面缩略图和文字气泡">

`new PEditor(element, { pdfUrl?, pdfArrayBuffer? })` 打开一个 PDF；不传时新建一页 A4。页面离开时调用 `destroy()`（放在 `onCleanup` 里）。

- 画笔（铅笔、直线、圆、矩形、三角形、星形、箭头）、文字和气泡、贴纸、颜色。
- 页面：侧边的缩略图；跳转、移动、插入空白页、删除；打开另一个 PDF。
- `undo()` / `redo()`（也可以按 Ctrl+Z / Ctrl+Y）；下载按钮保存为 `edited.pdf`。

PEditor 第一次使用时加载 pdf.js 4.10（cdnjs）和 pdf-lib 1.17（unpkg），并用 SRI 哈希校验。设置了 Content-Security-Policy 的页面要在 `script-src` 中允许这两个域名，在 `worker-src` 中允许 `blob:`。`loadPdfScripts()` 可以提前加载它们。

## PdfViewer

```tsx
import { PdfViewer } from 'lupine.web.components';

export const Manual = () => <PdfViewer src='/manual.pdf' height='600px' />;
```

| 属性 | 默认值 | |
| --- | --- | --- |
| `src` | | 地址或 `File`；文件总是按 PDF 显示 |
| `width` | `'100%'` | |
| `height` | `'600px'` | |
| `class` | `'pdf-viewer'` | |
| `style` | | |

它在 iframe 中用浏览器自带的查看器显示 PDF。没有 `src` 时显示一个空框。

另见：[工具](utilities)、[概览](overview)。
