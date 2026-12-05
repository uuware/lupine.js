import { ThemeProps } from '../../models/theme-props';
import { defaultThemes } from 'lupine.core';
import { webThemeVars } from './web-theme';

// the colors of lupine.core (the same as native apps), as CSS variables
export const lightThemes: ThemeProps = webThemeVars(defaultThemes.light);
