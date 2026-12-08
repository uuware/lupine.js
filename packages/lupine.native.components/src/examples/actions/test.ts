import { Platform, windowInfo } from 'lupine.native.core';
import { act, check, click, exists, shot, sleep, text, type, until } from '../tester';

/** a key of the keyboard as the shells send it (app event 'key'); not on the web */
const canKey = () => typeof (globalThis as any).__lupineEvent === 'function';
const key = async (name: string, mods = '') => {
  (globalThis as any).__lupineEvent(0, 'key', `${name},${mods}`);
  await sleep(250);
};
const mod = () => (Platform.OS === 'macos' || Platform.OS === 'ios' ? 'm' : 'c');
const desktop = () => Platform.OS === 'macos' || Platform.OS === 'windows' || Platform.OS === 'web';

export const testButtonGroup = async () => {
  check('ButtonGroup: selected', text('bg-value'), 'week · left · -');
  await click('bg-view-month');
  check('ButtonGroup: another one', text('bg-value'), 'month · left · -');
  await click('bg-edit-redo');
  check('ButtonGroup: disabled', text('bg-value'), 'month · left · -');
  await click('bg-edit-undo');
  check('ButtonGroup: an action', text('bg-value'), 'month · left · undo');
  check('ButtonGroup: one row', Number(act('bg-edit-undo', 'y')), Number(act('bg-edit-copy', 'y')));
  await click('split-main');
  check('SplitButton: main', text('bg-value'), 'month · left · save');
  await click('split-menu', 450);
  check('SplitButton: its menu', exists('popup-save-copy'), true);
  await shot('splitbutton', 200);
  await click('popup-save-as', 400);
  check('SplitButton: chosen', text('bg-value'), 'month · left · save-as');
};

export const testToolbar = async () => {
  check('Toolbar: what fits', await until(() => exists('tb-narrow-bold')), true);
  check('Toolbar: the rest behind more', exists('tb-narrow-more') && !exists('tb-narrow-quote'), true);
  // how many fit depends on the width of the screen: the wide one shows more than the one in 200 points
  const keys = ['bold', 'italic', 'underline', 'link', 'image', 'list', 'quote', 'code', 'clear'];
  const shown = (id: string) => keys.filter((k) => exists(`${id}-${k}`)).length;
  check('Toolbar: wide has more of them', shown('tb') > shown('tb-narrow') || `${shown('tb')} vs ${shown('tb-narrow')}`);
  await click('tb-narrow-bold');
  check('Toolbar: selected', text('tb-value'), 'bold italic ');
  await click('tb-narrow-more', 450);
  check('Toolbar: more', exists('popup-link') && exists('popup-clear') && !exists('popup-bold'), true);
  await shot('toolbar', 200);
  await click('popup-link', 400);
  check('Toolbar: from the menu', text('tb-value'), 'bold italic link');
};

export const testDropdown = async () => {
  check('DropdownMenu: label', text('dd-kind-label'), 'All');
  await click('dd-kind', 450);
  check('DropdownMenu: opened', exists('dd-option-music') && exists('dd-mask'), true);
  await shot('dropdownmenu', 200);
  await click('dd-option-music', 450);
  check('DropdownMenu: chosen', text('dd-kind-label'), 'Music');
  check('DropdownMenu: the list', text('dd-value'), 'Night music, Rain songs');
  check('DropdownMenu: closed', exists('dd-mask'), false);
  await click('dd-sort', 450);
  await click('dd-kind', 450);
  check('DropdownMenu: another filter, open at once', exists('dd-option-films') && !exists('dd-option-high'), true);
  await click('dd-sort', 450);
  await click('dd-option-high', 450);
  check('DropdownMenu: sorted', text('dd-value'), 'Rain songs, Night music');
  await click('dd-kind', 450);
  await click('dd-mask', 450);
  check('DropdownMenu: the mask closes it', exists('dd-mask') || text('dd-kind-label') !== 'Music', false);
};

export const testCommands = async () => {
  await click('cmd-open', 450);
  check('CommandPalette: open', exists('palette') && exists('palette-save'), true);
  await type('palette-input', 'zoom');
  check('CommandPalette: filtered', exists('palette-zoomin') && !exists('palette-save'), true);
  await shot('command-palette', 200);
  if (canKey()) {
    await key('ArrowDown');
    await key('Enter', '');
    check('CommandPalette: arrows and Enter', await until(() => text('cmd-value') === 'zoom out', 1500), true);
    await key('k', mod());
    check('Hotkeys: mod+k opens it', await until(() => exists('palette'), 1500), true);
    await key('Escape');
    await sleep(200);
    check('CommandPalette: Escape', exists('palette'), false);
    await key('j', mod());
    check('Hotkeys: mod+j', text('cmd-value'), 'hotkey mod+j');
    await key('k', mod());
    await key('j', mod());
    check('Hotkeys: none of the page while the palette is open', text('cmd-value'), 'hotkey mod+j');
    await key('k', mod());
    await sleep(200);
    check('Hotkeys: mod+k again closes it', exists('palette'), false);
    await key('?', 's');
    check('Hotkeys: shift+? shows them', await until(() => exists('hotkeys'), 1500), true);
    await shot('hotkeys', 200);
    await click('hotkeys-cancel', 400);
  }
  // real keys through the shell, pressed in the search field: arrows and Escape come from there too (macOS, Windows)
  const code = Platform.OS === 'macos' ? { down: 0xf701, enter: 13, escape: 27 } : Platform.OS === 'windows' ? { down: 40, enter: 13, escape: 27 } : null;
  if (code) {
    await click('cmd-open', 450);
    await type('palette-input', 'zoom');
    act('palette-input', 'key', `${code.down},`);
    await sleep(250);
    act('palette-input', 'key', `${code.enter},`);
    check('CommandPalette: a real ArrowDown in the field', await until(() => text('cmd-value') === 'zoom out', 1500), true);
    await click('cmd-open', 450);
    await type('palette-input', 'z');
    act('palette-input', 'key', `${code.escape},`);
    check('CommandPalette: a real Escape in the field', await until(() => !exists('palette'), 1500), true);
    await sleep(300);
    check('CommandPalette: that Escape is not also back', exists('cmd-open'), true);
  }
  await click('cmd-open', 450);
  await type('palette-input', 'qqqq');
  check('CommandPalette: nothing found', exists('palette-empty'), true);
  await click('palette-mask', 400);
  check('CommandPalette: closed', exists('palette'), false);
};

