import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addLnTexts,
  addTexts,
  blendColor,
  canonicalLanguage,
  contrastText,
  defaultThemes,
  deriveTheme,
  hasText,
  hexToRgb,
  isRtlLanguage,
  lang,
  languageName,
  languages,
  lnJa,
  lnZhHans,
  matchLanguage,
  rgbToHex,
  setLang,
  setLanguagePlatform,
  setLanguages,
  t,
  tr,
  withAlpha,
} from './index';

let saved: string | null = null;
let system = 'en-US';
setLanguagePlatform({ saved: () => saved, save: (code) => void (saved = code), system: () => system });

test('canonicalLanguage', () => {
  assert.equal(canonicalLanguage('zh-CN'), 'zh-hans');
  assert.equal(canonicalLanguage('zh_cn'), 'zh-hans');
  assert.equal(canonicalLanguage('zh-Hans-CN'), 'zh-hans');
  assert.equal(canonicalLanguage('zh-TW'), 'zh-hant');
  assert.equal(canonicalLanguage('zh-HK'), 'zh-hant');
  assert.equal(canonicalLanguage('zh'), 'zh');
  assert.equal(canonicalLanguage('pt-BR'), 'pt-br');
  assert.equal(canonicalLanguage('nb'), 'no');
  assert.equal(canonicalLanguage('tl'), 'fil');
});

test('matchLanguage', () => {
  const codes = ['en', 'zh-Hans', 'zh-Hant', 'pt-BR', 'ja'];
  assert.equal(matchLanguage('zh-CN', codes), 'zh-Hans');
  assert.equal(matchLanguage('zh-TW', codes), 'zh-Hant');
  assert.equal(matchLanguage('zh', codes), 'zh-Hans');
  assert.equal(matchLanguage('pt-PT', codes), 'pt-BR');
  assert.equal(matchLanguage('en-GB', codes), 'en');
  assert.equal(matchLanguage('fr', codes), undefined);
  assert.equal(matchLanguage('zh-TW', ['en', 'zh-CN']), 'zh-CN');
});

test('languageName, isRtlLanguage', () => {
  assert.equal(languageName('ja'), '日本語');
  assert.equal(languageName('zh-CN'), '简体中文');
  assert.equal(languageName('xx'), 'xx');
  assert.equal(isRtlLanguage('ar-EG'), true);
  assert.equal(isRtlLanguage('en'), false);
});

test('texts: English in the code, nested and flat, fallbacks, params', () => {
  addTexts('zh-CN', { home: { title: '首页', hello: '你好，{name}' } });
  addTexts('zh-Hans', { menu: { open: '打开' } });
  addTexts('pt', { home: { title: 'Início' } });
  addTexts('en', { 'home.renamed': 'Renamed' });
  setLanguages(['en', 'zh-Hans', { code: 'pt-BR', name: 'Português' }]);
  assert.deepEqual(languages, [
    { code: 'en', name: 'English' },
    { code: 'zh-Hans', name: '简体中文' },
    { code: 'pt-BR', name: 'Português' },
  ]);
  // the system's: en-US
  assert.equal(lang(), 'en');
  assert.equal(t('home.hello', 'Hello, {name}', { name: 'Ann' }), 'Hello, Ann');
  assert.equal(t('menu.open', 'Open'), 'Open');
  // an English text of addTexts is over that of the code
  assert.equal(t('home.renamed', 'Old name'), 'Renamed');

  const title = tr('home.title', 'Home');
  assert.equal(title(), 'Home');
  setLang('zh-Hans');
  assert.equal(saved, 'zh-Hans');
  // zh-CN and zh-Hans are one language
  assert.equal(title(), '首页');
  assert.equal(t('menu.open', 'Open'), '打开');
  // not translated: English
  assert.equal(t('home.only', 'English only'), 'English only');
  // for now only (a tool in its own language): the choice kept stays
  setLang('pt-BR', { keep: false });
  assert.equal(lang(), 'pt-BR');
  assert.equal(saved, 'zh-Hans');
  setLang('zh-Hans');
  // a missing param stays
  assert.equal(t('home.hello', 'Hello, {name}'), '你好，{name}');
  assert.equal(hasText('home.title'), true);
  assert.equal(hasText('home.only'), false);

  // pt-BR: of the base language pt
  setLang('pt-BR');
  assert.equal(t('home.title', 'Home'), 'Início');
});

