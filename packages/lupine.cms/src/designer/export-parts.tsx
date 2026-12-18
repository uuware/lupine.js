/** @jsxImportSource lupine.web */
// Some pages, collections or flows in one file: the format of Site › Export / import, which imports it (on this server
// or another one). Chosen from a list (one or many), or one from its own menu.

import { createSignal } from 'lupine.web';
import { openModal, T, tell } from './ui';

export interface ExportItem {
  id: string;
  label: string;
  hint?: string;
}

type Kind = 'pages' | 'collections' | 'flows';

/** the download of a file that the browser has in memory */
export const saveFile = (name: string, text: string, type = 'application/json') => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};

/** these in a file (collections: records too when asked) */
export const exportParts = async (kind: Kind, ids: string[], records = false) => {
  const parts = kind === 'collections' && records ? ['collections', 'records'] : [kind];
  const r = await fetch('/api/cms/admin/bundle', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parts, [kind]: ids }),
  }).catch(() => null);
  const text = r ? await r.text() : '';
  if (!r?.ok) {
    let message = r ? `HTTP ${r.status}` : 'offline';
    try {
      message = JSON.parse(text).message || message;
    } catch {
      // not JSON
    }
    void tell(message);
    return false;
  }
  const day = new Date().toLocaleDateString('sv');
  saveFile(`${ids.length === 1 ? ids[0].replace(/[^\w.-]+/g, '_') : kind}-${day}.cms.json`, text);
  return true;
};

const TITLE: { [k in Kind]: [string, string] } = {
  pages: ['exportParts.pages', 'Export pages'],
  collections: ['exportParts.collections', 'Export collections'],
  flows: ['exportParts.flows', 'Export flows'],
};

/** the list to choose from: those of chosen are ticked */
export const openPartsExport = (kind: Kind, items: ExportItem[], chosen: string[] = []) => {
  const [ids, setIds] = createSignal<string[]>(chosen.filter((id) => items.some((x) => x.id === id)));
  const [q, setQ] = createSignal('');
  const [records, setRecords] = createSignal(false);
  const shown = () => items.filter((x) => !q() || `${x.id} ${x.label} ${x.hint || ''}`.toLowerCase().includes(q()));
  const toggle = (id: string) => setIds(ids().includes(id) ? ids().filter((x) => x !== id) : [...ids(), id]);
  openModal({
    title: T(TITLE[kind][0], TITLE[kind][1]),
    wide: true,
    okText: () => T('exportParts.download', 'Download ({n})', { n: ids().length }),
    ok: async () => {
      if (!ids().length) {
        void tell(T('exportParts.nothing', 'Choose at least one.'));
        return false;
      }
      return exportParts(kind, ids(), records());
    },
    body: () => (
      <div class='cms-export-parts'>
        <div class='cms-hint' style='margin-bottom:8px'>
          {T(
            'exportParts.what',
            'A file in the format of Site › Export / import: import it there, on this server or another one.'
          )}
        </div>
        <div class='cms-line' style='gap:8px;margin-bottom:6px'>
          <input
            class='cms-input'
            style='max-width:260px'
            placeholder={T('pages.search', 'Search…')}
            onInput={(e: any) => setQ(e.target.value.toLowerCase())}
          />
          <a class='cms-link' onClick={() => setIds([...new Set([...ids(), ...shown().map((x) => x.id)])])}>
            {T('static.all', 'all')}
          </a>
          {' · '}
          <a class='cms-link' onClick={() => setIds([])}>
            {T('static.none', 'none')}
          </a>
          <span class='cms-grow'></span>
          <span class='cms-hint'>{() => T('exportParts.chosen', '{n} chosen', { n: ids().length })}</span>
        </div>
        <div class='cms-static-pages'>
          {() =>
            shown().map((x) => (
              <label class='cms-line' style='gap:6px'>
                <input type='checkbox' checked={() => ids().includes(x.id)} onChange={() => toggle(x.id)} />
                <span>{x.label}</span>
                <span class='cms-hint cms-code'>{x.hint ?? x.id}</span>
              </label>
            ))
          }
        </div>
        {kind === 'collections' ? (
          <label class='cms-line' style='gap:6px;margin-top:8px'>
            <input type='checkbox' checked={records} onChange={() => setRecords(!records())} />
            {T('exportParts.records', 'With their records')}
          </label>
        ) : null}
      </div>
    ),
  });
};
