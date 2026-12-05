---
title: 导航组件
---

# 导航组件

页面、标签栏、侧边栏和返回见 [导航](../native/navigation)。

## 标签

```tsx
import { createSignal } from 'lupine.native.core';
import { SlideTabs, T, Tabs } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Page = () => {
  const [active, setActive] = createSignal('new');
  return (
    <>
      <Tabs
        active={active}
        onChange={setActive}
        tabs={[
          { key: 'new', title: '最新', icon: icons.clock, content: () => <T>...</T> },
          { key: 'best', title: '热门', badge: () => 3, content: () => <T>...</T> },
        ]}
      />
      <SlideTabs
        style={{ flex: 1 }}
        tabs={[
          { key: 'a', title: 'A', content: () => <T>左右滑动</T> },
          { key: 'b', title: 'B', content: () => <T>...</T> },
        ]}
      />
    </>
  );
};
```

内容在第一次显示时创建，之后保留。可以增加、关闭、改名、拖动的标签（编辑器）是 `EditableTabs`。

## 菜单

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Breadcrumb, MenuBar, MenuItem, NavTree, onShortcut } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const items: MenuItem[] = [
  { key: 'file', label: '文件', items: [{ key: 'open', label: '打开', icon: icons.folder, shortcut: 'mod+o', onPress: () => console.log('open') }, { key: 'line', label: '', divider: true }, { key: 'quit', label: '退出' }] },
  { key: 'help', label: '帮助' },
];
const Desktop = () => {
  const [active, setActive] = createSignal('open');
  onShortcut({ 'mod+o': () => console.log('open') });
  return (
    <View>
      <MenuBar items={items} onSelect={(item) => console.log(item.key)} />
      <NavTree items={items} active={active} onSelect={(item) => setActive(item.key)} open='all' />
      <Breadcrumb items={[{ label: '首页' }, { label: '文章' }, { label: 'Hello' }]} onSelect={(index) => console.log(index)} max={4} />
    </View>
  );
};
```

## 抽屉与分栏

```tsx
import { createSignal } from 'lupine.native.core';
import { Button, DrawerLayout, Splitter, T } from 'lupine.native.components';

const Layout = () => {
  const [open, setOpen] = createSignal(false);
  return (
    <DrawerLayout open={open} onChange={setOpen} kind='push' width={280} drawer={<T>菜单</T>}>
      <Button title='菜单' onPress={() => setOpen(true)} />
      <Splitter size='30%' min={120} first={<T>左</T>} second={<T>右</T>} style={{ flex: 1 }} />
    </DrawerLayout>
  );
};
```

## 步骤

```tsx
import { createSignal } from 'lupine.native.core';
import { Steps, T, Wizard } from 'lupine.native.components';

const Order = () => {
  const [step, setStep] = createSignal(1);
  return (
    <>
      <Steps titles={['地址', '付款', '完成']} step={step} onPress={setStep} />
      <Wizard steps={[{ title: '1', content: () => <T>...</T>, valid: () => true }, { title: '2', content: () => <T>...</T> }]} onDone={() => console.log('done')} />
    </>
  );
};
```
