// Code modules (Site › Code modules, devadmin): html with its scripts (an ad, a map, the widget of another site) and
// the parameters it takes. A page (the block Code module) only names a module, its version and the values: whoever
// makes pages uses what devadmin wrote, and never writes code.
//
// The values go into the html by where they stand ({{ name }}): in a text and in a quoted attribute they are escaped, an
// address must be one (never javascript:), and in a script, a style, an event attribute or an attribute without quotes
// there is no {{ }} at all: a script asks for them (lupineModule().props). That is checked when a version is saved, and
// again each time a module is shown (fillModule): the same parser, and each value against its parameter.
//
// A version never changes once it is saved. A page keeps the version it was made with; devadmin may have another version
// stand in for one that went wrong (replacedBy), or switch it off.

import { encodeHtml } from 'lupine.core';
import type { FieldDef } from '../blocks/registry';
import { isObject, Value } from './model';

export type ModuleFieldType = 'text' | 'longtext' | 'plain' | 'number' | 'switch' | 'select' | 'color' | 'image' | 'link';
export const MODULE_FIELD_TYPES: ModuleFieldType[] = ['text', 'longtext', 'plain', 'number', 'switch', 'select', 'color', 'image', 'link'];
export interface ModuleField extends Pick<FieldDef, 'name' | 'label' | 'hint' | 'default' | 'options' | 'min' | 'max'> {
  type: ModuleFieldType;
  /** nothing is shown without it */
  required?: boolean;
  /** text, plain: the whole value is like this (a regular expression): ^[0-9]{6,12}$ */
  pattern?: string;
}
/** a module as devadmin writes it */
export interface CodeModuleDef {
  /** a-z 0-9 - (ad-banner) */
  id: string;
  label?: string;
  hint?: string;
  fields?: ModuleField[];
  html: string;
  /** room kept while it comes (an ad: 90) */
  minHeight?: number;
}
export interface CodeModuleVersion extends CodeModuleDef {
  version: number;
  /** another version is shown in its place */
  replacedBy?: number;
  /** not shown any more */
  off?: boolean;
  created_at?: string;
  created_by?: string;
}
/** what a page has: the prop module of the block Code module */
export interface CodeModuleRef {
  id: string;
  v: number;
  values?: { [name: string]: Value };
}
/** what the web page gets of a module (by '<id>@<v>' as the page names it) */
export type CodeModuleShown = Pick<CodeModuleDef, 'fields' | 'html' | 'minHeight'>;
export const moduleKey = (r: { id: string; v: number }) => `${r.id}@${r.v}`;
export const refOf = (v: unknown): CodeModuleRef | undefined =>
  isObject(v) && typeof v.id === 'string' && MODULE_ID.test(v.id) && Number.isInteger(v.v) && v.v > 0 ? (v as CodeModuleRef) : undefined;

export const MODULE_ID = /^[a-z][a-z0-9-]{0,39}$/;
export const MODULE_HTML_MAX = 200_000;
const FIELD_NAME = /^[A-Za-z_]\w{0,39}$/;
/** the longest value of a text without max */
const TEXT_MAX = 5000;

// ---- where a {{ name }} stands

type Place = 'text' | 'attr' | 'url' | 'urlPart';
export type Piece = string | { name: string; place: Place };
export class ModuleError extends Error {}

/** what is in them is not html: no {{ }} */
const RAW = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript', 'plaintext', 'template']);
/** elements that load or change what runs: their attributes take none either (data- ones do) */
const LOADS = new Set(['script', 'style', 'link', 'base', 'meta', 'object', 'embed', 'applet', 'param', 'set', 'animate', 'animatetransform', 'animatemotion', 'foreignobject']);
const URLS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'background', 'cite', 'data', 'xlink:href', 'longdesc', 'usemap', 'manifest', 'icon']);
/** addresses in a list, html or css as a value */
const NEVER = new Set(['srcdoc', 'srcset', 'imagesrcset', 'style', 'ping', 'is']);

/**
 * The html in pieces: its text, and each {{ name }} with where it stands. Throws a ModuleError (what is wrong, for
 * whoever writes it) when one stands where a value could become code. It reads html as a browser does: tags, quoted and
 * unquoted attributes, comments, and the elements whose content isn't html.
 */
