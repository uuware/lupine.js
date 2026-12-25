/** @jsxImportSource lupine.web */
// The data of the site: collections (tables) with their fields, who may do what with their records (rules), the
// records themselves, and pages made for a collection (its list, a record, a new one, a change of one).
// In the admin: Site > Data; from the designer: the ⋯ beside a collection (a tab of its own).

import { createMemo, createSignal, onMount, untrack } from 'lupine.web';
import {
  ACTIONS, AccessRule, checkCollection, CommentsConfig, NoOverlap, CollectionAction, CollectionDef, CollectionField, COLLECTION_NAME, errorText, FIELD_KINDS, FILE_EXTENSIONS, FieldKind, IMAGE_EXTENSIONS, LONG_FIELDS, SYSTEM_FIELDS, ValueError,
} from '../shared/collections';
import { I18nText, isObject, SiteInfo } from '../shared/model';
import { labelOf } from '../blocks/registry';
import { crudPages, CrudPage } from '../templates/crud';
import type { ImportResult } from '../shared/csv';
import { call, CollectionInfo } from './store';
/** a backup of a table (a rebuild, a restore) */
type TableBackup = { table: string; at: string; count: number };
import { openMediaLibrary } from './media';
import { when } from './pages';
import { FilterEditor } from './filter';
import { askSure, closeModal, designerIn, designerLang, ModalHost, openModal, panelCss, Row, saveChecked, T, tell, timeText } from './ui';
import { mailWarning } from '../render/mail-warning';
import type { PendingChange, RebuildPlan, TableCheck, TableProblem } from '../shared/tables';
import { Column, LIST_SIZES, ListTable } from './list-table';
import { DataTable, TableState } from 'lupine.native.components/table';
import { RulesRow } from './rules';
import { exportParts, openPartsExport } from './export-parts';
import { SwatchSelect } from './fields';

const KIND_LABEL: { [k in FieldKind]: string } = {
  text: 'Text (one line)',
  longtext: 'Long text',
  markdown: 'Markdown',
  i18n: 'Text in languages',
  int: 'Whole number',
  number: 'Number',
  bool: 'Yes / no',
  date: 'Date',
  datetime: 'Date and time',
  select: 'Choice',
  tags: 'Tags (a list of words)',
  lines: 'Rows (an invoice\'s lines)',
  image: 'Picture',
  file: 'File',
  email: 'Email',
  url: 'Web address',
  ref: 'Reference',
  json: 'JSON',
  card: 'Card',
  swatch: 'Background (swatch)',
};
const kindText = (k: FieldKind) => T(`collections.kind.${k}`, KIND_LABEL[k]);
/** the cards and the site (its swatches), for card and swatch fields: loaded once */
const [designInfo, setDesignInfo] = createSignal<{ cards: { id: string; title?: string }[]; site?: SiteInfo }>({ cards: [] });
let designAsked = false;
const askDesign = () => {
  if (designAsked) return;
  designAsked = true;
  void call('admin/pages').then((r) => {
    if (r.status === 'ok') setDesignInfo({ cards: (r.pages as { id: string; kind: string; title?: string }[]).filter((x) => x.kind === 'card' && !x.id.includes(':')), site: r.site });
  });
};
const ACTION_LABEL: { [a in CollectionAction]: [string, string] } = {
  list: ['List', 'See many (lists, search)'],
  get: ['See one', 'One by its id (a page of a record)'],
  create: ['Add', 'Add records (forms)'],
  update: ['Change', 'Change records'],
  delete: ['Delete', 'Delete records'],
  export: ['Download', 'Download records as CSV (the action of a page)'],
};

/** a label in the designer's language (the others kept) */
const withLabel = (old: I18nText | string | undefined, text: string): I18nText | undefined => {
  // the key of the designer's language that the label has (zh for zh-CN), or its first part
  const keys = isObject(old) ? Object.keys(old as I18nText) : [];
  const l = keys.find((k) => k.toLowerCase() === designerLang().toLowerCase()) || keys.find((k) => designerIn(k)) || designerLang().split('-')[0].toLowerCase();
  const base: I18nText = isObject(old) ? { ...(old as I18nText) } : typeof old === 'string' && old ? { [l === 'zh' ? 'en' : 'zh']: old } : {};
  if (text) base[l] = text;
  else delete base[l];
  return Object.keys(base).length ? base : undefined;
};
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
/** a difference between the table and a definition, in words */
const problemText = (p: TableProblem) => {
  switch (p.kind) {
    case 'no_table': return T('collections.tbl.noTable', 'There is no table');
    case 'missing': return T('collections.tbl.missing', 'No column (a field of the definition)');
    case 'extra': return T('collections.tbl.extra', 'A column that is no field');
    case 'type': return T('collections.tbl.type', 'Another type: {actual} → {expected}', { actual: p.actual || '', expected: p.expected || '' });
    case 'values': return T('collections.tbl.values', 'Values that are no {type}', { type: p.expected || '' });
    case 'no_index': return T('collections.tbl.noIndex', 'Unique, without its unique index');
    case 'rename': return T('collections.tbl.rename', 'The column is {from}: renamed (the values stay)', { from: p.from || '' });
    default: return T('collections.tbl.extraIndex', 'A unique index of a field that is not unique');
  }
};
/** what of the data it touches (nothing: '') */
const problemData = (p: TableProblem) =>
  p.repeated
    ? T('collections.tbl.repeated', 'Values are there more than once: make them differ first')
    : p.unfit
      ? T('collections.tbl.unfit', '{n} of {all} values don\'t fit: they would be empty', { n: p.unfit, all: p.filled ?? 0 })
      : p.kind === 'extra' && p.filled
        ? T('collections.tbl.filled', '{n} records have values: they would go', { n: p.filled })
        : '';
/** a change that waits for Apply, short */
const pendingText = (c: PendingChange) =>
  c.kind === 'add' ? `+ ${c.name}` : c.kind === 'drop' ? `− ${c.name}` : c.kind === 'rename' ? `${c.from} → ${c.name}` : T('collections.pendingChange', '{name} (type, limits)', { name: c.name });
/** the type of a field for a column that only the table has */
const kindOfColumn = (type = ''): FieldKind =>
  /INT/i.test(type) ? 'int' : /REAL|DOUBLE|FLOAT|DECIMAL/i.test(type) ? 'number' : /MEDIUMTEXT|LONGTEXT/i.test(type) ? 'longtext' : 'text';
const short = (s: string, n = 60) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** a value of a record in a cell */
const cellText = (f: CollectionField | undefined, v: unknown): string => {
  if (v === null || v === undefined || v === '') return '';
  if (f?.type === 'bool') return v ? '✓' : '–';
  if (f?.type === 'ref' && isObject(v)) return String((v as any).title ?? `#${(v as any).id}`);
  if (f?.type === 'i18n' && isObject(v)) return short(labelOf(v as I18nText, designerLang()));
  if (f?.type === 'select') return labelOf(f.options?.find((o) => o.value === v)?.label, designerLang()) || String(v);
  if (typeof v === 'object') return short(JSON.stringify(v));
  return short(String(v));
};

/** what a module or "Make pages" made: each part, ok or why not */
const ModuleResult = (q: { list: { id: string; path?: string; ok: boolean; message?: string }[]; designUrl?: string }) =>
  q.list.length ? (
    <div style='padding:4px 10px'>
      {q.list.map((x) => (
        <div class={x.ok ? 'cms-hint' : 'cms-error'}>
          {x.ok ? '✓ ' : '× '}
          {x.ok && q.designUrl && !x.id.includes(' ') ? <a class='cms-link' href={`${q.designUrl}?id=${encodeURIComponent(x.id)}`} target='_blank'>{x.id}</a> : x.id} {x.path || ''} {x.message || ''}
        </div>
      ))}
    </div>
  ) : null;

