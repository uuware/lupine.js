import { createSignal, View } from 'lupine.native.core';
import {
  Breadcrumb, Button, col, Columns, DrawerLayout, EditableTab, EditableTabs, Fab, FloatingIconMenu, FloatingWindow, Grid, Icon, IconButton, MenuBar, MenuItem, NavTree, onShortcut, openWindow, ParallaxHeader, Row, screenSize, ScrollHideHeader, Section, ShowWhen, SlideTabs, Splitter, Steps, T, Tabs, TextField, Timeline, Toast, Wizard,
} from '../../index';
import type { Example } from '../types';
import * as icons from 'lupine.core/icons';

const frame = (height: number) => ({ height, borderRadius: 10, borderWidth: 1, borderColor: col('separator'), overflow: 'hidden' as const });
const center = { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12 } as const;

const Crumbs = () => {
  const [at, setAt] = createSignal('');
  const items = ['Home', 'Products', 'Instruments', 'Strings', 'Guitars'].map((label, i) => ({ label, icon: i ? undefined : icons.home }));
  return (
    <>
      <Breadcrumb testID='crumb' items={items} max={4} onSelect={(i) => setAt(items[i].label)} />
      <Breadcrumb items={items.slice(0, 3)} separator='slash' />
      <T kind='caption' testID='crumb-value'>{at}</T>
    </>
  );
};

const names = ['Overview', 'Details', 'Reviews', 'Questions', 'Shipping'];
const page = (name: string) => () => (
  <View style={center}>
    <T testID={`page-of-${name}`} style={{ fontWeight: '600' }}>{name}</T>
    <T kind='secondary'>Pages are created on their first visit.</T>
  </View>
);
const TabsDemo = () => (
  <View style={frame(130)}>
    <Tabs testID='tabs' style={{ flex: 1 }} tabs={names.slice(0, 3).map((title, i) => ({ key: title, title, icon: [icons.home, icons.list, icons.star][i], badge: i === 2 ? () => 4 : undefined, content: page(`tab ${title}`) }))} />
  </View>
);
const SlideDemo = () => (
  <View style={frame(160)}>
    <SlideTabs testID='slide' tabs={names.map((title) => ({ key: title, title, content: page(title) }))} />
  </View>
);

const EditableDemo = () => {
  const [state, setState] = createSignal<{ tabs: EditableTab[]; active: string | null }>({ tabs: ['main.ts', 'app.tsx', 'style.ts'].map((title) => ({ key: title, title, icon: icons.file, dirty: title === 'app.tsx' })), active: 'main.ts' });
  let next = 1;
  return (
    <View style={frame(130)}>
      <EditableTabs
        testID='ed' style={{ flex: 1 }} tabs={() => state().tabs} active={() => state().active} onChange={(tabs, active) => setState({ tabs, active })}
        onAdd={() => setState((s) => ({ tabs: [...s.tabs, { key: `new${next}`, title: `new ${next}` }], active: `new${next++}` }))}
        content={(tab) => <View style={center}><T>{tab.title}</T></View>}
      />
      <T kind='caption' testID='ed-value' style={{ padding: 6 }}>{() => state().tabs.map((x) => x.title).join(' ') + ' / ' + state().active}</T>
    </View>
  );
};

const menu: MenuItem[] = [
  {
    key: 'file', label: 'File', items: [
      { key: 'new', label: 'New', icon: icons.plus, shortcut: 'mod+n' },
      { key: 'recent', label: 'Open recent', icon: icons.clock, items: [{ key: 'one', label: 'one.txt' }, { key: 'two', label: 'two.txt' }, { key: 'more', label: 'More', items: [{ key: 'three', label: 'three.txt' }] }] },
      { key: '-', label: '', divider: true },
      { key: 'save', label: 'Save', shortcut: 'mod+s' },
      { key: 'saveas', label: 'Save as…', shortcut: 'mod+shift+s', disabled: true },
    ],
  },
  { key: 'edit', label: 'Edit', items: [{ key: 'undo', label: 'Undo', shortcut: 'mod+z' }, { key: 'copy', label: 'Copy', icon: icons.copy, shortcut: 'mod+c' }] },
  { key: 'help', label: 'Help' },
];
const MenuDemo = () => {
  const [last, setLast] = createSignal('');
  onShortcut({ 'mod+s': () => setLast('shortcut: save') });
  return (
    <>
      <View style={{ borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: col('separator') }}>
        <MenuBar testID='bar' collapse='never' items={menu} active={() => 'help'} onSelect={(i) => setLast(i.label)} right={<IconButton name={icons.search} size={18} />} />
      </View>
      <T kind='caption' testID='bar-value'>{last}</T>
    </>
  );
};

