---
title: 按钮和展示
---

# 按钮和展示

## 按钮

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Button, IconButton } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Buttons = () => {
  const [busy, setBusy] = createSignal(false);
  const [playing, setPlaying] = createSignal(false);
  return (
    <View style={{ gap: 8 }}>
      <Button title='保存' kind='primary' icon={icons.check} loading={busy} onPress={() => setBusy(true)} />
      <Button title='取消' kind='outline' size='small' />
      <Button title='删除' kind='destructive' block disabled={busy} />
      <Button title='播放' selected={playing} icon={() => (playing() ? icons.pause : icons.play)} onPress={() => setPlaying(!playing())} />
      <Button title='帮助' kind='ghost' href='/help' />
      <IconButton name={icons.settings} onPress={() => {}} />
    </View>
  );
};
```

| `Button` 属性 | 说明 |
| --- | --- |
| `title` `icon` | 文字和图标（都可以是函数） |
| `kind` | `'primary'`、`'secondary'`（默认）、`'outline'`、`'ghost'`、`'destructive'` |
| `size` | `'small'`、`'medium'`（默认）、`'large'` |
| `onPress` `href` | 点击时做什么；`href` 让它变成链接（应用内路径，或在外部打开的地址） |
| `loading` `disabled` | 不能点击，并变淡 |
| `selected` | 保持按下状态：开关按钮 |
| `block` | 和父元素一样宽 |

`IconButton`：`name`、`onPress`、`size`（图标大小，默认 22）、`color`、`selected`。

<img src="/lupine.js/assets/doc/demo/buttons.png" width="320" alt="Button, IconButton">

## 按钮组

```tsx
import { createSignal, View } from 'lupine.native.core';
import { ButtonGroup, SplitButton } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Editor = () => {
  const [view, setView] = createSignal<string | null>('week');
  return (
    <View style={{ gap: 12 }}>
      <ButtonGroup value={view} onChange={setView} items={[{ key: 'day', title: '日' }, { key: 'week', title: '周' }, { key: 'month', title: '月' }]} />
      <ButtonGroup
        kind='outline'
        size='small'
        items={[
          { key: 'undo', title: '撤销', icon: icons.undo, onPress: () => {} },
          { key: 'redo', title: '重做', icon: icons.redo, disabled: true },
          { key: 'copy', icon: icons.copy, onPress: () => {} },
        ]}
      />
      <SplitButton
        title='保存'
        icon={icons.save}
        onPress={() => console.log('save')}
        items={[{ label: '另存为…', value: 'as' }, { label: '导出', value: 'export', disabled: true }]}
        onSelect={(value) => console.log(value)}
      />
    </View>
  );
};
```

| 名称 | 属性 |
| --- | --- |
| `ButtonGroup` | 连成一行的按钮，只有最外侧是圆角：`items`（`key`、`title`、`icon`、`disabled`、`onPress`），`value` 加 `onChange(key)`（其中一个处于选中状态：外观像按钮的单选），`kind`（`'secondary'` 默认、`'outline'`、`'primary'`），`size`，`block`（占满整行，按钮平分宽度），`vertical`，`style` |
| `SplitButton` | 一个主操作，旁边的箭头打开更多操作的菜单：`title`、`icon`、`onPress`，`items`（和 `PopupMenu` 相同：`label`、`value`、`icon`、`destructive`、`disabled`），`onSelect(value)`，`kind`（`'primary'` 默认），`size`、`disabled`、`loading`、`menuWidth`、`style` |

## 开关按钮

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Toggle, ToggleGroup } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Toolbar = () => {
  const [marks, setMarks] = createSignal<string[]>(['bold']);
  const [align, setAlign] = createSignal<string | null>('left');
  return (
    <View style={{ gap: 12 }}>
      <Toggle icon={icons.star} title='收藏' kind='outline' onChange={(on) => console.log(on)} />
      <ToggleGroup multiple value={marks} onChange={setMarks} items={[{ key: 'bold', icon: icons.bold }, { key: 'italic', icon: icons.italic }, { key: 'underline', icon: icons.underline }]} />
      <ToggleGroup required attached kind='outline' value={align} onChange={setAlign} items={[{ key: 'left', icon: icons.alignLeft }, { key: 'center', icon: icons.alignCenter }, { key: 'right', icon: icons.alignRight }]} />
    </View>
  );
};
```

