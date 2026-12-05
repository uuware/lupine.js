import { createSignal, storage } from 'lupine.native.core';

/** tabs: a tab bar on phones, a column on wide windows. sidemenu: a menu button and a drawer on phones, a column on wide windows. */
export type Layout = 'tabs' | 'sidemenu';

const saved = storage.get('layout');
const [chosen, setChosen] = createSignal<Layout | null>(saved === 'tabs' || saved === 'sidemenu' ? saved : null);
let fallback: Layout = 'tabs';

/** DEFAULT_LAYOUT of app.tsx, before the app is rendered */
export const setDefaultLayout = (l: Layout) => void (fallback = l);
/** what Settings chose, else the default (the server renders the default: it is kept on the device, not in a cookie) */
export const layout = (): Layout => chosen() || fallback;
/** null: the default again */
export const setLayout = (l: Layout | null) => {
  setChosen(l);
  storage.set('layout', l);
};
