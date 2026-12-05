// The colors of the themes of lupine.web and lupine.native: one set of names, light and dark, and themes mixed from a
// background. lupine.native.components uses them as they are (col('text')), lupine.web makes CSS
// variables of them (--primary-color ...). A name is added only when many controls need it.
import { blendColor, contrastText, isDark, withAlpha } from './color';

export const lightColors = {
  primary: '#1677ff',
  onPrimary: '#ffffff',
  primaryBg: '#e8f1ff',
  bg: '#ffffff',
  bgSecondary: '#f2f2f7',
  bgElevated: '#ffffff',
  text: '#1c1c1e',
  textSecondary: '#6b6b70',
  textTertiary: '#9a9aa0',
  textDisabled: '#c4c4c8',
  border: '#d1d1d6',
  separator: '#e5e5ea',
  link: '#1677ff',
  header: '#ffffff',
  headerText: '#1c1c1e',
  tabBar: '#f9f9f9',
  tabActive: '#1677ff',
  tabInactive: '#8e8e93',
  sidebar: '#f7f7f9',
  sidebarText: '#1c1c1e',
  inputBg: '#ffffff',
  inputText: '#1c1c1e',
  inputBorder: '#c7c7cc',
  inputBorderFocus: '#1677ff',
  buttonBg: '#ffffff',
  buttonText: '#1c1c1e',
  buttonBorder: '#c7c7cc',
  hover: '#f0f0f3',
  selected: '#e8f1ff',
  success: '#2e9d4b',
  successBg: '#e7f6ec',
  info: '#1677ff',
  infoBg: '#e8f1ff',
  warning: '#d48806',
  warningBg: '#fff7e6',
  error: '#e5383b',
  errorBg: '#fdecec',
  mask: 'rgba(0,0,0,0.4)',
  shadow: '#000000',
  rowAlt: '#f7f7f9',
};
export type ThemeColors = typeof lightColors;

export const darkColors: ThemeColors = {
  primary: '#4c9bff',
  onPrimary: '#ffffff',
  primaryBg: '#16294a',
  bg: '#000000',
  bgSecondary: '#000000',
  bgElevated: '#1c1c1e',
  text: '#f2f2f7',
  textSecondary: '#a1a1a8',
  textTertiary: '#6e6e74',
  textDisabled: '#48484c',
  border: '#3a3a3c',
  separator: '#2c2c2e',
  link: '#4c9bff',
  header: '#1c1c1e',
  headerText: '#f2f2f7',
  tabBar: '#121212',
  tabActive: '#4c9bff',
  tabInactive: '#8e8e93',
  sidebar: '#141416',
  sidebarText: '#f2f2f7',
  inputBg: '#1c1c1e',
  inputText: '#f2f2f7',
  inputBorder: '#48484c',
  inputBorderFocus: '#4c9bff',
  buttonBg: '#2c2c2e',
  buttonText: '#f2f2f7',
  buttonBorder: '#48484c',
  hover: '#2a2a2d',
  selected: '#16294a',
  success: '#3ccf65',
  successBg: '#11301b',
  info: '#4c9bff',
  infoBg: '#16294a',
  warning: '#f0a020',
  warningBg: '#33260b',
  error: '#ff5a5f',
  errorBg: '#3a1416',
  mask: 'rgba(0,0,0,0.6)',
  shadow: '#000000',
  rowAlt: '#111113',
};

export type ThemeMode = 'light' | 'dark';

/** A theme: its colors and whether it is light or dark (the system's controls, scroll bars, the status bar). */
export interface Theme {
  name: string;
  mode: ThemeMode;
  c: ThemeColors;
}

/**
 * A whole theme from a background, optionally its text and the main color: the other colors are mixed from them.
 * deriveTheme('sepia', { bg: '#f4ecd8', text: '#5b4636' }). Light or dark: by the background.
 */
export const deriveTheme = (name: string, o: { bg: string; text?: string; primary?: string }): Theme => {
  const mode = isDark(o.bg) ? 'dark' : 'light';
  const base = mode === 'dark' ? darkColors : lightColors;
  const text = o.text || contrastText(o.bg, '#f2f2f7', '#1c1c1e');
  const primary = o.primary || base.primary;
  const toward = (t: number) => blendColor(o.bg, text, t);
  const c: ThemeColors = {
    ...base,
    primary,
    primaryBg: blendColor(o.bg, primary, 0.15),
    bg: o.bg,
    bgSecondary: blendColor(o.bg, text, 0.04),
    bgElevated: mode === 'dark' ? blendColor(o.bg, '#ffffff', 0.08) : o.bg,
    text,
    textSecondary: toward(0.6),
    textTertiary: toward(0.42),
    textDisabled: toward(0.25),
    border: toward(0.2),
    separator: toward(0.1),
    link: primary,
    header: o.bg,
    headerText: text,
    tabBar: blendColor(o.bg, text, 0.03),
    tabActive: primary,
    tabInactive: toward(0.45),
    sidebar: blendColor(o.bg, text, 0.03),
    sidebarText: text,
    inputBg: mode === 'dark' ? blendColor(o.bg, '#ffffff', 0.06) : o.bg,
    inputText: text,
    inputBorder: toward(0.25),
    inputBorderFocus: primary,
    buttonBg: blendColor(o.bg, text, 0.05),
    buttonText: text,
    buttonBorder: toward(0.22),
    hover: toward(0.06),
    selected: blendColor(o.bg, primary, 0.15),
    mask: withAlpha('#000000', mode === 'dark' ? 0.6 : 0.4),
    rowAlt: toward(0.03),
  };
  return { name, mode, c };
};

/** light and dark */
export const defaultThemes: { light: Theme; dark: Theme } = {
  light: { name: 'light', mode: 'light', c: lightColors },
  dark: { name: 'dark', mode: 'dark', c: darkColors },
};