| 名称 | 属性 |
| --- | --- |
| `Toggle` | 按下后保持按下状态、再按一次才弹起的按钮：`pressed` 加 `onChange(pressed)`，或 `defaultPressed`；`icon`、`title`、`kind`（`'ghost'` 默认：按下之前没有边框，还有 `'outline'`）、`size`、`disabled`、`style` |
| `ToggleGroup` | 一组开关按钮，单选（`value` 是一个 key 或 `null`），或加上 `multiple` 后多选（`value` 是 key 的列表）：`items`（`key`、`title`、`icon`、`disabled`），`value` 加 `onChange`，或 `defaultValue`；`required`（总有一个保持按下），`attached`（像 `ButtonGroup` 一样连在一起），`gap`，`kind`，`size`。每个按钮的 testID 是 `<testID>-<key>` |

带 `value` 的 `ButtonGroup` 外观是一排按钮，总有一个被选中；`ToggleGroup` 用在工具栏上：一个个可以打开或关闭的格式。

<img src="/lupine.js/assets/doc/demo/toggle.png" width="300" alt="Toggle, ToggleGroup">

## 悬浮按钮

```tsx
import { View } from 'lupine.native.core';
import { Fab, FloatingIconMenu } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Photos = () => (
  <View style={{ flex: 1 }}>
    {/* ……页面内容…… */}
    <Fab icon={icons.plus} label='新建' onPress={() => {}} />
    <FloatingIconMenu
      at={{ left: 20, bottom: 20 }}
      items={[
        { key: 'photo', icon: icons.camera, label: '照片', onPress: () => {} },
        { key: 'file', icon: icons.file, label: '文件', onPress: () => {} },
      ]}
    />
  </View>
);
```

两者都放在页面的最后，这样会盖在页面上面。`Fab`：`icon`、`label`（变成宽按钮）、`onPress`、`at`（`{ top, left, right, bottom }`，默认右下角）、`size`（56）、`color`、`visible`。`FloatingIconMenu` 朝 `direction`（默认 `'up'`，还有 `'down'`、`'left'`、`'right'`）展开它的 `items`（`key`、`icon`、`label`、`onPress`、`color`）；`icon` 是主按钮的图标。

## 文字和图标

```tsx
import { Icon, T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Texts = () => (
  <>
    <T kind='title'>标题</T>
    <T kind='secondary' numberOfLines={2}>一段描述，超过两行会被截断。</T>
    <T href='https://example.com'>一个链接</T>
    <Icon name={icons.star} size={20} fill color='#f2a600' />
  </>
);
```

`T` 是使用主题颜色的 `Text`：`kind` 可以是 `'title'`、`'subtitle'`、`'body'`（默认）、`'secondary'` 或 `'caption'`；另有 `style`、`numberOfLines`、`href`、`onPress`。`Icon`：`name`（`lupine.core/icons` 的图标，见[图标](../essentials/icons)）、`size`（22）、`color`（默认文字颜色）、`fill`。

## 卡片、徽标、空页面

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Avatar, AvatarGroup, Badge, Card, col, EmptyView, Icon, Skeleton, T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const team = [{ name: 'Ada Lovelace' }, { name: 'Alan Turing' }, { name: 'Grace Hopper' }, { name: 'Linus Torvalds' }, { name: 'Barbara Liskov' }];

