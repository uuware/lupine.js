import { sanitizeUrlAttr } from 'lupine.core/html';

// The html that HEditor shows and edits (reset, setHtml, pasteHTML, the html panel), without what could run: the editor
// is a frame of the page's own origin, so a script or an onerror in an edited text (one that someone else saved)
// would act as the person who edits it. DOMParser makes an inert document: nothing in it runs or loads.

// gone with their content (script, frames, forms, svg/math, and the elements whose content html reads as raw text)
const DROP = new Set([
  'script', 'style', 'link', 'meta', 'base', 'title', 'head', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet',
  'noscript', 'noembed', 'noframes', 'template', 'xmp', 'plaintext', 'svg', 'math', 'form', 'input', 'button', 'select',
  'textarea', 'portal', 'slot',
]);
const URL_ATTRS = new Set(['href', 'src', 'xlink:href', 'action', 'formaction', 'background', 'poster', 'cite', 'longdesc', 'data']);
const BAD_CSS_RE = /expression\s*\(|javascript\s*:|vbscript\s*:|behavior\s*:|-moz-binding/i;

/** a url that can go into a link or picture of the text (not javascript:, vbscript:, data:text/html) */
export const isSafeEditorUrl = (url: string, name = 'href'): boolean => {
  const value = String(url ?? '').trim();
  return value === '#' || sanitizeUrlAttr(value, name) !== '#';
};

/** the html without scripts, frames, forms, on* attributes and urls that run script */
export const cleanEditorHtml = (html: string): string => {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(`<!DOCTYPE html><html><body>${html}</body></html>`, 'text/html');
  for (const el of Array.from(doc.body.querySelectorAll('*'))) {
    if (!el.isConnected) continue; // inside a dropped one
    if (DROP.has(el.localName) || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
      el.remove();
      continue;
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (
        name.startsWith('on') ||
        name === 'srcdoc' ||
        name === 'formaction' ||
        name === 'is' ||
        (URL_ATTRS.has(name) && !isSafeEditorUrl(attr.value, name)) ||
        (name === 'srcset' && /(?:javascript|vbscript)\s*:/i.test(attr.value.replace(/[\u0000- ]+/g, ''))) ||
        (name === 'style' && BAD_CSS_RE.test(attr.value.replace(/\\/g, '')))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  }
  return doc.body.innerHTML;
};
