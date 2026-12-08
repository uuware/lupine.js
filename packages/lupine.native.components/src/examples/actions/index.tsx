import { createSignal, Handle, ScrollView, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import {
  Button, ButtonGroup, Card, Chips, col, Command, CommandPalette, DropdownMenu, Hotkeys, KeyCaps, LoadingBar, LoadingOverlay, LoadingSpinner, openCommandPalette, Popconfirm, Popover,
  Result, ResultStatus, setThemePref, ShareSheet, showPopover, SplitButton, T, Toast, Toolbar, themePref,
} from '../../index';
import type { Example } from '../types';
import { testButtonGroup, testCommands, testDropdown, testLoadingBar, testPopconfirm, testPopoverMore, testResult, testShare, testSpinners, testToolbar } from './test';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 } as const;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

// ---- forms

const Groups = () => {
  const [view, setView] = createSignal<string | null>('week');
  const [align, setAlign] = createSignal<string | null>('left');
  const [last, setLast] = createSignal('');
  const [saving, setSaving] = createSignal(false);
  const save = async () => {
    setSaving(true);
    await wait(1200);
    setSaving(false);
    setLast('saved');
  };
  return (
    <>
      <T kind='caption'>One of them, a choice</T>
      <ButtonGroup testID='bg-view' value={view} onChange={setView} items={[{ key: 'day', title: 'Day' }, { key: 'week', title: 'Week' }, { key: 'month', title: 'Month' }]} />
      <ButtonGroup kind='outline' size='small' value={align} onChange={setAlign} items={['left', 'center', 'right'].map((a) => ({ key: a, icon: icons[`align${a[0].toUpperCase()}${a.slice(1)}` as 'alignLeft'] }))} />
      <T kind='caption'>Actions side by side</T>
      <ButtonGroup
        testID='bg-edit'
        items={[
          { key: 'undo', title: 'Undo', icon: icons.undo, onPress: () => setLast('undo') },
          { key: 'redo', title: 'Redo', icon: icons.redo, disabled: true, onPress: () => setLast('redo') },
          { key: 'copy', icon: icons.copy, onPress: () => setLast('copy') },
        ]}
      />
      <ButtonGroup kind='primary' block items={[{ key: 'a', title: 'Accept', icon: icons.check }, { key: 'b', title: 'Later' }]} onChange={(k) => setLast(k === 'a' ? 'accepted' : 'later')} />
      <T kind='caption'>SplitButton: a main action and a menu of more</T>
      <View style={row}>
        <SplitButton
          testID='split' title='Save' icon={icons.save} onPress={() => setLast('save')} onSelect={(v) => setLast(v)}
          items={[{ label: 'Save as…', value: 'save-as' }, { label: 'Save a copy', value: 'save-copy', icon: icons.copy }, { label: 'Export', value: 'export', disabled: true }]}
        />
        <SplitButton kind='secondary' title='Publish' loading={saving} onPress={save} onSelect={(v) => setLast(v)} items={[{ label: 'Schedule…', value: 'schedule', icon: icons.calendar }, { label: 'Delete draft', value: 'delete', icon: icons.trash, destructive: true }]} />
        <SplitButton kind='outline' size='small' title='Run' onPress={() => setLast('run')} onSelect={(v) => setLast(v)} items={[{ label: 'Run all', value: 'run-all' }]} />
      </View>
      <T kind='caption' testID='bg-value'>{() => `${view()} · ${align()} · ${last() || '-'}`}</T>
    </>
  );
};

// ---- nav

const Toolbars = () => {
  const [last, setLast] = createSignal('');
  const [bold, setBold] = createSignal(false);
  const [italic, setItalic] = createSignal(true);
  const items = [
    { key: 'bold', icon: icons.bold, label: 'Bold', selected: bold, onPress: () => setBold(!bold()) },
    { key: 'italic', icon: icons.italic, label: 'Italic', selected: italic, onPress: () => setItalic(!italic()) },
    { key: 'underline', icon: icons.underline, label: 'Underline', onPress: () => setLast('underline') },
    { key: 'link', icon: icons.link, label: 'Link', onPress: () => setLast('link') },
    { key: 'image', icon: icons.image, label: 'Picture', onPress: () => setLast('picture') },
    { key: 'list', icon: icons.list, label: 'List', onPress: () => setLast('list') },
    { key: 'quote', icon: icons.quote, label: 'Quote', onPress: () => setLast('quote') },
    { key: 'code', icon: icons.code, label: 'Code', disabled: true },
    { key: 'clear', icon: icons.removeFormatting, label: 'Clear formatting', destructive: true, onPress: () => setLast('clear') },
  ];
  return (
    <>
      <View style={{ borderWidth: 1, borderColor: col('separator'), borderRadius: 10, padding: 4 }}>
        <Toolbar testID='tb' items={items} />
      </View>
      <T kind='caption'>In 200 points: the rest behind …</T>
      <View style={{ width: 200, borderWidth: 1, borderColor: col('separator'), borderRadius: 10, padding: 4 }}>
        <Toolbar testID='tb-narrow' items={items} />
      </View>
      <T kind='caption' testID='tb-value'>{() => `${bold() ? 'bold ' : ''}${italic() ? 'italic ' : ''}${last()}`}</T>
    </>
  );
};

