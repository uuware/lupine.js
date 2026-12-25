import { encodeHtml } from 'lupine.core';
import { evaluate, getPath, template } from './expr';
import { cmsText, isCodeText, localized } from './i18n';
import { I18nText, isBind, isExpr, isI18n, isObject, isTextRef, langKey, langText, Value } from './model';

/** what a value is resolved with: the language (and the default one), the data in scope, the site's texts */
export interface ValueScope {
  lang: string;
  defaultLang: string;
  /** what paths and expressions read: the data of the page, params, item (in a List), state … */
  scope: { [name: string]: unknown };
  texts?: { [key: string]: I18nText };
}

/** a text in the language (the case ignored), else its base language, else the default language, else the first there is */
export const pickText = (t: I18nText, lang: string, defaultLang: string): string => {
  for (const l of [lang, lang.split('-')[0], defaultLang]) {
    const s = langText(t, l);
    if (typeof s === 'string' && s !== '') return s;
  }
  for (const k of Object.keys(t)) if (t[k]) return t[k];
  return '';
};

/**
 * A value that was worked out already (the values a List gives a card): data, so a {{ }} in it is a text (of whoever
 * wrote the record), never worked out again.
 */
export class Settled {
  constructor(public value: unknown) {}
}

/**
 * The value to show: a text in the language, the data of a binding, the result of an expression, a text of the site;
 * strings with {{ }} filled in. Lists and objects are resolved inside. text: a field of text, where an object of
 * language codes is a text even with one language only.
 */
export const resolveValue = (v: Value | undefined, s: ValueScope): unknown => {
  if (v === undefined || v === null) return v;
  if (typeof v === 'string') return template(v, s.scope);
  if (typeof v !== 'object') return v;
  if ((v as unknown) instanceof Settled) {
    const x = (v as unknown as Settled).value;
    return isI18n(x) ? pickText(x, s.lang, s.defaultLang) : x;
  }
  if (Array.isArray(v)) return v.map((x) => resolveValue(x, s));
  if (isBind(v)) return getPath(s.scope, v.$bind);
  if (isExpr(v)) return evaluate(v.$expr, s.scope);
  if (isTextRef(v)) {
    const t = s.texts?.[v.$t];
    return t ? template(pickText(t, s.lang, s.defaultLang), s.scope) : v.$t;
  }
  if (isI18n(v)) return template(pickText(v, s.lang, s.defaultLang), s.scope);
  // a text of the code (the default of a block's field): in the language
  if (isCodeText(v)) return template(cmsText(v.$key, v.en ?? '', s.lang), s.scope);
  if (isObject(v)) {
    const out: { [key: string]: unknown } = {};
    for (const k of Object.keys(v)) out[k] = resolveValue((v as any)[k], s);
    return out;
  }
  return v;
};

/**
 * The values of an object of names (the input of a flow, the arguments of a function), each resolved: its keys are
 * names, never languages ({ who: … } is not a text in the language "who").
 */
export const resolveNamed = (o: { [key: string]: Value } | undefined, s: ValueScope): { [key: string]: unknown } => {
  const out: { [key: string]: unknown } = {};
  if (o && typeof o === 'object' && !Array.isArray(o)) for (const k of Object.keys(o)) out[k] = resolveValue(o[k], s);
  return out;
};

/** a value as a string (empty for nothing) */
export const resolveText = (v: Value | undefined, s: ValueScope): string => {
  const r = resolveValue(v, s);
  // a text in each language from the data (a field of a record): the page's language
  if (isI18n(r)) return pickText(r, s.lang, s.defaultLang);
  return r === undefined || r === null ? '' : typeof r === 'object' ? JSON.stringify(r) : String(r);
};

/** a value in one language for editing: the text of that language only (no fallback) */
export const textIn = (v: Value | undefined, lang: string): string => {
  if (typeof v === 'string') return v;
  if (isI18n(v)) return langText(v as I18nText, lang) ?? '';
  if (isCodeText(v)) return cmsText(v.$key, v.en ?? '', lang);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
};

/** sets the text of one language in a value (a plain string becomes { <lang>: text } when other languages exist) */
export const withText = (v: Value | undefined, lang: string, text: string, defaultLang: string): Value => {
  if (isCodeText(v)) v = localized(v, lang === defaultLang ? [lang] : [defaultLang, lang]);
  if (isI18n(v)) return { ...v, [langKey(v, lang) ?? lang]: text };
  if (typeof v === 'string' && v !== '' && lang !== defaultLang) return { [defaultLang]: v, [lang]: text };
  if (lang !== defaultLang) return { [lang]: text };
  return text;
};

/**
 * The html of an Html block: its own value (a text, or a text in each language), as devadmin wrote it. Never an
 * override of a page or a card, data, an expression or a text of the site, which others change; the values of
 * {{ }} in it are escaped (a parameter of the address, a field of a record are texts, not html).
 */
export const ownHtml = (v: unknown, s: ValueScope): string => {
  const text = typeof v === 'string' ? v : isI18n(v) ? pickText(v, s.lang, s.defaultLang) : '';
  return text.includes('{{') ? text.replace(/\{\{([\s\S]+?)\}\}/g, (_, src: string) => encodeHtml(template(`{{${src}}}`, s.scope))) : text;
};