export const CmsCollectionsPanel = (p: { initial?: string; designUrl?: string } = {}) => {
  const [list, setList] = createSignal<CollectionInfo[]>([]);
  const [site, setSite] = createSignal<SiteInfo>({ langs: ['zh', 'en'] });
  const [current, setCurrent] = createSignal<string | null>(null);
  // the search of the list and the page of it that is shown
  const [q, setQ] = createSignal('');
  const found = () => list().filter((c) => !q() || `${c.name} ${labelOf(c.def.label, designerLang())}`.toLowerCase().includes(q()));
  const [def, setDef] = createSignal<CollectionDef | null>(null);
  /** the definition in use: the applied one (the table follows it) */
  const [saved, setSaved] = createSignal<CollectionDef | null>(null);
  /** the records tab, the pages made: by the definition in use */
  const applied = () => saved() || def();
  /** saved, not yet applied to the table */
  const [pending, setPending] = createSignal<PendingChange[]>([]);
  /** the table against the definition being edited (a saved collection) */
  const [check, setCheck] = createSignal<TableCheck | null>(null);
  const [rev, setRev] = createSignal(0);
  const [tab, setTab] = createSignal<'fields' | 'access' | 'records' | 'table'>('fields');
  const [dirty, setDirty] = createSignal(false);
  const [error, setError] = createSignal('');
  /** the rows are made again only when this changes (not at each key) */
  const [shape, setShape] = createSignal(0);
  const bump = () => setShape((n) => n + 1);
  const opened = createMemo(() => !!def());

  const reload = async () => {
    const r = await call('admin/collections');
    if (r.status !== 'ok') return setError(r.message || r.code);
    setList((r.collections as CollectionInfo[]).filter((c) => c.def));
    return true;
  };
  /** the changes that are not saved may go (asked) */
  const mayDrop = async () => !dirty() || (await askSure(T('collections.dropTheChangesThat', 'Drop the changes that are not saved?'), { okText: T('ui.drop', 'Drop them'), destructive: true }));
  const select = async (name: string, asked = false) => {
    if (!asked && !(await mayDrop())) return;
    const c = list().find((x) => x.name === name);
    if (!c) return;
    setCurrent(name);
    // the saved draft, if there is one (not yet applied); each field of the table knows its name there ($was):
    // renamed, its column is renamed when applied (the values stay)
    const draft = c.draft;
    const base = draft?.def || c.def;
    const wasOf = (n: string) => (!draft ? n : draft.renames?.[n] ?? (c.def.fields.some((f) => f.name === n) ? n : undefined));
    setDef({ ...clone(base), fields: base.fields.map((f) => ({ ...clone(f), $was: wasOf(f.name) }) as CollectionField) });
    setSaved(clone(c.def));
    setPending(draft?.pending || []);
    setCheck(null);
    setRev(c.rev);
    setDirty(false);
    setError('');
    if ((tab() === 'records' || tab() === 'table') && !c.rev) setTab('fields');
    bump();
    compareSoon(0);
  };
  /** the table against what is being edited: asked a moment after the last change */
  let compareTimer: any;
  let compareAsked = 0;
  const compareSoon = (ms = 500) => {
    clearTimeout(compareTimer);
    if (!rev()) return setCheck(null);
    compareTimer = setTimeout(async () => {
      const n = ++compareAsked;
      const o = outgoing();
      if (!o) return;
      const r = await call('admin/collection/compare', { def: o.sent, renames: o.renames });
      if (n === compareAsked) setCheck(r.status === 'ok' ? r.check : null);
    }, ms);
  };
  onMount(async () => {
    const s = await call('site');
    if (s.status === 'ok') setSite(s.site);
    await reload();
    const want = p.initial || new URLSearchParams(location.search).get('c') || '';
    if (want && list().some((c) => c.name === want)) void select(want, true);
  });

  const change = (fn: (d: CollectionDef) => CollectionDef, structural = false) => {
    const d = def();
    if (!d) return;
    setDef(fn(d));
    setDirty(true);
    if (structural) bump();
    compareSoon();
  };
  const setField = (i: number, patch: Partial<CollectionField>, structural = false) =>
    change((d) => ({ ...d, fields: d.fields.map((f, j) => (j === i ? clean({ ...f, ...patch }) : f)) }), structural);
  /** without the keys that have no value */
  const clean = <T extends object,>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T;

  /** a new collection: its definition on the right at once (its name typed there; saved: its table made) */
  const create = async () => {
    if (!(await mayDrop())) return;
    setCurrent(null);
    setDef({ name: '', fields: [{ name: 'title', type: 'text', required: true, label: withLabel(undefined, T('collections.title', 'Title')) }], titleField: 'title', access: {} });
    setSaved(null);
    setRev(0);
    setPending([]);
    setCheck(null);
    setDirty(true);
    setError('');
    setTab('fields');
    bump();
  };
  /** the name of a new collection: '' when it may be used, else what is wrong */
  const nameProblem = (name: string) =>
    !name
      ? T('collections.nameFirst', 'A name first.')
      : !COLLECTION_NAME.test(name)
        ? T('collections.theNameHasA', 'The name has a-z, 0-9 and _ (a letter first).')
        : list().some((c) => c.name === name)
          ? T('collections.thereIsACollection', 'There is a collection with this name.')
          : '';

  /** the definition to send: renamed fields { new: old }; the title field, the order and the rules by the new names */
  const outgoing = () => {
    const d = def();
    if (!d) return null;
    const renames: { [to: string]: string } = {};
    for (const f of d.fields as (CollectionField & { $was?: string })[]) if (f.$was && f.$was !== f.name) renames[f.name] = f.$was;
    const to = (n: string) => Object.keys(renames).find((k) => renames[k] === n) ?? n;
    const keys = (v: unknown): any => (Array.isArray(v) ? v.map(keys) : isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [to(k), keys(x)])) : v);
    const sent: CollectionDef = clean({
      ...d,
      fields: d.fields.map(({ $was, ...f }: CollectionField & { $was?: string }) => f as CollectionField),
      titleField: d.titleField ? to(d.titleField) : undefined,
      sort: d.sort?.map((x) => (x.startsWith('-') ? `-${to(x.slice(1))}` : to(x))),
      access: d.access
        ? Object.fromEntries(Object.entries(d.access).map(([a, rules]) => [a, (rules || []).map((r) => clean({ ...r, fields: r.fields?.map(to), filter: r.filter ? keys(r.filter) : undefined }))]))
        : d.access,
    });
    return { sent, renames };
  };
  /** opened again from the server (after a save, an apply) */
  const again = async (name: string) => {
    setError('');
    setDirty(false);
    await reload();
    setCurrent(null);
    void select(name, true);
  };
  /** Save: the definition only (a new collection gets its table); what changes the table waits for Apply */
  const save = async () => {
    const o = outgoing();
    if (!o) return;
    if (!rev() && nameProblem(o.sent.name)) return setError(nameProblem(o.sent.name));
    const problems = checkCollection(o.sent, list().map((c) => c.name));
    if (problems.length) return setError(problems.map((x) => x.message).join(' '));
    // saved by someone else after it was opened here: asked whether to overwrite
    const r = await saveChecked((base?: number) => call('admin/collection/save', { def: o.sent, rev: base ?? rev(), renames: o.renames, draft: true }), (x) => x.rev);
    if (r.status !== 'ok') return setError(`${r.message || r.code}`);
    await again(o.sent.name);
  };
  /** changes that the table holds the same (limits, choices whose values fit) */
  const quietOf = (c: TableCheck | null) => pending().filter((x) => x.kind === 'change' && !(c?.problems || []).some((p) => p.name === x.name));
  /** how far the table is from the saved definition */
  const tableCount = () => (check()?.problems.length || 0) + quietOf(check()).length;
  /**
   * The Table tab: the table against the definition (with changes: what they are, their SQL and Apply; what loses data:
   * the name typed, the table backed up first), and the danger zone (CSV, a rebuild by the saved definition, backups).
   */
  const TableTab = () => {
    const name = untrack(def)!.name;
    const [backups, setBackups] = createSignal<TableBackup[]>([]);
    const [busy, setBusy] = createSignal(false);
    const [msg, setMsg] = createSignal('');
    const [plan, setPlan] = createSignal<RebuildPlan | null>(null);
    let typed = '';
    let rebuildTyped = '';
    const loadBackups = async () => {
      const t = await call(`admin/collection/table?c=${encodeURIComponent(name)}`);
      setBackups(t.status === 'ok' ? t.backups : []);
    };
    void loadBackups();
    const refresh = async () => {
      compareSoon(0);
      await loadBackups();
    };
    const run = async (body: object) => {
      setBusy(true);
      try {
        const r = await call('admin/collection/table', { c: name, ...body });
        if (r.status !== 'ok') {
          setMsg(r.message || r.code);
          return null;
        }
        setMsg('');
        return r;
      } finally {
        setBusy(false);
      }
    };
    /** the table follows the saved definition (rebuild: rebuilt by it); then opened again */
    const doApply = async (rebuild = false) => {
      const c = check();
      setBusy(true);
      try {
        const r = await call('admin/collection/apply', { name, rev: rev(), force: rebuild || !!c?.problems.some((p) => !p.safe), rebuild });
        if (r.status !== 'ok') return setMsg(r.message || r.code);
      } finally {
        setBusy(false);
      }
      await again(name);
    };
    const apply = async () => {
      const c = check();
      if (!c || dirty()) return;
      if (c.problems.some((p) => p.repeated)) return;
      if (c.problems.some((p) => !p.safe) && typed !== name) return setMsg(T('collections.ap.typeName', 'Type {name} to apply', { name }));
      await doApply();
    };
    const after = async () => {
      await refresh();
      await reload();
    };
    const copy = (text: string) => void navigator.clipboard?.writeText(text);
    const li = (items: string[]) => (items.length ? items.join(T('collections.sign2', ', ')) : T('collections.none', '(none)'));
    const restore = async (b: TableBackup) => {
      if (!(await askSure(T('collections.restoreQ', 'Make {backup} ({n} records) the table of {name} again? The table as it is now becomes a backup.', { backup: b.table, n: b.count, name }), { okText: T('collections.restore', 'Restore'), destructive: true }))) return;
      if (await run({ action: 'restore', backup: b.table })) await after();
    };
    const drop = async (b: TableBackup) => {
      if (!(await askSure(T('collections.dropBackupQ', "Delete the backup {backup} ({n} records)? This can't be undone.", { backup: b.table, n: b.count }), { okText: T('collections.delete', 'Delete'), destructive: true }))) return;
      if (await run({ action: 'drop', backup: b.table })) await loadBackups();
    };
    const askRebuild = async () => {
      if (dirty()) return setMsg(T('collections.saveFirst', 'Save first'));
      const r = await run({ action: 'plan' });
      if (r) setPlan(r.plan);
    };
    const rebuild = async () => {
      if (plan()?.repeated.length) return;
      if (rebuildTyped !== name) return setMsg(T('collections.rb.typeName', 'Type {name} to rebuild', { name }));
      await doApply(true);
    };
    return (
      <div class='cms-table-tab'>
        {() => {
          const c = check();
          if (!c) return <div class='cms-hint'>…</div>;
          const losing = c.problems.filter((p) => !p.safe);
          const blocked = c.problems.filter((p) => p.repeated).map((p) => p.name);
          const quiet = quietOf(c);
          return (
            <div>
              <div class='cms-line' style='gap:8px;padding:6px 0'>
                <span class='cms-code'>{c.table}</span>
                <span class='cms-hint'>{`${c.db} · ${T('collections.nRecords', '{n} records', { n: c.count })}`}</span>
                <span class='cms-grow'></span>
                <button class='cms-btn small' onClick={() => void refresh()}>↻ {T('collections.compare', 'Compare again')}</button>
              </div>
              {c.problems.length + quiet.length === 0 ? null : (
                <div class='cms-apply'>
                  <p style='margin:4px 0'>{dirty() ? T('collections.ap.introDirty', 'The table against what is being edited (save it, then apply):') : T('collections.ap.intro', 'Apply changes the table so that it follows the saved definition:')}</p>
                  <table class='cms-table cms-tbl-problems cms-apply-list'>
                    <tr>
                      <th>{T('collections.tbl.field', 'Field / column')}</th>
                      <th>{T('collections.tbl.difference', 'Difference')}</th>
                      <th>{T('collections.tbl.sqlByHand', 'SQL (to run by hand)')}</th>
                    </tr>
                    {c.problems.map((p) => (
                      <tr class={p.safe ? '' : 'cms-apply-loses'}>
                        <td class='cms-code'>{p.from ? `${p.from} → ${p.name}` : p.name}</td>
                        <td>
                          <div>{p.kind === 'extra' && saved()?.fields.some((f) => f.name === p.name) ? T('collections.removed', 'Removed from the definition') : problemText(p)}</div>
                          {problemData(p) ? <div class='cms-hint' style='color:var(--cms-red)'>{problemData(p)}</div> : null}
                          <div class={p.safe ? 'cms-tbl-safe' : 'cms-tbl-unsafe'}>{p.safe ? T('collections.tbl.safe', 'Safe: nothing is lost') : T('collections.tbl.unsafe', 'Data would be lost')}</div>
                        </td>
                        <td>
                          {p.sql.length ? (
                            <div class='cms-tbl-sql'>
                              <pre>{p.sql.join(';\n') + ';'}</pre>
                              <button class='cms-btn small' onClick={() => copy(p.sql.join(';\n') + ';')}>{T('collections.copy', 'Copy')}</button>
                            </div>
                          ) : (
                            <span class='cms-hint'>{T('collections.tbl.noSql', 'Change the values, or rebuild (they become empty)')}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {quiet.map((x) => (
                      <tr>
                        <td class='cms-code'>{x.name}</td>
                        <td>
                          <div>{T('collections.ap.quiet', 'Limits or choices: the values there fit')}</div>
                          <div class='cms-tbl-safe'>{T('collections.tbl.safe', 'Safe: nothing is lost')}</div>
                        </td>
                        <td></td>
                      </tr>
                    ))}
                  </table>
                  {c.problems.some((p) => p.kind === 'rename') ? <div class='cms-hint' style='padding-top:6px'>{T('collections.ap.renameHint', 'Renamed fields keep their values. Pages, flows and code that use the old names must be changed by hand.')}</div> : null}
                  {blocked.length ? (
                    <div class='cms-error'>{T('collections.ap.repeated', 'Not possible: {list} have values that are there more than once (unique). Make them differ first.', { list: li(blocked) })}</div>
                  ) : losing.length ? (
                    <div class='cms-error' style='padding-top:6px'>{T('collections.ap.loses', 'Some changes lose data. The table is kept as a backup first ({table}__bak_…): it can be restored below.', { table: c.table })}</div>
                  ) : null}
                  <div class='cms-line' style='gap:8px;padding:10px 0 0'>
                    {losing.length && !blocked.length ? (
                      <input class='cms-input cms-code cms-apply-name' style='max-width:320px' placeholder={T('collections.ap.typeName', 'Type {name} to apply', { name })} onInput={(e: any) => (typed = e.target.value.trim())} />
                    ) : null}
                    <button
                      class={`cms-btn ${losing.length ? 'danger' : 'primary'} cms-apply-go`} disabled={() => busy() || dirty() || blocked.length > 0}
                      title={() => (dirty() ? T('collections.saveFirst', 'Save first') : '')} onClick={() => void apply()}
                    >
                      {T('collections.apply', 'Apply to the table')}
                    </button>
                    {dirty() ? <span class='cms-hint'>{T('collections.saveFirst', 'Save first')}</span> : null}
                  </div>
                </div>
              )}
              <div class='cms-error'>{msg}</div>
              <div class='cms-danger'>
                <h3>{T('collections.dangerZone', 'Danger zone')}</h3>
                <div class='cms-line' style='gap:8px;flex-wrap:wrap'>
                  <button class='cms-btn small cms-tbl-download' onClick={() => (location.href = `/api/cms/admin/csv?c=${name}`)}>{T('collections.downloadAll', 'Download all records (CSV)')}</button>
                  <button class='cms-btn small' onClick={() => pickCsv(name, after)}>{T('collections.uploadCsv', 'Upload records (CSV)…')}</button>
                  <button class='cms-btn small danger cms-tbl-rebuild' disabled={() => busy() || !c.exists} onClick={() => void askRebuild()}>{T('collections.rebuildDots', 'Rebuild the table by the definition…')}</button>
                </div>
                <div class='cms-hint' style='padding:6px 0'>
                  {T('collections.dangerHint', 'A rebuild keeps the old table as a backup in the database (restore it below), so a download is not needed for it; a CSV is a copy to keep or to edit in a spreadsheet. A row of a CSV with an id changes that record, others are new.')}
                </div>
                {() => {
                  const pl = plan();
                  if (!pl) return null;
                  return (
                    <div class='cms-rebuild'>
                      <p>{T('collections.rebuildSteps', 'A new table is made by the saved definition and the {n} records are copied into it (ids, dates and who stay). The table as it is now is kept as a backup: it can be restored below.', { n: pl.count })}</p>
                      <Row label={T('collections.rb.kept', 'Copied')}><span class='cms-code'>{li(pl.kept)}</span></Row>
                      {pl.added.length ? <Row label={T('collections.rb.added', 'New, empty')}><span class='cms-code'>{li(pl.added)}</span></Row> : null}
                      {pl.converted.length ? (
                        <Row label={T('collections.rb.converted', 'Converted')}>
                          <span class='cms-code'>{li(pl.converted.map((x) => (x.unfit ? `${x.name} (${T('collections.rb.unfit', '{n} lost', { n: x.unfit })})` : x.name)))}</span>
                        </Row>
                      ) : null}
                      {pl.lost.length ? (
                        <Row label={T('collections.rb.lost', 'Lost (only in the backup)')}>
                          <span class='cms-code' style='color:var(--cms-red)'>{li(pl.lost.map((x) => `${x.name} (${T('collections.rb.values', '{n} values', { n: x.filled })})`))}</span>
                        </Row>
                      ) : null}
                      {pl.repeated.length ? (
                        <div class='cms-error'>{T('collections.rb.repeated', 'Not possible: {list} have values that are there more than once (unique).', { list: li(pl.repeated) })}</div>
                      ) : (
                        <div class='cms-line' style='gap:8px'>
                          <input class='cms-input cms-code cms-rebuild-name' style='max-width:320px' placeholder={T('collections.rb.typeName', 'Type {name} to rebuild', { name })} onInput={(e: any) => (rebuildTyped = e.target.value.trim())} />
                          <button class='cms-btn small danger cms-rebuild-go' disabled={busy} onClick={() => void rebuild()}>{T('collections.rebuild', 'Rebuild')}</button>
                          <button class='cms-btn small' onClick={() => setPlan(null)}>{T('ui.cancel', 'Cancel')}</button>
                        </div>
                      )}
                    </div>
                  );
                }}
                <b>{T('collections.backups', 'Backups of the table')}</b>
                {() =>
                  backups().length ? (
                    <table class='cms-table cms-tbl-backups'>
                      {backups().map((b) => (
                        <tr>
                          <td class='cms-code'>{b.table}</td>
                          <td>{timeText(b.at)}</td>
                          <td>{T('collections.nRecords', '{n} records', { n: b.count })}</td>
                          <td style='text-align:right;white-space:nowrap'>
                            <button class='cms-btn small' disabled={busy} onClick={() => void restore(b)}>{T('collections.restore', 'Restore')}</button>{' '}
                            <button class='cms-btn small' style='color:var(--cms-red)' disabled={busy} onClick={() => void drop(b)}>{T('collections.delete', 'Delete')}</button>
                          </td>
                        </tr>
                      ))}
                    </table>
                  ) : (
                    <div class='cms-hint'>{T('collections.noBackups', 'None.')}</div>
                  )}
              </div>
            </div>
          );
        }}
      </div>
    );
  };
  /** the saved changes that wait go: the definition is the applied one again */
  const discard = async () => {
    const name = def()?.name;
    if (!name) return;
    if (!(await askSure(T('collections.discardQ', 'Drop the saved changes that are not applied ({list})? The definition goes back to the one the table follows.', { list: pending().map(pendingText).join(T('collections.sign2', ', ')) }), { okText: T('ui.drop', 'Drop them'), destructive: true }))) return;
    const r = await call('admin/collection/discard', { name });
    if (r.status !== 'ok') return setError(r.message || r.code);
    await again(name);
  };
  const remove = async () => {
    const c = list().find((x) => x.name === current());
    if (!c) {
      // not saved yet: only what was typed goes
      const name = def()?.name || '';
      if (!(await askSure(T('collections.dropTheNewCollection', 'Drop the new collection {name}? It is not saved yet.', { name }), { okText: T('ui.drop', 'Drop it'), destructive: true }))) return;
      setDef(null);
      setCurrent(null);
      setDirty(false);
      return;
    }
    if (!(await askSure(T('collections.deleteTheCollectionName', 'Delete the collection {name}?', { name: c.name }), { okText: T('collections.delete', 'Delete'), destructive: true }))) return;
    let r = await call('admin/collection/delete', { name: c.name });
    if (r.code === 'has_data') {
      if (!(await askSure(T('collections.nameHasNRecords', "{name} has {n} records. Delete them too? This can't be undone.", { name: c.name, n: c.count }), { okText: T('collections.deleteAll', 'Delete all'), destructive: true }))) return;
      r = await call('admin/collection/delete', { name: c.name, force: true });
    }
    if (r.status !== 'ok') return setError(r.message || r.code);
    setDef(null);
    setCurrent(null);
    setDirty(false);
    await reload();
  };

  // ---- fields

  const FieldsTab = () => (
    <div>
      <Row label={T('collections.name', 'Name')} hint={rev() ? '' : T('collections.nameRules', 'a-z, 0-9 and _, a letter first: news, products, messages. It stays as it is.')}>
        {rev() ? (
          <span class='cms-code'>{() => def()?.name}</span>
        ) : (
          <input class='cms-input cms-code cms-new-name' placeholder='news' value={untrack(def)?.name || ''} onInput={(e: any) => change((d) => ({ ...d, name: e.target.value.trim() }))} />
        )}
      </Row>
      <Row label={T('collections.label', 'Label')}>
        <input class='cms-input' value={() => labelOf(def()?.label, designerLang())} onInput={(e: any) => change((d) => clean({ ...d, label: withLabel(d.label, e.target.value) }))} />
      </Row>
      <Row label={T('collections.titleField', 'Title field')} hint={T('collections.whatNamesARecord', 'What names a record in lists and references')}>
        {() => {
          shape();
          return (
            <select class='cms-input' onChange={(e: any) => change((d) => clean({ ...d, titleField: e.target.value || undefined }))}>
              <option value=''>{T('collections.none', '(none)')}</option>
              {untrack(def)!.fields.filter((f) => ['text', 'i18n', 'email', 'int', 'select'].includes(f.type)).map((f) => (
                <option value={f.name} selected={untrack(def)!.titleField === f.name || untrack(def)!.titleField === (f as any).$was}>{f.name}</option>
              ))}
            </select>
          );
        }}
      </Row>
      <Row label={T('collections.order', 'Order')} hint={T('collections.theOrderOfLists', 'The order of lists: field names, - first for the other way. -created_at')}>
        <input
          class='cms-input cms-code' placeholder='-id' value={() => (def()?.sort || []).join(', ')}
          onInput={(e: any) => change((d) => {
            const sort = e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean);
            return clean({ ...d, sort: sort.length ? sort : undefined });
          })}
        />
      </Row>
      <RulesRow def={def} change={change} />
      <CommentsRow def={def} change={change} />
      <OverlapRow def={def} change={change} />
      <ByKeyRow def={def} change={change} />
      <HistoryRow def={def} change={change} />
      <MemberDeletedRow def={def} change={change} />
      <table class='cms-table' style='margin-top:8px'>
        <tr>
          <th>{T('collections.name', 'Name')}</th>
          <th>{T('collections.type', 'Type')}</th>
          <th>{T('collections.label', 'Label')}</th>
          <th title={T('collections.mustHaveAValue', 'Must have a value')}>{T('collections.required', 'Required')}</th>
          <th title={T('collections.noTwoRecordsWith', 'No two records with the same value')}>{T('collections.unique', 'Unique')}</th>
          <th title={T('collections.indexHint', 'Lists filtered or sorted by it stay fast with many records (references have one by themselves)')}>{T('collections.index', 'Index')}</th>
          <th></th>
        </tr>
        {() => {
          shape();
          return untrack(def)!.fields.map((_, i) => <FieldRow i={i} />);
        }}
        {() =>
          gone().map((g) => (
            <tr class='cms-field-gone'>
              <td>
                <span class='cms-code'>{g.field.name}</span>
                <div class='cms-hint'>
                  {[g.onlyTable ? T('collections.onlyTable', 'Only in the table') : T('collections.removed', 'Removed from the definition'), g.filled ? T('collections.tbl.filled', '{n} records have values: they would go', { n: g.filled }) : ''].filter(Boolean).join(' · ')}
                </div>
              </td>
              <td>{kindText(g.field.type)}</td>
              <td>{labelOf(g.field.label, designerLang())}</td>
              <td></td>
              <td></td>
              <td style='text-align:right'>
                <button class='cms-btn small cms-field-restore' onClick={() => restoreField(g)}>{T('collections.restore', 'Restore')}</button>
              </td>
            </tr>
          ))}
      </table>
      <div class='cms-line' style='margin-top:8px'>
        <button class='cms-btn small' onClick={() => change((d) => ({ ...d, fields: [...d.fields, { name: `field${d.fields.length + 1}`, type: 'text' }] }), true)}>+ {T('collections.field', 'Field')}</button>
        <span class='cms-hint'>{T('collections.everyRecordHasFields', 'Every record has: {fields}', { fields: SYSTEM_FIELDS.join(T('collections.sign2', ', ')) })}</span>
      </div>
    </div>
  );
  const FieldRow = (q: { i: number }) => {
    const f = () => def()?.fields[q.i];
    /** its saved name (a field that is saved) */
    const was = () => (f() as (CollectionField & { $was?: string }) | undefined)?.$was;
    const move = (d: number) =>
      change((x) => {
        const fields = [...x.fields];
        const to = q.i + d;
        if (to < 0 || to >= fields.length) return x;
        [fields[q.i], fields[to]] = [fields[to], fields[q.i]];
        return { ...x, fields };
      }, true);
    /** how the table differs from it */
    const issues = () => {
      const n = f()?.name;
      return (check()?.problems || []).filter((p) => p.name === n && ['missing', 'type', 'values', 'no_index', 'rename'].includes(p.kind));
    };
    return (
      <tr class={() => (issues().length ? 'cms-field-bad' : '')}>
        <td>
          <input
            class='cms-input cms-code cms-field-name' value={() => f()?.name || ''} title={untrack(was) ? T('collections.renameHint', 'Renamed, its column is renamed when it is applied to the table: the values stay') : ''}
            onInput={(e: any) => setField(q.i, { name: e.target.value })}
          />
          {() =>
            issues().length
              ? issues().map((p) => <div class='cms-hint cms-field-issue'>{[problemText(p), problemData(p)].filter(Boolean).join(' · ')}</div>)
              : was() && was() !== f()?.name
                ? <div class='cms-hint cms-renamed'>{T('collections.wasName', 'was {name}', { name: was() })}</div>
                : null}
        </td>
        <td>
          <select class='cms-input' onChange={(e: any) => setField(q.i, { type: e.target.value as FieldKind }, true)}>
            {FIELD_KINDS.map((k) => <option value={k} selected={untrack(f)?.type === k}>{kindText(k)}</option>)}
          </select>
        </td>
        <td>
          <input class='cms-input' value={() => labelOf(f()?.label, designerLang())} onInput={(e: any) => setField(q.i, { label: withLabel(untrack(f)?.label, e.target.value) })} />
        </td>
        <td style='text-align:center'>
          <input type='checkbox' checked={() => !!f()?.required} onChange={(e: any) => setField(q.i, { required: e.target.checked || undefined })} />
        </td>
        <td style='text-align:center'>
          <input type='checkbox' checked={() => !!f()?.unique} onChange={(e: any) => setField(q.i, { unique: e.target.checked || undefined })} />
        </td>
        <td style='text-align:center'>
          <input
            type='checkbox'
            checked={() => !!f()?.index || (f()?.type === 'ref' && !f()?.unique)}
            disabled={() => f()?.type === 'ref' || !!f()?.unique || LONG_FIELDS.includes(f()?.type as string)}
            onChange={(e: any) => setField(q.i, { index: e.target.checked || undefined })}
          />
        </td>
        <td style='white-space:nowrap;text-align:right'>
          <button class={() => `cms-btn small${needsMore(f()) ? ' on' : ''}`} title={T('collections.moreHintDefaultLimits', 'More: hint, default, limits, choices, reference')} onClick={() => more(q.i)}>⚙</button>{' '}
          <button class='cms-btn small' onClick={() => move(-1)}>↑</button>
          <button class='cms-btn small' onClick={() => move(1)}>↓</button>
          <button class='cms-btn small' title={T('collections.removeTheField', 'Remove the field')} onClick={() => removeField(q.i)}>×</button>
        </td>
      </tr>
    );
  };
  /** a field goes (one of the table: a gray row that brings it back, until it is applied) */
  const removeField = (i: number) => change((d) => ({ ...d, fields: d.fields.filter((_, j) => j !== i) }), true);
  /** the fields of the table that the definition has no more, and the columns only the table has: they may come back */
  const gone = () => {
    const d = def();
    if (!d || !rev()) return [];
    const names = new Set(d.fields.map((f) => f.name));
    const used = new Set(d.fields.map((f) => (f as CollectionField & { $was?: string }).$was).filter(Boolean));
    const extra = new Map((check()?.problems || []).filter((p) => p.kind === 'extra').map((p) => [p.name, p]));
    const out: { field: CollectionField; was?: string; filled?: number; onlyTable?: boolean }[] = [];
    for (const f of saved()?.fields || []) if (!used.has(f.name) && !names.has(f.name)) out.push({ field: f, was: f.name, filled: extra.get(f.name)?.filled });
    for (const p of extra.values())
      if (!names.has(p.name) && !out.some((x) => x.field.name === p.name)) out.push({ field: { name: p.name, type: kindOfColumn(p.actual) }, filled: p.filled, onlyTable: true });
    return out;
  };
  const restoreField = (g: { field: CollectionField; was?: string }) => change((d) => ({ ...d, fields: [...d.fields, { ...clone(g.field), $was: g.was } as CollectionField] }), true);
  const needsMore = (f: CollectionField | undefined) => !!f && ((f.type === 'select' && !f.options?.length) || (f.type === 'ref' && !f.ref) || (f.type === 'lines' && !f.columns?.length) || !!f.rollup || !!f.transitions || !!f.read || !!f.views);
  const more = (i: number) => {
    const f = clone(def()!.fields[i]);
    let next: CollectionField = f;
    const set = (patch: Partial<CollectionField>) => (next = clean({ ...next, ...patch }));
    const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
    const options = (f.options || []).map((o) => `${o.value}${o.label ? ` = ${labelOf(o.label, designerLang())}` : ''}`).join('\n');
    openModal({
      title: `${f.name} · ${kindText(f.type)}`,
      body: (
        <div>
          <Row label={T('collections.hint', 'Hint')}>
            <input class='cms-input' value={labelOf(f.hint, designerLang())} onInput={(e: any) => set({ hint: withLabel(next.hint, e.target.value) })} />
          </Row>
          <Row label={T('collections.default', 'Default')} hint={T('collections.forNewRecordsWithout', 'For new records without a value')}>
            <input
              class='cms-input cms-code' value={f.default === undefined ? '' : typeof f.default === 'string' ? f.default : JSON.stringify(f.default)}
              onInput={(e: any) => {
                const s = e.target.value;
                let v: unknown = s === '' ? undefined : s;
                if (s !== '' && ['int', 'number', 'ref'].includes(f.type)) v = Number(s);
                else if (s !== '' && f.type === 'bool') v = s === 'true' || s === '1';
                else if (s !== '' && ['json', 'i18n'].includes(f.type)) {
                  try {
                    v = JSON.parse(s);
                  } catch {
                    v = s;
                  }
                }
                set({ default: v });
              }}
            />
          </Row>
          {['text', 'email', 'url', 'longtext', 'markdown', 'int', 'number'].includes(f.type) ? (
            <Row label={['int', 'number'].includes(f.type) ? T('collections.leastMost', 'Least / most') : T('collections.shortestLongest', 'Shortest / longest')}>
              <div class='cms-line'>
                <input class='cms-input' type='number' value={f.min ?? ''} onInput={(e: any) => set({ min: num(e.target.value) })} />
                <input class='cms-input' type='number' value={f.max ?? ''} placeholder={['text', 'email', 'url'].includes(f.type) ? '255' : ''} onInput={(e: any) => set({ max: num(e.target.value) })} />
              </div>
            </Row>
          ) : null}
          {f.type === 'image' || f.type === 'file' ? (
            <Row
              label={T('collections.uploads', 'Uploads')}
              hint={T('collections.uploadsHint', 'Kinds that visitors may upload in a form, such as .pdf,.docx (empty: {list}); the largest in MB (at most 4.8)', { list: (f.type === 'image' ? IMAGE_EXTENSIONS : FILE_EXTENSIONS).join(' ') })}
            >
              <div class='cms-line'>
                <input class='cms-input cms-code' value={f.accept || ''} placeholder={f.type === 'image' ? '.jpg,.png' : '.pdf,.docx'} onInput={(e: any) => set({ accept: String(e.target.value).trim() || undefined })} />
                <input class='cms-input' type='number' step='0.1' style='max-width:90px' value={f.maxSize ?? ''} placeholder='4.8' onInput={(e: any) => set({ maxSize: num(e.target.value) })} />
              </div>
              <label>
                <input type='checkbox' checked={!!f.private} onChange={(e: any) => set({ private: e.target.checked || undefined })} />{' '}
                {T('collections.privateFile', 'Private: only who may read this field gets the file (its address ends after an hour or two); for files uploaded from now on')}
              </label>
            </Row>
          ) : null}
          {f.type === 'select' ? (
            <Row label={T('collections.choices', 'Choices')} hint={T('collections.oneALineValue', 'One a line: value = label')}>
              <textarea
                class='cms-input cms-code' rows={6}
                onInput={(e: any) => {
                  const lines = String(e.target.value).split('\n').map((x) => x.trim()).filter(Boolean);
                  set({
                    options: lines.map((line) => {
                      const [value, ...rest] = line.split('=');
                      const label = rest.join('=').trim();
                      const before = f.options?.find((o) => o.value === value.trim());
                      return clean({ value: value.trim(), label: label ? withLabel(before?.label, label) : undefined });
                    }),
                  });
                }}
              >
                {options}
              </textarea>
            </Row>
          ) : null}
          {f.type === 'select' ? (
            <Row label={T('collections.transitions', 'Allowed changes')} hint={T('collections.transitionsHint', 'JSON: the values it may go to from each value; "" those a new record starts with (empty: any change)')}>
              <textarea
                class='cms-input cms-code' rows={4} placeholder='{ "": ["draft"], "draft": ["sent", "void"], "sent": ["paid", "void"] }'
                onInput={(e: any) => {
                  const t = String(e.target.value).trim();
                  try {
                    set({ transitions: t ? JSON.parse(t) : undefined });
                  } catch {
                    // not JSON yet: the check says so when saved
                  }
                }}
              >
                {f.transitions ? JSON.stringify(f.transitions) : ''}
              </textarea>
            </Row>
          ) : null}
          {f.type === 'lines' ? (
            <Row label={T('collections.columns', 'Columns')} hint={T('collections.columnsHint', 'JSON: each { name, type (text, int, number, date, select), label, required, options, min, max, width }')}>
              <textarea
                class='cms-input cms-code' rows={6} placeholder='[{ "name": "item", "type": "text", "required": true, "width": 3 }, { "name": "qty", "type": "number", "min": 0 }, { "name": "price", "type": "number" }]'
                onInput={(e: any) => {
                  const t = String(e.target.value).trim();
                  try {
                    set({ columns: t ? JSON.parse(t) : undefined });
                  } catch {
                    // not JSON yet
                  }
                }}
              >
                {f.columns ? JSON.stringify(f.columns, null, 1) : ''}
              </textarea>
            </Row>
          ) : null}
          {f.type === 'int' || f.type === 'number' || f.type === 'text' || f.type === 'date' || f.type === 'datetime' ? (
            <Row label={T('collections.rollup', 'Worked out from')} hint={T('collections.rollupHint2', 'The records of another collection that point here: chapter.book count, vote.answer sum value, chapter.book last title by n (empty: written like any field)')}>
              <input
                class='cms-input cms-code' placeholder={f.type === 'int' || f.type === 'number' ? 'chapter.book count' : 'chapter.book last title by n'}
                value={f.rollup ? `${f.rollup.from}.${f.rollup.ref} ${f.rollup.op}${f.rollup.field ? ' ' + f.rollup.field : ''}${f.rollup.by ? ' by ' + f.rollup.by : ''}` : ''}
                onInput={(e: any) => {
                  const m = /^\s*([a-z0-9_]+)\.([a-z0-9_]+)\s+(count|sum|avg|min|max|first|last)(?:\s+([a-z0-9_]+))?(?:\s+by\s+([a-z0-9_]+))?\s*$/i.exec(String(e.target.value));
                  set({ rollup: m ? { from: m[1], ref: m[2], op: m[3].toLowerCase() as any, ...(m[4] ? { field: m[4] } : {}), ...(m[5] ? { by: m[5] } : {}), ...(f.rollup?.filter ? { filter: f.rollup.filter } : {}) } : undefined });
                }}
              />
            </Row>
          ) : null}
          {f.type === 'int' || f.type === 'number' ? (
            <Row label={T('collections.views', 'Counts views')} hint={T('collections.viewsHint', 'A page that shows a record (its data source: A view) adds one, once a visitor in 10 minutes')}>
              <input type='checkbox' checked={!!f.views} onChange={(e: any) => set({ views: e.target.checked || undefined })} />
            </Row>
          ) : null}
          <Row
            label={T('collections.readRules', 'Who may read it')}
            hint={T('collections.readRulesHint', 'JSON rules as those of the collection: who, and of which records (a filter). Others get nothing of this field, and may not filter or sort by it. Empty: as the collection says.')}
          >
            <textarea
              class='cms-input cms-code' rows={3} placeholder={'[{ "roles": ["login"] }, { "roles": ["public"], "filter": { "paid": false } }]'}
              onInput={(e: any) => {
                const t = String(e.target.value).trim();
                try {
                  set({ read: t ? JSON.parse(t) : undefined });
                } catch {
                  // not JSON yet: the check says so when saved
                }
              }}
            >
              {f.read ? JSON.stringify(f.read) : ''}
            </textarea>
          </Row>
          {f.type === 'ref' ? (
            <Row label={T('collections.pointsTo', 'Points to')}>
              <select class='cms-input' onChange={(e: any) => set({ ref: e.target.value || undefined })}>
                <option value=''>{T('collections.chooseACollection', '(choose a collection)')}</option>
                {[...list().map((c) => c.name), ...(list().some((c) => c.name === def()!.name) ? [] : [def()!.name])].map((n) => <option value={n} selected={f.ref === n}>{n}</option>)}
              </select>
            </Row>
          ) : null}
        </div>
      ),
      ok: () => change((d) => ({ ...d, fields: d.fields.map((x, j) => (j === i ? next : x)) }), true),
    });
  };

  // ---- who may do what

  const AccessTab = () => (
    <div>
      <div class='cms-hint' style='padding:4px 0 8px'>
        {T('collections.rulesOnlyAllowWithout', 'Rules only allow: without a rule nobody may (editors always may). Roles: public (everybody), login (signed in) or roles of the app. Filters: created by is $USER (their own), published is yes.')}
      </div>
      {ACTIONS.map((a) => (
        <div style='padding:8px 0;border-bottom:1px solid var(--cms-line)'>
          <div class='cms-line' style='gap:8px'>
            <b>{T(`collections.action.${a}`, ACTION_LABEL[a][0])}</b>
            <span class='cms-hint'>{T(`collections.actionHint.${a}`, ACTION_LABEL[a][1])}</span>
            <span class='cms-grow'></span>
            <select class='cms-input' style='width:130px;flex:none;height:24px;font-size:12px' onChange={(e: any) => {
              const v = e.target.value;
              e.target.value = '';
              const rule: AccessRule | null = v === 'public' ? { roles: ['public'] } : v === 'login' ? { roles: ['login'] } : v === 'own' ? { roles: ['login'], filter: { created_by: '$USER' } } : null;
              if (rule) change((d) => ({ ...d, access: { ...(d.access || {}), [a]: [...(d.access?.[a] || []), rule] } }), true);
            }}>
              <option value=''>+ {T('collections.rule', 'Rule')}</option>
              <option value='public'>{T('collections.everybody', 'Everybody')}</option>
              <option value='login'>{T('collections.signedIn', 'Signed in')}</option>
              {a !== 'create' ? <option value='own'>{T('collections.theirOwnRecords', 'Their own records')}</option> : null}
            </select>
          </div>
          {() => {
            shape();
            const rules = untrack(def)!.access?.[a] || [];
            if (!rules.length) return <div class='cms-hint'>{T('collections.nobodyOnlyEditors', 'Nobody (only editors)')}</div>;
            return rules.map((_, i) => <RuleRow a={a} i={i} />);
          }}
        </div>
      ))}
    </div>
  );
  const RuleRow = (q: { a: CollectionAction; i: number }) => {
    const rule = () => def()?.access?.[q.a]?.[q.i];
    const setRule = (patch: Partial<AccessRule>) =>
      change((d) => ({ ...d, access: { ...(d.access || {}), [q.a]: (d.access?.[q.a] || []).map((r, j) => (j === q.i ? clean({ ...r, ...patch }) : r)) } }));
    return (
      <div class='cms-line' style='gap:6px;margin-top:6px;align-items:flex-start'>
        <div style='width:180px'>
          <input class='cms-input cms-code' title={T('collections.rolesWithCommas', 'Roles, with commas')} value={() => (rule()?.roles || []).join(', ')} onInput={(e: any) => setRule({ roles: e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean) })} />
          <div class='cms-hint'>{T('collections.who', 'Who')}</div>
        </div>
        {q.a !== 'create' ? (
          <div class='cms-grow'>
            <FilterEditor value={() => rule()?.filter} onChange={(f) => setRule({ filter: f })} fields={() => def()?.fields || []} />
            <div class='cms-hint'>{T('collections.whichRecordsAFilter', 'Which records (a filter)')}</div>
          </div>
        ) : (
          <span class='cms-grow'></span>
        )}
        {q.a !== 'delete' ? (
          <div style='width:200px'>
            <input
              class='cms-input cms-code' placeholder={T('collections.allFields', 'All fields')} value={() => (rule()?.fields || []).join(', ')}
              onInput={(e: any) => {
                const fields = e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean);
                setRule({ fields: fields.length ? fields : undefined });
              }}
            />
            <div class='cms-hint'>{q.a === 'list' || q.a === 'get' ? T('collections.fieldsTheySee', 'Fields they see') : T('collections.fieldsTheyFillIn', 'Fields they fill in')}</div>
          </div>
        ) : null}
        <button class='cms-btn small' onClick={() => change((d) => ({ ...d, access: { ...(d.access || {}), [q.a]: (d.access?.[q.a] || []).filter((_, j) => j !== q.i) } }), true)}>×</button>
      </div>
    );
  };

  // ---- the table: against the definition; the dangerous things (a rebuild, backups)

  // ---- records

  /** a CSV file (UTF-8, or GB18030 as spreadsheets on Chinese Windows save it): checked first, imported when confirmed */
  const pickCsv = (name: string, reload: () => Promise<unknown>) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.tsv,.txt,text/csv,text/plain';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.onchange = async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return;
      if (file.size > 4.5 * 1024 * 1024) return setError(T('collections.theFileIsToo', 'The file is too big (4.5 MB at most): split it'));
      const buf = await file.arrayBuffer();
      let csv: string;
      try {
        csv = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      } catch {
        csv = new TextDecoder('gb18030').decode(buf);
      }
      const r = await call('admin/csv/import', { c: name, csv, write: false });
      if (r.status !== 'ok') return setError(r.message || r.code);
      importDialog(name, file.name, csv, r.result, reload);
    };
    input.click();
  };
  const importDialog = (name: string, fileName: string, csv: string, check: ImportResult, reload: () => Promise<unknown>) => {
    const [done, setDone] = createSignal<ImportResult | null>(null);
    const [busy, setBusy] = createSignal(false);
    const lineText = (l: ImportResult['lines'][number]) =>
      l.message || Object.entries(l.errors || {}).map(([k, v]) => `${k}: ${errorText(v as ValueError, designerLang())}`).join('；');
    openModal({
      title: T('collections.importFile', 'Import {file}', { file: fileName }),
      wide: true,
      body: () => (
        <div class='cms-import' style='padding:4px 10px'>
          {() => {
            const r = done() || check;
            return (
              <div>
                <div style='margin-bottom:6px;font-weight:600'>
                  {done()
                    ? T('collections.importedCreatedNewUpdated', 'Imported: {created} new, {updated} changed', { ...r }) + (r.failed ? T('collections.failedRowsNot', '; {failed} rows not', { ...r }) : '')
                    : T('collections.rowsRowsCreatedNew', '{rows} rows: {created} new, {updated} changed (rows with an id)', { ...r }) + (r.failed ? T('collections.failedWithErrorsLeft', ', {failed} with errors (left out)', { ...r }) : '')}
                </div>
                {r.ignored.length ? <div class='cms-hint'>{T('collections.columnsThatAreNo', 'Columns that are no field, left out: {columns}', { columns: r.ignored.join(T('collections.sign3', ', ')) })}</div> : null}
                {r.lines.length ? (
                  <table class='cms-table' style='margin-top:6px;font-size:12px'>
                    <tr><th>{T('collections.line', 'Line')}</th><th>id</th><th style='text-align:left'>{T('collections.error', 'Error')}</th></tr>
                    {r.lines.map((l) => <tr><td>{String(l.line)}</td><td>{l.id ? String(l.id) : ''}</td><td class='cms-error'>{lineText(l)}</td></tr>)}
                  </table>
                ) : null}
                {done() ? null : (
                  <div class='cms-hint' style='margin-top:8px'>
                    {T('collections.theFirstLineNames', 'The first line names the fields (or their labels). Formats and required values are checked here; unique values, references and rules when importing (rows that fail are left out). Each row is like a new or changed record in the admin (hooks and flows run).')}
                  </div>
                )}
              </div>
            );
          }}
        </div>
      ),
      okText: () => (done() ? T('collections.close', 'Close') : busy() ? '…' : T('collections.importN', 'Import {n}', { n: check.created + check.updated })),
      ok: async () => {
        if (done()) return true;
        if (busy() || !(check.created + check.updated)) return false;
        setBusy(true);
        const r = await call('admin/csv/import', { c: name, csv, write: true });
        setBusy(false);
        if (r.status !== 'ok') {
          setError(r.message || r.code);
          return true;
        }
        setDone(r.result);
        void reload();
        return false;
      },
    });
  };

  const RecordsTab = () => {
    const d = untrack(applied)!;
    const name = d.name;
    const [items, setItems] = createSignal<any[]>([]);
    const [total, setTotal] = createSignal(0);
    const [busy, setBusy] = createSignal(false);
    const shownFields = d.fields.filter((f) => !['longtext', 'markdown', 'json'].includes(f.type)).slice(0, 6);
    const refs = d.fields.filter((f) => f.type === 'ref').map((f) => f.name);
    // the table's search, sort and page (DataTable, rows from the server)
    let st: TableState = { sort: { key: 'id', dir: 'desc' }, query: '', filters: {}, page: 1, pageSize: LIST_SIZES[0] };
    const searchOf = () => {
      const text = st.query.trim();
      return text && d.titleField ? { [d.titleField]: { _contains: text } } : text && /^\d+$/.test(text) ? { id: Number(text) } : undefined;
    };
    let timer: any;
    const load = async () => {
      setBusy(true);
      const search = searchOf();
      const sort = st.sort ? `${st.sort.dir === 'desc' ? '-' : ''}${st.sort.key}` : '';
      const args = [`c=${name}`, `limit=${st.pageSize}`, `offset=${(st.page - 1) * st.pageSize}`, sort ? `sort=${sort}` : '', search ? `filter=${encodeURIComponent(JSON.stringify(search))}` : '', refs.length ? `expand=${refs.join(',')}` : ''].filter(Boolean);
      const r = await call(`admin/data/list?${args.join('&')}`);
      setBusy(false);
      if (r.status !== 'ok') return setError(r.message || r.code);
      setItems(r.items);
      setTotal(r.total);
    };
    void load();
    const columns: Column<any>[] = [
      { key: 'id', title: 'id', width: 80, sortable: true, render: (it) => (<span class='cms-code'>{String(it.id)}</span>) as any },
      ...shownFields.map((f): Column<any> => ({ key: f.name, title: labelOf(f.label, designerLang()) || f.name, minWidth: 100, sortable: f.type !== 'ref' && f.type !== 'i18n', format: (v) => cellText(f, v) })),
      { key: 'updated_at', title: T('collections.updated', 'Updated'), width: 170, sortable: true, render: (it) => (<span class='cms-hint'>{when(String(it.updated_at || ''))} {it.updated_by || ''}</span>) as any },
    ];
    return (
      <DataTable
        testID='cms-records' columns={columns} rows={items} loading={busy} search sort={st.sort} pageSize={LIST_SIZES[0]} pageSizes={LIST_SIZES} jump
        remote={{
          total,
          onChange: (next) => {
            const typed = next.query !== st.query;
            st = next;
            clearTimeout(timer);
            // a search waits for the typing to stop
            if (typed) timer = setTimeout(() => void load(), 300);
            else void load();
          },
        }}
        onRowPress={(it) => editRecord(d, it, load)}
        toolbar={
          (
            <div class='cms-line' style='gap:8px'>
              <button class='cms-btn small' onClick={() => editRecord(d, null, load)}>+ {T('collections.newRecord', 'New record')}</button>
              <button class='cms-btn small' onClick={() => void load()}>↻</button>
              <button class='cms-btn small cms-csv-out' title={T('collections.exportCsvWithA', 'Export CSV (with a search: what it finds)')} onClick={() => {
                // a download (Content-Disposition): the page stays; not a link, which the router would take
                const search = searchOf();
                location.href = `/api/cms/admin/csv?c=${name}${search ? `&filter=${encodeURIComponent(JSON.stringify(search))}` : ''}`;
              }}>{T('collections.export', 'Export')}</button>
              <button class='cms-btn small cms-csv-in' title={T('collections.importCsvARow', 'Import CSV: a row with an id changes that record, others are new')} onClick={() => pickCsv(name, load)}>{T('collections.import', 'Import…')}</button>
            </div>
          ) as any
        }
      />
    );
  };

  /** a record in a window: new (item null) or to change */
  const editRecord = async (d: CollectionDef, item: any | null, done: () => void) => {
    const langs = site().langs;
    // the record as it is (the list has refs expanded)
    let values: { [k: string]: unknown } = {};
    if (item) {
      const r = await call(`admin/data/get?c=${d.name}&id=${item.id}`);
      if (r.status !== 'ok') return setError(r.message || r.code);
      values = r.item;
    } else for (const f of d.fields) if (f.default !== undefined) values[f.name] = clone(f.default);
    const [errors, setErrors] = createSignal<{ [k: string]: string }>({});
    const [general, setGeneral] = createSignal('');
    const set = (k: string, v: unknown) => (values = { ...values, [k]: v });
    // the records that a reference may point to
    const refOptions: { [field: string]: () => { id: number; title: string }[] } = {};
    for (const f of d.fields.filter((x) => x.type === 'ref' && x.ref)) {
      const [opts, setOpts] = createSignal<{ id: number; title: string }[]>([]);
      refOptions[f.name] = opts;
      const target = list().find((c) => c.name === f.ref)?.def;
      const title = target?.titleField;
      void call(`admin/data/list?c=${f.ref}&limit=200${title ? `&fields=${title}` : ''}`).then((r) => {
        if (r.status === 'ok') setOpts(r.items.map((x: any) => ({ id: x.id, title: title ? cellText(target!.fields.find((y) => y.name === title), x[title]) : `#${x.id}` })));
      });
    }
    const local = (iso: unknown) => {
      if (typeof iso !== 'string' || !iso) return '';
      const t = new Date(iso);
      if (isNaN(t.getTime())) return '';
      const two = (n: number) => String(n).padStart(2, '0');
      return `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}T${two(t.getHours())}:${two(t.getMinutes())}`;
    };
    const input = (f: CollectionField) => {
      if (f.type === 'card' || f.type === 'swatch') askDesign();
      const v = values[f.name];
      switch (f.type) {
        case 'longtext':
        case 'markdown':
          return <textarea class={`cms-input${f.type === 'markdown' ? ' cms-code' : ''}`} rows={f.type === 'markdown' ? 8 : 4} onInput={(e: any) => set(f.name, e.target.value)}>{typeof v === 'string' ? v : ''}</textarea>;
        case 'json':
        case 'lines':
          return <textarea class='cms-input cms-code' rows={5} onInput={(e: any) => set(f.name, e.target.value)}>{v === undefined || v === null ? '' : JSON.stringify(v, null, 2)}</textarea>;
        case 'i18n':
          return (
            <div style='display:flex;flex-direction:column;gap:4px'>
              {langs.map((l) => (
                <div class='cms-line'>
                  <span class='cms-hint' style='width:28px'>{l}</span>
                  <input class='cms-input' value={isObject(v) ? String((v as any)[l] ?? '') : typeof v === 'string' && l === langs[0] ? v : ''} onInput={(e: any) => {
                    const now = isObject(values[f.name]) ? { ...(values[f.name] as object) } : {};
                    set(f.name, { ...now, [l]: e.target.value });
                  }} />
                </div>
              ))}
            </div>
          );
        case 'int':
        case 'number':
          return <input class='cms-input' type='number' value={v === null || v === undefined ? '' : String(v)} onInput={(e: any) => set(f.name, e.target.value)} />;
        case 'bool':
          return (
            <div style='text-align:left'>
              <input type='checkbox' checked={v === true} onChange={(e: any) => set(f.name, e.target.checked)} />
            </div>
          );
        case 'date':
          return <input class='cms-input' type='date' value={typeof v === 'string' ? v : ''} onInput={(e: any) => set(f.name, e.target.value)} />;
        case 'datetime':
          return <input class='cms-input' type='datetime-local' value={local(v)} onInput={(e: any) => set(f.name, e.target.value ? new Date(e.target.value).toISOString() : '')} />;
        case 'select':
          return (
            <select class='cms-input' onChange={(e: any) => set(f.name, e.target.value)}>
              <option value=''>{T('collections.none', '(none)')}</option>
              {(f.options || []).map((o) => <option value={o.value} selected={v === o.value}>{labelOf(o.label, designerLang()) || o.value}</option>)}
            </select>
          );
        case 'ref':
          return (
            <>
              {() => (
                <select class='cms-input' onChange={(e: any) => set(f.name, e.target.value ? Number(e.target.value) : null)}>
                  <option value=''>{T('collections.none', '(none)')}</option>
                  {refOptions[f.name]().map((o) => <option value={String(o.id)} selected={v === o.id}>{`${o.title} (#${o.id})`}</option>)}
                </select>
              )}
            </>
          );
        case 'card':
          return (
            <>
              {() => (
                <select class='cms-input' onChange={(e: any) => set(f.name, e.target.value || null)}>
                  <option value=''>{T('collections.none', '(none)')}</option>
                  {designInfo().cards.map((c) => <option value={c.id} selected={v === c.id}>{c.title && c.title !== c.id ? `${c.title} (${c.id})` : c.id}</option>)}
                </select>
              )}
            </>
          );
        case 'swatch': {
          const [chosen, setChosen] = createSignal(typeof v === 'string' ? v : '');
          return <SwatchSelect value={chosen} site={() => designInfo().site} onChange={(x) => (setChosen(x), set(f.name, x || null))} />;
        }
        case 'image':
        case 'file':
          return (
            <div class='cms-line'>
              <input class='cms-input' value={typeof v === 'string' ? v : ''} ref={(el: any) => (imageInputs[f.name] = el)} onInput={(e: any) => set(f.name, e.target.value)} />
              {typeof v === 'string' && v && f.type === 'file' ? <a class='cms-btn' href={v} target='_blank'>{T('collections.open', 'Open')}</a> : null}
              {f.private ? (
                <button class='cms-btn' onClick={() => uploadPrivate(f.name, (url) => (set(f.name, url), imageInputs[f.name] && (imageInputs[f.name].value = url), reopen()))}>{T('collections.upload', 'Upload…')}</button>
              ) : (
                <button class='cms-btn' onClick={() => openMediaLibrary({ only: f.type === 'image' ? 'image' : undefined, pick: (url) => (set(f.name, url), imageInputs[f.name] && (imageInputs[f.name].value = url), reopen()) })}>{T('collections.choose', 'Choose…')}</button>
              )}
            </div>
          );
      }
      return <input class='cms-input' type={f.type === 'email' ? 'email' : 'text'} value={v === null || v === undefined ? '' : String(v)} onInput={(e: any) => set(f.name, e.target.value)} />;
    };
    const imageInputs: { [k: string]: any } = {};
    /** a file of a private field: never in the media library, which everybody can load from */
    const uploadPrivate = (field: string, done: (url: string) => void) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        const r = await fetch(`/api/cms/upload?c=${encodeURIComponent(def.name)}&f=${encodeURIComponent(field)}&name=${encodeURIComponent(file.name)}`, { method: 'POST', credentials: 'include', body: file }).then((x) => x.json(), (e) => ({ status: 'error', message: String(e?.message || e) }));
        if (r.status !== 'ok') return setError(r.message || r.code);
        done(r.url);
      };
      input.click();
    };
    const saveIt = async () => {
      const data: { [k: string]: unknown } = {};
      const errs: { [k: string]: string } = {};
      for (const f of d.fields) {
        let v = values[f.name];
        if ((f.type === 'json' || f.type === 'lines') && typeof v === 'string') {
          try {
            v = v.trim() ? JSON.parse(v) : null;
          } catch {
            errs[f.name] = errorText({ error: 'type' }, designerLang());
            continue;
          }
        }
        data[f.name] = v === '' ? null : v;
      }
      setErrors(errs);
      if (Object.keys(errs).length) return false;
      const r = item
        ? await saveChecked((base?: string) => call('admin/data/update', { c: d.name, id: item.id, data, base: base ?? item.updated_at }), (x) => x.base)
        : await call('admin/data/create', { c: d.name, data });
      if (r.status !== 'ok') {
        const e: { [k: string]: string } = {};
        for (const k of Object.keys(r.errors || {})) e[k] = errorText(r.errors[k] as ValueError, designerLang());
        setErrors(e);
        setGeneral(Object.keys(e).length ? '' : r.message || r.code);
        return false;
      }
      done();
      const warning = mailWarning(r as any, designerLang());
      if (warning) void tell(warning);
    };
    const del = async () => {
      if (!item || !(await askSure(T('collections.deleteRecordId', 'Delete record #{id}?', { id: item.id }), { okText: T('collections.delete', 'Delete'), destructive: true }))) return;
      const r = await call('admin/data/delete', { c: d.name, id: item.id });
      if (r.status !== 'ok') return setGeneral(r.message || r.code);
      reopenOff = true;
      closeModal();
      done();
    };
    let reopenOff = false;
    // the media library is a window too: this one again after it
    const reopen = () => !reopenOff && setTimeout(show, 0);
    const show = () =>
      openModal({
        title: item ? `${labelOf(d.label, designerLang()) || d.name} #${item.id}` : T('collections.newRecordName', 'New record: {name}', { name: labelOf(d.label, designerLang()) || d.name }),
        wide: true,
        body: () => (
          <div>
            {d.fields.map((f) => (
              <Row label={`${labelOf(f.label, designerLang()) || f.name}${f.required ? ' *' : ''}`} hint={f.name} wide>
                {input(f)}
                <div class='cms-error'>{() => errors()[f.name] || ''}</div>
              </Row>
            ))}
            {item ? <div class='cms-hint' style='padding:4px 10px'>{`${T('collections.made', 'Made')} ${when(String(values.created_at || ''))} ${values.created_by || ''} · ${T('collections.updated', 'Updated')} ${when(String(values.updated_at || ''))} ${values.updated_by || ''}`}</div> : null}
            <div class='cms-line' style='padding:4px 10px'>
              <div class='cms-error cms-grow'>{general}</div>
              {item ? <button class='cms-btn small' style='color:var(--cms-red)' onClick={() => void del()}>{T('collections.deleteIt', 'Delete it')}</button> : null}
            </div>
          </div>
        ),
        ok: saveIt,
        okText: T('collections.save', 'Save'),
      });
    show();
  };

  // ---- pages for the collection

  const generate = () => {
    const d = applied()!;
    let base = `/${d.name.replace(/_/g, '-')}`;
    let prefix = d.name.replace(/_/g, '-');
    let manageBase = '';
    const which = new Set<CrudPage>(['list', 'detail', 'manage']);
    let open = !(d.access?.list?.length || d.access?.get?.length);
    let publish = true;
    const [result, setResult] = createSignal<{ id: string; path?: string; ok: boolean; message?: string }[]>([]);
    const PAGES: [CrudPage, string, () => string][] = [
      ['list', T('collections.list', 'List'), () => base],
      ['detail', T('collections.aRecord', 'A record'), () => `${base}/:id`],
      ['create', T('collections.new', 'New'), () => `${base}/new`],
      ['edit', T('collections.change', 'Change'), () => `${base}/:id/edit`],
      ['manage', T('collections.manage', 'Admin: all, add one, change, publish, delete (in the admin menu; with its flows)'), () => manageBase || `/manage${base}`],
    ];
    openModal({
      title: T('collections.pagesForName', 'Pages for {name}', { name: d.name }),
      body: () => (
        <div>
          <Row label={T('collections.address', 'Address')}>
            <input class='cms-input cms-code' value={base} onInput={(e: any) => (base = e.target.value.trim())} />
          </Row>
          <Row label={T('collections.pageIds', 'Page ids')}>
            <input class='cms-input cms-code' value={prefix} onInput={(e: any) => (prefix = e.target.value.trim())} />
          </Row>
          <Row label={T('collections.pages', 'Pages')}>
            <div style='display:flex;flex-direction:column;gap:2px'>
              {PAGES.map(([k, text, path]) => (
                <label class='cms-line'>
                  <input type='checkbox' checked={which.has(k)} onChange={(e: any) => (e.target.checked ? which.add(k) : which.delete(k))} /> {text} <span class='cms-hint cms-code'>{path()}</span>
                </label>
              ))}
            </div>
          </Row>
          <Row label={T('collections.adminAddress', 'Admin address')} hint={T('collections.adminAddressHint', 'Empty: /manage and the address')}>
            <input class='cms-input cms-code' placeholder={`/manage${base}`} onInput={(e: any) => (manageBase = e.target.value.trim())} />
          </Row>
          <Row label={T('collections.visitors', 'Visitors')}>
            <label class='cms-line'>
              <input type='checkbox' checked={open} onChange={(e: any) => (open = e.target.checked)} /> {T('collections.everybodyMaySeeThem', 'Everybody may see them (list, record)')}
            </label>
          </Row>
          <Row label={T('collections.publish', 'Publish')}>
            <label class='cms-line'>
              <input type='checkbox' checked={publish} onChange={(e: any) => (publish = e.target.checked)} /> {T('collections.publishThem', 'Publish the pages at once (the admin menu shows published pages)')}
            </label>
          </Row>
          {() => <ModuleResult list={result()} designUrl={p.designUrl} />}
        </div>
      ),
      ok: async () => {
        if (result().length) return true;
        if (dirty()) {
          setError(T('collections.saveTheCollectionFirst', 'Save the collection first'));
          return true;
        }
        const out: { id: string; path?: string; ok: boolean; message?: string }[] = [];
        if (open) {
          const access = { ...(d.access || {}) };
          const has = (a: 'list' | 'get') => access[a]?.some((r) => r.roles.includes('public'));
          // visitors: what is published, when the collection has a status (admins: all of it)
          const rule = d.fields.some((f) => f.name === 'status' && f.options?.some((o) => o.value === 'published')) ? { roles: ['public'], filter: { status: 'published' } } : { roles: ['public'] };
          if (!has('list')) access.list = [...(access.list || []), rule];
          if (!has('get')) access.get = [...(access.get || []), rule];
          // with the saved draft, if there is one (it stays)
          const o = outgoing()!;
          const r = await call('admin/collection/save', { def: { ...o.sent, access: { ...(o.sent.access || {}), list: access.list, get: access.get } }, rev: rev(), renames: o.renames, draft: true });
          if (r.status !== 'ok') out.push({ id: T('collections.rules', 'Rules'), ok: false, message: r.message || r.code });
        }
        const r = await call('admin/module/make', { collection: d.name, base, id: prefix, pages: [...which], manageBase: manageBase || undefined, publish });
        if (r.status !== 'ok') out.push({ id: d.name, ok: false, message: r.message || r.code });
        else out.push(...r.parts.map((x: any) => ({ id: x.kind === 'flow' ? `${T('collections.flow', 'Flow')} ${x.name}` : x.name, path: x.path, ok: x.ok, message: x.message })));
        await reload();
        const name = d.name;
        setCurrent(null);
        void select(name, true);
        setResult(out);
        return false;
      },
      okText: T('collections.makeThem', 'Make them'),
    });
  };

  return (
    <div css={panelCss} class='cms-coll cms-split'>
      <div class='cms-split-list'>
        <div class='cms-line' style='padding:10px;gap:6px'>
          <b class='cms-grow'>{T('collections.collections', 'Collections')}</b>
          <button class='cms-btn small' onClick={() => void create()}>+ {T('collections.new', 'New')}</button>
          <button class='cms-btn small' onClick={() => void reload()}>↻</button>
        </div>
        <div class='cms-line' style='padding:0 10px 6px;gap:6px'>
          <input class='cms-input' placeholder={T('pages.search', 'Search…')} onInput={(e: any) => setQ(e.target.value.toLowerCase())} />
          <button
            class='cms-btn'
            title={T('collections.exportHint', 'Collections in a file (their records too, if you like), to import in Site › Export / import')}
            onClick={() => openPartsExport('collections', list().map((c) => ({ id: c.name, label: labelOf(c.def.label, designerLang()) || c.name, hint: `${c.name} · ${c.count}` })), current() ? [current()!] : [])}
          >
            {T('collections.exportSome', 'Export…')}
          </button>
        </div>
        <div class='cms-split-rows'>
          <ListTable
            id='collections' narrow rows={found} rowKey={(c) => c.name} active={current} onRowPress={(c) => void select(c.name)}
            columns={[
              {
                key: 'name', title: T('collections.collection', 'Collection'), sortable: true, value: (c) => labelOf(c.def.label, designerLang()) || c.name,
                render: (c) => (
                  <div>
                    <div>{labelOf(c.def.label, designerLang()) || c.name}</div>
                    <div class='cms-hint cms-code'>{`${c.name} · ${c.count}`}</div>
                  </div>
                ) as any,
              },
              { key: 'updated_at', title: T('pages.updated', 'Updated'), width: 96, sortable: true, render: (c) => (<span class='cms-hint'>{when(c.updated_at)}</span>) as any },
            ] as Column<CollectionInfo>[]}
          />
          {() => (list().length ? null : <div class='cms-hint' style='padding:10px'>{T('collections.noCollectionsYetA', 'No collections yet. A collection is a table: news, products, messages …')}</div>)}
        </div>
      </div>
      <div class='cms-split-main'>
        {() =>
          opened() ? (
            <>
              <div class='cms-line cms-split-bar'>
                <b>{() => (rev() ? def()?.name : def()?.name || T('collections.newCollection', 'New collection'))}</b>
                <div class='cms-seg'>
                  <button class={() => (tab() === 'fields' ? 'on' : '')} onClick={() => setTab('fields')}>{T('collections.fields', 'Fields')}</button>
                  <button class={() => (tab() === 'access' ? 'on' : '')} onClick={() => setTab('access')}>{T('collections.rules', 'Rules')}</button>
                  <button class={() => (tab() === 'records' ? 'on' : '')} disabled={() => !rev()} onClick={() => setTab('records')}>{T('collections.records', 'Records')}</button>
                  <button class={() => `${tab() === 'table' ? 'on' : ''} cms-tab-table${tableCount() ? ' cms-tab-warn' : ''}`} disabled={() => !rev()} onClick={() => setTab('table')}>
                    {() => (tableCount() ? T('collections.tableN', 'Table ({n} changes)', { n: tableCount() }) : T('collections.table', 'Table'))}
                  </button>
                </div>
                <span class='cms-grow'></span>
                <button class='cms-btn small' disabled={() => !rev()} onClick={generate}>{T('collections.makePages', 'Make pages…')}</button>
                <button class='cms-btn small' disabled={() => !rev()} title={T('collections.exportOneHint', 'This collection and its records in a file, to import in Site › Export / import')} onClick={() => void exportParts('collections', [def()!.name], true)}>{T('collections.exportOne', 'Export')}</button>
                <button class='cms-btn small' style='color:var(--cms-red)' onClick={() => void remove()}>{T('collections.delete', 'Delete')}</button>
                <button class='cms-btn small primary' disabled={() => !dirty()} title={T('collections.saveHint', 'Saves the definition; the table changes only with Apply')} onClick={() => void save()}>{T('collections.save', 'Save')}</button>
              </div>
              {() =>
                pending().length ? (
                  <div class='cms-pending'>
                    <span>{T('collections.pendingText', 'Saved, not applied to the table yet: {list}', { list: pending().map(pendingText).join(T('collections.sign2', ', ')) })}</span>
                    <button class='cms-btn small cms-discard' onClick={() => void discard()}>{T('collections.discard', 'Drop these changes')}</button>
                  </div>
                ) : null}
              <div class='cms-error' style='padding:4px 12px'>{error}</div>
              <div style='flex:1;overflow:auto;padding:4px 12px 16px'>
                {() => {
                  shape();
                  const t = tab();
                  return untrack(() => (t === 'fields' ? <FieldsTab /> : t === 'access' ? <AccessTab /> : t === 'table' ? <TableTab /> : <RecordsTab />));
                }}
              </div>
            </>
          ) : (
            <div class='cms-hint' style='padding:24px'>{T('collections.chooseACollectionOr', 'Choose a collection, or make one.')}</div>
          )
        }
      </div>
      <ModalHost />
    </div>
  );
};

