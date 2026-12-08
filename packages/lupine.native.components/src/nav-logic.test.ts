import assert from 'node:assert';
import { describe, it } from 'node:test';
import { matchShortcut, parseKey, shortcutText } from './keys';
import {
  checkState, clampSplit, clampWindowPos, clampWindowSize, closeTab, collapseCrumbs, dropIndex, flattenTree, groupKeys, menuBarKey, MenuItem, moveItem, pageNumbers, pathToKey, renameTab, scrollHideStep, splitFromPx, splitToPx, toggleChecked, toggleOpen,
} from './nav-logic';

const items: MenuItem[] = [
  { key: 'file', label: 'File', items: [{ key: 'open', label: 'Open' }, { key: '-', label: '', divider: true }, { key: 'recent', label: 'Recent', items: [{ key: 'a', label: 'a' }, { key: 'b', label: 'b' }] }, { key: 'gone', label: 'x', hidden: true }] },
  { key: 'edit', label: 'Edit', items: [{ key: 'undo', label: 'Undo', disabled: true }, { key: 'copy', label: 'Copy' }] },
  { key: 'help', label: 'Help' },
];
const keys = (list: string[], from = { open: [] as string[], focus: [] as string[] }) => {
  let state = from;
  let selected: string | undefined;
  for (const k of list) {
    const r = menuBarKey(items, state, k);
    if (r) [state, selected] = [r.state, r.select?.key];
  }
  return { open: state.open.join('/'), focus: state.focus.join('/'), selected };
};

