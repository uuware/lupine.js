/** @jsxImportSource lupine.web */
// The site in one file: export (the parts chosen) and import (checked first; what is there kept, or replaced when
// asked). Media files go up one by one (the server takes at most a few MB at once), the rest in one request.

import { createSignal, onMount } from 'lupine.web';
import type { BundleItem, BundlePart, BundleResult, CmsBundle } from '../shared/bundle';
import { bundleProblem } from '../shared/bundle';
import { call } from './store';
import { designerLang, panelCss, T } from './ui';

const PARTS: [BundlePart, string, string][] = [
  ['site', '站点设置和文案', 'Settings and texts of the site'],
  ['pages', '页面、框架、全局块', 'Pages, frames, global blocks'],
  ['collections', '集合（定义）', 'Collections (their fields and rules)'],
  ['records', '集合的记录', 'Records of the collections'],
  ['flows', '流程', 'Flows'],
  ['media', '媒体文件', 'Media files'],
];
const KIND: { [k: string]: [string, string] } = {
  site: ['站点', 'Site'], page: ['页面', 'Page'], collection: ['集合', 'Collection'], records: ['记录', 'Records'], flow: ['流程', 'Flow'], media: ['媒体', 'Media'],
};
const ACTION: { [k: string]: [string, string, string] } = {
  add: ['新增', 'New', '#1a7f37'], replace: ['替换', 'Replaced', '#9a6700'], keep: ['保留', 'Kept', '#6b7280'], error: ['错误', 'Error', '#d1242f'],
};
/** the notes of the server that are not errors */
const NOTE: { [en: string]: string } = { draft: '草稿（没有发布）', 'the collection has records': '集合里已经有记录', 'what is missing (texts, colors)': '只加缺少的（文案、颜色）' };
const noteOf = (m: string | undefined) => (m && designerLang() === 'zh' && NOTE[m]) || m || '';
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
    if (restSize > REQUEST_MAX) return setError(T(`文件（不算媒体）有 ${mb(restSize)}，超过一次能传的：分开导出（比如记录单独导出）`, `The file (without media) is ${mb(restSize)}, more than one request takes: export it in parts (records alone, say)`));
    const items: BundleItem[] = [];
    if (write && media?.length) {
      for (let i = 0; i < media.length; i++) {
        const x = media[i];
        setBusy(T(`媒体 ${i + 1} / ${media.length}`, `Media ${i + 1} / ${media.length}`));
        const bytes = Uint8Array.from(atob(x.data || ''), (ch) => ch.charCodeAt(0));
        if (bytes.length > REQUEST_MAX) {
          items.push({ kind: 'media', name: x.name, action: 'error', message: T('文件太大', 'Too big') });
          continue;
        }
        const r = await fetch(`/api/cms/admin/media/put?name=${encodeURIComponent(x.name)}`, { method: 'POST', credentials: 'include', body: bytes })
          .then((x) => x.json())
          .catch(() => ({ status: 'error', message: 'offline' }));
        items.push({ kind: 'media', name: x.name, action: r.status !== 'ok' ? 'error' : r.exists ? 'keep' : 'add', message: r.status !== 'ok' ? r.message : undefined });
      }
    }
    setBusy(write ? T('导入…', 'Importing…') : T('检查…', 'Checking…'));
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
        return setError(T('不是 JSON 文件', 'Not a JSON file'));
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
    return (
      <div style='font-weight:600;margin:8px 0 4px'>
        {q.r.written
          ? T(`导入了：新增 ${n('add')}，替换 ${n('replace')}，保留 ${n('keep')}${n('error') ? `，错误 ${n('error')}` : ''}`, `Imported: ${n('add')} new, ${n('replace')} replaced, ${n('keep')} kept${n('error') ? `, ${n('error')} errors` : ''}`)
          : T(`导入会：新增 ${n('add')}，替换 ${n('replace')}，保留 ${n('keep')}${n('error') ? `；${n('error')} 个有错，不导入` : ''}`, `The import would: add ${n('add')}, replace ${n('replace')}, keep ${n('keep')}${n('error') ? `; ${n('error')} with errors are left out` : ''}`)}
      </div>
    );
  };

  return (
    <div css={panelCss} class='cms-bundle' style='padding:12px 16px;max-width:900px'>
      <h3 style='margin:0 0 6px'>{T('导出', 'Export')}</h3>
      <div class='cms-hint' style='margin-bottom:6px'>
        {T('整个网站存成一个文件，可以在别的服务器或新的应用里导入。文件里没有账号、webhook 的钥匙、运行记录和历史版本。', 'The whole site in one file, to import on another server or into a new app. Accounts, keys of webhooks, the logs of runs and old versions are not in it.')}
      </div>
      <div style='display:flex;flex-direction:column;gap:4px;margin-bottom:8px'>
        {PARTS.map(([k, zh, en]) => (
          <label class='cms-line'>
            <input type='checkbox' class={`cms-part-${k}`} checked={parts.has(k)} onChange={(e: any) => (e.target.checked ? parts.add(k) : parts.delete(k))} />
            {T(zh, en)}
            <span class='cms-hint'>{() => (counts()[k] ? `（${counts()[k]}）` : '')}</span>
          </label>
        ))}
      </div>
      <button class='cms-btn primary cms-export' onClick={download}>{T('下载文件', 'Download the file')}</button>

      <h3 style='margin:20px 0 6px'>{T('导入', 'Import')}</h3>
      <div class='cms-hint' style='margin-bottom:6px'>
        {T('先检查，列出每一项会怎样，确认后再写。集合的记录只导入到还没有记录的集合（保留原来的 id，关联不会错）。', 'Checked first: what happens to each thing is listed; written when you confirm. Records go only into collections that have none (with their ids, so references stay right).')}
      </div>
      <div class='cms-line' style='gap:8px;flex-wrap:wrap'>
        <button class='cms-btn cms-import-pick' onClick={pick}>{T('选择文件…', 'Choose a file…')}</button>
        <span class='cms-code'>{() => file()?.name || ''}</span>
        <label class='cms-line'>
          <input type='checkbox' class='cms-import-replace' onChange={(e: any) => (setReplace(e.target.checked), file() && !result()?.written ? void run(false) : undefined)} />
          {T('同名的替换（不选：保留现有的）', 'Replace what has the same name (otherwise kept)')}
        </label>
        <span class='cms-grow'></span>
        <button class='cms-btn primary cms-import-go' disabled={() => !file() || !!busy() || !result() || result()!.written} onClick={() => void run(true)}>{T('导入', 'Import')}</button>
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
                <th style='text-align:left'>{T('种类', 'Kind')}</th>
                <th style='text-align:left'>{T('名字', 'Name')}</th>
                <th style='text-align:left'>{T('结果', 'Result')}</th>
                <th style='text-align:left'>{T('说明', 'Note')}</th>
              </tr>
              {r.items.map((i) => (
                <tr>
                  <td>{T(KIND[i.kind]?.[0] || i.kind, KIND[i.kind]?.[1] || i.kind)}</td>
                  <td class='cms-code'>{i.name}</td>
                  <td style={`color:${ACTION[i.action]?.[2] || '#333'};font-weight:600`}>{designerLang() === 'zh' ? ACTION[i.action]?.[0] : ACTION[i.action]?.[1]}</td>
                  <td class={i.action === 'error' ? 'cms-error' : 'cms-hint'}>{[i.count !== undefined ? T(`${i.count} 条`, `${i.count} records`) : '', noteOf(i.message)].filter(Boolean).join(T('，', ', '))}</td>
                </tr>
              ))}
            </table>
          </div>
        );
      }}
    </div>
  );
};
