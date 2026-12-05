---
title: 布局
---

# 布局

## 页面

```tsx
import { createSignal, Switch } from 'lupine.native.core';
import { IconButton, router, Row, Screen, Section } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Settings = () => {
  const [push, setPush] = createSignal(true);
  return (
    <Screen title='设置' onBack={router.back} grouped right={<IconButton name={icons.help} onPress={() => {}} />}>
      <Section title='通用'>
        <Row label='语言' value='English' icon={icons.language} onPress={() => router.push('/language')} />
        <Row label='通知' icon={icons.bell} iconColor='#e5383b' right={<Switch value={push} onValueChange={setPush} />} />
      </Section>
      <Section>
        <Row label='退出登录' destructive onPress={() => {}} />
      </Section>
    </Screen>
  );
};
```

`Screen` 有标题栏和可以滚动的内容，宽窗口里内容居中，键盘出现时滚动到输入框。`padded` 加边距，`grouped` 是分组列表的背景，`onRefresh` 下拉刷新。

## 宽与窄

```tsx
import { View } from 'lupine.native.core';
import { Card, Columns, Grid, isWide, screenSize, ShowWhen, T } from 'lupine.native.components';

const Page = () => (
  <>
    <Grid minWidth={160} gap={12}>
      {['A', 'B', 'C'].map((name) => <Card><T>{name}</T></Card>)}
    </Grid>
    <Columns flex={[2, 1]} gap={16}>
      <Card><T>主要</T></Card>
      <Card><T>旁边，窄窗口里在下面</T></Card>
    </Columns>
    <ShowWhen wide fallback={<T>窄</T>}><T>宽</T></ShowWhen>
    <T>{() => `${screenSize()} ${isWide()}`}</T>
  </>
);
```

| | |
| --- | --- |
| `Grid` | 等宽的格子：能放几列放几列（`minWidth`），或固定 `columns` |
| `Columns` | 宽窗口里并排，否则上下 |
| `screenSize()` | `phone`（≤ 767）`tablet`（≤ 991）`desktop`：lupine.core 的 `MediaQueryMaxWidth`，和网页的断点一样 |
| `isWide()` | 宽于 767（`MediaQueryMaxWidth.MobileMax`） |
| `Splitter` `DrawerLayout` | [导航组件](navigation) |

## 会动的标题

```tsx
import { Image, Text, View } from 'lupine.native.core';
import { Header, ParallaxHeader, router, ScrollHideHeader, T } from 'lupine.native.components';

const Article = () => (
  <ParallaxHeader title='Hello' height={240} onBack={router.back} background={<Image src='https://example.com/cover.jpg' style={{ width: '100%', height: '100%' }} />}>
    <T style={{ padding: 16 }}>...</T>
  </ParallaxHeader>
);
const Feed = () => (
  <ScrollHideHeader header={<Header title='Feed' />}>
    <View style={{ height: 2000 }}><Text>...</Text></View>
  </ScrollHideHeader>
);
```

`ParallaxHeader`：图片滚动得慢，下拉放大，收成标题栏。`ScrollHideHeader`：向下滚动时收起，向上滚动时出现。
