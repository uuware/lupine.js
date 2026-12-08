import { usePictures } from './pictures';
import { createSignal, Image, ScrollView, View } from 'lupine.native.core';
import { ActionSheet, Avatar, Banner, Button, Chips, col, ContextMenu, Dialog, DragSheet, Icon, Loading, MessageBox, openImages, openSheet, Popover, PopupMenu, Row, showProgress, Snackbar, startTour, T, TextField, Toast, Tooltip, TourTarget, Zoomable } from '../../index';
import type { Example } from '../types';
import * as icons from 'lupine.core/icons';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 } as const;
const [result, setResult] = createSignal('');

/** the questions that wait for an answer: await ActionSheet.select, MessageBox.prompt / confirm / alert */
const Questions = () => {
  const [answer, setAnswer] = createSignal('');
  return (
    <>
      <View style={row}>
        <Button
          testID='ask-select' title='ActionSheet.select'
          onPress={async () => {
            const i = await ActionSheet.select({ title: 'This file', options: ['Edit', 'Share', 'Delete'], destructive: 2 });
            setAnswer(`select ${i}`);
          }}
        />
        <Button
          testID='ask-prompt' title='MessageBox.prompt'
          onPress={async () => setAnswer(`prompt ${await MessageBox.prompt({ title: 'Rename', message: 'A new name for the file', value: 'notes.txt', required: true })}`)}
        />
        <Button testID='ask-confirm' title='confirm' onPress={async () => setAnswer(`confirm ${await MessageBox.confirm({ message: 'Delete it?', okText: 'Delete', destructive: true })}`)} />
        <Button title='alert' onPress={() => MessageBox.alert({ message: 'Saved' })} />
      </View>
      <T kind='caption' testID='ask-value'>{() => answer() || ' '}</T>
    </>
  );
};

const Sheets = () => {
  const [dialog, setDialog] = createSignal(false);
  const [name, setName] = createSignal('');
  return (
    <>
      <View style={row}>
        <Button testID='open-dialog' title='Dialog' onPress={() => setDialog(true)} />
        <Button
          testID='open-sheet' title='openSheet'
          onPress={async () => {
            const [size, setSize] = createSignal<string | null>('M');
            setResult(`sheet ${await openSheet({ title: 'Size', done: size, testID: 'own', render: () => <View style={{ padding: 18 }}><Chips testID='own-size' options={['S', 'M', 'L']} value={size} onChange={setSize} /></View> })}`);
          }}
        />
        <Button title='ActionSheet' onPress={async () => setResult(String(await ActionSheet.select({ options: ['a', 'b'].map((v) => ({ label: v, value: v })) })))} />
      </View>
      <T kind='caption' testID='overlay-result'>{() => result() || ' '}</T>
      <Dialog
        visible={dialog} onClose={() => setDialog(false)} title='New folder' testID='dialog-box'
        buttons={[
          { title: 'Create', kind: 'primary', disabled: () => !name(), testID: 'dialog-create', onPress: () => (setDialog(false), setResult(`folder ${name()}`)) },
          { title: 'Not now', testID: 'dialog-no', onPress: () => setDialog(false) },
        ]}
      >
        <T kind='secondary' style={{ textAlign: 'center' }}>A folder keeps things together.</T>
        <TextField testID='dialog-name' placeholder='Name' value={name} onChangeText={setName} />
      </Dialog>
    </>
  );
};

const Menus = () => {
  const items = [
    { label: 'Edit', value: 'edit', icon: icons.pencil },
    { label: 'Share', value: 'share', icon: icons.shareNodes, selected: true },
    { label: 'Locked', value: 'locked', icon: icons.lock, disabled: true },
    { label: 'Delete', value: 'delete', icon: icons.trash, destructive: true },
  ];
  return (
    <View style={{ ...row, justifyContent: 'space-between' }}>
      <PopupMenu testID='menu-left' align='start' items={items} onSelect={(v) => setResult(`menu ${v}`)} style={{ padding: 8, borderRadius: 8, backgroundColor: col('primaryBg') }}><T>PopupMenu</T></PopupMenu>
      <PopupMenu testID='menu-right' items={items} onSelect={(v) => setResult(`menu ${v}`)} style={{ padding: 8 }}><Icon name={icons.ellipsis} size={26} /></PopupMenu>
    </View>
  );
};

