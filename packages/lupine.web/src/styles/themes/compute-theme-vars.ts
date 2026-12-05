import { deriveTheme } from 'lupine.core';
import { webThemeVars } from './web-theme';

export interface ComputedThemeVars {
  '--primary-color': string;
  '--primary-bg-color': string;
  '--primary-border-color': string;
  '--primary-border': string;
  '--primary-color-disabled': string;
  '--primary-disabled-opacity': string;
  '--secondary-color': string;
  '--secondary-bg-color': string;
  '--secondary-border-color': string;
  '--secondary-border': string;
  '--activatable-color-normal': string;
  '--activatable-bg-color-normal': string;
  '--activatable-color-hover': string;
  '--activatable-bg-color-hover': string;
  '--activatable-color-selected': string;
  '--activatable-bg-color-selected': string;
}

/**
 * Some of the CSS variables of a theme made from a background and its text. Light or dark: by the background (mode is
 * not needed any more). Use webThemeVars(deriveTheme(...)) or deriveWebTheme for all of them.
 */
export function computeThemeVars(_mode: 'light' | 'dark', primaryBg: string, primaryText: string): ComputedThemeVars {
  const all = webThemeVars(deriveTheme('custom', { bg: primaryBg, text: primaryText })) as any;
  const keys: (keyof ComputedThemeVars)[] = [
    '--primary-color', '--primary-bg-color', '--primary-border-color', '--primary-border', '--primary-color-disabled', '--primary-disabled-opacity',
    '--secondary-color', '--secondary-bg-color', '--secondary-border-color', '--secondary-border',
    '--activatable-color-normal', '--activatable-bg-color-normal', '--activatable-color-hover', '--activatable-bg-color-hover', '--activatable-color-selected', '--activatable-bg-color-selected',
  ];
  return Object.fromEntries(keys.map((k) => [k, all[k]])) as ComputedThemeVars;
}
