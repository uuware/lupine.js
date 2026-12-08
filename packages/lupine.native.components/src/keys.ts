import { escapeUsed, native, Platform } from 'lupine.native.core';
import { onCleanup } from 'lupine.core';

export interface Key {
  /** as KeyboardEvent.key: 'a', 'Enter', 'ArrowLeft', 'F2' */
  key: string;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
  /** pressed in a text field (only ArrowUp, ArrowDown, Enter, Tab, Escape, PageUp, PageDown come from there) */
  field?: boolean;
}

/** "key,modifiers" of the host's app event 'key'; modifiers a part of "cmasf" (f: in a text field) */
export const parseKey = (text: string): Key => {
  const comma = text.lastIndexOf(',');
  const mods = text.slice(comma + 1);
  return { key: text.slice(0, comma), ctrl: mods.includes('c'), meta: mods.includes('m'), alt: mods.includes('a'), shift: mods.includes('s'), field: mods.includes('f') };
};

/**
 * Keys of a desktop keyboard (and a keyboard of a page). Those pressed in a text field belong to the field: only
 * Escape of them comes, unless fields: true (then also ArrowUp, ArrowDown, Enter, Tab, PageUp, PageDown, with field
 * true: a list under a search field, Shift+Enter in a chat). Escape is also back (onBack); a handler that has done
 * something with Escape calls escapeUsed(), so that the back of that key is not passed on.
 */
export const onKey = (fn: (key: Key) => void, o: { fields?: boolean } = {}) => {
  const remove = native.on('key', (text: string) => {
    const k = parseKey(text);
    if (k.field && !o.fields && k.key !== 'Escape') return;
    fn(k);
  });
  onCleanup(remove);
  return remove;
};

const mac = () => Platform.OS === 'macos' || Platform.OS === 'ios';

/** 'mod+shift+s': mod is command on a Mac, control elsewhere */
export const matchShortcut = (shortcut: string, k: Key, isMac = mac()): boolean => {
  const parts = shortcut.toLowerCase().split('+');
  const want = (name: string) => parts.includes(name);
  return (
    k.key.toLowerCase() === (parts[parts.length - 1] === 'space' ? ' ' : parts[parts.length - 1]) &&
    k.ctrl === (want('ctrl') || (want('mod') && !isMac)) && k.meta === (want('meta') || (want('mod') && isMac)) && k.alt === want('alt') && k.shift === want('shift')
  );
};

/** onShortcut({ 'mod+s': save, escape: close }) while the owner lives */
export const onShortcut = (list: { [shortcut: string]: () => void }) =>
  onKey((k) => {
    for (const s in list)
      if (matchShortcut(s, k)) {
        if (k.key === 'Escape') escapeUsed();
        return list[s]();
      }
  });

/** how a shortcut is written in a menu: ⇧⌘S or Ctrl+Shift+S */
export const shortcutText = (shortcut: string, isMac = mac()): string => {
  const names: { [part: string]: string } = isMac ? { mod: '⌘', meta: '⌘', ctrl: '⌃', alt: '⌥', shift: '⇧' } : { mod: 'Ctrl', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', meta: 'Win' };
  const parts = shortcut.split('+').map((p) => names[p.toLowerCase()] ?? (p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1)));
  return isMac ? parts.sort((a, b) => order(a) - order(b)).join('') : parts.join('+');
};
const order = (part: string) => ['⌃', '⌥', '⇧', '⌘'].indexOf(part) + 1 || 9;
