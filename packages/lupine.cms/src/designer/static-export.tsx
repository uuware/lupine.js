/** @jsxImportSource lupine.web */
// Pages of the site as files, for hosts without a server (GitHub Pages, any static host): see static/site-files.mjs.
// Made in the browser of the editor, from the site itself: a zip to put into the folder that the host serves (the same
// as `lupine-cms export` of node does into a folder).

import { createSignal } from 'lupine.web';
import { addressIn, cleanBase, publicAddress, siteFiles } from '../static/site-files.mjs';
import type { PageInfo } from './store';
import { openModal, Row, T, tell } from './ui';
import { makeZip } from './zip';

export { staticHtml } from '../static/site-files.mjs';

const KEEP = 'cms-static-export';

/** the language of a page that is a copy for one language (en:about) */
const langOf = (id: string, langs: string[]) => {
  const m = /^([a-z][a-z0-9-]*):/i.exec(id);
  return m && langs.some((l) => l.toLowerCase() === m[1].toLowerCase()) ? m[1].toLowerCase() : '';
};
const exportable = (x: PageInfo) => x.kind === 'page' && !!x.path && !x.path.includes(':') && x.pub_rev > 0;

export const openStaticExport = (
  pages: PageInfo[],
  site: { langs: string[]; langNames?: { [lang: string]: string } }
) => {
  const langs = site.langs?.length ? site.langs : ['en'];
  const list = pages.filter((x) => x.kind === 'page' && x.path).sort((a, b) => a.path.localeCompare(b.path));
  let kept: { base?: string; langs?: string[]; ids?: string[]; follow?: boolean } = {};
  try {
    kept = JSON.parse(localStorage.getItem(KEEP) || '{}');
  } catch {
    // none
  }
  const [base, setBase] = createSignal(kept.base ?? '');
  const [chosenLangs, setChosenLangs] = createSignal<string[]>(kept.langs?.filter((l) => langs.includes(l)) || langs);
  const [ids, setIds] = createSignal<string[]>(
    kept.ids?.filter((id) => list.some((x) => x.id === id && exportable(x))) || list.filter(exportable).map((x) => x.id)
  );
  const [follow, setFollow] = createSignal(kept.follow ?? true);
  const [progress, setProgress] = createSignal('');
  // pages with parameters (/articles/:id): many pages, those that the chosen pages link to (each article of a list)
  const withParams = pages.filter((x) => x.kind === 'page' && x.path?.includes(':') && x.pub_rev > 0);
  const toggle = (all: string[], v: string) => (all.includes(v) ? all.filter((x) => x !== v) : [...all, v]);

  const run = async () => {
    const folder = cleanBase(base());
    const chosen = list.filter((x) => ids().includes(x.id) && exportable(x));
    if (!chosen.length || !chosenLangs().length) {
      void tell(T('static.nothing', 'Choose pages and languages.'));
      return false;
    }
    localStorage.setItem(KEEP, JSON.stringify({ base: folder, langs: chosenLangs(), ids: ids(), follow: follow() }));
    const linked = follow()
      ? withParams.flatMap((x) =>
          chosenLangs().map(
            (l) =>
              new RegExp(
                `^${addressIn(x.path, l, langs)
                  .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                  .replace(/:[a-z_][a-z0-9_]*/gi, '[^/?#]+')}$`,
                'i'
              )
          )
        )
      : [];
    // the addresses: each page in each language (a copy for one language: in it only)
    const addresses = new Set<string>();
    for (const x of chosen) {
      const own = langOf(x.id, langs);
      for (const l of own ? [own] : chosenLangs())
        if (chosenLangs().includes(l)) addresses.add(addressIn(x.path, l, langs));
    }
    // as a visitor: no cookie of the admin (its theme, its account)
    const get = async (url: string) => {
      const r = await fetch(url, { credentials: 'omit' });
      return { status: r.status, body: new Uint8Array(await r.arrayBuffer()) };
    };
    const { files: out, problems } = await siteFiles({
      get,
      addresses: [...addresses],
      base: folder,
      langs: chosenLangs(),
      follow: linked.length ? (path: string) => linked.some((r) => r.test(path)) : false,
      progress: (p) =>
        setProgress(
          p.kind === 'page'
            ? T('static.page', 'Page {n} of {all}: {address}', { n: p.n, all: p.all, address: p.name })
            : T('static.file', 'File {n} of {all}: {name}', { n: p.n, all: p.all, name: p.name })
        ),
    });
    setProgress('');
    // this site's address in the pages (og:url, the origin of their data): the folder on the host where they will be
    publicAddress(out, location.origin, folder);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(makeZip(out));
    a.download = 'site-files.zip';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    if (problems.length)
      void tell(`${T('static.problems', 'Exported, but these were left out:')}\n${problems.join('\n')}`);
    return true;
  };

  openModal({
    title: T('static.title', 'Export as a static site'),
    wide: true,
    okText: T('static.export', 'Export'),
    ok: run,
    body: () => (
      <div class='cms-static'>
        <div class='cms-hint' style='margin-bottom:10px'>
          {T(
            'static.what',
            'The pages as files for a host without a server, such as GitHub Pages: a zip with an index.html for each page, the script of the site and the media. Put what is in it into the folder that the host serves (GitHub: docs/ of the repository, or a branch gh-pages).'
          )}
        </div>
        <Row
          label={T('static.folder', 'Folder')}
          hint={T(
            'static.folderHint',
            'Where the site is on its host: /<repository> for GitHub Pages of a repository; empty for its own domain or <user>.github.io'
          )}
        >
          <input
            class='cms-input cms-code'
            placeholder='/my-project'
            value={base()}
            onInput={(e: any) => setBase(e.target.value)}
          />
        </Row>
        <Row label={T('static.languages', 'Languages')}>
          <div class='cms-line' style='gap:12px;flex-wrap:wrap'>
            {langs.map((l) => (
              <label class='cms-line' style='gap:4px'>
                <input
                  type='checkbox'
                  checked={() => chosenLangs().includes(l)}
                  onChange={() => setChosenLangs(toggle(chosenLangs(), l))}
                />{' '}
                {site.langNames?.[l] || l}
              </label>
            ))}
          </div>
        </Row>
        <Row
          label={T('static.pages', 'Pages')}
          extra={
            <span style='margin-left:6px'>
              <a class='cms-link' onClick={() => setIds(list.filter(exportable).map((x) => x.id))}>
                {T('static.all', 'all')}
              </a>
              {' · '}
              <a class='cms-link' onClick={() => setIds([])}>
                {T('static.none', 'none')}
              </a>
            </span>
          }
        >
          <div class='cms-static-pages'>
            {list.map((x) => (
              <label
                class='cms-line'
                style='gap:6px'
                title={
                  exportable(x)
                    ? ''
                    : x.pub_rev
                    ? T('static.hasParams', 'An address with parameters: it has many pages')
                    : T('static.notPublished', 'Not published')
                }
              >
                <input
                  type='checkbox'
                  disabled={!exportable(x)}
                  checked={() => ids().includes(x.id)}
                  onChange={() => setIds(toggle(ids(), x.id))}
                />
                <span class='cms-code'>{x.path}</span>
                <span class='cms-hint'>{x.title || x.id}</span>
              </label>
            ))}
          </div>
        </Row>
        <label class='cms-line' style='gap:6px;margin-top:6px'>
          <input type='checkbox' checked={follow} onChange={() => setFollow(!follow())} />
          {T('static.follow', 'Also the pages with parameters that these pages link to (each article of a list)')}
        </label>
        <div class='cms-hint' style='margin-top:8px'>
          {T(
            'static.serverOnly',
            'Forms, sign-in and lists that change need the server: on the files they show what they showed at the export, and sending does not work.'
          )}
        </div>
        <div class='cms-hint' style='margin-top:6px;color:var(--cms-blue)'>
          {progress}
        </div>
      </div>
    ),
  });
};