export const parseModuleHtml = (html: string): Piece[] => {
  const out: Piece[] = [];
  let kept = 0;
  let i = 0;
  let raw = '';
  const at = () => `line ${html.slice(0, i).split('\n').length}`;
  const fail = (message: string): never => {
    throw new ModuleError(`${at()}: ${message}`);
  };
  const askInstead = 'a script asks for its values: const { props } = lupineModule();';
  /** the {{ name }} at i, or '' */
  const hole = () => {
    if (!html.startsWith('{{', i)) return '';
    const m = /^\{\{\s*([^{}]*?)\s*\}\}/.exec(html.slice(i, i + 200));
    if (!m || !FIELD_NAME.test(m[1])) return fail('{{ }} takes the name of a parameter: {{ title }}');
    return m[1];
  };
  const take = (name: string, place: Place) => {
    if (i > kept) out.push(html.slice(kept, i));
    out.push({ name, place });
    i = kept = html.indexOf('}}', i) + 2;
  };
  while (i < html.length) {
    if (raw) {
      // until its end tag
      const end = new RegExp(`</${raw}(?=[\\s/>]|$)`, 'i').exec(html.slice(i));
      const stop = end ? i + end.index : html.length;
      const h = html.indexOf('{{', i);
      if (h >= 0 && h < stop) {
        i = h;
        fail(raw === 'script' ? `no {{ }} in a script: ${askInstead}` : `no {{ }} in <${raw}>`);
      }
      if (!end) fail(`<${raw}> has no end`);
      i = stop;
      raw = '';
      continue;
    }
    if (html[i] === '{' && html[i + 1] === '{') {
      // (a value after < would name the tag)
      if (/<\/?$/.test(html.slice(Math.max(0, i - 2), i))) fail('no {{ }} right after <');
      take(hole(), 'text');
      continue;
    }
    if (html[i] !== '<') {
      i++;
      continue;
    }
    if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i + 4);
      const stop = end < 0 ? html.length : end + 3;
      if (html.slice(i, stop).includes('{{')) fail('no {{ }} in a comment');
      if (end < 0) fail('a comment has no end');
      i = stop;
      continue;
    }
    const tag = /^<(\/?)([A-Za-z][^\s/>]*)/.exec(html.slice(i, i + 200));
    if (!tag) {
      // <! … >, <? … >: a comment to a browser
      if (/^<[!?/]/.test(html.slice(i, i + 2))) {
        const end = html.indexOf('>', i);
        if (end < 0) fail('a tag has no end');
        if (html.slice(i, end).includes('{{')) fail('no {{ }} here');
        i = end + 1;
      } else i++;
      continue;
    }
    const name = tag[2].toLowerCase();
    if (name.includes('{{')) fail('no {{ }} in the name of a tag');
    i += tag[0].length;
    // its attributes
    for (;;) {
      while (/[\s/]/.test(html[i] || '')) i++;
      if (i >= html.length) fail(`<${name}> has no end`);
      if (html[i] === '>') {
        i++;
        break;
      }
      const a = /^[^\s/>][^\s/>=]*/.exec(html.slice(i))![0];
      if (a.includes('{{')) fail('no {{ }} in the name of an attribute');
      const attr = a.toLowerCase();
      i += a.length;
      while (/\s/.test(html[i] || '')) i++;
      if (html[i] !== '=') continue;
      i++;
      while (/\s/.test(html[i] || '')) i++;
      const quote = html[i];
      if (quote !== '"' && quote !== "'") {
        const v = /^[^\s>]*/.exec(html.slice(i))![0];
        if (v.includes('{{')) fail(`${attr}: a value with {{ }} stands in quotes`);
        i += v.length;
        continue;
      }
      i++;
      const start = i;
      const end = html.indexOf(quote, i);
      if (end < 0) fail(`${attr}: the quote has no end`);
      for (;;) {
        const h = html.indexOf('{{', i);
        if (h < 0 || h >= end) break;
        i = h;
        const isData = /^(data|aria)-/.test(attr) || attr === 'id' || attr === 'class';
        if (/^on/.test(attr)) fail(`no {{ }} in ${attr}: ${askInstead}`);
        if (NEVER.has(attr) || attr.includes('style')) fail(`no {{ }} in ${attr}: ${askInstead}`);
        if (LOADS.has(name) && !isData) fail(`no {{ }} in ${attr} of <${name}>`);
        const p = hole();
        // the start of an address decides where it goes; later a value is one part of it
        take(p, URLS.has(attr) ? (html.slice(start, i).trim() === '' ? 'url' : 'urlPart') : 'attr');
        if (i > end) fail(`${attr}: the quote ends inside {{ }}`);
      }
      i = end + 1;
    }
    if (!tag[1] && RAW.has(name)) raw = name;
  }
  if (kept < html.length) out.push(html.slice(kept));
  return out;
};

// ---- the values

