/** @jsxImportSource lupine.web */
// The menu of a right click on a block (on the canvas or in the layers): what the keys do, for those who don't know them.

import { find } from '../shared/tree';
import { canPaste, copySelected, ds, duplicateSelected, keyAction, moveBy, node, paste, removeSelected, select, unwrapSelected, updateNode, wrapSelected } from './store';
import { MenuItem, openMenu, T } from './ui';

const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const k = (s: string) => (mac ? s : s.replace(/⌘/g, 'Ctrl+').replace(/⇧/g, 'Shift+').replace(/⌥/g, 'Alt+'));

/** the menu of the node id at x, y (of the designer's window); the node is selected first unless it is already */
export const openNodeMenu = (id: string, x: number, y: number) => {
  if (!ds.selected().includes(id)) select([id]);
  const d = ds.doc();
  const n = node(id);
  if (!d || !n) return;
  const isRoot = id === d.root.id;
  const f = find(d.root, id);
  const count = f?.parent && f.slot ? f.parent.slots![f.slot].length : 0;
  const items: MenuItem[] = [
    { label: T('menu.duplicate', 'Duplicate'), keys: k('⌘D'), onClick: duplicateSelected, disabled: isRoot },
    { label: T('menu.copy', 'Copy'), keys: k('⌘C'), onClick: () => copySelected(), disabled: isRoot },
    { label: T('menu.cut', 'Cut'), keys: k('⌘X'), onClick: () => copySelected(true), disabled: isRoot || n.locked },
    { label: T('menu.pasteAfter', 'Paste after'), keys: k('⌘V'), onClick: paste, disabled: !canPaste() },
    null,
    { label: T('menu.wrapInABox', 'Wrap in a box'), keys: k('⌘G'), onClick: () => wrapSelected('Box'), disabled: isRoot },
    { label: T('menu.wrapInARow', 'Wrap in a row'), onClick: () => wrapSelected('Row'), disabled: isRoot },
    { label: T('menu.unwrapKeepWhatIs', 'Unwrap (keep what is inside)'), keys: k('⇧⌘G'), onClick: unwrapSelected, disabled: isRoot || !n.slots || n.type === '$ref' },
    null,
    { label: T('menu.moveUp', 'Move up'), keys: k('⌥↑'), onClick: () => moveBy(-1), disabled: isRoot || !f || f.index === 0 },
    { label: T('menu.moveDown', 'Move down'), keys: k('⌥↓'), onClick: () => moveBy(1), disabled: isRoot || !f || f.index >= count - 1 },
    { label: T('menu.selectTheParent', 'Select the parent'), keys: 'Esc', onClick: () => keyAction({ key: 'Escape', meta: false, shift: false, alt: false }), disabled: isRoot },
    null,
    { label: n.hidden ? T('menu.show', 'Show') : T('menu.hide', 'Hide'), onClick: () => updateNode(id, (x) => ({ ...x, hidden: x.hidden ? undefined : true })), disabled: isRoot },
    { label: n.locked ? T('menu.unlock', 'Unlock') : T('menu.lockNoMovingNo', 'Lock (no moving, no deleting)'), onClick: () => updateNode(id, (x) => ({ ...x, locked: x.locked ? undefined : true })), disabled: isRoot },
    null,
    { label: T('menu.delete', 'Delete'), keys: '⌫', onClick: removeSelected, disabled: isRoot || n.locked, danger: true },
  ];
  openMenu(x, y, items);
};
