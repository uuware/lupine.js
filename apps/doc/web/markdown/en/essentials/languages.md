---
title: Languages
---

# Languages

Texts in several languages are part of `lupine.core`, the same for web pages and apps. The English text is in the code; the other languages are added.

```tsx
// texts.ts: imported once, before anything is shown
import { addTexts, setLanguages } from 'lupine.web'; // in apps: 'lupine.native.components'

addTexts('zh-CN', {
  home: { title: '首页', hello: '你好，{name}' },
});
setLanguages([
  { code: 'en', name: 'English' },
  { code: 'zh-CN', name: '简体中文' },
]);
```

```tsx
import { t, tr } from 'lupine.web';

const Home = (props: { name: string }) => (
  <section>
    <h1>{tr('home.title', 'Home')}</h1>
    <p>{tr('home.hello', 'Hello, {name}', { name: props.name })}</p>
  </section>
);

console.log(t('home.title', 'Home')); // the text now: "Home" or "首页"
```

| Function | Meaning |
| --- | --- |
| `t(key, english, params?)` | the text now, in the current language; `{name}` is replaced by `params.name` |
| `tr(key, english, params?)` | the same as a function, for JSX and props: it follows the language |
| `addTexts(code, texts)` | texts of a language: groups (`{ home: { title: '...' } }`), deeper groups, or keys with dots (`{ 'home.title': '...' }`). More calls add to them; the same key again replaces the text |
| `setLanguages(list)` | the languages to choose from: codes (`'en'`) or `{ code, name }`. The first one is the fallback. Call it once, before anything is shown |
| `lang()` | the current language, one of `setLanguages` (a signal) |
| `setLang(code)` | the user's choice: kept, and every `tr` follows; `setLang(code, { keep: false })`: for now only (a tool in its own language, such as an admin, without changing the language the site remembers) |
| `languages` | `[{ code, name }]` of `setLanguages`, for a picker |
| `hasText(key, code?)` | is there a text for the key in this language |
| `languageNames`, `languageName(code)` | names of languages in their own language: `'简体中文'`, `'日本語'` ... |
| `matchLanguage(tag, codes)` | the best of `codes` for a tag such as `zh-TW` or `pt` |

A text is looked up in the current language, then its base language (`pt` for `pt-BR`), then the first language of `setLanguages`, then `addTexts('en', ...)`, and at last the English text in the code. `zh-CN`, `zh-SG` and `zh-Hans` are the same language; `zh-TW`, `zh-HK` and `zh-Hant` are the other one.

Use `tr` in JSX: `{t(...)}` is read once and doesn't change with the language (see [Signals](signals)).

## How the language is chosen

1. What the user chose with `setLang`.
2. Otherwise the language of the system: the browser's `navigator.language` on the web, the setting of the device in apps.
3. The best match among the codes of `setLanguages`; if none fits, the first one.

| | Where the choice is kept | The system's language |
| --- | --- | --- |
| web page (`lupine.web`) | the cookie `lang` | `navigator.language` |
| app (`lupine.native.components`) | `storage` (on the web: the same cookie) | `language()` of `lupine.native.core` |
| page rendered on the server | the cookie `lang` of the request | the `Accept-Language` header |

The server renders each page in the language of its request, so the HTML that arrives is already right. In apps, import the texts functions from `lupine.native.components`: it tells `lupine.core` where an app keeps the choice.

## A language picker

On the web:

```tsx
import { lang, languages, setLang } from 'lupine.web';

const LanguageSelect = () => (
  <select onChange={(e: any) => setLang(e.target.value)}>
    {languages.map((l) => (
      <option value={l.code} selected={() => lang() === l.code}>
        {l.name}
      </option>
    ))}
  </select>
);
```

In an app, with an action sheet:

```tsx
import { ActionSheet, lang, languages, Row, setLang, t, tr } from 'lupine.native.components';

const pickLang = async () => {
  const v = await ActionSheet.select({ title: t('settings.language', 'Language'), selected: lang(), options: languages.map((l) => ({ label: l.name, value: l.code })) });
  if (v) setLang(v);
};

const LanguageRow = () => (
  <Row label={tr('settings.language', 'Language')} value={() => languages.find((l) => l.code === lang())!.name} onPress={pickLang} />
);
```

## The texts of the components

The components of `lupine.native.components` have their texts (OK, Cancel, Search, the months ...) in the group `ln`, with English in the code. Chinese and Japanese come with the package; add them when your app offers those languages:

```ts
import { addLnTexts, lnJa, lnZhHans } from 'lupine.native.components';

addLnTexts({ 'zh-Hans': lnZhHans, ja: lnJa });
```

Other languages: `addTexts('de', { ln: { ok: 'OK', cancel: 'Abbrechen' } })`, with the keys of `lnZhHans`.

## Keeping texts in files

The templates keep one file per language and add them in `app/src/shell/texts.ts`:

```ts
// app/src/shell/locales/zh-CN.ts
export const zhCN = {
  nav: { notes: '笔记', settings: '设置' },
  notes: { empty: '还没有笔记' },
};
```

```ts
// app/src/shell/texts.ts, imported first in app.tsx
import { addLnTexts, addTexts, lnZhHans, setLanguages } from 'lupine.native.components';
import { zhCN } from './locales/zh-CN';

addTexts('zh-CN', zhCN);
addLnTexts({ 'zh-Hans': lnZhHans });
setLanguages([
  { code: 'en', name: 'English' },
  { code: 'zh-CN', name: '简体中文' },
]);
```

There is no English file: English is in the code (`t('notes.empty', 'No notes yet')`).

`isRtlLanguage(code)` tells whether a language is written from right to left (Arabic, Hebrew, Persian, Urdu).