const Tips = () => (
  <View style={{ ...row, justifyContent: 'space-between' }}>
    <Tooltip testID='tip-press' trigger='press' text='A hint that is as long as it has to be, on two lines' style={{ padding: 6 }}><T>press</T></Tooltip>
    <Tooltip testID='tip-right' trigger='press' placement='left' text='on the left' style={{ padding: 6 }}><T>left</T></Tooltip>
    <Tooltip testID='tip-hold' text='held' placement='bottom' style={{ padding: 6 }}><T>hold</T></Tooltip>
  </View>
);

const TourDemo = () => (
  <View style={{ gap: 10 }}>
    <View style={row}>
      <TourTarget id='first'><Button title='First' icon={icons.plus} /></TourTarget>
      <View style={{ flex: 1 }} />
      <TourTarget id='second'><Icon name={icons.settings} size={28} /></TourTarget>
    </View>
    <Button
      testID='tour-start' kind='primary' title='Start the tour'
      onPress={async () => {
        const all = await startTour([
          { target: 'first', title: 'Create', text: 'Here you add something new.' },
          { target: 'second', title: 'Settings', text: 'Everything else is in here.', placement: 'left' },
          { text: 'That is all. Have fun!' },
        ]);
        setResult(`tour ${all}`);
      }}
    />
  </View>
);

const Busy = () => (
  <View style={row}>
    <Button testID='loading-show' title='Loading' onPress={() => void Loading.during(new Promise((done) => setTimeout(done, 1500)), 'Saving…').then(() => setResult('saved'))} />
    <Button testID='banner-show' title='Banner' onPress={() => Banner.show({ title: 'Ada', text: 'Are you coming tonight? We start at eight, and there will be cake.', icon: icons.messageCircle, onPress: () => setResult('banner pressed') })} />
    <Button title='Toast' onPress={() => Toast.success('Saved')} />
    <Button testID='progress-show' title='Progress' onPress={() => {
      const box = showProgress('photo.jpg');
      let n = 0;
      const timer = setInterval(() => {
        n += 0.25;
        box.set(n);
        if (n >= 1) (clearInterval(timer), setTimeout(() => (box.close(), setResult('uploaded')), 300));
      }, 400);
    }} />
  </View>
);

const Pictures = () => {
  const pictures = usePictures();
  return (
    <>
      <View style={row}>
        {() => pictures().map((src, i) => <Image testID={`picture-${i}`} src={src} onPress={() => openImages({ images: pictures(), index: i, onLongPress: () => ActionSheet.select({ options: [{ label: 'Save', value: 'save' }] }) })} style={{ width: 84, height: 84, borderRadius: 10 }} />)}
      </View>
      <View style={{ height: 140, borderRadius: 10, overflow: 'hidden', backgroundColor: '#000000' }}>
        <Zoomable testID='zoomable'>{() => (pictures()[1] ? <Image src={pictures()[1]} resizeMode='contain' style={{ flex: 1 }} /> : null)}</Zoomable>
      </View>
    </>
  );
};

const Dragged = () => {
  const [at, setAt] = createSignal(0);
  return (
    <View style={{ height: 320, overflow: 'hidden', borderRadius: 10, backgroundColor: col('primaryBg') }}>
      <View style={{ padding: 14, gap: 10 }}>
        <T>The page behind it</T>
        <Button testID='drag-open' size='small' title='Open' onPress={() => setAt(2)} style={{ alignSelf: 'flex-start' }} />
        <T kind='caption' testID='drag-value'>{() => `height ${at()}`}</T>
      </View>
      <DragSheet testID='drag' heights={[0.25, 0.55, 0.95]} at={at} onChange={setAt} mask head={<T kind='subtitle' style={{ paddingHorizontal: 16, paddingBottom: 8 }}>DragSheet</T>}>
        <ScrollView style={{ flex: 1 }}>{Array.from({ length: 20 }, (_, i) => <T style={{ paddingHorizontal: 16, paddingVertical: 8 }}>{`row ${i + 1}`}</T>)}</ScrollView>
      </DragSheet>
    </View>
  );
};

/** Snackbar: at the bottom, with a button, one after another; Toast.show with a button */
const Snacks = () => {
  const [items, setItems] = createSignal(['Photo 1', 'Photo 2', 'Photo 3']);
  const remove = (name: string) => {
    const before = items();
    setItems(before.filter((x) => x !== name));
    Snackbar.show(`${name} deleted`, { action: { label: 'Undo', onPress: () => setItems(before) } });
  };
  return (
    <>
      <View style={row}>
        {() => items().map((name) => <Button testID={`snack-${name.replace(' ', '')}`} size='small' kind='outline' icon={icons.trash} title={name} onPress={() => remove(name)} />)}
      </View>
      <T kind='caption' testID='snack-value'>{() => items().join(', ')}</T>
      <View style={row}>
        <Button testID='snack-many' size='small' title='Three in a row' onPress={() => ['One', 'Two', 'Three'].forEach((n) => Snackbar.show(n, { ms: 1500 }))} />
        <Button size='small' title='Error, closable' onPress={() => Snackbar.show('Upload failed', { kind: 'error', closable: true, action: { label: 'Retry', onPress: () => Toast.info('Retry') } })} />
        <Button testID='toast-with-action' size='small' title='Toast with a button' onPress={() => Toast.show({ kind: 'success', text: 'Sent', action: { label: 'View', onPress: () => setResult('toast action') } })} />
      </View>
    </>
  );
};

