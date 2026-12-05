import { ThemesProps } from '../../models/theme-props';
import { darkThemes } from './dark-themes';
import { lightThemes } from './light-themes';
import { deriveWebTheme } from './web-theme';

export const baseThemes: ThemesProps = {
  light: lightThemes,
  dark: darkThemes,
  // another theme is a background and its text
  lightGreen: deriveWebTheme('lightGreen', { bg: '#e6f7ea', text: '#26332a' }),
};