/** the comments of the records: who may write, a rating, moderation, who is told (comments.ts) */
const CommentsRow = (p: { def: () => CollectionDef | null; change: (fn: (d: CollectionDef) => CollectionDef) => void }) => {
  const clean = <T extends object,>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T;
  const cfg = () => p.def()?.comments;
  const set = (patch: Partial<CommentsConfig> | null) =>
    p.change((d) => clean({ ...d, comments: patch === null ? undefined : clean({ ...(d.comments || {}), ...patch }) as CommentsConfig }));
  const list = (v: string) => {
    const a = v.split(',').map((x) => x.trim()).filter(Boolean);
    return a.length ? a : undefined;
  };
  return (
    <Row label={T('collections.comments', 'Comments')} hint={T('collections.commentsHint', 'Members comment on a record (the Comments block); a notice tells the people of the record')}>
      <div style='display:flex;flex-direction:column;gap:6px'>
        <label>
          <input type='checkbox' class='cms-comments-on' checked={() => !!cfg()} onChange={(e: any) => set(e.target.checked ? {} : null)} /> {T('collections.commentsOn', 'Records have comments')}
        </label>
        {() =>
          cfg() ? (
            <div style='display:flex;flex-direction:column;gap:6px;padding-left:20px'>
              <label>
                <input type='checkbox' checked={!!untrack(cfg)!.rating} onChange={(e: any) => set({ rating: e.target.checked || undefined })} /> {T('collections.commentsRating', 'With a rating (1–5 stars)')}
              </label>
              <label>
                <input type='checkbox' checked={!!untrack(cfg)!.moderate} onChange={(e: any) => set({ moderate: e.target.checked || undefined })} /> {T('collections.commentsModerate', 'New comments wait for a moderator')}
              </label>
              <label class='cms-hint'>{T('collections.commentsRoles', 'Who may write (roles; login: every member)')}</label>
              <input class='cms-input cms-code' placeholder='login' value={(untrack(cfg)!.roles || []).join(', ')} onInput={(e: any) => set({ roles: list(e.target.value) })} />
              <label class='cms-hint'>{T('collections.commentsModerators', 'Moderators (roles; editors always)')}</label>
              <input class='cms-input cms-code' placeholder='admin' value={(untrack(cfg)!.moderators || []).join(', ')} onInput={(e: any) => set({ moderators: list(e.target.value) })} />
              <label class='cms-hint'>{T('collections.commentsNotify', 'Tell the members in these fields')}</label>
              <input class='cms-input cms-code' placeholder='created_by' value={(untrack(cfg)!.notify || []).join(', ')} onInput={(e: any) => set({ notify: list(e.target.value) })} />
              <label class='cms-hint'>{T('collections.commentsLink', 'A notice goes to')}</label>
              <input class='cms-input cms-code' placeholder='/tasks/{{id}}' value={untrack(cfg)!.link || ''} onInput={(e: any) => set({ link: e.target.value.trim() || undefined })} />
            </div>
          ) : null
        }
      </div>
    </Row>
  );
};

