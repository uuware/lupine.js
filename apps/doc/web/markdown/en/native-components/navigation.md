---
title: Navigation
---

# Navigation components

For pages, tab bar, side bar and going back see [Navigation](../native/navigation).

## Tabs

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
          { key: 'new', title: 'Latest', icon: icons.clock, content: () => <T>...</T> },
          { key: 'best', title: 'Best', badge: () => 3, content: () => <T>...</T> },
        ]}
      />
      <SlideTabs
        style={{ flex: 1 }}
        tabs={[
          { key: 'a', title: 'A', content: () => <T>Swipe</T> },
          { key: 'b', title: 'B', content: () => <T>...</T> },
        ]}
      />
    </>
  );
};
```

Content is created when it is shown for the first time, and kept. Tabs to add, close, rename and drag (as in editors) are `EditableTabs`.

## Menus

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Breadcrumb, MenuBar, MenuItem, NavTree, onShortcut } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const items: MenuItem[] = [
  { key: 'file', label: 'File', items: [{ key: 'open', label: 'Open', icon: icons.folder, shortcut: 'mod+o', onPress: () => console.log('open') }, { key: 'line', label: '', divider: true }, { key: 'quit', label: 'Quit' }] },
  { key: 'help', label: 'Help' },
];
const Desktop = () => {
  const [active, setActive] = createSignal('open');
  onShortcut({ 'mod+o': () => console.log('open') });
  return (
    <View>
      <MenuBar items={items} onSelect={(item) => console.log(item.key)} />
      <NavTree items={items} active={active} onSelect={(item) => setActive(item.key)} open='all' />
      <Breadcrumb items={[{ label: 'Home' }, { label: 'Posts' }, { label: 'Hello' }]} onSelect={(index) => console.log(index)} max={4} />
    </View>
  );
};
```

## Drawers and panes

```tsx
import { createSignal } from 'lupine.native.core';
import { Button, DrawerLayout, Splitter, T } from 'lupine.native.components';

const Layout = () => {
  const [open, setOpen] = createSignal(false);
  return (
    <DrawerLayout open={open} onChange={setOpen} kind='push' width={280} drawer={<T>Menu</T>}>
      <Button title='Menu' onPress={() => setOpen(true)} />
      <Splitter size='30%' min={120} first={<T>Left</T>} second={<T>Right</T>} style={{ flex: 1 }} />
    </DrawerLayout>
  );
};
```

## Steps

```tsx
import { createSignal } from 'lupine.native.core';
import { Steps, T, Wizard } from 'lupine.native.components';

const Order = () => {
  const [step, setStep] = createSignal(1);
  return (
    <>
      <Steps titles={['Address', 'Payment', 'Done']} step={step} onPress={setStep} />
      <Wizard steps={[{ title: '1', content: () => <T>...</T>, valid: () => true }, { title: '2', content: () => <T>...</T> }]} onDone={() => console.log('done')} />
    </>
  );
};
```
