---
title: 布局
---

# 布局

## 页面

```tsx
import { createSignal, Switch } from 'lupine.native.core';
import { IconButton, router, Row, Screen, Section } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Settings = () => {
  const [push, setPush] = createSignal(true);
  return (
    <Screen title='设置' onBack={router.back} grouped right={<IconButton name={icons.circleHelp} onPress={() => router.push('/help')} />}>
      <Section title='通用'>
        <Row label='语言' value='简体中文' icon={icons.languages} onPress={() => router.push('/language')} />
        <Row label='通知' icon={icons.bell} iconColor='#e5383b' right={<Switch value={push} onValueChange={setPush} />} />
        <Row label='网站' href='https://example.com' />
      </Section>
      <Section>
        <Row label='退出登录' destructive onPress={() => router.navigate('/')} />
      </Section>
    </Screen>
  );
};
```

`Screen` 是一个页面：上面是标题栏，下面是可滚动的内容。宽窗口里内容是居中的一列，最宽 960 px；键盘弹出时，有焦点的输入框会滚到可见处。

| `Screen` 属性 | 说明 |
| --- | --- |
| `title` `onBack` `right` | 标题栏：文字、返回按钮、右侧内容 |
| `header` | 用自己的头部代替标题栏 |
| `padded` | 内容四周留 16 px |
| `grouped` | 适合 `Section` 的灰色背景 |
| `onRefresh` `refreshing` | 下拉刷新 |

`Header` 是单独的标题栏（`title`、`onBack`、`left`、`right`）。`Section` 把若干行放在一张卡片上（`title` 在上方），行之间有分隔线。`Row` 的属性：`label`、`value`（右侧的灰色文字）、`icon` 和 `iconColor`、`right`（开关、徽标）、`onPress`、`href`、`chevron`（可点击时默认显示）、`destructive`，子元素显示在标签下方（例如滑块）。`Line` 是分隔线（见[分隔线](#分隔线)）。

`href` 让一行变成链接：应用内的路径打开对应页面（`router.push`），带协议的地址（`https:`、`mailto:`）在外部打开；网页上它是 `<a href>`，中键点击会打开新标签页。`T` 和 `Button` 也支持 `href`。

<img src="/lupine.js/assets/doc/demo/screen-rows.png" width="240" alt="Screen, Section, Row">

## 宽窗口和窄窗口

```tsx
import { Card, Columns, Grid, isWide, screenSize, ShowWhen, T } from 'lupine.native.components';

export const Dashboard = () => (
  <>
    <Grid minWidth={160} gap={12}>
      {['销售额', '订单', '访问'].map((name) => <Card><T>{name}</T></Card>)}
    </Grid>
    <Columns flex={[2, 1]} gap={16}>
      <Card><T>主要内容</T></Card>
      <Card><T>宽窗口在旁边，手机上在下面</T></Card>
    </Columns>
    <ShowWhen wide fallback={<T>窄</T>}>
      <T>宽</T>
    </ShowWhen>
    <T>{() => `${screenSize()} ${isWide()}`}</T>
  </>
);
```

| 名称 | 说明 |
| --- | --- |
| `Grid` | 等宽的格子：按 `minWidth`（默认 160）能放几列就放几列，或固定 `columns`；`gap` |
| `Columns` | 宽窗口里并排，手机上上下排；`flex` 是各自所占的比例，`gap`，`wide`（用自己的函数代替 CSS 断点） |
| `ShowWhen` | `wide`、`narrow` 或宽度在 `from` 和 `to` 之间时显示子元素，否则显示 `fallback` |
| `screenSize()` | `'phone'`（≤ 767 px）、`'tablet'`（≤ 991 px）或 `'desktop'`：和 lupine.web 页面相同的断点 |
| `isWide()` | 宽于 767 px |

在网页上，`Columns`（以及 `NavBar`、`Pages side`）靠 CSS 媒体查询来区分，所以服务器渲染的页面一开始就是对的。`isWide()`、`screenSize()` 和 `ShowWhen` 读取的是窗口大小。

## 两栏

```tsx
import { Splitter, T } from 'lupine.native.components';

export const Mail = () => (
  <Splitter size='30%' min={160} minOther={240} onChange={(size) => console.log(size)} first={<T>文件夹</T>} second={<T>邮件</T>} style={{ flex: 1 }} />
);
```

拖动两栏之间的分隔条即可调整。`size` 是第一栏的大小，像素或百分比（默认 `'50%'`）；`vertical` 改为上下排列；`min`、`max`、`minOther` 限制范围；`onChange` 在拖动结束后得到大小，单位与 `size` 相同。

## 抽屉

```tsx
import { createSignal } from 'lupine.native.core';
import { Button, DrawerLayout, T } from 'lupine.native.components';

export const WithDrawer = () => {
  const [open, setOpen] = createSignal(false);
  return (
    <DrawerLayout open={open} onChange={setOpen} kind='push' width={280} drawer={<T>菜单</T>}>
      <Button title='菜单' onPress={() => setOpen(true)} />
    </DrawerLayout>
  );
};
```

宽窗口里抽屉一直显示在页面旁边（`permanent`，默认 `isWide`）；手机上它滑出盖在页面上（`kind='over'`，默认）或把页面推开（`'push'`）。可以从边缘拖出来，点一下变暗的页面或按返回键会关上。`side='right'` 放在右边。

<img src="/lupine.js/assets/doc/templates/responsive-starter-ios-14-drawer.png" width="220" alt="responsive-starter 模板里的抽屉">

## 会动的头部

```tsx
import { Image, View } from 'lupine.native.core';
import { Header, ParallaxHeader, router, ScrollHideHeader, T } from 'lupine.native.components';

export const Article = () => (
  <ParallaxHeader title='你好' height={240} onBack={router.back} background={<Image src='https://example.com/cover.jpg' style={{ width: '100%', height: '100%' }} />}>
    <T style={{ padding: 16 }}>...</T>
  </ParallaxHeader>
);

export const Feed = () => (
  <ScrollHideHeader header={<Header title='动态' />}>
    <View style={{ height: 2000 }} />
  </ScrollHideHeader>
);
```

`ParallaxHeader`（`background`、`height` 默认 240、`title`、`onBack`、`right`、`foreground`）：图片比页面滚得慢，下拉时放大，滚走后变成标题栏。`ScrollHideHeader`（`header`、`headerHeight`，以及 `ScrollView` 的属性）向下滚时隐藏头部，向上滚时再显示。

## 分隔线

```tsx
import { View } from 'lupine.native.core';
import { col, Divider, Line, T } from 'lupine.native.components';

export const Parts = () => (
  <>
    <Divider />
    <Divider text='或者' />
    <Divider text='详情' align='left' dashed />
    <Divider thickness={2} color={col('primary')} />
    <View style={{ flexDirection: 'row', alignItems: 'center', height: 24 }}>
      <T href='/docs'>文档</T>
      <Divider vertical />
      <T href='/source'>源码</T>
    </View>
    <Line dashed />
  </>
);
```

| 名称 | 属性 |
| --- | --- |
| `Divider` | 各部分之间的分隔线，四周留有空白：`text`（或子元素）显示在线中间，`align`（`'center'` 默认、`'left'`、`'right'`），`vertical`（竖线，和所在行一样高），`dashed`，`color`，`thickness`，`spacing`（上下 12，竖线左右 8），`style`，`textStyle` |
| `Line` | 只有线本身，不留空白：`vertical`、`dashed`、`color`（默认分隔线颜色）、`thickness`（1）、`style` |

## 高度不一的多列

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Masonry, T } from 'lupine.native.components';