/** Popover: anything in a bubble */
const Popovers = () => {
  const [color, setColor] = createSignal('#1677ff');
  return (
    <View style={row}>
      <Popover
        testID='pop' title='Color'
        content={(close) => (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {['#1677ff', '#2f9e44', '#e8590c', '#c2255c'].map((c) => (
              <View testID={`pop-${c.slice(1)}`} onPress={() => (setColor(c), close())} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c }} />
            ))}
          </View>
        )}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: 8, borderWidth: 1, borderColor: col('border') }}>
          <View testID='pop-color' style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: color }} />
          <T>{color}</T>
        </View>
      </Popover>
      <Popover
        placement='top' width={240}
        content={() => (
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Avatar name='Ada Lovelace' color='auto' size='lg' status='online' />
            <View style={{ flex: 1 }}><T style={{ fontWeight: '600' }}>Ada Lovelace</T><T kind='caption'>Mathematician, wrote the first program</T></View>
          </View>
        )}
      >
        <T style={{ color: col('primary') }}>@ada (a card)</T>
      </Popover>
      <Popover trigger='hover' content={() => <T>Shown while the mouse stays</T>}>
        <Button size='small' kind='ghost' title='Hover me' />
      </Popover>
    </View>
  );
};

/** ContextMenu: a long press, or a right click */
const Context = () => {
  const [done, setDone] = createSignal('');
  const items = [
    { label: 'Copy', value: 'copy', icon: icons.copy },
    { label: 'Share', value: 'share', icon: icons.share },
    { label: 'Pin', value: 'pin', icon: icons.pin },
    { label: 'Delete', value: 'delete', icon: icons.trash, destructive: true },
  ];
  return (
    <>
      <View style={{ borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: col('separator') }}>
        {['Notes', 'Photos'].map((name) => (
          <ContextMenu testID={`ctx-${name}`} items={items} onSelect={(v) => setDone(`${v} ${name}`)}>
            <Row label={name} icon={name === 'Notes' ? icons.fileText : icons.image} value='hold, or right click' />
          </ContextMenu>
        ))}
      </View>
      <T kind='caption' testID='ctx-value'>{done}</T>
    </>
  );
};

export const overlays: Example[] = [
  {
    id: 'questions', title: 'ActionSheet.select, MessageBox.prompt, confirm', render: Questions,
    test: async (t) => {
      await t.click('ask-select', 500);
      await t.click('option-1', 400);
      t.check('ActionSheet.select: texts give an index', t.text('ask-value'), 'select 1');
      await t.click('ask-select', 500);
      await t.click('sheet-cancel', 400);
      t.check('ActionSheet.select: closed', t.text('ask-value'), 'select -1');
      await t.click('ask-prompt', 600);
      t.act('prompt-input', 'caret', 5);
      await t.type('prompt-input', '-old');
      await t.click('prompt-ok', 400);
      t.check('MessageBox.prompt', t.text('ask-value'), 'prompt notes-old.txt');
      await t.click('ask-prompt', 600);
      await t.click('prompt-cancel', 400);
      t.check('MessageBox.prompt: cancelled', t.text('ask-value'), 'prompt null');
    },
  },
  { id: 'sheets', title: 'Dialog, openSheet', render: Sheets },
  { id: 'menus', title: 'PopupMenu', render: Menus },
  { id: 'context', title: 'ContextMenu: a long press, or a right click', render: Context },
  { id: 'popover', title: 'Popover', render: Popovers },
  { id: 'tips', title: 'Tooltip', render: Tips },
  { id: 'tour', title: 'startTour, TourTarget', render: TourDemo },
  { id: 'busy', title: 'Loading, Banner, Toast', render: Busy },
  { id: 'snackbar', title: 'Snackbar, Toast.show with a button', render: Snacks },
  { id: 'pictures', title: 'openImages, Zoomable', render: Pictures },
  { id: 'dragsheet', title: 'DragSheet', render: Dragged },
];
