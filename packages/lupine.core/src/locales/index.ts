import { addTexts } from '../i18n';

/**
 * The texts of the controls (group ln) in another language; English is in the controls (t('ln.cancel', 'Cancel')).
 * Chinese and Japanese are here: addLnTexts({ 'zh-Hans': lnZhHans, ja: lnJa }), only in an app that adds them.
 */
export type LnTexts = { ln: { [name: string]: string } };

export { zhHans as lnZhHans } from './zh-Hans';
export { ja as lnJa } from './ja';

/** The languages of the controls that the app adds: addLnTexts({ 'zh-Hans': lnZhHans, ja: lnJa }), or its own ones. */
export const addLnTexts = (more: { [code: string]: LnTexts }) => {
  for (const code in more) addTexts(code, more[code]);
};
