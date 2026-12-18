---
title: "A tour of lupine.native.components: 200+ components for iOS, Android, macOS, Windows and the web"
description: "Forms, pickers, sheets, tables, Kanban, Gantt, charts, chat and AI parts: the components of lupine.native.components in pictures, with the code that makes them. One TSX code base, real native controls, light and dark themes, tested on every platform."
---

# A tour of lupine.native.components: 200+ components for five platforms, in pictures

![The same components, native controls](/lupine.js/assets/doc/components-tour/platforms.png)

[Lupine.js](https://github.com/uuware/lupine.js) native apps are TypeScript with signals and TSX that drive **the real controls of each platform**: UIKit on iOS, Android views, AppKit on macOS, Direct2D on Windows and the DOM on the web. No web view and no virtual DOM ([the five platforms in depth](https://uuware.github.io/lupine.js/en/articles/lupine-native-5-platforms)).

An app needs more than buttons, though. `lupine.native.components` is the library that comes with it: **more than 200 components**, from a text field to a Gantt chart. This article shows the ones you are most likely to need, in groups, with a picture of each group and a few lines of the code that makes it.

All of them:

- **look and work the same on iOS, Android, macOS, Windows and the web**, and also inside pages of lupine.web;
- take their **colors from the theme** (light, dark, or one of your own) and their **texts from the language** (English, Chinese and Japanese are built in);
- are plain functions with signals: `value={name}` with `onChange={setName}`, nothing to subscribe to;
- have a **live example with its code and its tests**: 188 examples, and the same tests run on every platform.

You can try every one of them in the browser: **[the demo page](https://uuware.github.io/lupine.js/demo)** (the `</>` button of each example shows its code).

## Forms and inputs

![Forms and inputs](/lupine.js/assets/doc/components-tour/forms.png)

`createForm` keeps the values, checks them with rules, and connects them to the fields with one spread:

```tsx
import { Button, createForm, PasswordField, rules, Select, TextField, Toast } from 'lupine.native.components';

export const SignUp = () => {
  const form = createForm(
    { email: '', password: '', country: '' },
    { email: [rules.required(), rules.email()], password: [rules.required(), rules.min(8)], country: rules.required() }
  );
  return (
    <>
      <TextField floating label='Email' keyboardType='email' {...form.text('email')} />
      <PasswordField label='Password' hint='8 characters or more' {...form.text('password')} />
      <Select label='Country' search options={['China', 'Germany', 'Japan']} {...form.field('country')} />
      <Button title='Sign up' kind='primary' block onPress={() => form.validate() && Toast.success('Welcome')} />
    </>
  );
};
```

An error shows once its field has been changed or after `validate()`; rules may also be async (is this user name free?), and the form scrolls to the first field with an error. In the picture:

- **TextField** with a label, a hint, an icon, a prefix or suffix, a clear button, and with `floating` a label that moves onto the border.
- **OTP** for one-time codes and PINs, **PhoneInput** with the country's flag and format, **MaskInput**.
- **Select** with groups, a search and tags, **TreeSelect**, **Autocomplete** (from a list, or a search that takes a while).
- **MarkSlider**, **RangeSlider**, **SeekBar** (grows under the finger), **Knob**, **Stars** (half stars, hearts, slide with a finger).
- **Cropper** for avatars and pictures: move the frame, resize it by its corners, zoom with two fingers or a trackpad.

Not in the picture: Checkbox, Radio, Toggle, Stepper, Chips, TagInput, ColorField, Signature, EmojiPicker, Questionnaire, and more.

## Pickers and calendars

![Pickers and calendars](/lupine.js/assets/doc/components-tour/pickers.png)

**Calendar** with marks, badges and days that can't be chosen, **DateRangePicker** and **RangeCalendar** with presets ("Last 7 days"), **MonthPicker**, **QuarterPicker** and **YearPicker**, **ColorPicker**, **GradientEditor** with **pickGradient** (a list of gradients to choose, add and change), **DateWheels** and **Wheel** (the iOS style), **Cascader** for provinces and cities. The names of months and days, and the first day of the week, follow the language.

## Sheets, dialogs and more

![Sheets, dialogs and more](/lupine.js/assets/doc/components-tour/overlays.png)

On a phone a question is best asked at the bottom, where the thumb is. Every overlay is a function that you can `await`:

```tsx
import { ActionSheet, MessageBox, Toast } from 'lupine.native.components';

const remove = async () => {
  if (await MessageBox.confirm({ message: 'Delete it?', okText: 'Delete', destructive: true })) Toast.success('Deleted');
};
const pick = async () => {
  const index = await ActionSheet.select({ title: 'Photo', options: ['Take a photo', 'Choose one', 'Delete'], destructive: 2 }); // -1: cancelled
};
```

Also: **Dialog**, **openSheet** and **DragSheet** (a sheet that stops at several heights), **CommandPalette** with hotkeys (Ctrl+K), **ShareSheet**, **startTour** (a guided tour of the screen), **Popover**, **Tooltip**, **PopupMenu** and **ContextMenu**, **Toast** and **Snackbar**. They all go into one `OverlayHost` at the root of the app, so the back button of Android and the Escape key close the top one.

## Data

![Data](/lupine.js/assets/doc/components-tour/data.png)

- **DataTable** (`lupine.native.components/table`): sorting, a search, pages, selection, frozen columns, expandable rows and trees.
- **Kanban**: hold a card, drag it to another place or column; limits per column, auto scroll at the edges.
- **Gantt**: tasks with progress and dependencies; drag a bar to other days, draw its end.
- **EventCalendar**: month, week, day and list; press an empty hour for a new event, hold one to move it.
- **Filters** ("Status is any of To do, In progress"), **Statistic**, **Descriptions**.

```tsx
<Kanban
  columns={board} strict renderCard={(card) => <Text>{card.title}</Text>}
  onChange={(columns) => setBoard(columns)}
  canMove={(m) => m.from.column !== 'done'}
/>
```

## Charts

![Charts](/lupine.js/assets/doc/components-tour/charts.png)

`lupine.native.components/charts` draws on a canvas, so the charts are the same everywhere, and only the apps that import them carry them. Line, area, column, bar, composite (columns and lines), pie, donut, gauge (also as an input: drag the needle), radar, scatter, heat map, funnel, sparklines and lists of bars. A press shows the values of that point.

```tsx
import { LineChart } from 'lupine.native.components/charts';

const data = {
  categories: ['Q1', 'Q2', 'Q3', 'Q4'],
  series: [
    { name: 'This year', values: [12000, 19000, null, 24000] }, // null: a gap
    { name: 'Last year', values: [10000, 14000, 13000, 18000] },
  ],
};
<LineChart title='Sales' data={data} height={220} curved />;
```

## Chat and AI

![Chat and AI](/lupine.js/assets/doc/components-tour/chat.png)

The parts of a chat app, and of an assistant: **ChatList** and **ChatBubble** (times, read marks, "not sent, tap to retry"), **PromptInput** with attachments and a stop button, **TypingDots**, **Suggestions**, and for the answers of a model **StreamingMarkdown** (only the last block is drawn again while the text grows), **Thinking**, **ToolCall** and **Trace** (the steps of an agent). **CodeBlock** shows code with highlighted lines and diffs, **Attachment** files with their progress.

```tsx
<ChatList messages={messages} showAvatars={false} empty={<Suggestions items={prompts} onPick={ask} />} />
<PromptInput busy={busy} onStop={stop} onSend={(question) => ask(question)} attach='files' placeholder='Ask anything' />
```

## Display, media and navigation

![Display, media and navigation](/lupine.js/assets/doc/components-tour/more.png)

**Markdown** (and HTML), **QRCode** and **Barcode**, **FileTypeIcon**, **Picture** (placeholder, fade, retry, lazy, full-screen preview with zoom), **Upload**, **Carousel**, **Timeline**, **Steps** and **Wizard**, **Tabs**, **NavTree**, **Avatar** and **AvatarGroup**, **Alert**, **SortGrid** (hold an icon and drag it, the others make room), **DecoLine** (a line that moves under a title: neon, a heart monitor, notes, a twisted rope, dotted lines). And for the whole app: **Pages** with a router, tabs and pages pushed over them, swipe back, a **NavBar** that is a tab bar on phones and a side column on wide windows.

## Themes: light, dark and your own

![Themes](/lupine.js/assets/doc/components-tour/themes.png)

Colors are never written into a component; they come from the theme, and a change of theme repaints everything at once. `light`, `dark`, `ocean` and `sand` are built in, `deriveTheme` makes a whole theme from a background and a main color, and `'system'` follows the system:

```tsx
import { addThemes, deriveTheme, setThemePref } from 'lupine.native.components';

addThemes({ forest: deriveTheme('forest', { bg: '#10231a', primary: '#3ccf65' }) });
setThemePref('forest'); // or 'light', 'dark', 'system'
```

## How to start

```bash
npx create-lupine@latest   # choose a template, for example fullstack-note
```

The templates already use the components. In an app of your own:

```tsx
import { Button, OverlayHost, Pages, Screen, Toast } from 'lupine.native.components';
```

- The documentation of every component: [Native components](https://uuware.github.io/lupine.js/en/native-components/overview)
- All examples, live: [the demo page](https://uuware.github.io/lupine.js/demo)
- The code: [github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)

If a component that you need is missing, open an issue: most of the ones above were added because an app needed them.