export const People = () => {
  const [unread, setUnread] = createSignal(3);
  return (
    <>
      <Card onPress={() => setUnread(0)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Avatar name='Ada Lovelace' src='https://example.com/ada.jpg' color='auto' status='online' />
        <T kind='subtitle' style={{ flex: 1 }}>Ada</T>
        <Badge count={unread} />
      </Card>
      <View style={{ flexDirection: 'row', gap: 18 }}>
        <Badge count={120}><Icon name={icons.mail} size={28} /></Badge>
        <Badge dot><Icon name={icons.messageCircle} size={28} /></Badge>
        <Badge text='新' color={col('success')}><Icon name={icons.gift} size={28} /></Badge>
        <Avatar icon={icons.user} size='lg' shape='square' />
      </View>
      <AvatarGroup items={team.map((x) => ({ ...x, color: 'auto' as const }))} max={4} onMore={() => {}} />
      <Skeleton width='60%' height={16} />
      <EmptyView icon={icons.folder} title='没有文件' action='新建' onAction={() => {}} />
    </>
  );
};
```

| 名称 | 属性 |
| --- | --- |
| `Card` | `onPress`、`style`：带内边距的浮起方块；有封面、标题或操作按钮时分成几部分（见[带部件的卡片](#带部件的卡片)） |
| `Badge` | `count`（超过 `max`（默认 99）显示 99+；为 0 时不显示，除非设了 `showZero`）、`text`（用一小段文字代替数字）、`dot`、`status`、`color`（默认是错误色）、`visible`、`style` |
| `Avatar` | `name`（显示首字母）、`src`（图片；加载中和加载失败时显示首字母）、`icon`（用图标代替首字母）、`size`（`'sm'` 32、`'md'` 40、`'lg'` 56、`'xl'` 72，或数字）、`shape`（`'circle'`、`'square'`）、`color`（`'auto'`：按名字从 8 种颜色中选一种）、`textColor`、`status`、`ring`、`onPress` |
| `AvatarGroup` | 叠在一起的头像，`items` 是 `Avatar` 的属性；超过 `max`（4）个时显示“+3”，点它调用 `onMore`；另有 `size`、`shape` |
| `Skeleton` | `width`、`height`、`radius`、`circle`（圆形，默认宽 40）、`animation`（`'pulse'` 默认、`'shimmer'`、`'none'`）：加载数据时的占位块；现成的形状见[加载](#加载) |
| `EmptyView` | `icon`、`title`（默认“Nothing here”，中文为“暂无内容”）、`action` 和 `onAction` |

`Badge` 有子元素时，显示在子元素的右上角，`offset`（`[right, top]`）可以把它从那里挪开；没有子元素时，它就是一个独立的标记，可以放在一行或列表里。`status`（类型 `UserStatus`）可以是 `'online'`（绿）、`'busy'`（红）、`'away'`（橙）或 `'offline'`（灰）：一个带白边的圆点，可以用在 `Badge` 上，也可以显示在 `Avatar` 的右下角。`ring` 给 `Avatar` 加一圈背景色的边，头像叠在一起时更清楚。

<img src="/lupine.js/assets/doc/demo/display.png" width="320" alt="Avatar, AvatarGroup, Tag">

## 带部件的卡片

```tsx
import { createSignal } from 'lupine.native.core';
import { Avatar, Button, Card, IconButton, T, Tag } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Trips = () => {
  const [liked, setLiked] = createSignal(false);
  return (
    <>
      <Card
        cover='https://example.com/lisbon.jpg'
        title='春天的里斯本'
        subtitle='3 天 · 2 人'
        avatar={<Avatar name='Ada Lovelace' color='auto' />}
        extra={<IconButton name={icons.ellipsis} size={20} />}
        actions={[
          <Button size='small' kind='ghost' icon={icons.heart} selected={liked} title='喜欢' onPress={() => setLiked(!liked())} />,
          <Button size='small' kind='primary' title='预订' />,
        ]}
      >
        <T kind='secondary'>爬上山坡的电车，日落时的河边。</T>
      </Card>
      <Card icon={icons.bell} title='通知' subtitle='没有正文，只有操作' actions={<Button size='small' title='设置' />} />
      <Card title='只有标题' extra={<Tag tone='success' label='新' />}>
        <T>下面还有一些文字。</T>
      </Card>
    </>
  );
};
```

只有子元素时，`Card` 是一个带内边距的方块。用了下面任何一个属性，它就分成几部分，从上到下依次是：

| 属性 | 说明 |
| --- | --- |
| `cover` | 顶部的图片：图片地址（高 `coverHeight`，默认 160），或任意内容（`Picture`、`Carousel`） |
| `title` `subtitle` | 头部 |
| `avatar` / `icon` | 标题左边：`Avatar` 或任意内容 / 圆圈里的图标 |
| `extra` | 标题右边：按钮、标签、菜单 |
| 子元素 | 正文，在头部下面 |
| `actions` | 底部右侧，分隔线下方：按钮 |
| `onPress` `style` `bodyStyle` | 点击卡片；卡片和正文的样式 |

<img src="/lupine.js/assets/doc/demo/card-parts.png" width="320" alt="带封面、标题、头像和操作按钮的 Card">

## 标签和提示条

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Alert, Tag, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Order = () => {
  const [tags, setTags] = createSignal(['设计', '网页']);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Tag label='已付款' tone='success' icon={icons.circleCheck} />
        <Tag label='待处理' tone='warning' />
        <Tag label='HOT' tone='error' kind='solid' size='small' round />
        <Tag label='Beta' tone='#7048e8' kind='outline' />
        {() => tags().map((name) => <Tag label={name} tone='primary' onClose={() => setTags(tags().filter((x) => x !== name))} />)}
      </View>
      <Alert kind='info' text='新版本已经准备好了。' action={{ label: '更新', onPress: () => Toast.info('更新') }} />
      <Alert kind='warning' title='没有网络' text='修改会先保存在本地，稍后再发送。' bar />
      <Alert kind='error' title='付款失败' text='银行卡被拒绝了。' closable />
    </View>
  );
};
```

| 名称 | 属性 |
| --- | --- |
| `Tag` | 显示状态、分类等信息的小标签：`label`、`tone`、`kind`（默认 `'soft'`，还有 `'solid'`、`'outline'`）、`size`（`'small'`、`'medium'`）、`icon`、`round`、`onClose`（显示一个 ×）、`onPress`、子元素 |
| `Alert` | 页面里的提示条：`kind`（默认 `'info'`，还有 `'success'`、`'warning'`、`'error'`，各有自己的图标）、`title`、`text`、`icon`（换一个图标，或 `false` 不要图标）、`action`、`closable` 和 `onClose`、`visible`、`bar`、`color`、显示在文字下面的子元素 |

`Tag` 只用来展示；要让用户选择，请用 `Chips`（见[表单](forms)）。`Alert` 固定在页面里；`Banner` 从顶部出现，`Toast` 会自己消失（见[弹层](overlays)）。`action` 可以是 `{ label, onPress }`（右边的一个按钮），也可以是任意内容；`closable` 加一个 ×，点了以后它自己隐藏，除非给了 `visible`；`bar` 把四周的边框换成左边的一条色带。

`Tone` 可以是 `'default'`、`'primary'`、`'success'`、`'info'`、`'warning'`、`'error'` 或任意颜色。自己写控件时，`toneColors(tone)` 返回当前主题下它的 `[主色, 浅色背景]`。

## 图标块和状态标记

```tsx
import { View } from 'lupine.native.core';
import { IconTile, Marker } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Run = () => (
  <View style={{ gap: 12 }}>
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <IconTile icon={icons.shield} tone='success' />
      <IconTile icon={icons.zap} tone='warning' variant='solid' shape='circle' />
      <IconTile icon={icons.sparkles} tone='#7048e8' variant='gradient' size='large' />
    </View>
    <Marker kind='divider' text='今天' />
    <Marker status='success' text='测试通过' meta='2.4 s' />
    <Marker status='running' text='构建中' />
    <Marker status='error' text='上传失败' meta='12:03' onPress={() => console.log('details')} />
  </View>
);
```

| 名称 | 属性 |
| --- | --- |
| `IconTile` | 彩色方块上的图标，放在一行的开头，用来表示一项功能或一个数据：`icon`、`tone`（默认 `'primary'`）、`variant`（`'soft'` 默认、`'solid'`、`'outline'`、`'gradient'`）、`size`（`'small'` 32、`'medium'` 44、`'large'` 56、`'xlarge'` 72，或数字）、`shape`（`'rounded'` 默认、`'circle'`、`'square'`）、`onPress` |
| `Marker` | 日志或运行过程里表示状态的一行（图标、文字、右边的 `meta`）：`text`、`status`（`'neutral'` 默认、`'info'`、`'success'`、`'warning'`、`'error'`、`'running'`（会转动）、`'pending'`）、`icon`（换一个图标）、`meta`、`onPress`；`kind='divider'` 时文字夹在两条线中间 |

<img src="/lupine.js/assets/doc/demo/icontile.png" width="300" alt="IconTile"> <img src="/lupine.js/assets/doc/demo/marker.png" width="300" alt="Marker">

## 倒计时和文字

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Button, Countdown, createCountdown, Highlight, Marquee, NoticeBar, TextEllipsis } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const News = (p: { title: string; article: string }) => {
  const [query] = createSignal('signal 快');
  const code = createCountdown({ ms: 30000, paused: true }); // 按钮 30 秒后才能再按
  return (
    <>
      <NoticeBar text='本店 12 月 30 日至 1 月 3 日休息，期间的订单将在 1 月 4 日发货。' closable />
      <NoticeBar tone='primary' icon={icons.bell} items={['Ada 买了 2 本书', 'Alan 写了一条评价']} onPress={(index) => console.log(index)} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#16243a' }}>
        <Marquee text={p.title} fade='#16243a' style={{ flex: 1 }} textStyle={{ color: '#ffffff' }} />
      </View>
      <Countdown to={new Date(2027, 0, 1)} format='D [天] HH:mm:ss' blocks />
      <Countdown ms={90000} format='mm:ss' onEnd={() => console.log('时间到')} />
      <Button
        title={() => (code.running() ? `${code.parts().seconds} 秒后重新发送` : '发送验证码')}
        disabled={code.running}
        onPress={() => (code.reset(), code.start())}
      />
      <TextEllipsis text={p.article} lines={3} />
      <Highlight text={p.article} words={() => query().split(/\s+/)} />
    </>
  );
};
```

| 名称 | 属性 |
| --- | --- |
| `Countdown` | 到 `to`（`Date` 或毫秒时间）为止，或持续 `ms` 毫秒的剩余时间：`format`、`blocks`（每个数字放在一个方块里：`blockColor`、`blockStyle`、`color`）、`millisecond`（每一帧都更新）、`paused`、`onEnd`、`ref`（`start`、`pause`、`reset`）、`style` |
| `createCountdown(options)` | 同样的倒计时，以 signal 的形式：`remaining()`（毫秒）、`parts()`（`days`、`hours`、`minutes`、`seconds`、`ms`）、`running()`、`ended()`，以及 `start()`、`pause()`、`reset()` |
| `TextEllipsis` | 把 `text` 截到 `lines` 行（2），只有文字更长时才显示“展开”“收起”：`expandText`、`collapseText`、`toggleAlign`（默认 `'right'`）、`expanded` 和 `onToggle`、`style`、`toggleStyle` |
| `Highlight` | 标出 `text` 里的 `words`（一个词、一组词，或者一个 signal，比如搜索框）：`caseSensitive`、`color`、`backgroundColor`、`markStyle`、`numberOfLines`、`onPressMark(word)` |
| `NoticeBar` | 通知栏：`text`，或者轮流出现的 `items`（每条 `interval` 3000 毫秒）；`tone`（默认 `'warning'`）、`icon`（或 `false`）、`color`、`background`、`wrap`、`scrollable`、`speed`、`delay`、`loop`、`closable`、`onClose`、`visible`、`link`（右边一个箭头）、`onPress(index)`、`right` |
| `Marquee` | 放不下时才向左移动的一行文字：`text`、`speed`（每秒 30 点）、`pause`（每一遍开始前在开头停 1800 毫秒）、`gap`（默认是字号的两倍）、`fade`（背后的颜色，`#rrggbb`：两边渐隐到这个颜色）、`running`（`false` 时回到开头停住）、`textStyle`、`style`（外框） |

