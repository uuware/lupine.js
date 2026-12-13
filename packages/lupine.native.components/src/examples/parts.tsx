import { createSignal, media, TextInput, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import {
  BottomSheet, BottomTabBar, Button, CheckMark, ChoiceCard, col, ColorGrid, EmptyView, Field, InputBox, NavBar, Pager, PeriodGrid,
  QuarterGrid, Radio, Row, SelectBox, SideMenu, SlidePanel, T, YearGrid,
} from '../index';
import type { Example } from './types';

// The parts that the bigger components are made of, used on their own: a field, a choice, a bar, a panel of your own.
const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14 } as const;
const fmt = (d: Date | null) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : '-');

const FieldParts = () => {
  const [amount, setAmount] = createSignal('');
  const [focused, setFocused] = createSignal(false);
  const units = ['kg', 'g', 'lb'];
  const [unit, setUnit] = createSignal(0);
  const bad = () => !!amount() && !/^\d+(\.\d+)?$/.test(amount());
  return (
    <View style={{ gap: 14 }}>
      <Field label='Amount' hint='A number' error={() => (bad() ? 'Not a number' : undefined)} testID='pf-amount'>
        <InputBox focused={focused} error={() => (bad() ? 'x' : undefined)}>
          <T style={{ color: col('textSecondary') }}>¥</T>
          <TextInput
            testID='pf-amount-input' bare value={amount} onChangeText={setAmount} keyboardType='decimal'
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={{ flex: 1, fontSize: 16, color: col('inputText') }}
          />
        </InputBox>
      </Field>
      <SelectBox label='Unit' text={() => units[unit()]} onPress={() => setUnit((unit() + 1) % units.length)} testID='pf-unit' />
    </View>
  );
};

const ChoiceParts = () => {
  const [plan, setPlan] = createSignal('month');
  const [ship, setShip] = createSignal('post');
  const states = ['off', 'on', 'part'] as const;
  const [mark, setMark] = createSignal(0);
  return (
    <View style={{ gap: 14 }}>
      <View style={row}>
        <Radio testID='pc-month' label='Monthly' on={() => plan() === 'month'} onPress={() => setPlan('month')} />
        <Radio testID='pc-year' label='Yearly' on={() => plan() === 'year'} onPress={() => setPlan('year')} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <ChoiceCard testID='pc-post' mark='radio' icon={icons.mail} title='Post' description='3 to 5 days' on={() => ship() === 'post'} onPress={() => setShip('post')} style={{ flex: 1 }} />
        <ChoiceCard testID='pc-pickup' mark='radio' icon={icons.home} title='Pick up' description='Today' on={() => ship() === 'pickup'} onPress={() => setShip('pickup')} style={{ flex: 1 }} />
      </View>
      <View testID='pc-mark' onPress={() => setMark((mark() + 1) % 3)} style={row}>
        <CheckMark state={() => states[mark()]} />
        <CheckMark state={() => states[mark()]} round />
        <T testID='pc-mark-state'>{() => states[mark()]}</T>
      </View>
      <T kind='caption' testID='pc-chosen'>{() => `${plan()}, ${ship()}`}</T>
    </View>
  );
};

const ColorParts = () => {
  const [color, setColor] = createSignal('#1677ff');
  return (
    <View style={{ gap: 10 }}>
      <ColorGrid testID='pcg' value={color} onChange={setColor} colors={['#1677ff', '#34c759', '#ff9500', '#ff3b30', '#af52de', '#8e8e93']} />
      <T testID='pcg-value'>{color}</T>
    </View>
  );
};

const PeriodParts = () => {
  const [month, setMonth] = createSignal<Date | null>(new Date(2026, 4, 1));
  // (fixed dates: the grids open at their years, not at today's)
  const [quarter, setQuarter] = createSignal<Date | null>(new Date(2026, 0, 1));
  const [year, setYear] = createSignal<Date | null>(new Date(2020, 0, 1));
  return (
    <View style={{ gap: 14 }}>
      <PeriodGrid kind='month' value={month} onChange={setMonth} testID='pp-month' />
      <QuarterGrid value={quarter} onChange={setQuarter} testID='pp-quarter' />
      <YearGrid value={year} onChange={setYear} max={new Date(2030, 0, 1)} testID='pp-year' />
      <T testID='pp-chosen'>{() => `${fmt(month())} ${fmt(quarter())} ${year() ? year()!.getFullYear() : '-'}`}</T>
    </View>
  );
};