const products = [
  { name: 'A book of maps', kind: 'books', price: 24, day: 3 },
  { name: 'Night music', kind: 'music', price: 12, day: 9 },
  { name: 'The long road', kind: 'films', price: 9, day: 1 },
  { name: 'Small gardens', kind: 'books', price: 31, day: 7 },
  { name: 'Rain songs', kind: 'music', price: 15, day: 5 },
  { name: 'Sea and sky', kind: 'films', price: 18, day: 8 },
  { name: 'Cooking at home', kind: 'books', price: 27, day: 2 },
];
const Dropdowns = () => {
  const [kind, setKind] = createSignal('all');
  const [sort, setSort] = createSignal('new');
  const shown = () =>
    products.filter((p) => kind() === 'all' || p.kind === kind()).sort((a, b) => (sort() === 'new' ? b.day - a.day : sort() === 'low' ? a.price - b.price : b.price - a.price));
  return (
    <View style={{ borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: col('separator') }}>
      <DropdownMenu
        testID='dd'
        items={[
          { key: 'kind', options: [{ label: 'All', value: 'all' }, { label: 'Books', value: 'books', icon: icons.book }, { label: 'Music', value: 'music', icon: icons.music }, { label: 'Films', value: 'films', icon: icons.film }], value: kind, onChange: setKind },
          { key: 'sort', options: [{ label: 'Newest', value: 'new' }, { label: 'Price: low to high', value: 'low' }, { label: 'Price: high to low', value: 'high' }], value: sort, onChange: setSort },
        ]}
      />
      <ScrollView style={{ height: 230 }}>
        {() =>
          shown().map((p) => (
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, height: 46, borderBottomWidth: 1, borderBottomColor: col('separator') }}>
              <T style={{ flex: 1 }}>{p.name}</T>
              <T kind='secondary'>{`$${p.price}`}</T>
            </View>
          ))
        }
      </ScrollView>
      <T kind='caption' testID='dd-value' style={{ padding: 8 }}>{() => shown().map((p) => p.name).join(', ')}</T>
    </View>
  );
};

const Commands = () => {
  const [last, setLast] = createSignal('');
  const run = (what: string) => () => setLast(what);
  const commands: Command[] = [
    { id: 'new', group: 'File', title: 'New file', icon: icons.filePlus, shortcut: 'mod+n', run: run('new file') },
    { id: 'open', group: 'File', title: 'Open…', icon: icons.folderOpen, shortcut: 'mod+o', run: run('open') },
    { id: 'save', group: 'File', title: 'Save', icon: icons.save, shortcut: 'mod+s', run: run('save') },
    { id: 'theme', group: 'View', title: 'Toggle dark theme', icon: icons.moon, keywords: 'dark light mode', run: () => setThemePref(themePref() === 'dark' ? 'light' : 'dark') },
    { id: 'zoomin', group: 'View', title: 'Zoom in', icon: icons.zoomIn, shortcut: 'mod+=', run: run('zoom in') },
    { id: 'zoomout', group: 'View', title: 'Zoom out', icon: icons.zoomOut, shortcut: 'mod+-', run: run('zoom out') },
    { id: 'keys', group: 'Help', title: 'Keyboard shortcuts', icon: icons.keyboard, shortcut: 'shift+?', run: Hotkeys.showHelp },
    { id: 'about', group: 'Help', title: 'About', icon: icons.info, run: run('about') },
  ];
  Hotkeys.add({
    'mod+j': { run: run('hotkey mod+j'), title: 'Say hello' },
    'shift+?': { run: Hotkeys.showHelp, title: 'Keyboard shortcuts' },
  });
  return (
    <>
      <CommandPalette commands={commands} />
      <View style={row}>
        <Button testID='cmd-open' title='Commands' icon={icons.command} onPress={async () => setLast(`palette ${await openCommandPalette(commands)}`)} />
        <Button testID='cmd-help' title='Shortcuts' icon={icons.keyboard} onPress={Hotkeys.showHelp} />
      </View>
      <View style={row}>
        <KeyCaps keys='mod+k' /><T kind='caption'>the palette</T>
        <KeyCaps keys='mod+j' /><T kind='caption'>hello</T>
        <KeyCaps keys='shift+?' /><T kind='caption'>shortcuts</T>
      </View>
      <T kind='caption' testID='cmd-value'>{() => last() || ' '}</T>
    </>
  );
};

