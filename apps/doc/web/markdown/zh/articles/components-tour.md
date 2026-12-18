---
title: "lupine.native.components 图鉴：200 多个组件，iOS、Android、macOS、Windows 和 Web 通用"
description: "表单、选择器、底部弹层、表格、看板、甘特图、图表、聊天和 AI 组件：用图片介绍 lupine.native.components 的常用组件，并附上对应的代码。一份 TSX 代码，原生控件，浅色深色主题，每个平台都有测试。"
---

# lupine.native.components 图鉴：200 多个组件，五个平台通用

![同样的组件，原生的控件](/lupine.js/assets/doc/components-tour/platforms-zh.png)

[Lupine.js](https://github.com/uuware/lupine.js) 的原生应用用 TypeScript、signal 和 TSX 编写，直接驱动**各平台自己的控件**：iOS 上是 UIKit，Android 上是 Android View，macOS 上是 AppKit，Windows 上用 Direct2D 绘制，Web 上是 DOM。没有 WebView，也没有虚拟 DOM（[五个平台的详细介绍](https://uuware.github.io/lupine.js/zh/articles/lupine-native-5-platforms)）。

不过一个应用光有按钮是不够的。`lupine.native.components` 是配套的组件库：**200 多个组件**，从输入框到甘特图都有。本文按类别挑出最常用的组件，每类配一张合成图，再附几行生成它的代码。

所有组件都：

- **在 iOS、Android、macOS、Windows 和 Web 上外观和行为一致**，也能用在 lupine.web 的页面里；
- **颜色取自主题**（浅色、深色或你自己定义的），**文字取自当前语言**（内置英文、简体中文和日文）；
- 是普通的函数加 signal：`value={name}` 配 `onChange={setName}`，不需要订阅什么；
- 都有**在线示例、源码和测试**：共 188 个示例，同一套测试在每个平台上运行。

每个组件都可以直接在浏览器里试：**[示例页面](https://uuware.github.io/lupine.js/demo)**（每个示例右上角的 `</>` 按钮显示它的代码）。

## 表单与输入

![表单与输入](/lupine.js/assets/doc/components-tour/forms-zh.png)

`createForm` 保存表单的值，按规则校验，用一个展开运算符就能连接到输入框：

```tsx
import { Button, createForm, PasswordField, rules, Select, TextField, Toast } from 'lupine.native.components';

export const SignUp = () => {
  const form = createForm(
    { email: '', password: '', country: '' },
    { email: [rules.required(), rules.email()], password: [rules.required(), rules.min(8)], country: rules.required() }
  );
  return (
    <>
      <TextField floating label='邮箱' keyboardType='email' {...form.text('email')} />
      <PasswordField label='密码' hint='至少 8 个字符' {...form.text('password')} />
      <Select label='国家' search options={['中国', '德国', '日本']} {...form.field('country')} />
      <Button title='注册' kind='primary' block onPress={() => form.validate() && Toast.success('欢迎')} />
    </>
  );
};
```

输入框被修改过或调用 `validate()` 之后才显示错误；规则也可以是异步的（比如检查用户名是否已被占用），表单会滚动到第一个有错误的输入框。图中有：

- **TextField**：标签、提示、图标、前后缀、清除按钮；加上 `floating` 后标签会浮到边框上。
- **OTP**（验证码、PIN），**PhoneInput**（带国旗和号码格式），**MaskInput**。
- **Select**（分组、搜索、标签式多选），**TreeSelect**，**Autocomplete**（从列表中提示，或调用耗时的搜索）。
- **MarkSlider**、**RangeSlider**、**SeekBar**（按下时变粗）、**Knob**、**Stars**（半颗星、心形，可以用手指拖动）。
- **Cropper**：裁剪头像和图片；可以拖动裁剪框，拖动四角调整大小，用两指或触控板缩放图片。

图中没有的还有：Checkbox、Radio、Toggle、Stepper、Chips、TagInput、ColorField、Signature、EmojiPicker、Questionnaire 等。

## 选择器与日历

![选择器与日历](/lupine.js/assets/doc/components-tour/pickers-zh.png)

**Calendar**（标记、角标、不可选的日期），**DateRangePicker** 和 **RangeCalendar**（带“最近 7 天”这类快捷选项），**MonthPicker**、**QuarterPicker**、**YearPicker**，**ColorPicker**，**GradientEditor** 和 **pickGradient**（渐变色列表，可选择、新建和修改），**DateWheels** 和 **Wheel**（iOS 风格的滚轮），**Cascader**（省市区）。月份和星期的名称、一周从哪天开始，都跟随当前语言。

## 浮层：底部菜单、对话框等

![浮层：底部菜单、对话框等](/lupine.js/assets/doc/components-tour/overlays-zh.png)

在手机上，询问最好出现在屏幕底部，大拇指够得着的地方。每个浮层都是一个可以 `await` 的函数：

```tsx
import { ActionSheet, MessageBox, Toast } from 'lupine.native.components';

const remove = async () => {
  if (await MessageBox.confirm({ message: '确定删除吗？', okText: '删除', destructive: true })) Toast.success('已删除');
};
const pick = async () => {
  const index = await ActionSheet.select({ title: '照片', options: ['拍照', '从相册选择', '删除'], destructive: 2 }); // -1：取消
};
```

另外还有：**Dialog**，**openSheet** 和 **DragSheet**（可以停在几个高度的面板），**CommandPalette**（命令面板，支持 Ctrl+K 这类快捷键），**ShareSheet**，**startTour**（界面引导），**Popover**、**Tooltip**、**PopupMenu**、**ContextMenu**，**Toast** 和 **Snackbar**。它们都显示在应用根部的同一个 `OverlayHost` 里，所以 Android 的返回键和 Esc 键会关闭最上面的那一个。

## 数据

![数据](/lupine.js/assets/doc/components-tour/data-zh.png)

- **DataTable**（`lupine.native.components/table`）：排序、搜索、分页、选择、固定列、可展开的行和树形表格。
- **Kanban**（看板）：长按卡片，拖到别的位置或别的列；可以限制每列的数量，拖到边缘时自动滚动。
- **Gantt**（甘特图）：带进度和依赖关系的任务；拖动条形改日期，拖动末端改长度。
- **EventCalendar**（日程日历）：月、周、日和列表视图；点空白时段新建事件，长按事件可以移动。
- **Filters**（“状态是 待办、进行中 之一”这样的筛选条件），**Statistic**，**Descriptions**。

```tsx
<Kanban
  columns={board} strict renderCard={(card) => <Text>{card.title}</Text>}
  onChange={(columns) => setBoard(columns)}
  canMove={(m) => m.from.column !== 'done'}
/>
```

## 图表

![图表](/lupine.js/assets/doc/components-tour/charts-zh.png)

`lupine.native.components/charts` 用 canvas 绘制，所以各平台完全一样；只有导入了它的应用才会打包它。有折线图、面积图、柱状图、条形图、组合图（柱加线）、饼图、环形图、仪表盘（也可以当输入控件：拖动指针）、雷达图、散点图、热力图、漏斗图、迷你图和条形列表。点击图表会显示该点的数值。

```tsx
import { LineChart } from 'lupine.native.components/charts';

const data = {
  categories: ['Q1', 'Q2', 'Q3', 'Q4'],
  series: [
    { name: '今年', values: [12000, 19000, null, 24000] }, // null：断开
    { name: '去年', values: [10000, 14000, 13000, 18000] },
  ],
};
<LineChart title='销售额' data={data} height={220} curved />;
```

## 聊天与 AI

![聊天与 AI](/lupine.js/assets/doc/components-tour/chat-zh.png)

聊天应用和 AI 助手需要的组件：**ChatList** 和 **ChatBubble**（时间、已读标记、“发送失败，点击重试”），**PromptInput**（带附件和停止按钮），**TypingDots**，**Suggestions**；用来显示模型回答的有 **StreamingMarkdown**（文字增长时只重绘最后一块）、**Thinking**、**ToolCall** 和 **Trace**（Agent 的执行步骤）。**CodeBlock** 显示代码，支持高亮行和 diff，**Attachment** 显示文件和上传进度。

```tsx
<ChatList messages={messages} showAvatars={false} empty={<Suggestions items={prompts} onPick={ask} />} />
<PromptInput busy={busy} onStop={stop} onSend={(question) => ask(question)} attach='files' placeholder='有什么可以帮你？' />
```

## 展示、媒体与导航

![展示、媒体与导航](/lupine.js/assets/doc/components-tour/more-zh.png)

**Markdown**（以及 HTML），**QRCode** 和 **Barcode**，**FileTypeIcon**，**Picture**（占位、淡入、失败重试、懒加载、全屏预览和缩放），**Upload**，**Carousel**，**Timeline**，**Steps** 和 **Wizard**，**Tabs**，**NavTree**，**Avatar** 和 **AvatarGroup**，**Alert**，**SortGrid**（长按图标拖动，其他图标自动让位），**DecoLine**（标题下会动的装饰线：霓虹、心跳、音符、拧绳、点线）。整个应用层面还有：**Pages**（路由、标签页、页面入栈、侧滑返回），以及 **NavBar**（手机上是底部标签栏，宽屏上是侧边栏）。

## 主题：浅色、深色和自定义

![主题](/lupine.js/assets/doc/components-tour/themes-zh.png)

组件里不写死颜色，颜色都来自主题；切换主题时所有界面一次重绘。内置 `light`、`dark`、`ocean` 和 `sand`，`deriveTheme` 可以从一个背景色和一个主色生成整套主题，`'system'` 跟随系统：

```tsx
import { addThemes, deriveTheme, setThemePref } from 'lupine.native.components';

addThemes({ forest: deriveTheme('forest', { bg: '#10231a', primary: '#3ccf65' }) });
setThemePref('forest'); // 或 'light'、'dark'、'system'
```

## 如何开始

```bash
npx create-lupine@latest   # 选一个模板，比如 fullstack-note
```

模板里已经用上了这些组件。在你自己的应用里：

```tsx
import { Button, OverlayHost, Pages, Screen, Toast } from 'lupine.native.components';
```

- 每个组件的文档：[原生组件](https://uuware.github.io/lupine.js/zh/native-components/overview)
- 所有在线示例：[示例页面](https://uuware.github.io/lupine.js/demo)
- 源码：[github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)

如果缺少你需要的组件，欢迎提 issue：上面大部分组件都是因为某个应用需要才加进来的。