/** a record read by a secret of its own (the code of an order) by whoever has it: the field, and what they get */
const ByKeyRow = (p: { def: () => CollectionDef | null; change: (fn: (d: CollectionDef) => CollectionDef) => void }) => {
  const cfg = () => p.def()?.byKey;
  const keys = () => (p.def()?.fields || []).filter((f) => f.unique && ['text', 'email', 'url'].includes(f.type)).map((f) => f.name);
  const set = (k: CollectionDef['byKey']) =>
    p.change((d) => {
      const { byKey: _, ...rest } = d;
      return k ? { ...rest, byKey: k } : rest;
    });
  const list = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean);
  return (
    <Row label={T('collections.byKey', 'Read by a code')} hint={T('collections.byKeyHint', 'Whoever has the code of a record (an order to follow, the QR code of a table) gets these fields of it, without other rights')}>
      <div style='display:flex;flex-direction:column;gap:6px'>
        <label>
          <input type='checkbox' checked={() => !!cfg()} disabled={() => !keys().length && !cfg()} onChange={(e: any) => set(e.target.checked ? { field: keys()[0], fields: [keys()[0]] } : undefined)} />{' '}
          {T('collections.byKeyOn', 'A record may be read by its code (a unique text field)')}
        </label>
        {() =>
          cfg() ? (
            <div style='display:flex;flex-direction:column;gap:6px;padding-left:20px'>
              <label class='cms-hint'>{T('collections.byKeyFieldLong', 'The code (at least 8 random characters, e.g. {{code(10)}}: a short one can be guessed)')}</label>
              <select class='cms-input' onChange={(e: any) => set({ ...cfg()!, field: e.target.value })}>
                {keys().map((k) => <option value={k} selected={untrack(cfg)!.field === k}>{k}</option>)}
              </select>
              <label class='cms-hint'>{T('collections.byKeyFields', 'What they get (fields)')}</label>
              <input class='cms-input cms-code' placeholder='code, number, status, total' value={untrack(cfg)!.fields.join(', ')} onInput={(e: any) => set({ ...cfg()!, fields: list(e.target.value) })} />
            </div>
          ) : null
        }
      </div>
    </Row>
  );
};

