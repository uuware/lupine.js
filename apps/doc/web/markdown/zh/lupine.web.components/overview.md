---
title: 概览
---

# lupine.web.components

需要浏览器 DOM 的组件：富文本、图片和 PDF 文件的编辑器，以及 PDF 查看器。

```tsx
import { onMount } from 'lupine.web';
import { HEditor, PdfViewer } from 'lupine.web.components';

export const NotePage = () => {
  let box!: HTMLDivElement;
  let editor: HEditor | undefined;
  onMount(() => (editor = HEditor.getEditor(box, '<p>你好</p>')));
  return (
    <div>
      <div style={{ height: '400px' }} ref={(el) => (box = el)}></div>
      <button onClick={() => console.log(editor?.getHtml())}>保存</button>
      <PdfViewer src='/manual.pdf' height='500px' />
    </div>
  );
};
```

| 导出 | |
| --- | --- |
| `HEditor` | 带工具栏的富文本（HTML）编辑器（[编辑器](editors)） |
| `IEditor` | 图片编辑器：裁剪、旋转、画笔、马赛克、文字、贴纸、相框 |
| `PEditor` | PDF 编辑器：画笔、图形、文字、贴纸、添加和删除页面 |
| `PdfViewer` | 在页面中显示 PDF（使用浏览器自带的查看器） |
| `createDragUtil` `iconHtml` 画布工具 | 构成编辑器的部件（[工具](utilities)） |

这个包依赖 `lupine.web`、`lupine.core`、`lupine.native.core` 和 `lupine.native.components`。它只用于网页，原生应用不能导入它。

## 按钮、表单和弹层

它们在 [lupine.native.components](../native-components/overview) 中，在 iOS、Android、macOS、Windows 和网页上绘制同样的组件。在 lupine.web 页面中导入一次 `lupine.native.core/web`（SSR 还需要 `lupine.native.core/web/server`），就可以和 HTML 混用：

```tsx
import 'lupine.native.core/web';
import 'lupine.native.core/web/server';
import { ActionSheet, Button, MessageBox, Toast } from 'lupine.native.components';

export const DangerZone = () => {
  const remove = async () => {
    if (!(await MessageBox.confirm({ message: '删除这条笔记？', destructive: true }))) return;
    Toast.success('已删除');
  };
  const share = async () => {
    const index = await ActionSheet.select({ title: '分享', options: ['复制链接', '邮件'] });
    if (index >= 0) Toast.info(`选择了：${index}`);
  };
  return (
    <section>
      <Button title='分享' onPress={share} />
      <Button title='删除' kind='destructive' onPress={remove} />
    </section>
  );
};
```

| 需要 | 使用（lupine.native.components） |
| --- | --- |
| 按钮、复选框、单选按钮 | `Button`、`IconButton`、`Checkbox`、`RadioGroup`（[基础组件](../native-components/basics)）；`Switch` 在 lupine.native.core 中 |
| 输入框、下拉选择、带规则的表单 | `TextField`、`Select`、`createForm`（[表单](../native-components/forms)） |
| 日期、时间、颜色、滚轮 | [选择器](../native-components/pickers) |
| 提示、确认、底部菜单、对话框 | `Toast`、`MessageBox`、`ActionSheet`、`Dialog`、`BottomSheet`（[弹层](../native-components/overlays)） |
| 菜单、标签页、侧边菜单 | [导航](../native-components/navigation) |
| 表格、分页、列表 | [数据](../native-components/data) |
| 图表 | [图表](../native-components/charts) |
| 视频、地图、Markdown | [媒体](../native-components/media) |

## 示例页面

`lupine.web.components/demo` 包含 lupine.native.components 的全部示例，以及本包的编辑器（“Web pages only”分组），每个示例都附带代码：

```tsx
import { bindRouter, PageRouter } from 'lupine.web';
import { DemoPage } from 'lupine.web.components/demo';

const pageRouter = new PageRouter();
pageRouter.use('/admin/demo', DemoPage);
bindRouter(pageRouter);
```

只有导入了 `lupine.web.components/demo` 的包才含有这些示例。`webExamples` 是单独的这个分组，可以和自己的分组一起放进 `ExampleBrowser`。本站在 [/demo](/lupine.js/demo) 展示了它。

<img src="/lupine.js/assets/doc/demo/web-pages-only.png" width="100%" alt="/demo 页面，打开“Web pages only”分组">

另见：[编辑器](editors)、[lupine.native.components](../native-components/overview)。
