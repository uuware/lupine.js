// The title and the meta tags of a page, for lupine.web and lupine.native alike. While the server of lupine.api renders
// the page: into that page (the store of the request: the server shares the code between requests). In a browser: the
// document. Elsewhere what the platform registered (setPageMetaTarget: the window of a desktop app; lupine.web puts the
// title of a page where it keeps it, so that its router doesn't put the default back).

interface RequestContext {
  pageTitle?: string;
  metaData?: { [key: string]: string };
}
const requestContext = (): RequestContext | undefined => {
  const als = (globalThis as any).__SSR_ALS_PROPS__;
  return als && typeof als.getStore === 'function' ? als.getStore()?.requestContext : undefined;
};

export interface PageMetaTarget {
  title?(title: string): void;
  meta?(name: string, content: string | undefined, property: boolean): void;
}
let target: PageMetaTarget = {};
/** where setTitle / setMeta go outside of the server (the platform: lupine.native.core, lupine.web) */
export const setPageMetaTarget = (more: PageMetaTarget) => {
  target = { ...target, ...more };
};

// (no DOM types here: lupine.core is also built for the native platforms)
const doc = (): any => (globalThis as any).document;

/** The title: of the browser's tab and of the page that the server renders, of the window of a desktop app. */
export const setTitle = (title: string) => {
  const context = requestContext();
  if (context) context.pageTitle = title;
  else if (target.title) target.title(title);
  else if (doc()) doc().title = title;
};

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * A meta tag of the page, as setTitle: setMeta('description', '...'), setMeta('og:title', '...') (og:*, article:* ... are properties),
 * setMeta('http-equiv:refresh', '5'). undefined removes it.
 */
export const setMeta = (name: string, content: string | undefined) => {
  const equiv = name.startsWith('http-equiv:');
  const attribute = equiv ? 'http-equiv' : /^(og|article|book|profile|music|video|fb):/.test(name) ? 'property' : 'name';
  const key = equiv ? name.slice(11) : name;
  const context = requestContext();
  if (context) {
    const data = (context.metaData = context.metaData || {});
    const id = `${attribute}:${key}`;
    if (content === undefined) delete data[id];
    else data[id] = `<meta ${attribute}="${escape(key)}" content="${escape(content)}">`;
  } else if (target.meta) target.meta(key, content, attribute === 'property');
  else if (doc()) {
    const d = doc();
    let tag = d.head.querySelector(`meta[${attribute}="${key.replace(/["\\]/g, '\\$&')}"]`);
    if (content === undefined) return void tag?.remove();
    if (!tag) {
      tag = d.createElement('meta');
      tag.setAttribute(attribute, key);
      d.head.appendChild(tag);
    }
    tag.setAttribute('content', content);
  }
};
