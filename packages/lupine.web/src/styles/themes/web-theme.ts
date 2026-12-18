import { ThemeProps } from '../../models/theme-props';
import { blendColor, deriveTheme, Theme } from 'lupine.core';
import { sharedThemes } from './shared-themes';

/**
 * The CSS variables of a page (--primary-color ...) from a theme of lupine.core, the colors that native apps have,
 * too. Any theme: webThemeVars(deriveTheme('sepia', { bg: '#f4ecd8', text: '#5b4636' })), then bindTheme.
 */
export const webThemeVars = (theme: Theme): ThemeProps => {
  const { c, mode } = theme;
  const dark = mode === 'dark';
  const mix = (t: number) => blendColor(c.bg, c.text, t);
  // the background of a notice with --notice-color-with-bg on it
  const solid = (color: string) => (dark ? blendColor(color, '#000000', 0.5) : color);
  const button = (t: number) => `linear-gradient(to bottom, ${c.buttonBg} 0%, ${blendColor(c.buttonBg, c.text, t)} 74%, ${blendColor(c.buttonBg, c.text, t * 1.8)} 100%)`;
  return {
    ...sharedThemes,
    '--theme-name': theme.name,
    // light or dark: color-scheme: var(--color-scheme) gives the controls of the browser (select, checkbox, scroll
    // bars, date pickers) the colors of the theme
    '--color-scheme': dark ? 'dark' : 'light',

    '--scrollbar-bg': mix(0.16),
    '--scrollbar-thumb-bg': mix(0.4),
    '--scrollbar-active-thumb-bg': mix(0.5),

    '--primary-color': c.text,
    '--primary-color-disabled': c.textDisabled,
    '--primary-bg-color': c.bg,
    '--primary-border-color': c.border,
    '--primary-border': '1px solid var(--primary-border-color)',
    '--primary-opacity': dark ? '0.5' : 'unset',
    '--primary-disabled-opacity': dark ? '0.7' : '0.5',
    '--primary-accent-color': c.primary, // radio and checkbox
    '--primary-bg-gradient': dark
      ? `linear-gradient(165deg, ${blendColor(c.bg, '#ffffff', 0.09)} 0%, ${c.bg} 60%, ${c.bg} 100%)`
      : `linear-gradient(165deg, ${c.bg} 0%, ${c.bg} 60%, ${mix(0.07)} 100%)`,

    '--secondary-color': c.textSecondary,
    // cards, panels: a background apart from that of the page
    '--secondary-bg-color': dark ? c.bgElevated : c.bgSecondary,
    '--secondary-border-color': c.separator,
    '--secondary-border': '1px solid var(--secondary-border-color)',

    // menus, tabs, sidebars
    '--activatable-color-normal': 'var(--primary-color)',
    '--activatable-bg-color-normal': 'var(--primary-bg-color)',
    '--activatable-color-hover': c.text,
    '--activatable-bg-color-hover': c.hover,
    '--activatable-color-selected': c.text,
    '--activatable-bg-color-selected': c.selected,
    '--menu-font-size': '1rem',
    '--menubar-color': '#eeeeee',
    '--menubar-bg-color': '#000000',
    '--menubar-sub-bg-color': '#f9f9f9',
    '--sidebar-color': c.sidebarText,
    '--sidebar-bg-color': c.sidebar,
    '--sidebar-border': `1px solid ${c.separator}`,

    '--row-bg-color1': c.bg,
    '--row-bg-color2': c.rowAlt,
    '--row-1-bg-color': c.bg,
    '--row-2-bg-color': c.rowAlt,
    '--row-hover-bg-color': c.hover,

    '--success-color': c.success,
    '--info-color': c.info,
    '--warning-color': c.warning,
    '--error-color': c.error,
    '--success-bg-color': solid(c.success),
    '--info-bg-color': solid(c.info),
    '--warning-bg-color': solid(c.warning),
    '--error-bg-color': solid(c.error),
    '--notice-color-with-bg': dark ? '#ececec' : '#ffffff',

    '--cover-mask-bg-color': c.mask,
    '--cover-bg-color': dark ? c.bgElevated : mix(0.04),
    // dropdown menus
    '--cover-box-shadow': dark ? '1px 1px 4px #c6c6c6' : '3px 3px 8px #767676',
    // big blocks
    '--cover-box-shadow-around': dark ? '#ffffff 0 0 6px 1px' : '#000000 2px 4px 20px 1px',

    // input, checkbox, radio box, select
    '--input-color': c.inputText,
    '--input-bg-color': c.inputBg,
    '--input-box-shadow': '0px 0px 0px #000000, 1px 1px 0px 0px #50505045',
    '--input-border-focus': `1px solid ${c.inputBorderFocus}`,

    '--button-color': c.buttonText,
    '--button-bg': button(0.035),
    '--button-bg-hover': button(0.09),
    '--button-border': `1px solid ${c.buttonBorder}`,
    '--button-box-shadow': dark ? 'unset' : '1px 1px 1px #00000085, 0px 1px 0px 2px #0705053b',

    '--header-color': c.headerText,
    '--header-bg-color': c.header,

    // setting sections
    '--ss-group-color': 'var(--primary-color)',
    '--ss-group-bg-color': mix(0.1),
    '--ss-row-btn-color': '#eee',
    '--ss-row-btn-bg-color': dark ? '#262626' : '#333',
    '--ss-row-btn-warn-color': 'red',
    '--mobile-header-shadow': dark ? '0px -1px 4px 1px #848484' : '0 4px 4px var(--primary-border-color)',
  };
};

/** CSS variables of a theme made from a background and its text (deriveTheme of lupine.core). */
export const deriveWebTheme = (name: string, o: { bg: string; text?: string; primary?: string }): ThemeProps => webThemeVars(deriveTheme(name, o));