test('the language at the start: saved, else the system', () => {
  saved = null;
  system = 'zh-TW';
  setLanguages(['en', 'zh-Hans']);
  assert.equal(lang(), 'zh-Hans');
  system = 'fr-FR';
  setLanguages(['en', 'zh-Hans']);
  assert.equal(lang(), 'en');
  saved = 'zh-Hans';
  setLanguages(['en', 'zh-Hans']);
  assert.equal(lang(), 'zh-Hans');
});

test('the language of a request that a server renders', () => {
  setLanguages(['en', 'zh-Hans', 'ja']);
  const g = globalThis as any;
  let store: any;
  g.__SSR_ALS_PROPS__ = { getStore: () => store };
  try {
    store = { renderPageProps: {}, req: { headers: { 'accept-language': 'fr-FR,ja;q=0.8,en;q=0.5' } }, requestContext: {} };
    assert.equal(lang(), 'ja');
    // kept for the request
    store.req.headers['accept-language'] = 'en';
    assert.equal(lang(), 'ja');
    store = { renderPageProps: {}, req: { headers: { 'accept-language': 'ja' } }, requestContext: { serverCookies: { get: () => 'zh-CN' } } };
    assert.equal(lang(), 'zh-Hans');
  } finally {
    delete g.__SSR_ALS_PROPS__;
  }
});

test('the texts of the controls', () => {
  addLnTexts({ 'zh-Hans': lnZhHans, ja: lnJa });
  setLanguages(['en', 'ja', 'zh-Hans']);
  setLang('ja');
  assert.equal(t('ln.cancel', 'Cancel'), 'キャンセル');
  assert.equal(t('ln.tooShort', 'At least {n} characters', { n: 3 }), '3 文字以上');
  // the same texts (those that the controls have: lupine.native.components)
  assert.deepEqual(Object.keys(lnJa.ln).sort(), Object.keys(lnZhHans.ln).sort());
});

test('colors', () => {
  assert.deepEqual(hexToRgb('#1677ff'), { r: 22, g: 119, b: 255, a: 1 });
  assert.deepEqual(hexToRgb('#fff'), { r: 255, g: 255, b: 255, a: 1 });
  assert.equal(hexToRgb('#00000080').a.toFixed(2), '0.50');
  assert.equal(rgbToHex({ r: 255, g: 0, b: 16 }), '#ff0010');
  assert.equal(blendColor('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(blendColor('#000000', '#ffffff', 0.1, 0.5), '#1a1a1a80');
  assert.equal(withAlpha('#ffffff', 0), '#ffffff00');
  assert.equal(contrastText('#000000'), '#ffffff');
  assert.equal(contrastText('#ffffff'), '#111111');
});

test('themes', () => {
  assert.equal(defaultThemes.light.c.bg, '#ffffff');
  assert.equal(defaultThemes.dark.mode, 'dark');
  const sepia = deriveTheme('sepia', { bg: '#f4ecd8', text: '#5b4636' });
  assert.equal(sepia.mode, 'light');
  assert.equal(sepia.c.text, '#5b4636');
  assert.equal(sepia.c.border, blendColor('#f4ecd8', '#5b4636', 0.2));
  const night = deriveTheme('night', { bg: '#101418', primary: '#36c2f0' });
  assert.equal(night.mode, 'dark');
  assert.equal(night.c.link, '#36c2f0');
  // every color of light is there
  assert.deepEqual(Object.keys(sepia.c).sort(), Object.keys(defaultThemes.light.c).sort());
});