/** an address that a page may point to: http(s), mail, telephone, or of the site; '' otherwise */
const safeAddress = (v: string): string => {
  const s = v.trim();
  // (a browser leaves out tabs and line breaks, and takes \ as /)
  if (/[\u0000-\u001f\\]/.test(s) || /^\/\//.test(s)) return '';
  if (/^(https?:\/\/|mailto:|tel:)/i.test(s) || /^[/#?]/.test(s)) return s;
  // without a scheme: a path beside the page
  return /^[A-Za-z0-9._~%-]+(?=[/?#]|$)/.test(s) && !/^[^/?#]*:/.test(s) ? s : '';
};

const patterns = new Map<string, RegExp | null>();
const patternOf = (p: string) => {
  if (!patterns.has(p)) {
    try {
      patterns.set(p, new RegExp(`^(?:${p})$`, 'u'));
    } catch {
      patterns.set(p, null);
    }
  }
  return patterns.get(p)!;
};

/** a value as its parameter takes it: { value } or { error } (what is wrong) */
export const moduleValue = (f: ModuleField, v: unknown): { value: string | number | boolean | null } | { error: string } => {
  if (v === undefined || v === null || v === '') return f.required && f.type !== 'switch' ? { error: 'is needed' } : { value: f.type === 'switch' ? false : null };
  if (f.type === 'switch') return { value: v === true || v === 1 || v === 'true' };
  if (typeof v === 'object') return { error: 'is not a text' };
  if (f.type === 'number') {
    const n = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(n) || (typeof f.min === 'number' && n < f.min) || (typeof f.max === 'number' && n > f.max)) return { error: 'is not a number it takes' };
    return { value: n };
  }
  const s = String(v);
  if (s.length > (typeof f.max !== 'number' ? TEXT_MAX : Math.min(f.max, MODULE_HTML_MAX))) return { error: 'is too long' };
  if (f.type === 'select') return (f.options || []).some((o) => String(o.value) === s) ? { value: s } : { error: 'is not one of the choices' };
  if (f.type === 'color') return /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d\s.,%/]{5,40}\))$/i.test(s) ? { value: s } : { error: 'is not a color' };
  if (f.type === 'image' || f.type === 'link') return safeAddress(s) ? { value: safeAddress(s) } : { error: 'is not an address' };
  if (f.pattern) {
    const re = patternOf(f.pattern);
    if (!re || !re.test(s)) return { error: 'is not as it must be' };
  }
  return { value: s };
};

export type ModuleProps = { [name: string]: string | number | boolean | null };
/** the values that a module gets, each as its parameter takes it (its default otherwise); throws when one it needs is missing */
export const moduleProps = (fields: ModuleField[] | undefined, values: { [name: string]: unknown }): ModuleProps => {
  const out: ModuleProps = {};
  for (const f of fields || []) {
    let r = moduleValue(f, Object.prototype.hasOwnProperty.call(values, f.name) ? values[f.name] : undefined);
    const given = !('error' in r) && r.value !== null;
    if (!given && f.default !== undefined && f.default !== '') r = moduleValue(f, f.default);
    if ('error' in r) {
      if (f.required) throw new ModuleError(`${f.name} ${r.error}`);
      out[f.name] = null;
    } else out[f.name] = r.value;
  }
  return out;
};

const parsed = new Map<string, Piece[]>();
/** the html of a module with its values, each made right for where it stands; throws a ModuleError (then nothing is shown) */
export const fillModule = (m: CodeModuleShown, props: ModuleProps): string => {
  let pieces = parsed.get(m.html);
  if (!pieces) {
    pieces = parseModuleHtml(m.html);
    if (parsed.size > 100) parsed.clear();
    parsed.set(m.html, pieces);
  }
  return pieces
    .map((p) => {
      if (typeof p === 'string') return p;
      const v = props[p.name];
      const s = v === null || v === undefined ? '' : String(v);
      if (p.place === 'url') return encodeHtml(safeAddress(s));
      if (p.place === 'urlPart') return encodeHtml(encodeURIComponent(s));
      return encodeHtml(s);
    })
    .join('');
};

// ---- the checks

/** what is wrong with a module (nothing: '') */
export const codeModuleProblem = (m: unknown): string => {
  if (!isObject(m)) return 'Not a module.';
  if (typeof m.id !== 'string' || !MODULE_ID.test(m.id)) return 'The id: a-z 0-9 - (40 at most), a letter first.';
  if (typeof m.html !== 'string' || !m.html.trim()) return 'The html is empty.';
  if (m.html.length > MODULE_HTML_MAX) return `The html is longer than ${MODULE_HTML_MAX} characters.`;
  if (m.minHeight !== undefined && (typeof m.minHeight !== 'number' || m.minHeight < 0)) return 'minHeight: a number.';
  const names = new Set<string>();
  if (m.fields !== undefined) {
    if (!Array.isArray(m.fields) || m.fields.length > 50) return 'The parameters: a list (50 at most).';
    for (const f of m.fields as ModuleField[]) {
      if (!isObject(f) || typeof f.name !== 'string' || !FIELD_NAME.test(f.name)) return 'A parameter has no name (a-z A-Z 0-9 _).';
      if (names.has(f.name)) return `The parameter ${f.name} is there twice.`;
      names.add(f.name);
      if (!MODULE_FIELD_TYPES.includes(f.type)) return `The parameter ${f.name}: its kind is one of ${MODULE_FIELD_TYPES.join(', ')}.`;
      if (f.type === 'select' && (!Array.isArray(f.options) || !f.options.length)) return `The parameter ${f.name}: its choices.`;
      if (f.pattern !== undefined && f.pattern !== '' && (typeof f.pattern !== 'string' || !patternOf(f.pattern))) return `The parameter ${f.name}: the pattern is not a regular expression.`;
      if (f.default !== undefined && f.default !== '' && !isObject(f.default)) {
        const r = moduleValue(f, f.default);
        if ('error' in r) return `The parameter ${f.name}: its default ${r.error}.`;
      }
    }
  }
  try {
    for (const p of parseModuleHtml(m.html)) if (typeof p !== 'string' && !names.has(p.name)) return `{{ ${p.name} }}: there is no such parameter.`;
  } catch (e: any) {
    return `The html, ${e?.message || e}`;
  }
  return '';
};
