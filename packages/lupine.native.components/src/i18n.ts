// Texts in several languages: in lupine.core (lupine.web has the same). Here: where a native app keeps the user's
// choice (storage; on the web a cookie, as before) and the language of the system.
import { language, storage } from 'lupine.native.core';
import { AppKeys, setLanguagePlatform } from 'lupine.core';

setLanguagePlatform({
  saved: () => storage.get(AppKeys.lang),
  save: (code) => storage.set(AppKeys.lang, code),
  system: () => language(),
});

export { addLnTexts, addTexts, hasText, lang, lnJa, lnZhHans, languageName, languageNames, languages, matchLanguage, setLang, setLanguages, t, tr } from 'lupine.core';
export type { LnTexts, Texts, TextTree } from 'lupine.core';
