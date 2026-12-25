import { camelToHyphens } from '../camel-to-hyphens';
import { uniqueIdGenerator } from '../unique-id';
import { processStyle } from './css-in-js';

// What the html hosts (dom-host, server-host) do alike with the props of html elements.

/** the ids of css props (class names, <style id="sty-...">) */
export const htmlUniqueId = /* @__PURE__ */ uniqueIdGenerator('l');

/** attributes that are there or not */
export const BOOLEAN_ATTRS = new Set(['disabled', 'checked', 'selected', 'readonly', 'hidden', 'multiple', 'required', 'open', 'autofocus', 'novalidate', 'formnovalidate', 'inert', 'allowfullscreen', 'controls', 'loop', 'muted', 'playsinline', 'reversed', 'default', 'async', 'defer', 'nomodule']);
export const isOn = (value: any) => value !== undefined && value !== null && value !== false && value !== 'false';

export const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

const SAFE_ATTR_NAME_RE = /^[a-zA-Z_:][a-zA-Z0-9_.:-]*$/;
/**
 * A name that can be an attribute: never onclick="..." (a handler is a function: onClick={...}; text in an on*
 * attribute would run as script, e.g. from data). No attribute of html or svg that isn't a handler starts with on.
 */
export const isSafeAttrName = (name: string) => SAFE_ATTR_NAME_RE.test(name) && !/^on/i.test(name);

/** a tag that can go into html (a name from data could close the tag and add attributes) */
const TAG_NAME_RE = /^[a-zA-Z][a-zA-Z0-9-]*(?::[a-zA-Z][a-zA-Z0-9-]*)?$/;
export const checkTagName = (tag: string): string => {
  if (typeof tag !== 'string' || !TAG_NAME_RE.test(tag)) throw new Error(`Not a tag name: ${String(tag).substring(0, 40)}`);
  return tag;
};

const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlinkhref', 'xlink:href', 'data', 'poster', 'ping', 'background']);
// what a page made of data may be: a picture without scripts; as the src of a picture, a sound … also svg, audio, video
const DATA_IMAGE_RE = /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon)[;,]/;
const DATA_MEDIA_RE = /^data:(?:image|audio|video|font)\/[a-z0-9.+-]+[;,]/;
const SAFE_JS_NOOP_RE = /^javascript:void\((?:0)?\);?$/i;
/**
 * javascript: and the like are not followed (javascript:void(0) is), nor pages made of data (data:text/html, an svg, xml:
 * they may run scripts); pictures of data are, and as src or poster also svg, sounds and videos.
 */
export const sanitizeUrlAttr = (value: any, name = 'href'): string | any => {
  if (typeof value !== 'string') return value;
  const normalized = value.replace(/[\u0000- ]+/g, '').toLowerCase();
  if (normalized.startsWith('javascript:') && !SAFE_JS_NOOP_RE.test(normalized)) return '#';
  if (normalized.startsWith('vbscript:')) return '#';
  if (normalized.startsWith('data:') && !(/^(?:src|poster)$/i.test(name) ? DATA_MEDIA_RE : DATA_IMAGE_RE).test(normalized)) return '#';
  return value;
};
export const sanitizeAttr = (name: string, value: any) => (URL_ATTRS.has(name.toLowerCase()) ? sanitizeUrlAttr(value, name) : value);

/** <iframe srcdoc={text}>: text from data would be a page of the site itself, whose scripts have its session */
export const SRCDOC = 'srcdoc: use dangerouslySetSrcdoc={html} (its scripts run as those of the site; with sandbox they have nothing of it)';

const htmlAttrEscapes: Record<string, string> = { '&': '&amp;', '"': '&quot;', "'": '&#39;', '<': '&lt;', '>': '&gt;' };
export const escapeAttr = (value: any) => String(value).replace(/[&"'<>]/g, (ch) => htmlAttrEscapes[ch]);

// numbers without px, as in React
const UNITLESS = new Set(['animationIterationCount', 'aspectRatio', 'borderImageOutset', 'borderImageSlice', 'borderImageWidth', 'boxFlex', 'boxFlexGroup', 'boxOrdinalGroup', 'columnCount', 'columns', 'flex', 'flexGrow', 'flexPositive', 'flexShrink', 'flexNegative', 'flexOrder', 'gridArea', 'gridRow', 'gridRowEnd', 'gridRowSpan', 'gridRowStart', 'gridColumn', 'gridColumnEnd', 'gridColumnSpan', 'gridColumnStart', 'fontWeight', 'lineClamp', 'lineHeight', 'opacity', 'order', 'orphans', 'scale', 'tabSize', 'widows', 'zIndex', 'zoom', 'fillOpacity', 'floodOpacity', 'stopOpacity', 'strokeDasharray', 'strokeDashoffset', 'strokeMiterlimit', 'strokeOpacity', 'strokeWidth']);
/** fontSize -> font-size; --vars stay */
export const cssName = (name: string) => (name.startsWith('--') ? name : camelToHyphens(name));
/** 12 -> 12px, but not for opacity, zIndex ... */
export const cssValue = (name: string, value: string | number | boolean) =>
  typeof value === 'number' && value !== 0 && !UNITLESS.has(name) && !name.startsWith('--') ? `${value}px` : String(value);

/**
 * The css prop: names of global styles (strings) and own styles (objects), or a list of them. Own styles get an id:
 * its class has their rules, and & in class names below stands for the ids.
 */
export const cssOfProp = (value: any): { ids: string[]; css: string } => {
  const list = [value].flat().filter(Boolean);
  const ids: string[] = list.filter((item) => typeof item === 'string');
  const own = list.filter((item) => typeof item === 'object');
  if (!own.length) return { ids, css: '' };
  const id = htmlUniqueId();
  ids.push(id);
  return { ids, css: own.flatMap((item) => processStyle(id, item)).join('') };
};

/** Class names: & becomes each id of the scope (the nearest css prop), and the element's own ids come first. */
export const resolveClass = (value: any, ids: string[] | undefined, scope: string | undefined): string => {
  const text = value === null || value === undefined || value === false ? '' : String(value);
  if (!ids && (!scope || !text.includes('&'))) return text;
  const names = text.split(' ').flatMap((item) => (scope && item.includes('&') ? scope.split(' ').map((id) => item.replace(/&/g, id)) : item));
  return [...new Set([...(ids || []), ...names])].filter(Boolean).join(' ');
};
