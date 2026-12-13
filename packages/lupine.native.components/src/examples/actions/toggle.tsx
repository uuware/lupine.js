import { createSignal, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { T, Toggle, ToggleGroup } from '../../index';
import type { Example } from '../types';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 } as const;

const Toggles = () => {
  const [pinned, setPinned] = createSignal(false);
  const [marks, setMarks] = createSignal<string[]>(['bold']);
  const [align, setAlign] = createSignal<string | null>('left');
  const [view, setView] = createSignal<string | null>('grid');
  return (
    <>
      <T kind='caption'>Toggle: ghost (default), outline, with a title, uncontrolled, disabled</T>
      <View style={row}>
        <Toggle testID='tg-pin' icon={icons.pin} pressed={pinned} onChange={setPinned} />
        <Toggle icon={icons.micOff} kind='outline' defaultPressed />
        <Toggle testID='tg-own' icon={icons.volumeX} title='Mute' kind='outline' />
        <Toggle icon={icons.star} title='Starred' size='small' defaultPressed />
        <Toggle icon={icons.bell} disabled />
        <T testID='tg-pin-state' kind='caption'>{() => (pinned() ? 'pinned' : 'not pinned')}</T>
      </View>
      <T kind='caption'>ToggleGroup multiple: marks of the text</T>
      <View style={row}>
        <ToggleGroup
          testID='tg-marks' multiple value={marks} onChange={setMarks}
          items={[{ key: 'bold', icon: icons.bold }, { key: 'italic', icon: icons.italic }, { key: 'underline', icon: icons.underline }, { key: 'strike', icon: icons.strikethrough }]}
        />
        <T testID='tg-marks-state' kind='caption'>{() => marks().join(' + ') || 'none'}</T>
      </View>
      <T kind='caption'>ToggleGroup of one, required, outline; attached</T>
      <View style={row}>
        <ToggleGroup
          testID='tg-align' required kind='outline' value={align} onChange={setAlign}
          items={[{ key: 'left', icon: icons.alignLeft }, { key: 'center', icon: icons.alignCenter }, { key: 'right', icon: icons.alignRight }, { key: 'justify', icon: icons.alignJustify }]}
        />
        <ToggleGroup
          testID='tg-view' attached value={view} onChange={setView} size='small'
          items={[{ key: 'list', icon: icons.list, title: 'List' }, { key: 'grid', icon: icons.grid, title: 'Grid' }, { key: 'board', icon: icons.kanban, title: 'Board', disabled: true }]}
        />
        <T testID='tg-state' kind='caption'>{() => `${align()} · ${view()}`}</T>
      </View>
    </>
  );
};

export const actionsToggle: Example[] = [
  {
    id: 'toggle', title: 'Toggle, ToggleGroup', render: Toggles,
    test: async (t) => {
      await t.click('tg-pin', 120);
      t.check('Toggle: pressed', t.text('tg-pin-state'), 'pinned');
      await t.click('tg-pin', 120);
      t.check('Toggle: let go', t.text('tg-pin-state'), 'not pinned');
      await t.click('tg-marks-italic', 120);
      t.check('ToggleGroup multiple: added (in the order of the items)', t.text('tg-marks-state'), 'bold + italic');
      await t.click('tg-marks-bold', 120);
      t.check('ToggleGroup multiple: taken away', t.text('tg-marks-state'), 'italic');
      await t.click('tg-align-center', 120);
      t.check('ToggleGroup: one', t.text('tg-state'), 'center · grid');
      await t.click('tg-align-center', 120);
      t.check('ToggleGroup required: stays', t.text('tg-state'), 'center · grid');
      await t.click('tg-view-grid', 120);
      t.check('ToggleGroup: let go, null', t.text('tg-state'), 'center · null');
      await t.click('tg-view-board', 120);
      t.check('ToggleGroup: disabled', t.text('tg-state'), 'center · null');
      await t.click('tg-view-list', 120);
      t.check('ToggleGroup attached', t.text('tg-state'), 'center · list');
      await t.shot('forms-toggle');
    },
  },
];
