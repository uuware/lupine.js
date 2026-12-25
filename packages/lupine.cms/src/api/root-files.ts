// Text files at the root of the site, written in the designer (Site › Settings): app-ads.txt and ads.txt (ad networks
// check them), .well-known/security.txt, the files that search engines and stores ask for to verify a site
// (google1234.html), a robots.txt of one's own (instead of the one the CMS makes). Served by cmsRootRoutes; a static
// export writes them too.

import { ServerResponse } from 'http';
import type { ApiRouter, ServerRequest } from 'lupine.api';
import { getSetting, setSetting } from './store';
import { devFile } from '../shared/root-files';

export interface RootFile {
  /** app-ads.txt, .well-known/security.txt, google1234.html */
  name: string;
  text: string;
}

const KEY = 'files';
/** a name: letters, digits, . _ -; at the root or in .well-known; ends with .txt .html .xml or .json */
export const ROOT_FILE = /^(\.well-known\/)?[A-Za-z0-9][A-Za-z0-9._-]{0,79}\.(txt|html|xml|json)$/;
const TYPES: { [ext: string]: string } = { txt: 'text/plain', html: 'text/html', xml: 'application/xml', json: 'application/json' };
const MAX = 64 * 1024;
const MAX_FILES = 30;

/** what is wrong with the files (null: nothing); code: whoever saves them may write those of devadmin; old: the files now (one of them that doesn't change is fine) */
export const rootFilesProblem = (files: unknown, o: { code?: boolean; old?: RootFile[] } = {}): string | null => {
  if (!Array.isArray(files)) return 'files: a list of { name, text }';
  if (files.length > MAX_FILES) return `${MAX_FILES} files at most`;
  const names = new Set<string>();
  for (const f of files) {
    if (!f || typeof f.name !== 'string' || typeof f.text !== 'string') return 'each file: { name, text }';
    if (!ROOT_FILE.test(f.name) || f.name.includes('..')) return `${f.name}: a name of letters, digits, . _ - that ends with .txt, .html, .xml or .json`;
    if (/^(sitemap\.xml|rss\.xml)$/.test(f.name)) return `${f.name}: the CMS makes it`;
    if (devFile(f.name) && !o.code && !o.old?.some((x) => x.name === f.name && x.text === f.text)) return `${f.name}: only devadmin writes .html and .xml files and the .json files of .well-known`;
    if (f.text.length > MAX) return `${f.name}: 64 KB at most`;
    if (names.has(f.name)) return `${f.name}: twice`;
    names.add(f.name);
  }
  return null;
};

export const getRootFiles = async (): Promise<RootFile[]> => (await getSetting<RootFile[]>(KEY)) || [];
/** the files, all of them (those of devadmin that were there stay when whoever saves may not write them) */
export const saveRootFiles = async (files: RootFile[], o: { code?: boolean } = {}) => {
  const old = await getRootFiles();
  const kept = o.code ? [] : old.filter((f) => devFile(f.name) && !files.some((x) => x.name === f.name));
  const next = [...files.map((f) => ({ name: f.name, text: f.text })), ...kept];
  await setSetting(KEY, next);
  cache = null;
  return next;
};

// the names are looked up for each request of such a path: kept for a few seconds (every process of the server)
let cache: { at: number; files: Map<string, RootFile> } | null = null;
const filesNow = async () => {
  if (cache && Date.now() - cache.at < 5000) return cache.files;
  const files = new Map((await getRootFiles()).map((f) => [f.name, f]));
  cache = { at: Date.now(), files };
  return files;
};

/** the routes: GET /<name> of each file (before the sitemap and robots.txt: a robots.txt of the site wins) */
export const rootFileRoutes = (router: ApiRouter) => {
  router.get('*', async (req: ServerRequest, res: ServerResponse, url?: string) => {
    const name = String(url ?? req.locals.urlWithoutQuery ?? '').split('?')[0].replace(/^\//, '');
    if (!ROOT_FILE.test(name)) return false;
    let file: RootFile | undefined;
    try {
      file = (await filesNow()).get(name);
    } catch {
      return false;
    }
    if (!file) return false;
    const ext = name.slice(name.lastIndexOf('.') + 1);
    // .xml, .txt, .json (anyone who edits the site writes them) never run a script: an .xml file may be XHTML
    const sandbox = ext === 'html' ? {} : { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" };
    res.writeHead(200, { 'Content-Type': `${TYPES[ext]}; charset=utf-8`, 'Cache-Control': 'public, max-age=600', 'X-Content-Type-Options': 'nosniff', ...sandbox });
    res.end(file.text);
    return true;
  });
};
