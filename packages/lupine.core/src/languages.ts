// The names of languages in their own language, for a list to choose from: setLanguages(['en', 'zh-Hans', 'ja']).
// Codes as the stores and browsers use them (BCP 47); zh-CN and zh-Hans are the same language (canonicalLanguage).

export const languageNames: { [code: string]: string } = {
  en: 'English',
  'zh-Hans': '简体中文',
  'zh-Hant': '繁體中文',
  ja: '日本語',
  ko: '한국어',
  de: 'Deutsch',
  fr: 'Français',
  it: 'Italiano',
  es: 'Español',
  'pt-BR': 'Português (Brasil)',
  'pt-PT': 'Português (Portugal)',
  ru: 'Русский',
  tr: 'Türkçe',
  pl: 'Polski',
  nl: 'Nederlands',
  sv: 'Svenska',
  no: 'Norsk',
  da: 'Dansk',
  fi: 'Suomi',
  cs: 'Čeština',
  uk: 'Українська',
  ro: 'Română',
  hu: 'Magyar',
  el: 'Ελληνικά',
  id: 'Bahasa Indonesia',
  vi: 'Tiếng Việt',
  th: 'ไทย',
  ms: 'Bahasa Melayu',
  fil: 'Tagalog',
  hi: 'हिन्दी',
  ar: 'العربية',
  he: 'עברית',
  fa: 'فارسی',
};

/**
 * One spelling for the same language: lower case, '-'; zh-CN, zh-SG, zh-Hans-CN -> zh-hans; zh-TW, zh-HK, zh-MO,
 * zh-Hant -> zh-hant; nb, nn -> no; tl -> fil.
 */
export const canonicalLanguage = (code: string): string => {
  const c = code.trim().replace(/_/g, '-').toLowerCase();
  const [base] = c.split('-');
  if (base === 'zh') return /hant|-tw|-hk|-mo/.test(c) ? 'zh-hant' : c === 'zh' ? 'zh' : 'zh-hans';
  if (base === 'nb' || base === 'nn') return 'no';
  if (base === 'tl') return 'fil';
  return c;
};

/** The name of a language in its own language; the code when it isn't known. */
export const languageName = (code: string): string => {
  const want = canonicalLanguage(code);
  for (const known in languageNames) if (canonicalLanguage(known) === want) return languageNames[known];
  return code;
};

/** Written from right to left (Arabic, Hebrew, Persian, Urdu). */
export const isRtlLanguage = (code: string) => ['ar', 'he', 'fa', 'ur'].includes(canonicalLanguage(code).split('-')[0]);