// ---- overlays

const Confirms = () => {
  const [last, setLast] = createSignal('');
  return (
    <>
      <View style={row}>
        <Popconfirm testID='pc-del' title='Delete the file?' message='It can’t be brought back.' okText='Delete' destructive onConfirm={() => wait(800).then(() => setLast('deleted'))} onCancel={() => setLast('kept')}>
          <Button title='Delete' kind='destructive' icon={icons.trash} />
        </Popconfirm>
        <Popconfirm testID='pc-bubble' sheet={false} placement='bottom' title='Archive 3 notes?' onConfirm={() => wait(600).then(() => setLast('archived'))} onCancel={() => setLast('not archived')}>
          <Button title='Archive' icon={icons.archive} />
        </Popconfirm>
        <Popconfirm
          testID='pc-fail' sheet={false} title='Send it now?' icon={icons.send} message='This one fails: it stays open.'
          onConfirm={() => wait(500).then(() => (Toast.error('No connection'), Promise.reject(new Error('offline'))))}
        >
          <Button title='Send' kind='outline' icon={icons.send} />
        </Popconfirm>
      </View>
      <T kind='caption' testID='pc-value'>{() => last() || ' '}</T>
    </>
  );
};

const Shares = () => {
  const [last, setLast] = createSignal('');
  const targets = [
    { key: 'message', label: 'Message', icon: icons.messageCircle, color: '#34c759' },
    { key: 'mail', label: 'Mail', icon: icons.mail, color: '#1677ff' },
    { key: 'qr', label: 'QR code', icon: icons.qrCode, color: '#5e5ce6' },
    { key: 'picture', label: 'Save as picture', icon: icons.image, color: '#ff9500' },
    { key: 'print', label: 'Print', icon: icons.printer, color: '#8e8e93' },
  ];
  return (
    <>
      <View style={row}>
        <Button testID='share-open' title='Share' icon={icons.share} onPress={async () => setLast(`share ${await ShareSheet.open({ title: 'Share this page', text: 'example.com/notes/42', targets, content: { url: 'https://example.com/notes/42' } })}`)} />
        <Button
          title='Two rows' onPress={async () =>
            setLast(`share ${await ShareSheet.open({ targets: [targets.slice(0, 3), [{ key: 'pin', label: 'Pin', icon: icons.pin }, { key: 'report', label: 'Report', icon: icons.flag }, { key: 'block', label: 'Not interested', icon: icons.ban }]] })}`)}
        />
      </View>
      <T kind='caption' testID='share-value'>{() => last() || ' '}</T>
    </>
  );
};

const Bars = () => (
  <>
    <View style={row}>
      <Button testID='lb-start' size='small' title='Start' onPress={LoadingBar.start} />
      <Button testID='lb-done' size='small' title='Done' onPress={LoadingBar.done} />
      <Button testID='lb-fail' size='small' title='Fail' onPress={LoadingBar.fail} />
      <Button size='small' title='During 2 s' onPress={() => void LoadingBar.during(wait(2000))} />
    </View>
    <T kind='caption' testID='lb-value'>{() => `${Math.round(LoadingBar.value() * 100)}%`}</T>
  </>
);

const Popovers = () => {
  const [closed, setClosed] = createSignal(0);
  let own: Handle;
  const open = () => {
    const m = own.measure();
    const close = showPopover(
      { x: m.pageX, y: m.pageY, width: m.width, height: m.height },
      (closeIt) => <Button testID='pov-twice' size='small' title='Close it twice' onPress={() => (closeIt(), close())} />,
      { title: 'showPopover', testID: 'pov', onClose: () => setClosed(closed() + 1) },
    );
  };
  return (
    <>
      <View style={row}>
        <Popover testID='hov' trigger='hover' placement='bottom' title='Hover' content={() => <T testID='hov-text'>Stays while the mouse is here or on the button</T>}>
          <Button size='small' kind='outline' title='Hover me' />
        </Popover>
        <View ref={(h) => (own = h)}><Button testID='pov-open' size='small' title='showPopover' onPress={open} /></View>
      </View>
      <T kind='caption' testID='pov-closed'>{() => `closed ${closed()}`}</T>
    </>
  );
};

