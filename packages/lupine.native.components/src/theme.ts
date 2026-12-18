// The themes of a native app; the current theme is a signal. The colors and deriveTheme are in lupine.core
// (lupine.web makes CSS variables of the same colors).
import { serverRequest, setAppearance, storage, windowInfo } from 'lupine.native.core';
import { AppKeys, createMemo, createSignal, defaultThemes, deriveTheme, Theme, ThemeColors, untrack } from 'lupine.core';

export { darkColors, deriveTheme, lightColors } from 'lupine.core';
export type { Theme, ThemeColors, ThemeMode } from 'lupine.core';

export const themes: { [name: string]: Theme } = {
  light: defaultThemes.light,
  dark: defaultThemes.dark,
  ocean: deriveTheme('ocean', { bg: '#0b2a3c', primary: '#36c2f0' }),
  sand: deriveTheme('sand', { bg: '#f7efe1', primary: '#c46b2d' }),
};

/** More themes, or other colors for 'light' and 'dark'. Called before anything is shown. */
export const addThemes = (list: { [name: string]: Theme }) => {
  Object.assign(themes, list);
  loaded = null;
};

const saved = () => {
  const name = storage.get(AppKeys.theme);
  return name && (name === 'system' || themes[name]) ? name : 'system';
};
// the saved one is read when it is first needed, not when this module is loaded: on the web the storage of
// lupine.native.core/web may be imported after this module
let loaded: string | null = null;
// the window of a browser (none in an app); the app's types have no DOM
const page: any = typeof (globalThis as any).window === 'object' ? (globalThis as any).window : undefined;
const [chosen, setChosen] = createSignal<string | null>(null);
const pref = (): string => chosen() ?? (loaded ??= saved());
/** 'system' or the name of a theme. While the server renders a page: of that request (its cookie). */
export const themePref = (): string => (serverRequest() ? saved() : pref());
/** save: false to only show a theme (a preview), the saved choice stays */
export const setThemePref = (name: string, save = true) => {
  setChosen(name);
  if (save) storage.set(AppKeys.theme, name);
  // a page of lupine.web follows (when it has that theme): its CSS variables
  if (page && typeof page.CustomEvent === 'function') page.dispatchEvent(new page.CustomEvent('lupine-theme-pref', { detail: name }));
};


// themes may be replaced: equal names, other colors
// the server: the system's of the cookie (light without it)
const systemDark = () => {
  const request = serverRequest();
  return request ? request.cookie(AppKeys.colorScheme) === 'dark' : windowInfo().dark;
};
const current = () => themes[themePref() === 'system' ? (systemDark() ? 'dark' : 'light') : themePref()];
// and the other way: the theme of a page of lupine.web (its updateTheme), when there is one of that name here
if (page && typeof page.addEventListener === 'function')
  page.addEventListener('updateTheme', (e: any) => {
    const name = e?.detail;
    // (the page shows its theme again on every page: nothing when it is the one shown here, e.g. 'system'). The system's
    // light or dark from the browser itself: windowInfo has it only once a native view was made, maybe after this
    if (typeof name !== 'string' || !themes[name]) return;
    // only a theme that the page saved (its cookie): a page without themes, or without the one chosen here, shows its
    // default ('light') after every load, which is not a choice (it replaced the saved theme)
    const cookie = new RegExp(`(?:^|;\\s*)${AppKeys.theme}=([^;]*)`).exec(page.document?.cookie || '');
    if (!cookie || decodeURIComponent(cookie[1]) !== name) return;
    const now = untrack(pref);
    const shown = now !== 'system' ? now : typeof page.matchMedia === 'function' && page.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    if (name !== shown) setChosen(name);
  });
const themeMemo = createMemo(current);
export const theme = (): Theme => (serverRequest() ? current() : themeMemo());
/** A color of the current theme, as a function: style={{ color: col('text') }} */
export const col = (name: keyof ThemeColors) => () => theme().c[name];
/** Called once, in the app's root. */
export const syncAppearance = () => setAppearance(theme().mode);
