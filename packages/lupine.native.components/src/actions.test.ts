import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { commandScore, creep, dispatchHotkey, dropdownLabel, filterCommands, groupCorners, hotkeyMatches, hotkeyText, shareRows, toolbarFit } from './actions';

const key = (k: string, mods = '') => ({ key: k, ctrl: mods.includes('c'), meta: mods.includes('m'), alt: mods.includes('a'), shift: mods.includes('s'), field: mods.includes('f') });

describe('actions', () => {
  it('the corners of a row of buttons', () => {
    assert.deepEqual(groupCorners(0, 3, 9), { borderTopLeftRadius: 9, borderBottomLeftRadius: 9, borderTopRightRadius: 0, borderBottomRightRadius: 0 });
    assert.deepEqual(groupCorners(1, 3, 9), { borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderTopRightRadius: 0, borderBottomRightRadius: 0 });
    assert.deepEqual(groupCorners(2, 3, 9), { borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderTopRightRadius: 9, borderBottomRightRadius: 9 });
    assert.deepEqual(groupCorners(0, 1, 9), { borderTopLeftRadius: 9, borderBottomLeftRadius: 9, borderTopRightRadius: 9, borderBottomRightRadius: 9 });
    assert.deepEqual(groupCorners(0, 2, 6, true), { borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 });
  });

  it('how many buttons fit in a toolbar', () => {
    assert.equal(toolbarFit(400, 5, 40, 4), 5); // 216
    assert.equal(toolbarFit(216, 5, 40, 4), 5);
    assert.equal(toolbarFit(215, 5, 40, 4), 3); // 4 places: 3 and "more"
    assert.equal(toolbarFit(130, 5, 40, 4), 2);
    assert.equal(toolbarFit(40, 5, 40, 4), 0);
    assert.equal(toolbarFit(0, 5, 40, 4), 0);
    assert.equal(toolbarFit(0, 0, 40, 4), 0);
  });

  it('the rows of a share sheet', () => {
    const a = { key: 'a', label: 'A', icon: 'x' };
    const b = { key: 'b', label: 'B', icon: 'x' };
    const keys = (rows: { key: string }[][]) => rows.map((r) => r.map((x) => x.key).join(','));
    assert.deepEqual(keys(shareRows({ targets: [a, b] })), ['a,b']);
    assert.deepEqual(keys(shareRows({ targets: [a, b], content: { url: 'u' } })), ['a,b,copy,system']);
    assert.deepEqual(keys(shareRows({ targets: [[a], [b]], content: { url: 'u' } })), ['a', 'b', 'copy,system']);
    assert.deepEqual(keys(shareRows({ targets: [a], content: { file: 'f' } })), ['a,system']);
    assert.deepEqual(keys(shareRows({ content: { text: 't' }, system: false })), ['copy']);
    assert.deepEqual(keys(shareRows({})), []);
  });

  it('the label of a dropdown', () => {
    const options = [{ label: 'All', value: 0 }, { label: 'New', value: 1 }];
    assert.equal(dropdownLabel(options, 1), 'New');
    assert.equal(dropdownLabel(options, 5, 'Kind'), 'Kind');
    assert.equal(dropdownLabel(options, 5), '');
  });

  it('hotkeys', () => {
    assert.ok(hotkeyMatches('shift+?', key('?', 's'), true) && hotkeyMatches('shift+?', key('?'), false) && hotkeyMatches('?', key('?', 's'), true));
    assert.ok(!hotkeyMatches('shift+?', key('?', 'c'), true));
    assert.ok(hotkeyMatches('mod+k', key('k', 'm'), true) && hotkeyMatches('mod+k', key('k', 'c'), false) && !hotkeyMatches('mod+k', key('k', 'ms'), true));
    assert.ok(hotkeyMatches('mod++', key('+', 'ms'), true) && hotkeyMatches('escape', key('Escape'), true));
    assert.deepEqual([hotkeyText('shift+?', true), hotkeyText('mod+shift+?', false), hotkeyText('mod++', true), hotkeyText('mod+shift+s', false)], ['?', 'Ctrl+?', '⌘+', 'Ctrl+Shift+S']);
    const ran: string[] = [];
    const layers = [
      { modal: false, list: [{ keys: 'mod+k', run: () => void ran.push('page k') }, { keys: 'escape', run: () => void ran.push('page esc') }] },
      { modal: false, list: [{ keys: 'escape', run: () => false }, { keys: 'f2', run: () => void ran.push('f2'), when: () => false }] },
    ];
    assert.equal(dispatchHotkey(key('Escape'), layers, true), true); // passed on by the newer one
    assert.equal(dispatchHotkey(key('F2'), layers, true), false);
    assert.equal(dispatchHotkey(key('k', 'm'), [...layers, { modal: true, list: [] }], true), false); // a modal layer keeps it
    assert.deepEqual(ran, ['page esc']);
    // keys pressed in a text field: only Escape and the hotkeys that ask for them
    const field: string[] = [];
    const inField = [{ modal: false, list: [{ keys: 'arrowup', run: () => void field.push('up') }, { keys: 'arrowdown', run: () => void field.push('down'), fields: true }, { keys: 'escape', run: () => void field.push('esc') }] }];
    assert.equal(dispatchHotkey(key('ArrowUp', 'f'), inField, true), false);
    assert.equal(dispatchHotkey(key('ArrowDown', 'f'), inField, true), true);
    assert.equal(dispatchHotkey(key('Escape', 'f'), inField, true), true);
    assert.equal(dispatchHotkey(key('ArrowUp'), inField, true), true);
    assert.deepEqual(field, ['down', 'esc', 'up']);
  });

  it('commands that fit a query', () => {
    assert.equal(commandScore({ title: 'Open file' }, ''), 1);
    assert.ok(commandScore({ title: 'Open file' }, 'open') > commandScore({ title: 'Reopen file' }, 'open'));
    assert.ok(commandScore({ title: 'Go to line' }, 'line') > commandScore({ title: 'Outline' }, 'line'));
    assert.ok(commandScore({ title: 'Toggle theme', keywords: 'dark light' }, 'dark') > 0);
    assert.ok(commandScore({ title: 'Go to line' }, 'gtl') > 0);
    assert.equal(commandScore({ title: 'Go to line' }, 'zz'), 0);
    assert.equal(commandScore({ title: 'Go to line' }, 'go zz'), 0);
    const commands = [
      { title: 'New file', group: 'File' },
      { title: 'Save', group: 'File' },
      { title: 'Dark theme', group: 'View', keywords: 'save eyes' },
      { title: 'Save all', group: 'File' },
      { title: 'Close' },
    ];
    assert.deepEqual(filterCommands(commands, '').map((c) => c.title), ['New file', 'Save', 'Save all', 'Dark theme', 'Close']);
    assert.deepEqual(filterCommands(commands, 'save').map((c) => c.title), ['Save', 'Save all', 'Dark theme']);
    assert.deepEqual(filterCommands(commands, 'the').map((c) => c.title), ['Dark theme']);
  });

  it('a loading bar creeps on, never to the end', () => {
    let v = 0.08;
    for (let i = 0; i < 400; i++) {
      const next = creep(v);
      assert.ok(next >= v && next < 0.95);
      v = next;
    }
    assert.ok(v > 0.9);
    assert.equal(creep(0.97), 0.97);
  });
});
