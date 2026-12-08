import { lang, languages, setLang, t, tr } from './i18n';
import { ActionSheet } from './overlay';
import { setThemePref, themePref, themes } from './theme';
import { Row, Str } from './ui';
import * as icons from 'lupine.core/icons';

// The theme and the language: a sheet to choose, and the rows of a settings page.

/** system, light, dark, and the others by their name (ocean -> Ocean) */
export const themeLabel = (name: string) =>
  name === 'system' ? t('ln.themeSystem', 'System') : name === 'light' ? t('ln.themeLight', 'Light') : name === 'dark' ? t('ln.themeDark', 'Dark') : name.charAt(0).toUpperCase() + name.slice(1);

/** a sheet with 'system' and the themes (names: some of them); returns the one chosen (null: closed) */
export const pickTheme = async (o: { title?: string; names?: string[] } = {}) => {
  const names = ['system', ...(o.names || Object.keys(themes))];
  const v = await ActionSheet.select({ title: o.title || t('ln.theme', 'Theme'), selected: themePref(), options: names.map((n) => ({ label: themeLabel(n), value: n })) });
  if (v) setThemePref(v);
  return v;
};

/** a sheet with the languages of the app (setLanguages); returns the one chosen (null: closed) */
export const pickLanguage = async (o: { title?: string } = {}) => {
  const v = await ActionSheet.select({ title: o.title || t('ln.language', 'Language'), selected: lang(), options: languages.map((l) => ({ label: l.name, value: l.code })) });
  if (v) setLang(v);
  return v;
};

/** a row of a settings page: the theme now, and a sheet to change it */
export const ThemeRow = (p: { label?: Str; names?: string[]; testID?: string }) => (
  <Row label={p.label || tr('ln.theme', 'Theme')} value={() => themeLabel(themePref())} icon={icons.palette} iconColor='#5856D6' onPress={() => void pickTheme({ names: p.names })} testID={p.testID || 'theme-row'} />
);

/** a row of a settings page: the language now, and a sheet to change it */
export const LanguageRow = (p: { label?: Str; testID?: string }) => (
  <Row label={p.label || tr('ln.language', 'Language')} value={() => languages.find((l) => l.code === lang())?.name ?? lang()} icon={icons.languages} iconColor='#007AFF' onPress={() => void pickLanguage()} testID={p.testID || 'language-row'} />
);