describe('menu bar', () => {
  it('paths', () => {
    assert.deepEqual(pathToKey(items, 'b'), ['file', 'recent', 'b']);
    assert.equal(pathToKey(items, 'none'), null);
    assert.deepEqual(groupKeys(items), ['file', 'recent', 'edit']);
  });
  it('keys', () => {
    assert.deepEqual(keys(['ArrowDown']), { open: 'file', focus: 'file/open', selected: undefined });
    assert.deepEqual(keys(['ArrowDown', 'ArrowDown']), { open: 'file', focus: 'file/recent', selected: undefined });
    assert.deepEqual(keys(['ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'Enter']), { open: '', focus: '', selected: 'b' });
    assert.deepEqual(keys(['ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowLeft']), { open: 'file', focus: 'file/recent', selected: undefined });
    assert.deepEqual(keys(['ArrowDown', 'ArrowRight']), { open: 'edit', focus: 'edit/copy', selected: undefined });
    assert.deepEqual(keys(['ArrowDown', 'Escape']), { open: '', focus: 'file', selected: undefined });
    assert.deepEqual(keys(['End', 'Enter']), { open: '', focus: '', selected: 'help' });
    assert.equal(menuBarKey(items, { open: [], focus: [] }, 'x'), null);
  });
});

describe('tree', () => {
  it('rows', () => {
    assert.deepEqual(flattenTree(items, new Set(['file'])).map((r) => r.depth + r.item.key), ['0file', '1open', '1-', '1recent', '0edit', '0help']);
    assert.deepEqual([...toggleOpen(items, new Set(['file', 'recent']), 'edit', true)], ['recent', 'edit']);
    assert.deepEqual([...toggleOpen(items, new Set(['file']), 'file')], []);
  });
  it('checks', () => {
    const node = { key: 'r', label: '', items: [{ key: 'x', label: '' }, { key: 'y', label: '', items: [{ key: 'z', label: '' }] }] };
    assert.equal(checkState(node, new Set(['x'])), 'part');
    const all = toggleChecked(node, new Set(['x']));
    assert.deepEqual([...all].sort(), ['x', 'z']);
    assert.equal(checkState(node, all), 'on');
    assert.equal(toggleChecked(node, all).size, 0);
  });
});

describe('tabs, pages, crumbs', () => {
  const tabs = ['a', 'b', 'c'].map((key) => ({ key, title: key }));
  it('tabs', () => {
    assert.equal(closeTab(tabs, 'b', 'b').active, 'c');
    assert.equal(closeTab(tabs, 'c', 'c').active, 'b');
    assert.equal(closeTab(tabs, 'a', 'c').active, 'c');
    assert.equal(closeTab(tabs.slice(0, 1), 'a', 'a').active, null);
    assert.equal(renameTab(tabs, 'a', ' x ')[0].title, 'x');
    assert.equal(renameTab(tabs, 'a', ' ')[0].title, 'a');
    assert.deepEqual(moveItem([1, 2, 3], 0, 2), [2, 3, 1]);
    const spots = [0, 100, 200].map((x) => ({ x, w: 100 }));
    assert.equal(dropIndex(spots, 0, 160), 1);
    assert.equal(dropIndex(spots, 2, 10), 0);
    assert.equal(dropIndex(spots, 1, 150), 1);
  });
  it('numbers', () => {
    assert.deepEqual(pageNumbers(1, 5), [1, 2, 3, 4, 5]);
    assert.deepEqual(pageNumbers(1, 20), [1, 2, 3, 4, 5, 0, 20]);
    assert.deepEqual(pageNumbers(10, 20), [1, 0, 9, 10, 11, 0, 20]);
    assert.deepEqual(pageNumbers(20, 20), [1, 0, 16, 17, 18, 19, 20]);
    assert.deepEqual(collapseCrumbs(6, 3), [0, 'more', 4, 5]);
    assert.deepEqual(collapseCrumbs(3, 3), [0, 1, 2]);
  });
});

describe('sizes', () => {
  it('splitter', () => {
    assert.equal(splitToPx('25%', 400), 100);
    assert.equal(splitFromPx(100, 400, '50%'), '25%');
    assert.equal(splitFromPx(99.6, 400, 10), 100);
    assert.equal(clampSplit(10, 400, { min: 80 }), 80);
    assert.equal(clampSplit(390, 400, { minOther: 100 }), 300);
    assert.equal(clampSplit(390, 400, { max: 200 }), 200);
  });
  it('window', () => {
    const area = { w: 800, h: 600 };
    assert.deepEqual(clampWindowPos({ x: -500, y: -20, w: 300, h: 200 }, area), { x: -252, y: 0 });
    assert.deepEqual(clampWindowPos({ x: 900, y: 900, w: 300, h: 200 }, area), { x: 752, y: 560 });
    assert.deepEqual(clampWindowSize({ x: 700, y: 0, w: 900, h: 10 }, area, { w: 100, h: 80 }), { w: 100, h: 80 });
  });
  it('hiding header', () => {
    let s = { hidden: false, y: 0, moved: 0 };
    for (const y of [20, 50, 100, 120]) s = scrollHideStep(s, y, 56);
    assert.equal(s.hidden, true);
    s = scrollHideStep(s, 118, 56);
    assert.equal(s.hidden, true);
    s = scrollHideStep(s, 105, 56);
    assert.equal(s.hidden, false);
    assert.equal(scrollHideStep({ hidden: true, y: 100, moved: 0 }, 10, 56).hidden, false);
  });
});

describe('shortcuts', () => {
  const key = (k: string, mods = '') => ({ key: k, ctrl: mods.includes('c'), meta: mods.includes('m'), alt: mods.includes('a'), shift: mods.includes('s') });
  it('match', () => {
    assert.ok(matchShortcut('mod+s', key('s', 'm'), true) && matchShortcut('mod+s', key('s', 'c'), false));
    assert.ok(!matchShortcut('mod+s', key('s', 'c'), true) && !matchShortcut('mod+s', key('s', 'cs'), false) && !matchShortcut('s', key('s', 'c'), false));
    assert.ok(matchShortcut('mod+shift+z', key('Z', 'ms'), true) && matchShortcut('escape', key('Escape'), true) && matchShortcut('space', key(' '), true));
  });
  it('text', () => {
    assert.deepEqual([shortcutText('mod+shift+s', true), shortcutText('mod+shift+s', false), shortcutText('f2', true), shortcutText('escape', false)], ['⇧⌘S', 'Ctrl+Shift+S', 'F2', 'Escape']);
  });
});

describe('keys', () => {
  it('parseKey: the modifiers, and f for a key pressed in a text field', () => {
    assert.deepEqual(parseKey('Enter,sf'), { key: 'Enter', ctrl: false, meta: false, alt: false, shift: true, field: true });
    assert.deepEqual(parseKey(',,cm'), { key: ',', ctrl: true, meta: true, alt: false, shift: false, field: false });
  });
});
