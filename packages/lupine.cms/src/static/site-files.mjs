// The pages of a site as files, for hosts without a server (GitHub Pages, any static host): each page as the server
// renders it (search engines see the text), the script of the site, the media of the pages, and the pages as data
// (cms-pages.json), so that the site goes on from page to page in the browser. The pages have the folder of the site in
// their addresses (GitHub Pages of a repository: /<repository>).
// Plain JavaScript, so that both use it: the designer (Pages › Export as a static site, a zip) and node
// (bin/lupine-cms.mjs export, files in a folder).

/** the meta tag of a page that is a file: { base }; the app then takes its pages from STATIC_PAGES */
export const STATIC_META = 'lupine-cms-static';
/** <base>/cms-pages.json: the answers of /api/cms/route by their keys (path=%2Fabout), "*" and "*\/<lang>" not found */
export const STATIC_PAGES = 'cms-pages.json';
/** the address of the not-found page (asked for to get it) */
const NOT_EXPORTED = '/__cms-not-exported__';

const MEDIA = /\/api\/cms\/media\/[^"'\\\s)<>&?#]+/g;

/** the address of a path in a language: the default language has no prefix */
export const addressIn = (path, lang, langs) => (lang === langs[0] ? path : `/${lang}${path === '/' ? '' : path}`);
/** '/my-project' from 'my-project/', '' for the top of the site */
export const cleanBase = (v) => {
  const s = String(v || '')
    .trim()
    .replace(/^\/+|\/+$/g, '');
  return s ? `/${s}` : '';
};
/** the key of the answer of an address (as queryOf of render/client.ts) */
export const keyOf = (address) => `path=${encodeURIComponent(address)}`;
const escapeAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** the name of the file of an address of the site: /assets/a.png?t=1 → assets/a.png */
export const fileOf = (url) => {
  const p = url.split(/[?#]/)[0].replace(/^\/+/, '');
  let name = p;
  try {
    name = decodeURIComponent(p);
  } catch {
    // as it is
  }
  // (/x/%2e%2e/%2e%2e/a: a program that unpacks the files would write it beside the folder)
  return isSafeName(name) ? name : '';
};
/** a path inside of the folder it is written to: no .., no drive, no backslash */
export const isSafeName = (name) => !!name && !/[\\:\0]/.test(name) && !name.startsWith('/') && name.split('/').every((s) => s && s !== '.' && s !== '..');
const isFileLink = (url) => url.startsWith('/api/cms/media/') || /\.[a-z0-9]{1,8}$/i.test(url.split(/[?#]/)[0]);
/** the file of a page: /docs → docs/index.html */
export const pageFile = (address) => `${address === '/' ? '' : address.slice(1) + '/'}index.html`;

/**
 * The page as files: the folder in its addresses, the files it needs (added to files), and the meta tag that tells the
 * app that it has no server. The data of the page that the server put into it (meta lupine-cms:) stays as it is.
 */
export const staticHtml = (html, base, files) => {
  const add = (url) => (files.add(url), base + url);
  const out = html
    .split(/(<meta name="lupine-cms:[^>]*>)/)
    .map((part, i) =>
      i % 2
        ? part
        : part
            .replace(
              /(\s(src|href|poster)=")(\/(?!\/)[^"]*)"/g,
              (_all, head, attr, url) => `${head}${attr === 'href' && !isFileLink(url) ? base + url : add(url)}"`
            )
            .replace(/(url\((?:&quot;|&#39;|"|')?)(\/(?!\/)[^)"'&]*)/g, (_all, head, url) => `${head}${add(url)}`)
    )
    .join('');
  return (
    out
      .replace(
        /<head>/i,
        `<head>\n    <meta name="${STATIC_META}" content="${escapeAttr(JSON.stringify({ base }))}" />`
      )
      // files are a finished site: not the reloads of development (NODE_ENV of the env file the server runs with)
      .replace(/(<script id="web-env" type="application\/json">)([\s\S]*?)(<\/script>)/, (all, open, json, close) => {
        try {
          const env = JSON.parse(json);
          if (env.NODE_ENV !== 'development') return all;
          return `${open}${JSON.stringify({ ...env, NODE_ENV: 'production' }).replace(/</g, '\\u003c')}${close}`;
        } catch {
          return all;
        }
      })
  );
};

/** the languages of the site and their default (the first), from an answer of /api/cms/route */
const langsOf = (answer) => (answer?.site?.langs?.length ? answer.site.langs : ['en']);

/**
 * The files of the site.
 * - get(url): the answer of the server to a visitor ({ status, body } or null when it doesn't answer); url starts with /
 * - addresses: the pages (the not-found page of each language is added)
 * - follow(path): also the pages that the pages link to, when this says so (each article of a list); crawl: true for all
 * - langs: the languages of the not-found pages (all of the site without)
 * Returns the files (names in the folder → bytes) and what was left out.
 */
/**
 * The address of the server that was asked (from: its origin, http://127.0.0.1:11080) in the text files of an export
 * (og:url, the origin of the pages' data, which is site.url) made where the files are (to: https://user.github.io/repo,
 * or the base alone). How many files changed.
 */
export const publicAddress = (files, from, to) => {
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  let changed = 0;
  for (const [name, bytes] of files) {
    if (!/\.(html|json|xml|txt|webmanifest)$/.test(name)) continue;
    const text = dec.decode(bytes);
    if (!text.includes(from)) continue;
    files.set(name, enc.encode(text.split(from).join(to)));
    changed++;
  }
  return changed;
};

export const siteFiles = async (o) => {
  const base = cleanBase(o.base);
  const max = o.max || 2000;
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  const say = o.progress || (() => {});
  const json = async (url) => {
    const r = await o.get(url).catch(() => null);
    try {
      return r && r.status === 200 ? JSON.parse(dec.decode(r.body)) : null;
    } catch {
      return null;
    }
  };
  // the languages of the site (the default one is the first)
  const first = await json(`/api/cms/route?${keyOf('/')}`);
  const langs = langsOf(first);
  const chosen = (o.langs?.length ? o.langs : langs).filter((l) => langs.includes(l));
  const out = new Map();
  const files = new Set();
  const data = {};
  const problems = [];
  // the page of an address that wasn't exported: the "not found" page of the site in each language (that of the default
  // language is also 404.html, which GitHub Pages answers unknown addresses with)
  const missing = new Map(chosen.map((l) => [addressIn(NOT_EXPORTED, l, langs), l === langs[0] ? '*' : `*/${l}`]));
  const asked = new Set(o.addresses);
  const all = [...o.addresses, ...missing.keys()];
  const queued = new Set(all);
  for (let i = 0; i < all.length && i < max; i++) {
    const address = all[i];
    const lost = missing.get(address);
    say({ kind: 'page', n: i + 1, all: all.length, name: lost ? `404 ${lost}` : address });
    const key = keyOf(address);
    const route = await json(`/api/cms/route?${key}`);
    if (route?.status !== 'ok') {
      if (asked.has(address) || lost) problems.push(`${address}: ${route?.code || 'no answer'}`);
      continue;
    }
    // a link to an address without a page (crawled): not a page of the site
    if (!lost && route.route?.status !== 200 && !asked.has(address)) continue;
    data[lost || key] = { route: route.route, site: route.site };
    for (const m of JSON.stringify(route.route).match(MEDIA) || []) files.add(m);
    const response = await o.get(address).catch(() => null);
    if (!response || (response.status !== 200 && !lost)) {
      problems.push(`${address}: ${response ? `HTTP ${response.status}` : 'no answer'}`);
      continue;
    }
    if (lost && lost !== '*') continue;
    const page = dec.decode(response.body);
    // the pages that it links to
    if (o.follow && !lost)
      for (const m of page.matchAll(/\shref="(\/[^"?#]*)"/g)) {
        const link = m[1].length > 1 ? m[1].replace(/\/+$/, '') : m[1];
        if (queued.has(link) || isFileLink(link) || /^\/(api|admin)(\/|$)/.test(link)) continue;
        if (o.follow === true || o.follow(link)) {
          queued.add(link);
          all.push(link);
        }
      }
    out.set(lost ? '404.html' : pageFile(address), enc.encode(staticHtml(page, base, files)));
  }
  if (all.length > max) problems.push(`more than ${max} pages: the rest left out`);
  out.set(STATIC_PAGES, enc.encode(JSON.stringify(data)));
  // GitHub Pages: files and folders whose names start with _ are served, too
  out.set('.nojekyll', new Uint8Array(0));
  // the text files at the root that the site keeps (app-ads.txt, .well-known/security.txt …): a page of that name wins
  const root = await json('/api/cms/files');
  const names = (root?.names || []).filter((name) => typeof name === 'string' && !out.has(name) && !name.includes('..'));
  for (const [i, name] of names.entries()) {
    say({ kind: 'file', n: i + 1, all: names.length, name });
    const response = await o.get(`/${name}`).catch(() => null);
    if (response?.status === 200) out.set(name, response.body);
    else problems.push(`/${name}: ${response ? `HTTP ${response.status}` : 'no answer'}`);
  }
  let n = 0;
  for (const url of files) {
    const name = fileOf(url);
    if (!name) {
      if (url.split(/[?#]/)[0].replace(/\/+/g, '')) problems.push(`${url}: not a file of the site`);
      continue;
    }
    if (out.has(name)) continue;
    say({ kind: 'file', n: ++n, all: files.size, name });
    const response = await o.get(url).catch(() => null);
    if (response?.status !== 200) {
      problems.push(`${url}: ${response ? `HTTP ${response.status}` : 'no answer'}`);
      continue;
    }
    out.set(name, response.body);
  }
  return { files: out, problems, langs };
};