`Countdown` 立刻开始，除非设了 `paused`。`format`（默认 `'HH:mm:ss'`）里，`D` 是天，`H` 是小时，`m` 是分，`s` 是秒，`S` 是十分之一秒（`SS` 百分之一秒，`SSS` 毫秒）；两个字母表示补足两位，`[文字]` 原样显示。格式里没有的单位会并入下一个更小的单位：两小时按 `'mm:ss'` 显示是 `120:00`。`format` 也可以是一个函数，接收各个部分，返回要显示的文字。`formatCountdown('HH:mm:ss', 3723000)` 得到 `'01:02:03'`。

`NoticeBar` 里的长文字比通知栏宽时会滚动（`scrollable`：默认 `'auto'`，`true` 总是滚动，`false` 截断并显示 …），速度是每秒 `speed` 像素（50），先等 `delay` 毫秒（1000），一遍又一遍，除非设了 `loop={false}`。`wrap` 让它换行显示全部文字。

`Marquee` 用于放不下的标题，比如页头里的曲名：先在开头停一下，移到结尾，开头隔着 `gap` 紧跟着再出现。放得下的文字不动。文字不会把外框撑宽，所以放在一行里时要给它 `flex: 1`（或者宽度）。`running` 为 `false` 时（例如页面不在屏幕上）以及应用在后台时，它停在开头；系统开启“减少动态效果”时它不动。它由平台移动（`repeat`），每一帧都不经过 JavaScript。