// ---- display

const Spinners = () => {
  const [busy, setBusy] = createSignal(true);
  const [count, setCount] = createSignal(0);
  return (
    <>
      <T kind='caption'>ring, dots, bars, pulse, native</T>
      <View style={{ ...row, gap: 22 }}>
        {(['ring', 'dots', 'bars', 'pulse', 'native'] as const).map((kind) => <LoadingSpinner testID={`spin-${kind}`} kind={kind} />)}
      </View>
      <View style={{ ...row, gap: 22 }}>
        <LoadingSpinner kind='ring' size='small' color={col('success')} />
        <LoadingSpinner kind='dots' size='large' color={col('warning')} />
        <LoadingSpinner kind='bars' size={44} color={col('error')} speed={700} />
        <LoadingSpinner kind='pulse' size='large' color='#5e5ce6' />
      </View>
      <T kind='caption'>LoadingOverlay: only this card</T>
      <LoadingOverlay testID='lo' loading={busy} text='Loading…' style={{ borderRadius: 12 }}>
        <Card style={{ gap: 10 }}>
          <T kind='subtitle'>Orders</T>
          <T kind='secondary'>12 new orders since yesterday.</T>
          <Button testID='lo-inner' size='small' title={() => `Pressed ${count()}`} onPress={() => setCount(count() + 1)} style={{ alignSelf: 'flex-start' }} />
        </Card>
      </LoadingOverlay>
      <Button testID='lo-toggle' size='small' title={() => (busy() ? 'Stop loading' : 'Load')} onPress={() => setBusy(!busy())} style={{ alignSelf: 'flex-start' }} />
    </>
  );
};

const Results = () => {
  const [status, setStatus] = createSignal<ResultStatus>('success');
  const texts: { [s in ResultStatus]: [string | undefined, string] } = {
    success: ['Payment done', 'Order 2026-0412 is paid. A receipt has been sent to your mail.'],
    error: ['Payment failed', 'The card was declined. Check its details or try another one.'],
    info: ['Your order is on its way', 'It should arrive on Friday.'],
    warning: ['Almost full', 'You have used 95% of your space.'],
    '404': [undefined, 'The page you are looking for doesn’t exist, or it was moved.'],
    '403': [undefined, 'You need another role to see this page.'],
    '500': [undefined, 'The server had a problem. Try again in a moment.'],
  };
  return (
    <>
      <Chips testID='res-kind' options={['success', 'error', 'info', 'warning', '404', '403', '500'] as ResultStatus[]} value={status} onChange={setStatus} />
      {() => {
        const s = status();
        return (
          <Result
            testID='res' status={s} title={texts[s][0]} text={texts[s][1]}
            actions={[<Button kind='primary' title={s === 'error' || s === '500' ? 'Try again' : 'Back home'} />, <Button title='Details' />]}
          />
        );
      }}
    </>
  );
};

export const actionsForms: Example[] = [{ id: 'buttongroup', title: 'ButtonGroup, SplitButton', render: Groups, test: testButtonGroup }];
export const actionsNav: Example[] = [
  { id: 'toolbar', title: 'Toolbar', render: Toolbars, test: testToolbar },
  { id: 'dropdownmenu', title: 'DropdownMenu', render: Dropdowns, test: testDropdown },
  { id: 'commands', title: 'CommandPalette, Hotkeys, KeyCaps', render: Commands, test: testCommands },
];
export const actionsOverlays: Example[] = [
  { id: 'popconfirm', title: 'Popconfirm', render: Confirms, test: testPopconfirm },
  { id: 'sharesheet', title: 'ShareSheet', render: Shares, test: testShare },
  { id: 'loadingbar', title: 'LoadingBar', render: Bars, test: testLoadingBar },
  { id: 'popover-hover', title: 'Popover on hover, showPopover', render: Popovers, test: testPopoverMore },
];
export const actionsDisplay: Example[] = [
  { id: 'spinners', title: 'LoadingSpinner, LoadingOverlay', render: Spinners, test: testSpinners },
  { id: 'result', title: 'Result', render: Results, test: testResult },
];
