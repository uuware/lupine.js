/** @jsxImportSource lupine.web */
// The site in one file: export (the parts chosen) and import (checked first; what is there kept, or replaced when
// asked). Media files go up one by one (the server takes at most a few MB at once), the rest in one request.

import { createSignal, onMount } from 'lupine.web';
import type { BundleItem, BundlePart, BundleResult, CmsBundle } from '../shared/bundle';
import { bundleProblem } from '../shared/bundle';
import { call } from './store';
import { designerLang, panelCss, T } from './ui';

const PARTS: [BundlePart, string][] = [
  ['site', 'Settings and texts of the site'],
  ['pages', 'Pages, frames, global blocks'],
  ['collections', 'Collections (their fields and rules)'],
  ['records', 'Records of the collections'],
  ['flows', 'Flows'],
  ['media', 'Media files'],
];
const KIND: { [k: string]: string } = { site: 'Site', page: 'Page', collection: 'Collection', records: 'Records', flow: 'Flow', media: 'Media' };
const ACTION: { [k: string]: [string, string] } = { add: ['New', '#1a7f37'], replace: ['Replaced', '#9a6700'], keep: ['Kept', '#6b7280'], error: ['Error', '#d1242f'] };
/** the notes of the server that are not errors (draft, the collection has records …): translated as texts of the designer */
const NOTE: { [message: string]: string } = { draft: 'bundle.note.draft', 'the collection has records': 'bundle.note.hasRecords', 'what is missing (texts, colors)': 'bundle.note.missing' };
const noteOf = (m: string | undefined) => (m && NOTE[m] ? T(NOTE[m], m) : m || '');
/** what one request may carry (the server takes 5 MB) */
const REQUEST_MAX = 4.5 * 1024 * 1024;

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 1024 * 1024 ? 2 : 1)} MB`;

export const CmsBundlePanel = () => {
  const [counts, setCounts] = createSignal<{ [k: string]: string }>({});
  const parts = new Set<BundlePart>(['site', 'pages', 'collections', 'flows']);
  const [file, setFile] = createSignal<{ name: string; bundle: CmsBundle } | null>(null);
  const [replace, setReplace] = createSignal(false);
  const [result, setResult] = createSignal<BundleResult | null>(null);
  const [busy, setBusy] = createSignal('');
  const [error, setError] = createSignal('');

  onMount(async () => {
    const [p, c, f, m] = await Promise.all([call('admin/pages'), call('admin/collections'), call('admin/flows'), call('admin/media')]);
    const cs: any[] = c.collections || [];
    const files: any[] = m.files || [];
    setCounts({
      pages: String((p.pages || []).length),
      collections: String(cs.length),
      records: String(cs.reduce((n, x) => n + Math.max(0, x.count || 0), 0)),
      flows: String((f.flows || []).length),
      media: `${files.length}, ${mb(files.reduce((n, x) => n + (x.size || 0), 0))}`,
    });
  });

  const download = () => {
    // a download (Content-Disposition): the page stays; not a link, which the router would take
    location.href = `/api/cms/admin/bundle?parts=${[...parts].join(',')}`;
  };

  /** the check (write false) or the import: the media files first, one by one */
  const run = async (write: boolean) => {
    const f = file();
    if (!f) return;
    setError('');
    const { media, ...rest } = f.bundle;
    const names = (media || []).map((x) => ({ name: x.name, data: '' }));
    const restSize = JSON.stringify(rest).length;
    if (restSize > REQUEST_MAX) return setError(T('bundle.theFileWithoutMedia', 'The file (without media) is {size}, more than one request takes: export it in parts (records alone, say)', { size: mb(restSize) }));
    const items: BundleItem[] = [];
    if (write && media?.length) {
      for (let i = 0; i < media.length; i++) {
        const x = media[i];
        setBusy(T('bundle.mediaIN', 'Media {i} / {n}', { i: i + 1, n: media.length }));
        const bytes = Uint8Array.from(atob(x.data || ''), (ch) => ch.charCodeAt(0));
        if (bytes.length > REQUEST_MAX) {
          items.push({ kind: 'media', name: x.name, action: 'error', message: T('bundle.tooBig', 'Too big') });
          continue;
        }
        const r = await fetch(`/api/cms/admin/media/put?name=${encodeURIComponent(x.name)}`, { method: 'POST', credentials: 'include', body: bytes })
          .then((x) => x.json())
          .catch(() => ({ status: 'error', message: 'offline' }));
        items.push({ kind: 'media', name: x.name, action: r.status !== 'ok' ? 'error' : r.exists ? 'keep' : 'add', message: r.status !== 'ok' ? r.message : undefined });
      }
    }
    setBusy(write ? T('bundle.importing', 'Importing…') : T('bundle.checking', 'Checking…'));
    const r = await call('admin/bundle/import', { bundle: write ? rest : { ...rest, media: names }, replace: replace(), write });
    setBusy('');
    if (r.status !== 'ok') return setError(r.message || r.code);
    setResult({ written: write, items: [...items, ...r.result.items] });
    if (write) setFile(null);
  };

  const pick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.onchange = async () => {
      const f = input.files?.[0];
      input.remove();
      if (!f) return;
      setResult(null);
      setError('');
      let bundle: CmsBundle;
      try {
        bundle = JSON.parse(await f.text());
      } catch {
        return setError(T('bundle.notAJsonFile', 'Not a JSON file'));
      }
      const problem = bundleProblem(bundle);
      if (problem) return setError(problem);
      setFile({ name: f.name, bundle });
      await run(false);
    };
    input.click();
  };

  const Summary = (q: { r: BundleResult }) => {
    const n = (a: string) => q.r.items.filter((i) => i.action === a).length;
    const counts = { add: n('add'), replace: n('replace'), keep: n('keep'), error: n('error') };
    return (
      <div style='font-weight:600;margin:8px 0 4px'>
        {q.r.written
          ? T('bundle.importedAddNewReplace', 'Imported: {add} new, {replace} replaced, {keep} kept', counts) + (n('error') ? T('bundle.errorErrors', ', {error} errors', counts) : '')
          : T('bundle.theImportWouldAdd', 'The import would: add {add}, replace {replace}, keep {keep}', counts) + (n('error') ? T('bundle.errorWithErrorsAre', '; {error} with errors are left out', counts) : '')}
      </div>
    );
  };

  return (
    <div css={panelCss} class='cms-bundle' style='padding:12px 16px;max-width:900px'>
      <h3 style='margin:0 0 6px'>{T('bundle.export', 'Export')}</h3>
      <div class='cms-hint' style='margin-bottom:6px'>
        {T('bundle.theWholeSiteIn', 'The whole site in one file, to import on another server or into a new app. Accounts, keys of webhooks, the logs of runs and old versions are not in it.')}
      </div>
      <div style='display:flex;flex-direction:column;gap:4px;margin-bottom:8px'>
        {PARTS.map(([k, en]) => (
          <label class='cms-line'>
            <input type='checkbox' class={`cms-part-${k}`} checked={parts.has(k)} onChange={(e: any) => (e.target.checked ? parts.add(k) : parts.delete(k))} />
            {T(`bundle.part.${k}`, en)}
            <span class='cms-hint'>{() => (counts()[k] ? `（${counts()[k]}）` : '')}</span>
          </label>
        ))}
      </div>
      <button class='cms-btn primary cms-export' onClick={download}>{T('bundle.downloadTheFile', 'Download the file')}</button>

      <h3 style='margin:20px 0 6px'>{T('bundle.import', 'Import')}</h3>
      <div class='cms-hint' style='margin-bottom:6px'>
        {T('bundle.checkedFirstWhatHappens', 'Checked first: what happens to each thing is listed; written when you confirm. Records go only into collections that have none (with their ids, so references stay right).')}
      </div>
      <div class='cms-line' style='gap:8px;flex-wrap:wrap'>
        <button class='cms-btn cms-import-pick' onClick={pick}>{T('bundle.chooseAFile', 'Choose a file…')}</button>
        <span class='cms-code'>{() => file()?.name || ''}</span>
        <label class='cms-line'>
          <input type='checkbox' class='cms-import-replace' onChange={(e: any) => (setReplace(e.target.checked), file() && !result()?.written ? void run(false) : undefined)} />
          {T('bundle.replaceWhatHasThe', 'Replace what has the same name (otherwise kept)')}
        </label>
        <span class='cms-grow'></span>
        <button class='cms-btn primary cms-import-go' disabled={() => !file() || !!busy() || !result() || result()!.written} onClick={() => void run(true)}>{T('bundle.import', 'Import')}</button>
      </div>
      <div class='cms-hint'>{busy}</div>
      <div class='cms-error'>{error}</div>
      {() => {
        const r = result();
        if (!r) return null;
        return (
          <div class='cms-import-result'>
            <Summary r={r} />
            <table class='cms-table' style='width:100%;font-size:12px'>
              <tr>
                <th style='text-align:left'>{T('bundle.kind', 'Kind')}</th>
                <th style='text-align:left'>{T('bundle.name', 'Name')}</th>
                <th style='text-align:left'>{T('bundle.result', 'Result')}</th>
                <th style='text-align:left'>{T('bundle.note', 'Note')}</th>
              </tr>
              {r.items.map((i) => (
                <tr>
                  <td>{KIND[i.kind] ? T(`bundle.kind.${i.kind}`, KIND[i.kind]) : i.kind}</td>
                  <td class='cms-code'>{i.name}</td>
                  <td style={`color:${ACTION[i.action]?.[1] || '#333'};font-weight:600`}>{ACTION[i.action] ? T(`bundle.action.${i.action}`, ACTION[i.action][0]) : i.action}</td>
                  <td class={i.action === 'error' ? 'cms-error' : 'cms-hint'}>{[i.count !== undefined ? T('bundle.nRecords', '{n} records', { n: i.count }) : '', noteOf(i.message)].filter(Boolean).join(T('bundle.sign1', ', '))}</td>
                </tr>
              ))}
            </table>
          </div>
        );
      }}
    </div>
  );
};