## 进度和评分

```tsx
import { createSignal, Spinner } from 'lupine.native.core';
import { Progress, ProgressRing, Stars, T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Status = () => {
  const [value] = createSignal(0.4); // 0 到 1
  return (
    <>
      <Progress value={value} />
      <Progress value={value} striped animated />
      <Progress value={value} showValue='inside' />
      <Progress value={value} steps={5} showValue format={(v) => `${Math.round(v * 5)} / 5`} />
      <ProgressRing value={value} showValue />
      <ProgressRing value={value} size={80}>
        <T kind='caption'>上传中</T>
      </ProgressRing>
      <Stars value={3.5} />
      <Stars value={4} icon={icons.heart} color='#ff2d55' />
      <Spinner />
    </>
  );
};
```

| 名称 | 属性 |
| --- | --- |
| `Progress` | 进度条：`value`（0 到 1），`color`，`trackColor`，`height`（6；条纹时 10，数值在条内时 18），`striped`（斜条纹；`animated`：条纹会动），`showValue`（百分比显示在进度条后面，或 `'inside'`：显示在已填充的部分上），`format(value)`（这段文字），`steps`（分成几段，到当前值为止的段被填满），`style` |
| `ProgressRing` | 圆环：`value`、`size`（64）、`width`（6）、`color`、`trackColor`、`showValue`（百分比显示在中间）、`format`，或者用子元素显示在中间 |
| `Stars` | 能显示部分星：`value`、`max`（5）、`size`（22）、`color`、`emptyColor`、`icon`（别的形状，比如 `icons.heart`）；加上 `onChange` 就成了输入控件（`allowHalf`、`readonly`），见[表单](forms) |

