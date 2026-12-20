/**
 * What search engines read: /sitemap.xml (the published pages that everybody may see, in each language, and the pages
 * of records that ask for it: PageDoc.sitemap), /rss.xml (the newest records of SiteInfo.rss) and /robots.txt. The CMS
 * serves them under /api/cms; cmsSeoRoutes() puts them at the root of the site too (the app's root router).
 */
import { pluginRoutes } from './plugins';
import { rootFileRoutes } from './root-files';
import type { ApiRouter, ServerRequest } from 'lupine.api';
import type { ServerResponse } from 'http';
import { I18nText, isObject, PageDoc, SiteInfo } from '../shared/model';
import { pickText } from '../shared/values';
import { plainText } from '../shared/expr';
import { getSite, publishedSet } from './store';
import { getCollection, listRecords } from './collections';
import { originOf } from './route';

/** pages that are not for search engines (unless their sitemap says so) */
const NOT_LISTED = new Set(['404', '403', 'login', 'register', 'account', 'forgot', 'reset']);
const MAX_URLS = 20000;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const textOf = (v: I18nText | string | undefined, site: SiteInfo, lang = site.langs[0]) => (v === undefined ? '' : typeof v === 'string' ? v : pickText(v, lang, site.langs[0]) || '');
/** a path in a language: the default one has none in front, the others theirs (/en/about) */
const inLang = (path: string, lang: string, site: SiteInfo) => (lang === site.langs[0] ? path : path === '/' ? `/${lang}` : `/${lang}${path}`);
/** /q/:id with a record's values (each part as text; a part without a value: no address) */
const fill = (path: string, record: { [k: string]: unknown }) => {
  let missing = false;
  const out = path.replace(/:([a-zA-Z_][a-zA-Z0-9_]*)/g, (_, k: string) => {
    const v = record[k];
    if (v === undefined || v === null || v === '') missing = true;
    return encodeURIComponent(String(v ?? ''));
  });
  return missing ? '' : out;
};
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '');

const pagesOf = async () => [...(await publishedSet()).docs.entries()].filter(([key, p]) => !key.includes(':') && p.kind === 'page' && p.path) as [string, PageDoc][];

export const sitemapXml = async (req: ServerRequest) => {
  const site = await getSite();
  const origin = originOf(req);
  const urls: { loc: string; lastmod?: string }[] = [];
  const add = (path: string, lastmod?: string) => {
    if (urls.length >= MAX_URLS) return;
    for (const lang of site.langs) urls.push({ loc: origin + inLang(path, lang, site), lastmod });
  };
  for (const [id, p] of await pagesOf()) {
    const closed = !!(p.access?.login || p.access?.roles?.length);
    if (p.sitemap === false || closed || p.adminMenu) continue;
    if (!p.path!.includes(':')) {
      if (!NOT_LISTED.has(id)) add(p.path!);
      continue;
    }
    // the page of each record (what a visitor may see of them)
    const s = p.sitemap;
    if (!s || typeof s !== 'object') continue;
    const def = await getCollection(s.collection);
    if (!def) continue;
    const limit = Math.min(Math.max(Number(s.limit) || 1000, 1), 5000);
    const r = await listRecords(def, { filter: s.filter, sort: ['-updated_at'], limit }, { user: null }).catch(() => ({ items: [] as unknown[] }));
    for (const rec of r.items as { [k: string]: unknown }[]) {
      const path = fill(p.path!, rec);
      if (path) add(path, day(rec.updated_at));
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>\n`;
};

/** a text for a feed: Markdown made plain, at most n characters */
const plain = (v: unknown, n = 400) => plainText(v, n);

export const rssXml = async (req: ServerRequest): Promise<string | null> => {
  const site = await getSite();
  const f = site.rss;
  if (!f) return null;
  const def = await getCollection(f.collection);
  if (!def) return null;
  const origin = originOf(req);
  const lang = site.langs[0];
  const limit = Math.min(Math.max(Number(f.limit) || 30, 1), 100);
  const dateField = f.dateField || 'created_at';
  const r = await listRecords(def, { filter: f.filter, sort: [`-${dateField}`], limit }, { user: null }).catch(() => ({ items: [] as unknown[] }));
  const items = (r.items as { [k: string]: unknown }[]).map((rec) => {
    const link = origin + fill(f.link.replace(/\{(\w+)\}/g, ':$1'), rec);
    const title = rec[f.titleField];
    const when = new Date(String(rec[dateField] ?? rec.created_at ?? ''));
    return [
      '    <item>',
      `      <title>${esc(typeof title === 'object' && title ? textOf(title as I18nText, site, lang) : String(title ?? ''))}</title>`,
      `      <link>${esc(link)}</link>`,
      `      <guid isPermaLink="true">${esc(link)}</guid>`,
      f.textField ? `      <description>${esc(plain(isObject(rec[f.textField]) ? textOf(rec[f.textField] as I18nText, site, lang) : rec[f.textField]))}</description>` : '',
      Number.isNaN(when.getTime()) ? '' : `      <pubDate>${when.toUTCString()}</pubDate>`,
      '    </item>',
    ].filter(Boolean).join('\n');
  });
  const title = textOf(f.title, site, lang) || textOf(site.name, site, lang) || 'Feed';
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${esc(title)}</title>
    <link>${esc(origin + '/')}</link>
    <description>${esc(textOf(f.description, site, lang) || title)}</description>
    <language>${esc(lang)}</language>
${items.join('\n')}
  </channel>
</rss>
`;
};

export const robotsTxt = (req: ServerRequest) => `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nSitemap: ${originOf(req)}/sitemap.xml\n`;

const send = (res: ServerResponse, type: string, body: string) => {
  res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'public, max-age=600' });
  res.end(body);
  return true;
};
/** the routes: /sitemap.xml, /rss.xml, /robots.txt */
type Handler = (req: ServerRequest, res: ServerResponse) => Promise<boolean>;
export const seoRoutes = (r: ApiRouter, wrap: (h: Handler) => Handler = (h) => h) => {
  r.get('/sitemap.xml', wrap(async (req, res) => send(res, 'application/xml', await sitemapXml(req))));
  r.get('/rss.xml', wrap(async (req, res) => {
    const xml = await rssXml(req);
    if (xml === null) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('No feed (SiteInfo.rss).');
      return true;
    }
    return send(res, 'application/rss+xml', xml);
  }));
  r.get('/robots.txt', wrap(async (req, res) => send(res, 'text/plain', robotsTxt(req))));
};

/** for the app's root router: the sitemap, the feed and robots.txt at the root of the site */
export const cmsSeoRoutes = (router: ApiRouter) => seoRoutes(router);

/**
 * For the app's root router, first (before its /api routes and the files of the site): the routes of the plugins
 * (definePlugin), the text files of the site (Site › Settings: app-ads.txt …), the sitemap, the feed and robots.txt.
 */
export const cmsRootRoutes = (router: ApiRouter) => {
  pluginRoutes(router);
  rootFileRoutes(router);
  seoRoutes(router);
};