const TreeDemo = () => {
  const [active, setActive] = createSignal('wide');
  return (
    <NavTree
      testID='nav-tree' active={active} onSelect={(i) => setActive(i.key)} accordion
      items={[
        { key: 'start', label: 'Start', icon: icons.home },
        { key: 'layout', label: 'Layout', icon: icons.grid, items: [{ key: 'grid', label: 'Grid' }, { key: 'screens', label: 'Screens', items: [{ key: 'wide', label: 'Wide' }, { key: 'narrow', label: 'Narrow' }] }] },
        { key: '-', label: '', divider: true },
        { key: 'mail', label: 'Mail', icon: icons.bell, badge: () => 3, items: [{ key: 'inbox', label: 'Inbox' }, { key: 'sent', label: 'Sent', disabled: true }] },
      ]}
    />
  );
};

/** links: a path is a page of the router, an address opens outside; on the web real <a href> (a new tab, crawlers) */
const Links = () => (
  <>
    <View style={{ marginHorizontal: -16, marginTop: -18 }}>
      <Section>
        <Row testID='link-charts' label='Charts' value='/group/charts' icon={icons.sun} iconColor='#00a86b' href='/group/charts' />
        <Row label='lupine.js on GitHub' icon={icons.external} href='https://github.com/uuware/lupine.js' />
      </Section>
    </View>
    <T href='/group/data'>A text that is a link</T>
    <Button title='A button that is a link' href='/group/game' size='small' style={{ alignSelf: 'flex-start' }} />
  </>
);

export const nav: Example[] = [
  { id: 'crumbs', title: 'Breadcrumb', render: Crumbs },
  { id: 'tabs', title: 'Tabs', render: TabsDemo },
  { id: 'slide', title: 'SlideTabs', render: SlideDemo },
  { id: 'editable', title: 'EditableTabs', render: EditableDemo },
  { id: 'menu', title: 'MenuBar', render: MenuDemo },
  { id: 'tree', title: 'NavTree', render: TreeDemo },
  {
    id: 'links', title: 'href: Row, T, Button', render: Links,
    test: async (t) => {
      await t.click('link-charts', 500);
      t.check('Row href: a page of the router', await t.until(() => t.exists('page-charts')));
      await t.back();
    },
  },
];

// ---- layout

const tile = (text: string, i = 0) => (
  <View style={{ height: 54, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: col(i % 2 ? 'primaryBg' : 'selected') }}><T>{text}</T></View>
);

const ResponsiveDemo = () => (
  <>
    <T kind='secondary' testID='size'>{() => `This window is a ${screenSize()}.`}</T>
    <ShowWhen wide fallback={<T>Shown on narrow windows</T>}><T>Shown on wide windows</T></ShowWhen>
    <Grid minWidth={110} gap={10}>{['one', 'two', 'three', 'four', 'five'].map(tile)}</Grid>
    <Columns flex={[2, 1]}>{[tile('two thirds'), tile('one third', 1)]}</Columns>
  </>
);

const SplitDemo = () => {
  const [size, setSize] = createSignal<string | number>('40%');
  const pane = (text: string) => <View style={center}><T kind='secondary'>{text}</T></View>;
  return (
    <>
      <View style={frame(150)}>
        <Splitter testID='split' size='40%' min={80} minOther={100} onChange={setSize} first={pane('Left')} second={<Splitter vertical size={60} min={30} minOther={30} first={pane('Top')} second={pane('Bottom')} />} />
      </View>
      <T kind='caption' testID='split-value'>{() => String(size())}</T>
    </>
  );
};