export const testPopconfirm = async () => {
  const narrow = windowInfo().width <= 767;
  await click('pc-del-target', 500);
  if (exists('dialog-ok')) {
    await shot('popconfirm-sheet', 100);
    await click('dialog-ok', 150);
    check('Popconfirm (sheet): busy', exists('dialog-ok-busy'), true);
    check('Popconfirm (sheet): done', await until(() => text('pc-value') === 'deleted', 2500), true);
  } else check('Popconfirm: a bubble on a wide window', exists('pc-del') && !narrow, true);
  await sleep(400);
  await click('pc-bubble-target', 450);
  check('Popconfirm: bubble', text('pc-bubble-title'), 'Archive 3 notes?');
  await shot('popconfirm', 100);
  await click('pc-bubble-cancel', 450);
  check('Popconfirm: cancelled', text('pc-value'), 'not archived');
  check('Popconfirm: closed', exists('pc-bubble'), false);
  await click('pc-bubble-target', 450);
  await click('pc-bubble-ok');
  check('Popconfirm: confirmed', await until(() => text('pc-value') === 'archived', 2000), true);
  await sleep(300);
  check('Popconfirm: closed after it', exists('pc-bubble'), false);
  await click('pc-fail-target', 450);
  await click('pc-fail-ok', 900);
  check('Popconfirm: a failure keeps it open', exists('pc-fail'), true);
  await click('pc-fail-cancel', 400);
};

export const testShare = async () => {
  await click('share-open', 500);
  check('ShareSheet: targets', exists('share-mail') && exists('share-copy') && exists('share-system'), true);
  await shot('sharesheet', 200);
  await click('share-mail', 450);
  check('ShareSheet: chosen', text('share-value'), 'share mail');
  await click('share-open', 500);
  await click('share-cancel', 450);
  check('ShareSheet: cancelled', text('share-value'), 'share null');
  await click('share-open', 500);
  await click('share-copy', 450);
  check('ShareSheet: copy', text('share-value'), 'share copy');
  check('ShareSheet: copied', await until(() => exists('toast-text') && text('toast-text') === 'Copied', 1500), true);
};

export const testLoadingBar = async () => {
  await click('lb-start', 600);
  check('LoadingBar: shown', exists('loading-bar'), true);
  const first = parseInt(text('lb-value'));
  await sleep(700);
  check('LoadingBar: creeps on', parseInt(text('lb-value')) > first && parseInt(text('lb-value')) < 95, true);
  await shot('loadingbar', 0);
  await click('lb-done', 100);
  check('LoadingBar: done', text('lb-value'), '100%');
  check('LoadingBar: gone', await until(() => !exists('loading-bar'), 1500), true);
  check('LoadingBar: from 0 again', await until(() => text('lb-value') === '0%', 1000), true);
};

export const testPopoverMore = async () => {
  await click('pov-open', 450);
  check('showPopover: open', exists('pov'), true);
  await click('pov-twice', 450);
  check('showPopover: closed once', text('pov-closed'), 'closed 1');
  check('showPopover: gone', exists('pov'), false);
  if (!desktop() || !act('hov-target', 'hover', true)) return;
  await sleep(550);
  check('Popover (hover): shown', exists('hov-text'), true);
  await shot('popover-hover', 100);
  act('hov-target', 'hover', false);
  await sleep(60);
  act('hov', 'hover', true);
  await sleep(450);
  check('Popover (hover): stays while the mouse is in it', exists('hov-text'), true);
  act('hov', 'hover', false);
  check('Popover (hover): closed after it left', await until(() => !exists('hov-text'), 1200), true);
};

export const testSpinners = async () => {
  check('LoadingSpinner: kinds', ['ring', 'dots', 'bars', 'pulse', 'native'].every((k) => Number(act(`spin-${k}`, 'width')) > 0), true);
  check('LoadingOverlay: covers', Number(act('lo-cover', 'width')), (w: number) => Math.abs(w - Number(act('lo', 'width'))) < 1);
  await shot('spinners', 300);
  if (Platform.OS === 'macos') {
    const press = async () => {
      act('lo-inner', 'finger', 'down,10,10');
      await sleep(60);
      act('lo-inner', 'finger', 'up,10,10');
      await sleep(150);
    };
    await press();
    check('LoadingOverlay: nothing under it is pressed', text('lo-inner-title'), 'Pressed 0');
    await click('lo-toggle', 400);
    check('LoadingOverlay: gone', exists('lo-cover'), false);
    await press();
    check('LoadingOverlay: then it can be pressed', text('lo-inner-title'), 'Pressed 1');
    await click('lo-toggle', 300);
  }
};

export const testResult = async () => {
  check('Result: title', text('res-title'), 'Payment done');
  await click('res-kind-404', 300);
  check('Result: 404', text('res-code'), '404');
  check('Result: a title of its own', text('res-title'), 'Page not found');
  await shot('result-404', 200);
  await click('res-kind-success', 200);
};
