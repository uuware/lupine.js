/** @jsxImportSource lupine.web */
// The menu of a right click on a block (on the canvas or in the layers): what the keys do, for those who don't know them.

import { find } from '../shared/tree';
import { call, canPaste, copySelected, ds, duplicateSelected, ensureGlobal, keyAction, loadPages, moveBy, node, paste, removeSelected, select, unwrapSelected, updateNode, wrapSelected } from './store';
import { askName, MenuItem, openMenu, Row, T, tell } from './ui';
import { ID_PATTERN } from '../shared/routes';

/** the block (and what is in it) as a new global block; here, a reference to it (when asked) */
const saveAsGlobal = (id: string) => {
  const n = node(id);
  if (!n) return;
  let here = true;
  let title = n.name || '';
  askName({
    title: T('menu.saveAsGlobalTitle', 'Save as a global block'),
    label: 'id',
    hint: T('menu.saveAsGlobalHint', 'Letters, digits, - _ . Pages put it in from the blocks (Global blocks); a change of it changes them all.'),
    placeholder: 'news-card',
    check: (x) => (!ID_PATTERN.test(x) ? T('pages.lettersDigits', 'Letters, digits, - _ .') : ds.pages().some((p) => p.id === x) ? T('menu.idTaken', 'There is a page with this id') : ''),
    more: () => (
      <>
        <Row label={T('pages.title', 'Title')}>
          <input class='cms-input' value={title} onInput={(e: any) => (title = e.target.value)} />
        </Row>
        <Row label={T('menu.useItHere', 'Here')}>
          <label class='cms-line'>
            <input type='checkbox' checked onChange={(e: any) => (here = e.target.checked)} /> {T('menu.useItHereHint', 'Put the global block here instead of this block')}
          </label>
        </Row>
      </>
    ),
    okText: T('menu.save', 'Save'),
    done: async (gid) => {
      const root = { ...JSON.parse(JSON.stringify(n)), id: 'root' };
      delete root.locked;
      const r = await call('admin/page/create', { id: gid, kind: 'global', title: title || undefined, doc: { root } });
      if (r.status !== 'ok') {
        void tell(r.message || r.code);
        return false;
      }
      await call('admin/page/publish', { id: gid });
      await loadPages();
      if (here) updateNode(id, (x) => ({ id: x.id, type: '$ref', ref: gid, ...(x.name ? { name: x.name } : {}) }));
      void ensureGlobal(gid);
    },
  });
};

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
    { label: T('menu.saveAsGlobal', 'Save as a global block…'), onClick: () => saveAsGlobal(id), disabled: isRoot || n.type === '$ref' },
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