/** what changed in each record, by whom and when (all fields, or some) */
const HistoryRow = (p: { def: () => CollectionDef | null; change: (fn: (d: CollectionDef) => CollectionDef) => void }) => {
  const cfg = () => p.def()?.history;
  const set = (h: CollectionDef['history']) =>
    p.change((d) => {
      const { history: _, ...rest } = d;
      return h ? { ...rest, history: h } : rest;
    });
  return (
    <Row label={T('collections.history', 'History')} hint={T('collections.historyHint', 'Keep what changed in each record, by whom and when (the data source History of a page shows it)')}>
      <div style='display:flex;flex-direction:column;gap:6px'>
        <label>
          <input type='checkbox' checked={() => !!cfg()} onChange={(e: any) => set(e.target.checked ? true : undefined)} /> {T('collections.historyOn', 'Keep the changes of records')}
        </label>
        {() =>
          cfg() ? (
            <input
              class='cms-input cms-code' placeholder={T('collections.historyFields', 'Only these fields (empty: all)')}
              value={typeof untrack(cfg) === 'object' ? (untrack(cfg) as { fields: string[] }).fields.join(', ') : ''}
              onInput={(e: any) => {
                const fields = String(e.target.value).split(',').map((x) => x.trim()).filter(Boolean);
                set(fields.length ? { fields } : true);
              }}
            />
          ) : null
        }
      </div>
    </Row>
  );
};

