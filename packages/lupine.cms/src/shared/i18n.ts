// The texts of the CMS (the designer, the blocks, the flow steps, the pages a visitor sees) in other languages. The code
// has a key and the English text; a language is a file of the keys and their translations (groups may nest), added
// with addCmsTexts. A key that a language does not have shows the English text. Keys and languages are found with the
// case ignored ('pages.deleteName' is 'pages.deletename', zh-CN is zh-cn).
//
//   T('pages.deleteName', 'Delete {name}?', { name })                    // the designer
//   cmsText('site.noSuchPage', 'There is no such page.', lang)           // the pages
//   label: L('blocks.gap', 'Gap')                                        // labels of blocks and flow steps (labelOf)
//   addCmsTexts('fr', { pages: { deleteName: 'Supprimer {name} ?' }, site: { noSuchPage: "Cette page n'existe pas." } });
//
// Chinese comes with the package: i18n/zh-site.ts (what visitors see) and i18n/zh-designer.ts (the designer). Another
// language: a copy of both, translated (the English of each key is beside it).
import type { I18nText } from './model';
import { zhSite } from '../i18n/zh-site';

/** keys to texts; a group of keys may nest ({ pages: { deleteName: '…' } } is 'pages.deleteName') */
export type CmsTexts = { [key: string]: string | CmsTexts };

// language -> 'group.name' -> text, both in lower case
const texts: { [lang: string]: { [key: string]: string } } = {};

const code = (lang: string) => (lang || 'en').toLowerCase();
const flatten = (more: CmsTexts, prefix: string, out: { [key: string]: string }) => {
  for (const k in more) {
    const v = more[k];
    if (typeof v === 'string') out[(prefix + k).toLowerCase()] = v;
    else if (v) flatten(v, `${prefix}${k}.`, out);
  }
};

/** texts of a language ('ja', 'zh', 'pt-br'); more of them are added to those it has, the same key replaces one */
export const addCmsTexts = (lang: string, more: CmsTexts) => flatten(more, '', (texts[code(lang)] ||= {}));

/** the languages that have texts, English first */
export const cmsLanguages = (): string[] => ['en', ...Object.keys(texts).filter((l) => l !== 'en')];

/** the text of a key in a language (else in its base language: zh for zh-cn), else the English one; {name} is params.name */
export const cmsText = (key: string, english: string, lang: string, params?: { [name: string]: unknown }): string => {
  const l = code(lang);
  const k = key.toLowerCase();
  const s = texts[l]?.[k] ?? texts[l.split('-')[0]]?.[k] ?? english;
  return params ? s.replace(/\{(\w+)\}/g, (all, k) => (params[k] === undefined ? all : String(params[k]))) : s;
};

/** a label (of a block, a field, a flow step) with its key: labelOf shows it in the language */
export const L = (key: string, english: string): I18nText => ({ $key: key, en: english });

/** a text of the code (L(key, english)): { $key, en } */
export const isCodeText = (v: unknown): v is { $key: string; en?: string } =>
  !!v && typeof v === 'object' && !Array.isArray(v) && typeof (v as any).$key === 'string';

/** a value with the texts of the code (defaults of blocks) as texts of the page, one in each of the languages */
export const localized = <V,>(v: V, langs: readonly string[]): V => {
  if (isCodeText(v)) {
    const out: { [lang: string]: string } = {};
    for (const l of langs) out[l] = cmsText(v.$key, v.en ?? '', l);
    return out as V;
  }
  if (Array.isArray(v)) return v.map((x) => localized(x, langs)) as V;
  if (v && typeof v === 'object') {
    const out: { [key: string]: unknown } = {};
    for (const k of Object.keys(v)) out[k] = localized((v as any)[k], langs);
    return out as V;
  }
  return v;
};

addCmsTexts('zh', zhSite);