const PanelParts = () => {
  const [sheet, setSheet] = createSignal(false);
  const [panel, setPanel] = createSignal(false);
  const [menu, setMenu] = createSignal(false);
  return (
    <View style={row}>
      <Button title='BottomSheet' onPress={() => setSheet(true)} testID='pn-sheet-open' />
      <Button title='SlidePanel' onPress={() => setPanel(true)} testID='pn-panel-open' />
      <Button title='SideMenu' onPress={() => setMenu(true)} testID='pn-menu-open' />
      <BottomSheet visible={sheet} onClose={() => setSheet(false)} testID='pn-sheet' head={<T kind='subtitle' style={{ padding: 16 }}>A sheet of your own</T>}>
        <View style={{ padding: 16, paddingBottom: 40, gap: 12 }}>
          <T>Drag the head down, or touch the page behind it, to close it.</T>
          <Button title='Close' kind='primary' onPress={() => setSheet(false)} testID='pn-sheet-close' />
        </View>
      </BottomSheet>
      <SlidePanel visible={panel} onClose={() => setPanel(false)} title='Details' testID='pn-panel'>
        <View style={{ padding: 16 }}><T>A window that slides in from the right, with a header that closes it.</T></View>
      </SlidePanel>
      <SideMenu visible={menu} onClose={() => setMenu(false)} testID='pn-menu'>
        <View style={{ padding: 8 }}>
          {['Inbox', 'Starred', 'Sent'].map((name) => <Row label={name} onPress={() => setMenu(false)} testID={`pn-menu-${name.toLowerCase()}`} />)}
        </View>
      </SideMenu>
    </View>
  );
};

const navItems = (badge: () => number) => [
  { key: 'home', label: 'Home', icon: icons.home, testID: 'pt-home' },
  { key: 'search', label: 'Search', icon: icons.search, testID: 'pt-search' },
  { key: 'add', label: 'Add', icon: icons.plus, testID: 'pt-add', raised: true },
  { key: 'inbox', label: 'Inbox', icon: icons.bell, testID: 'pt-inbox', badge },
  { key: 'me', label: 'Me', icon: icons.user, testID: 'pt-me' },
];
const BarParts = () => {
  const [tab, setTab] = createSignal('home');
  const [side, setSide] = createSignal('home');
  return (
    <View style={{ gap: 16 }}>
      <T kind='caption'>BottomTabBar: the bar of phones</T>
      <BottomTabBar items={navItems(() => 3)} active={tab} onPress={setTab} />
      <T testID='pt-active'>{tab}</T>
      <T kind='caption'>NavBar: the same bar, a column of names on wide windows</T>
      <View style={{ height: 260, flexDirection: media({ base: 'column-reverse', mobileAbove: 'row' }), borderWidth: 1, borderColor: col('border'), borderRadius: 10, overflow: 'hidden' }}>
        <NavBar items={navItems(() => 0).map((i) => ({ ...i, raised: false, testID: `pn${i.testID}` }))} active={side} onPress={setSide} width={170} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><T testID='pn-active'>{side}</T></View>
      </View>
    </View>
  );
};

const PagerParts = () => (
  <Pager
    testID='pg' height={140}
    pages={['#1677ff', '#34c759', '#ff9500'].map((c, i) => (
      <View style={{ flex: 1, margin: 4, borderRadius: 12, backgroundColor: c, alignItems: 'center', justifyContent: 'center' }}>
        <T style={{ color: '#fff', fontSize: 22, fontWeight: '700' }}>{`Page ${i + 1}`}</T>
      </View>
    ))}
  />
);

const EmptyParts = () => {
  const [made, setMade] = createSignal(0);
  return (
    <View testID='pe' style={{ borderWidth: 1, borderColor: col('border'), borderRadius: 12 }}>
      {() => (made() ? <T testID='pe-made' style={{ padding: 24, textAlign: 'center' }}>{`${made()} made`}</T> : <EmptyView icon={icons.file} title='No documents yet' action='New document' onAction={() => setMade(1)} />)}
    </View>
  );
};