export const Notes = () => {
  const [notes] = createSignal([{ text: '短' }, { text: '一条比较长的笔记，会占好几行' }, { text: '中等长度' }]);
  return (
    <>
      <Masonry items={notes} columns={2} gap={8} render={(note) => <T style={{ padding: 10 }}>{note.text}</T>} />
      <Masonry minWidth={100}>
        <View style={{ height: 60 }} />
        <View style={{ height: 120 }} />
        <View style={{ height: 80 }} />
      </Masonry>
    </>
  );
};
```

`Masonry` 把每一项放进当前最短的那一列（瀑布流）。每一项都会被测量，所以高度可以各不相同。属性：`items` 加 `render(item, index)`，或者直接用子元素；`columns`（数字或信号），不设时按 `minWidth`（150）放下尽可能多的列；`gap`（10）；`style`。`items` 里的项以自身来区分，所以不能有两个相等的项。

<img src="/lupine.js/assets/doc/demo/masonry.png" width="300" alt="Masonry">

## 渐隐的边缘、吸顶的标题

```tsx
import { col, ScrollShadow, Sticky, StickyScrollView, T } from 'lupine.native.components';

export const Lists = () => (
  <>
    <ScrollShadow style={{ height: 180 }}>
      {Array.from({ length: 20 }, (_, i) => <T style={{ padding: 8 }}>{`第 ${i + 1} 行`}</T>)}
    </ScrollShadow>
    <StickyScrollView style={{ height: 300 }}>
      <T>每个标题都停在顶部，直到被下一个标题推走。</T>
      <Sticky style={{ padding: 8, backgroundColor: col('primaryBg') }}><T>水果</T></Sticky>
      <T>苹果</T>
      <T>香蕉</T>
      <Sticky style={{ padding: 8, backgroundColor: col('primaryBg') }}><T>面包</T></Sticky>
      <T>黑麦面包</T>
    </StickyScrollView>
  </>
);
```

`ScrollShadow` 是一个 `ScrollView`，在还能继续滚动的一侧边缘渐隐：上下两边，加 `horizontal` 时是左右两边。`size` 是渐隐的长度（28），`color` 是它后面的颜色（默认主题背景色；放在卡片上用 `col('bgElevated')`）。和 `ScrollView` 一样，它需要一个高度。

`StickyScrollView` 也是一个 `ScrollView`，其中的 `Sticky` 子元素（直接放在里面的）滚过时会停在顶部，直到被下一个推走。停住的那个会在顶部再画一份，所以它里面的内容会创建两次。`Sticky` 带主题背景色，可以用 `style` 修改。

## 目录

```tsx
import { ScrollView, View } from 'lupine.native.core';
import { Anchor, AnchorTarget, createAnchor, T } from 'lupine.native.components';

