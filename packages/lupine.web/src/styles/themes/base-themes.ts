import { ThemesProps } from '../../models/theme-props';
import { darkThemes } from './dark-themes';
import { lightThemes } from './light-themes';

export const baseThemes: ThemesProps = {
  light: lightThemes,
  dark: darkThemes,
  // another theme of your own is a background and its text: deriveWebTheme('sepia', { bg: '#f4ecd8', text: '#5b4636' })
};