export const partsForms: Example[] = [
  {
    id: 'field-parts', title: 'Field, InputBox, SelectBox: a field of your own', render: FieldParts,
    test: async (t) => {
      t.check('Field: the hint', t.exists('pf-amount-error'), false);
      await t.type('pf-amount-input', '12x');
      t.check('Field: the error', t.text('pf-amount-error'), 'Not a number');
      await t.blur('pf-amount-input');
      await t.click('pf-unit', 200);
      t.check('SelectBox: onPress', t.text('pf-unit-text'), 'g');
    },
  },
  {
    id: 'choice-parts', title: 'Radio, ChoiceCard, CheckMark', render: ChoiceParts,
    test: async (t) => {
      await t.click('pc-year', 200);
      await t.click('pc-pickup', 200);
      t.check('Radio, ChoiceCard: chosen', t.text('pc-chosen'), 'year, pickup');
      await t.click('pc-mark', 150);
      await t.click('pc-mark', 150);
      t.check('CheckMark: on, then part', t.text('pc-mark-state'), 'part');
      await t.shot('parts-choice', 200);
    },
  },
  {
    id: 'color-grid', title: 'ColorGrid', render: ColorParts,
    test: async (t) => {
      await t.click('pcg-ff9500', 200);
      t.check('ColorGrid: onChange', t.text('pcg-value'), '#ff9500');
    },
  },
];

export const partsPickers: Example[] = [
  {
    id: 'period-grids', title: 'PeriodGrid, QuarterGrid, YearGrid', render: PeriodParts,
    test: async (t) => {
      await t.click('pp-month-8', 200);
      await t.click('pp-quarter-q3', 200);
      await t.click('pp-year-next', 200);
      t.check('YearGrid: the max', t.exists('pp-year-2036'), true);
      await t.click('pp-year-2028', 200);
      t.check('PeriodGrid, QuarterGrid, YearGrid: chosen', t.text('pp-chosen'), '2026-08 2026-07 2028');
      await t.click('pp-year-2032', 200);
      t.check('YearGrid: after the max, not chosen', t.text('pp-chosen'), '2026-08 2026-07 2028');
    },
  },
];

export const partsOverlays: Example[] = [
  {
    id: 'panels', title: 'BottomSheet, SlidePanel, SideMenu: panels of your own', render: PanelParts,
    test: async (t) => {
      await t.click('pn-sheet-open', 600);
      t.check('BottomSheet: shown', t.exists('pn-sheet'), true);
      await t.shot('parts-sheet', 200);
      await t.click('pn-sheet-close', 600);
      t.check('BottomSheet: closed', t.exists('pn-sheet'), false);
      await t.click('pn-panel-open', 600);
      t.check('SlidePanel: shown', t.exists('pn-panel'), true);
      await t.click('pn-panel-mask', 600);
      t.check('SlidePanel: closed', t.exists('pn-panel'), false);
      await t.click('pn-menu-open', 600);
      t.check('SideMenu: shown', t.exists('pn-menu-starred'), true);
      await t.click('pn-menu-starred', 600);
      t.check('SideMenu: closed', t.exists('pn-menu'), false);
    },
  },
];

export const partsNav: Example[] = [
  {
    id: 'bars', title: 'BottomTabBar, NavBar', render: BarParts,
    test: async (t) => {
      await t.click('pt-inbox', 200);
      t.check('BottomTabBar: onPress', t.text('pt-active'), 'inbox');
      await t.click('pnpt-me', 200);
      t.check('NavBar: onPress', t.text('pn-active'), 'me');
      await t.shot('parts-bars', 200);
    },
  },
  {
    id: 'pager', title: 'Pager', render: PagerParts,
    test: async (t) => {
      await t.click('pg-dot-2', 700);
      t.check('Pager: a dot shows its page', Math.abs(Number(t.act('pg-page-2', 'screenX')) - Number(t.act('pg', 'screenX'))) < 20, true);
    },
  },
];

export const partsDisplay: Example[] = [
  {
    id: 'empty-view', title: 'EmptyView', render: EmptyParts,
    test: async (t) => {
      // (mini programs measure a little later)
      t.check('EmptyView: shown', await t.until(() => Number(t.act('pe', 'height')) > 100, 2000), true);
    },
  },
];