const parts = [
  { id: 'intro', title: '简介' },
  { id: 'usage', title: '用法' },
  { id: 'props', title: '属性', level: 1 },
];

export const Guide = () => {
  const anchor = createAnchor({ onChange: (id) => console.log(id) });
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <Anchor anchor={anchor} items={parts} style={{ width: 120 }} />
      <ScrollView {...anchor.scroll} style={{ flex: 1 }}>
        {parts.map((part) => (
          <AnchorTarget anchor={anchor} id={part.id} style={{ padding: 12 }}>
            <T kind='subtitle'>{part.title}</T>
            <T>……</T>
          </AnchorTarget>
        ))}
      </ScrollView>
    </View>
  );
};
```

| 名称 | 说明 |
| --- | --- |
| `createAnchor({ offset?, onChange? })` | 把一个 `ScrollView`（`{...anchor.scroll}`：`ref`、`onScroll`、`onLayout`）和其中的各部分连起来：`active()`（当前显示的部分的 id）、`scrollTo(id, animated?)`、`measure()`（各部分布局变化后重新测量）。`offset`：距顶部多少 px 算是到达了某部分（页面上方有头部时） |
| `AnchorTarget` | 页面的一个部分，可以在那个滚动视图里的任何位置：`anchor`、`id`、`style` |
| `Anchor` | 链接列表：`anchor`、`items`（`id`、`title`、`level` 0 到 2：缩进层级）、`horizontal`（一行可横向滚动的链接，代替左侧带竖线的一列）、`style` |

点击链接会滚动到对应部分。滚动时，顶部的那一部分会被标出；到了页面底部，标出最后一部分。

## 一行放得下多少

```tsx
import { Avatar, col, OverflowList, Tag } from 'lupine.native.components';

const tags = ['设计', '网页', '手机', '原生', '信号', '主题', '图表'];
const people = ['Ada Lovelace', 'Alan Turing', 'Grace Hopper', 'Linus Torvalds', 'Barbara Liskov'];

export const Labels = () => (
  <>
    <OverflowList items={tags} render={(tag) => <Tag label={tag} />} onMore={(hidden) => console.log(hidden)} />
    <OverflowList items={people} gap={4} render={(name) => <Avatar name={name} color='auto' size='sm' ring />} more={(n) => <Avatar name={`+ ${n}`} size='sm' ring color={col('separator')} />} />
  </>
);
```

`OverflowList` 按自身宽度显示尽可能多的 `items`，其余的用一个 “+N” 小圆标代替，宽度变化时会重新计算。属性：`items`、`render(item, index)`、`gap`（6）、`more(hidden)`（用别的内容代替小圆标）、`onMore(items)`（点击它时拿到被隐藏的项）、`style`。每一项会创建两次：一次隐藏起来用于测量。

## 键盘

`Screen` 会把有焦点的输入框滚到键盘上方。自己做的页面可以用 `KeyboardScrollView`，它是做同样事情的 `ScrollView`。

```tsx
import { KeyboardScrollView, TextField } from 'lupine.native.components';

export const Notes = () => (
  <KeyboardScrollView style={{ flex: 1 }}>
    <TextField label='笔记' multiline />
  </KeyboardScrollView>
);
```

另见：标签页和路由见[导航](navigation)，`media()` 和 flexbox 见[样式](../native/style)。