`Spinner` 是 lupine.native.core 的基础组件；更多样式的加载图标见下文。

## 加载

```tsx
import { createSignal } from 'lupine.native.core';
import { Card, col, LoadingOverlay, LoadingSpinner, SkeletonPreset, T } from 'lupine.native.components';

export const Orders = () => {
  const [busy, setBusy] = createSignal(true);
  return (
    <>
      <LoadingSpinner kind='dots' size='large' color={col('success')} />
      <LoadingOverlay loading={busy} text='加载中…'>
        <Card><T>12 个新订单</T></Card>
      </LoadingOverlay>
      <SkeletonPreset kind='avatar' lines={2} animation='shimmer' loading={busy}>
        <T>Ada Lovelace 写出了第一个程序。</T>
      </SkeletonPreset>
      <SkeletonPreset kind='list' rows={3} />
    </>
  );
};
```

| 名称 | 属性 |
| --- | --- |
| `LoadingSpinner` | `kind`（`'ring'` 默认、`'dots'`、`'bars'`、`'pulse'`，或 `'native'`：平台自带的 `Spinner`），`size`（`'small'`、`'medium'`、`'large'` 或数字），`color`（默认主色），`speed`（转一圈的毫秒数），`style` |
| `LoadingOverlay` | `loading` 期间用加载图标和 `text` 盖住子元素，这时里面的东西都不能点击。还有 `kind`、`size`、`style` |
| `SkeletonPreset` | 按即将出现的内容形状排好的骨架屏：`kind`（`'avatar'`、`'list'`、`'card'`、`'paragraph'` 默认），`rows`（列表的行数），`lines`，`animation`；有 `loading` 时，它变成 false 后显示子元素 |

页面加载时窗口顶部的细进度条是 `LoadingBar`（[弹层](overlays)）；`Shimmer` 能把 `animation='shimmer'` 那道光加在任何内容上（[动效](motion)）。

## 结果页

```tsx
import { Button, Result } from 'lupine.native.components';

export const Paid = () => (
  <Result
    status='success'
    title='支付成功'
    text='收据已发送到你的邮箱。'
    actions={[<Button kind='primary' title='返回首页' />, <Button title='查看详情' />]}
  />
);

export const NotFound = () => <Result status='404' text='页面不存在，或者已经移走了。' />;
```

`Result` 用整个页面展示一件事的结果：一个大图标、`title`、`text`、`actions`（按钮）和 `extra`（按钮下面的详情）。`status` 可以是 `'success'`、`'error'`、`'info'`（默认）、`'warning'`，或 `'403'`、`'404'`、`'500'`：后三个会显示数字和各自的标题（用当前语言）。`icon` 可以换掉图标。

## 复制

```tsx
import { CopyButton } from 'lupine.native.components';

export const Code = () => <CopyButton text='ABC-123' label='复制' />;
```

`CopyButton` 把 `text` 放进剪贴板，并短暂显示“已复制”；没有 `label` 时只显示图标（`size`、`color`）。