const lines = (n: number) => Array.from({ length: n }, (_, i) => <Row label={`Row ${i + 1}`} />);
const HideDemo = () => (
  <View style={frame(220)}>
    <ScrollHideHeader testID='hide' headerHeight={() => 48} header={<View style={{ height: 48, justifyContent: 'center', paddingHorizontal: 16, backgroundColor: col('primary') }}><T style={{ color: col('onPrimary'), fontWeight: '600' }}>It hides while you scroll down</T></View>}>
      {lines(16)}
    </ScrollHideHeader>
  </View>
);
const ParallaxDemo = () => (
  <View style={frame(300)}>
    <ParallaxHeader
      testID='parallax' height={180} title='Mountains' onBack={() => Toast.info('back')}
      background={<View style={{ flex: 1, backgroundImage: 'linear-gradient(160deg, #1d3b6f 0%, #4f86c6 55%, #f6c48f 100%)' }} />}
      foreground={<T style={{ padding: 16, fontSize: 24, fontWeight: '700', color: '#ffffff' }}>Mountains</T>}
    >
      {lines(14)}
    </ParallaxHeader>
  </View>
);
const DrawerDemo = () => {
  const [open, setOpen] = createSignal(false);
  return (
    <View style={frame(220)}>
      <DrawerLayout
        testID='drawer' open={open} onChange={setOpen} kind='push' width={200} permanent={() => false}
        drawer={<View style={{ paddingVertical: 10 }}>{['Inbox', 'Starred', 'Sent'].map((label, i) => <Row label={label} icon={[icons.bell, icons.star, icons.share][i]} onPress={() => setOpen(false)} />)}</View>}
      >
        <View style={{ flex: 1, backgroundColor: col('bg') }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconButton name={icons.menu} onPress={() => setOpen(true)} testID='drawer-open' />
            <T style={{ fontWeight: '600' }}>Page</T>
          </View>
          <View style={center}><T kind='secondary'>Drag from the left edge.</T></View>
        </View>
      </DrawerLayout>
    </View>
  );
};

const TimelineDemo = () => (
  <>
    <Timeline
      items={[
        { title: 'Ordered', time: 'Mon 9:12', text: 'Paid by card' },
        { title: 'Packed', time: 'Mon 14:30', icon: icons.layers },
        { title: 'On its way', time: 'Tue 7:05', status: 'active', text: 'Expected tomorrow between 10 and 12' },
        { title: 'Delivered', status: 'pending' },
      ]}
    />
    <Timeline horizontal numbers items={[{ title: 'Design', time: 'May' }, { title: 'Build', time: 'June' }, { title: 'Test', time: 'July', status: 'active' }, { title: 'Ship', time: 'August', status: 'pending' }]} />
    <Timeline timeWidth={64} items={[{ time: '09:00', title: 'Rehearsal' }, { time: '12:30', title: 'Lunch', color: '#f2a600' }, { time: '15:00', title: 'Cancelled', status: 'error' }]} />
  </>
);

const StepsDemo = () => {
  const [name, setName] = createSignal('');
  const [done, setDone] = createSignal(false);
  return (
    <>
      <Steps titles={['Cart', 'Address', 'Payment']} step={() => 1} error={() => true} />
      <Wizard
        testID='wizard' onDone={() => setDone(true)}
        steps={[
          { title: 'Name', content: () => <TextField testID='wizard-name' label='Name' value={name} onChangeText={setName} />, valid: () => name().length > 1 },
          { title: 'Check', content: () => <T>{() => `Hello ${name()}`}</T> },
          { title: 'Finish', content: () => <T testID='wizard-done'>{() => (done() ? 'Done' : 'Almost there')}</T> },
        ]}
      />
    </>
  );
};

const FloatingDemo = () => {
  const [last, setLast] = createSignal('');
  const [shown, setShown] = createSignal(false);
  const note = (title: string, x: number) =>
    openWindow({ title, x, y: 120, width: 260, height: 180, testID: `window-${title}`, content: (close) => <View style={{ padding: 14, gap: 10 }}><T>Drag the title, resize at the corner.</T><Button title='Close' size='small' onPress={close} /></View> });
  return (
    <>
      <View style={{ ...frame(300), backgroundColor: col('bgSecondary') }}>
        <View style={center}><T kind='caption' testID='fab-value'>{last}</T></View>
        <Fab testID='compose' icon={icons.edit} label='Compose' at={{ left: 14, bottom: 14 }} size={46} onPress={() => setLast('compose')} />
        <FloatingIconMenu testID='fab' at={{ right: 14, bottom: 14 }} items={[{ key: 'photo', icon: icons.camera, label: 'Photo', onPress: () => setLast('photo') }, { key: 'file', icon: icons.file, label: 'File', onPress: () => setLast('file') }, { key: 'note', icon: icons.edit, label: 'Note', onPress: () => setLast('note') }]} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button testID='window-a' title='Window A' size='small' onPress={() => note('A', 30)} />
        <Button testID='window-b' title='Window B' size='small' onPress={() => note('B', 90)} />
        <Button title='With a signal' size='small' onPress={() => setShown(true)} />
      </View>
      <FloatingWindow visible={shown} onClose={() => setShown(false)} title='Settings' width={300} height={200} footer={<Button title='OK' kind='primary' size='small' onPress={() => setShown(false)} />}>
        <View style={{ padding: 14 }}><T>Shown while a signal is true.</T></View>
      </FloatingWindow>
    </>
  );
};

// all the icons of lupine.core/icons, with their names (import * as icons: here every icon is used)
const IconsDemo = () => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
    {Object.values(icons).map((icon) => {
      const name = Object.keys(icon)[0];
      return (
        <View testID={`icon-${name}`} style={{ width: 96, alignItems: 'center', gap: 6, paddingVertical: 10 }}>
          <Icon name={icon} size={24} />
          <T kind='caption' numberOfLines={1}>{name}</T>
        </View>
      );
    })}
  </View>
);

export const layout: Example[] = [
  {
    id: 'icons', title: 'Icon (all of lupine.core/icons)', render: IconsDemo,
    test: async (t) => {
      t.check('Icon: every icon of lupine.core/icons is shown', t.exists('icon-zoom-in') && t.exists('icon-back') && t.exists('icon-warning'));
    },
  },
  { id: 'floating', title: 'Fab, FloatingIconMenu, FloatingWindow', render: FloatingDemo },
  { id: 'responsive', title: 'ShowWhen, Grid, Columns', render: ResponsiveDemo },
  { id: 'split', title: 'Splitter', render: SplitDemo },
  { id: 'drawer', title: 'DrawerLayout', render: DrawerDemo },
  { id: 'hide', title: 'ScrollHideHeader', render: HideDemo },
  { id: 'parallax', title: 'ParallaxHeader', render: ParallaxDemo },
  { id: 'timeline', title: 'Timeline', render: TimelineDemo },
  { id: 'steps', title: 'Steps, Wizard', render: StepsDemo },
];