/** the records of a member whose account is deleted: kept without them, or deleted */
const MemberDeletedRow = (p: { def: () => CollectionDef | null; change: (fn: (d: CollectionDef) => CollectionDef) => void }) => (
  <Row label={T('collections.memberDeleted', 'When a member deletes the account')} hint={T('collections.memberDeletedHint', 'What happens to the records of a member whose account is deleted (by them or by an editor)')}>
    <select
      class='cms-input'
      onChange={(e: any) =>
        p.change((d) => {
          const { memberDeleted: _, ...rest } = d;
          return e.target.value === 'delete' ? { ...rest, memberDeleted: 'delete' } : rest;
        })
      }
    >
      <option value='keep' selected={untrack(p.def)?.memberDeleted !== 'delete'}>{T('collections.memberDeletedKeep', 'Keep the records without the member (orders, bookings)')}</option>
      <option value='delete' selected={untrack(p.def)?.memberDeleted === 'delete'}>{T('collections.memberDeletedDelete', 'Delete them too (profiles, notes)')}</option>
    </select>
  </Row>
);

/** times that may not overlap (bookings): the start and the end fields, the fields of the same resource, those that don't count */
const OverlapRow = (p: { def: () => CollectionDef | null; change: (fn: (d: CollectionDef) => CollectionDef) => void }) => {
  const cfg = () => p.def()?.noOverlap;
  const times = () => (p.def()?.fields || []).filter((f) => f.type === 'datetime' || f.type === 'date').map((f) => f.name);
  const set = (o: NoOverlap | undefined) =>
    p.change((d) => {
      const { noOverlap: _, ...rest } = d;
      return o ? { ...rest, noOverlap: o } : rest;
    });
  const list = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean);
  return (
    <Row label={T('collections.noOverlap', 'Times may not overlap')} hint={T('collections.noOverlapHint', 'Bookings: a new one that meets another of the same staff is refused (one at a time on the server)')}>
      <div style='display:flex;flex-direction:column;gap:6px'>
        <label>
          <input type='checkbox' checked={() => !!cfg()} disabled={() => times().length < 2 && !cfg()} onChange={(e: any) => set(e.target.checked ? { start: times()[0] || 'start', end: times()[1] || 'end' } : undefined)} />{' '}
          {T('collections.noOverlapOn', 'Refuse a record whose time meets another')}
        </label>
        {() =>
          cfg() ? (
            <div style='display:flex;flex-direction:column;gap:6px;padding-left:20px'>
              <label class='cms-hint'>{T('collections.noOverlapStartEnd', 'Start | end (date or time fields)')}</label>
              <input class='cms-input cms-code' placeholder='start | end' value={`${untrack(cfg)!.start} | ${untrack(cfg)!.end}`} onInput={(e: any) => {
                const [a, b] = String(e.target.value).split('|').map((x) => x.trim());
                set({ ...cfg()!, start: a, end: b });
              }} />
              <label class='cms-hint'>{T('collections.noOverlapSame', 'Only with the same (fields; empty: any two)')}</label>
              <input class='cms-input cms-code' placeholder='staff' value={(untrack(cfg)!.same || []).join(', ')} onInput={(e: any) => {
                const same = list(e.target.value);
                const { same: _, ...rest } = cfg()!;
                set(same.length ? { ...rest, same } : rest);
              }} />
              <label class='cms-hint'>{T('collections.noOverlapUnless', "Those that don't count (JSON filter)")}</label>
              <input class='cms-input cms-code' placeholder='{ "status": "cancelled" }' value={untrack(cfg)!.unless ? JSON.stringify(untrack(cfg)!.unless) : ''} onChange={(e: any) => {
                const t = String(e.target.value).trim();
                const { unless: _, ...rest } = cfg()!;
                try {
                  set(t ? { ...rest, unless: JSON.parse(t) } : rest);
                } catch {
                  /* not JSON yet: the check of the collection says so on save */
                }
              }} />
            </div>
          ) : null
        }
      </div>
    </Row>
  );
};
