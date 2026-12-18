/** @jsxImportSource lupine.web */
// The data of the site: collections (tables) with their fields, who may do what with their records (rules), the
// records themselves, and pages made for a collection (its list, a record, a new one, a change of one).
// In the admin: Site > Data; from the designer: the ⋯ beside a collection (a tab of its own).

import { createMemo, createSignal, onMount, untrack } from 'lupine.web';
import {
  ACTIONS, AccessRule, checkCollection, CollectionAction, CollectionDef, CollectionField, COLLECTION_NAME, errorText, FIELD_KINDS, FieldKind, SYSTEM_FIELDS, ValueError,
} from '../shared/collections';
import { I18nText, isObject, SiteInfo } from '../shared/model';
import { labelOf } from '../blocks/registry';
import { crudPages, CrudPage } from '../templates/crud';
import type { ImportResult } from '../shared/csv';
import { call, CollectionInfo } from './store';
import { openMediaLibrary } from './media';
import { when } from './pages';
import { FilterEditor } from './filter';
import { closeModal, designerLang, ModalHost, openModal, panelCss, Row, T } from './ui';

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
  image: 'Picture',
  email: 'Email',
  url: 'Web address',
  ref: 'Reference',
  json: 'JSON',
};
const kindText = (k: FieldKind) => T(`collections.kind.${k}`, KIND_LABEL[k]);
const ACTION_LABEL: { [a in CollectionAction]: [string, string] } = {
  list: ['List', 'See many (lists, search)'],
  get: ['See one', 'One by its id (a page of a record)'],
  create: ['Add', 'Add records (forms)'],
  update: ['Change', 'Change records'],
  delete: ['Delete', 'Delete records'],
};

/** a label in the designer's language (the others kept) */
const withLabel = (old: I18nText | string | undefined, text: string): I18nText | undefined => {
  const l = designerLang();
  const base: I18nText = isObject(old) ? { ...(old as I18nText) } : typeof old === 'string' && old ? { [l === 'zh' ? 'en' : 'zh']: old } : {};
  if (text) base[l] = text;
  else delete base[l];
  return Object.keys(base).length ? base : undefined;
};
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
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

export const CmsCollectionsPanel = (p: { initial?: string; designUrl?: string } = {}) => {
  const [list, setList] = createSignal<CollectionInfo[]>([]);
  const [site, setSite] = createSignal<SiteInfo>({ langs: ['zh', 'en'] });
  const [current, setCurrent] = createSignal<string | null>(null);
  const [def, setDef] = createSignal<CollectionDef | null>(null);
  /** the definition as it is saved (fields of it can't be renamed) */
  const [saved, setSaved] = createSignal<CollectionDef | null>(null);
  const [rev, setRev] = createSignal(0);
  const [tab, setTab] = createSignal<'fields' | 'access' | 'records'>('fields');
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
  const select = (name: string) => {
    if (dirty() && !confirm(T('collections.dropTheChangesThat', 'Drop the changes that are not saved?'))) return;
    const c = list().find((x) => x.name === name);
    if (!c) return;
    setCurrent(name);
    setDef(clone(c.def));
    setSaved(clone(c.def));
    setRev(c.rev);
    setDirty(false);
    setError('');
    if (tab() === 'records' && !c.rev) setTab('fields');
    bump();
  };
  onMount(async () => {
    const s = await call('site');
    if (s.status === 'ok') setSite(s.site);
    await reload();
    const want = p.initial || new URLSearchParams(location.search).get('c') || '';
    if (want && list().some((c) => c.name === want)) select(want);
  });

  const change = (fn: (d: CollectionDef) => CollectionDef, structural = false) => {
    const d = def();
    if (!d) return;
    setDef(fn(d));
    setDirty(true);
    if (structural) bump();
  };
  const setField = (i: number, patch: Partial<CollectionField>, structural = false) =>
    change((d) => ({ ...d, fields: d.fields.map((f, j) => (j === i ? clean({ ...f, ...patch }) : f)) }), structural);
  /** without the keys that have no value */
  const clean = <T extends object,>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T;

  const create = () => {
    const name = prompt(T('collections.theNameOfThe', 'The name of the collection (a-z, 0-9, _, a letter first), e.g. news:'))?.trim();
    if (!name) return;
    if (!COLLECTION_NAME.test(name)) return alert(T('collections.theNameHasA', 'The name has a-z, 0-9 and _ (a letter first).'));
    if (list().some((c) => c.name === name)) return alert(T('collections.thereIsACollection', 'There is a collection with this name.'));
    setCurrent(name);
    setDef({ name, label: withLabel(undefined, name), fields: [{ name: 'title', type: 'text', required: true, label: withLabel(undefined, T('collections.title', 'Title')) }], titleField: 'title', access: {} });
    setSaved(null);
    setRev(0);
    setDirty(true);
    setTab('fields');
    bump();
  };

  const save = async () => {
    const d = def();
    if (!d) return;
    const problems = checkCollection(d, list().map((c) => c.name));
    if (problems.length) return setError(problems.map((x) => x.message).join(' '));
    const r = await call('admin/collection/save', { def: d, rev: rev() });
    if (r.status !== 'ok') return setError(`${r.message || r.code}`);
    setError('');
    setDirty(false);
    await reload();
    const name = d.name;
    setCurrent(null);
    select(name);
  };
  const remove = async () => {
    const c = list().find((x) => x.name === current());
    if (!c) {
      // not saved yet
      setDef(null);
      setCurrent(null);
      setDirty(false);
      return;
    }
    if (!confirm(T('collections.deleteTheCollectionName', 'Delete the collection {name}?', { name: c.name }))) return;
    let r = await call('admin/collection/delete', { name: c.name });
    if (r.code === 'has_data') {
      if (!confirm(T('collections.nameHasNRecords', "{name} has {n} records. Delete them too? This can't be undone.", { name: c.name, n: c.count }))) return;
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
      <Row label={T('collections.name', 'Name')}>
        <span class='cms-code'>{() => def()?.name}</span>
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
                <option value={f.name} selected={untrack(def)!.titleField === f.name}>{f.name}</option>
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
      <table class='cms-table' style='margin-top:8px'>
        <tr>
          <th>{T('collections.name', 'Name')}</th>
          <th>{T('collections.type', 'Type')}</th>
          <th>{T('collections.label', 'Label')}</th>
          <th title={T('collections.mustHaveAValue', 'Must have a value')}>{T('collections.required', 'Required')}</th>
          <th title={T('collections.noTwoRecordsWith', 'No two records with the same value')}>{T('collections.unique', 'Unique')}</th>
          <th></th>
        </tr>
        {() => {
          shape();
          return untrack(def)!.fields.map((_, i) => <FieldRow i={i} />);
        }}
      </table>
      <div class='cms-line' style='margin-top:8px'>
        <button class='cms-btn small' onClick={() => change((d) => ({ ...d, fields: [...d.fields, { name: `field${d.fields.length + 1}`, type: 'text' }] }), true)}>+ {T('collections.field', 'Field')}</button>
        <span class='cms-hint'>{T('collections.everyRecordHasFields', 'Every record has: {fields}', { fields: SYSTEM_FIELDS.join(T('collections.sign2', ', ')) })}</span>
      </div>
    </div>
  );
  const FieldRow = (q: { i: number }) => {
    const f = () => def()?.fields[q.i];
    const old = () => !!saved()?.fields.some((x) => x.name === untrack(f)?.name);
    const move = (d: number) =>
      change((x) => {
        const fields = [...x.fields];
        const to = q.i + d;
        if (to < 0 || to >= fields.length) return x;
        [fields[q.i], fields[to]] = [fields[to], fields[q.i]];
        return { ...x, fields };
      }, true);
    return (
      <tr>
        <td>
          <input
            class='cms-input cms-code' value={() => f()?.name || ''} disabled={untrack(old)} title={untrack(old) ? T('collections.aSavedFieldKeeps', 'A saved field keeps its name (its data)') : ''}
            onInput={(e: any) => setField(q.i, { name: e.target.value })}
          />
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
        <td style='white-space:nowrap;text-align:right'>
          <button class={() => `cms-btn small${needsMore(f()) ? ' on' : ''}`} title={T('collections.moreHintDefaultLimits', 'More: hint, default, limits, choices, reference')} onClick={() => more(q.i)}>⚙</button>{' '}
          <button class='cms-btn small' onClick={() => move(-1)}>↑</button>
          <button class='cms-btn small' onClick={() => move(1)}>↓</button>
          <button class='cms-btn small' title={T('collections.removeTheField', 'Remove the field')} onClick={() => change((d) => ({ ...d, fields: d.fields.filter((_, j) => j !== q.i) }), true)}>×</button>
        </td>
      </tr>
    );
  };
  /** a select without options, a reference without its collection */
  const needsMore = (f: CollectionField | undefined) => !!f && ((f.type === 'select' && !f.options?.length) || (f.type === 'ref' && !f.ref));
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
    const d = untrack(def)!;
    const name = d.name;
    const LIMIT = 50;
    const [items, setItems] = createSignal<any[]>([]);
    const [total, setTotal] = createSignal(0);
    const [page, setPage] = createSignal(0);
    const [q, setQ] = createSignal('');
    const [busy, setBusy] = createSignal(false);
    const shownFields = d.fields.filter((f) => !['longtext', 'markdown', 'json'].includes(f.type)).slice(0, 6);
    const refs = d.fields.filter((f) => f.type === 'ref').map((f) => f.name);
    const searchOf = () => {
      const text = q().trim();
      return text && d.titleField ? { [d.titleField]: { _contains: text } } : text && /^\d+$/.test(text) ? { id: Number(text) } : undefined;
    };
    const load = async () => {
      setBusy(true);
      const search = searchOf();
      const args = [`c=${name}`, `limit=${LIMIT}`, `offset=${page() * LIMIT}`, search ? `filter=${encodeURIComponent(JSON.stringify(search))}` : '', refs.length ? `expand=${refs.join(',')}` : ''].filter(Boolean);
      const r = await call(`admin/data/list?${args.join('&')}`);
      setBusy(false);
      if (r.status !== 'ok') return setError(r.message || r.code);
      setItems(r.items);
      setTotal(r.total);
    };
    void load();
    let timer: any;
    return (
      <div>
        <div class='cms-line' style='gap:8px;padding:4px 0 8px'>
          <input
            class='cms-input' style='max-width:260px' placeholder={d.titleField ? T('collections.searchField', 'Search {field}…', { field: d.titleField }) : T('collections.id', 'id…')}
            onInput={(e: any) => {
              setQ(e.target.value);
              clearTimeout(timer);
              timer = setTimeout(() => (setPage(0), void load()), 300);
            }}
          />
          <button class='cms-btn small primary' onClick={() => editRecord(d, null, load)}>+ {T('collections.newRecord', 'New record')}</button>
          <button class='cms-btn small' onClick={() => void load()}>↻</button>
          <button class='cms-btn small cms-csv-out' title={T('collections.exportCsvWithA', 'Export CSV (with a search: what it finds)')} onClick={() => {
            // a download (Content-Disposition): the page stays; not a link, which the router would take
            const search = searchOf();
            location.href = `/api/cms/admin/csv?c=${name}${search ? `&filter=${encodeURIComponent(JSON.stringify(search))}` : ''}`;
          }}>{T('collections.export', 'Export')}</button>
          <button class='cms-btn small cms-csv-in' title={T('collections.importCsvARow', 'Import CSV: a row with an id changes that record, others are new')} onClick={() => pickCsv(name, load)}>{T('collections.import', 'Import…')}</button>
          <span class='cms-grow'></span>
          <span class='cms-hint'>{() => (busy() ? '…' : T('collections.nRecordsInAll', '{n} records in all', { n: total() }))}</span>
          <button class='cms-btn small' disabled={() => page() === 0} onClick={() => (setPage(page() - 1), void load())}>‹</button>
          <span class='cms-hint'>{() => `${page() + 1} / ${Math.max(1, Math.ceil(total() / LIMIT))}`}</span>
          <button class='cms-btn small' disabled={() => (page() + 1) * LIMIT >= total()} onClick={() => (setPage(page() + 1), void load())}>›</button>
        </div>
        <table class='cms-table'>
          <tr>
            <th>id</th>
            {shownFields.map((f) => <th>{labelOf(f.label, designerLang()) || f.name}</th>)}
            <th>{T('collections.updated', 'Updated')}</th>
          </tr>
          {() =>
            items().map((it) => (
              <tr style='cursor:pointer' onClick={() => editRecord(d, it, load)}>
                <td class='cms-code'>{String(it.id)}</td>
                {shownFields.map((f) => <td>{cellText(f, it[f.name])}</td>)}
                <td class='cms-hint'>{when(String(it.updated_at || ''))} {it.updated_by || ''}</td>
              </tr>
            ))
          }
        </table>
      </div>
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
      const v = values[f.name];
      switch (f.type) {
        case 'longtext':
        case 'markdown':
          return <textarea class={`cms-input${f.type === 'markdown' ? ' cms-code' : ''}`} rows={f.type === 'markdown' ? 8 : 4} onInput={(e: any) => set(f.name, e.target.value)}>{typeof v === 'string' ? v : ''}</textarea>;
        case 'json':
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
        case 'image':
          return (
            <div class='cms-line'>
              <input class='cms-input' value={typeof v === 'string' ? v : ''} ref={(el: any) => (imageInputs[f.name] = el)} onInput={(e: any) => set(f.name, e.target.value)} />
              <button class='cms-btn' onClick={() => openMediaLibrary({ only: 'image', pick: (url) => (set(f.name, url), imageInputs[f.name] && (imageInputs[f.name].value = url), reopen()) })}>{T('collections.choose', 'Choose…')}</button>
            </div>
          );
      }
      return <input class='cms-input' type={f.type === 'email' ? 'email' : 'text'} value={v === null || v === undefined ? '' : String(v)} onInput={(e: any) => set(f.name, e.target.value)} />;
    };
    const imageInputs: { [k: string]: any } = {};
    const saveIt = async () => {
      const data: { [k: string]: unknown } = {};
      const errs: { [k: string]: string } = {};
      for (const f of d.fields) {
        let v = values[f.name];
        if (f.type === 'json' && typeof v === 'string') {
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
      const r = await call(item ? 'admin/data/update' : 'admin/data/create', item ? { c: d.name, id: item.id, data } : { c: d.name, data });
      if (r.status !== 'ok') {
        const e: { [k: string]: string } = {};
        for (const k of Object.keys(r.errors || {})) e[k] = errorText(r.errors[k] as ValueError, designerLang());
        setErrors(e);
        setGeneral(Object.keys(e).length ? '' : r.message || r.code);
        return false;
      }
      done();
    };
    const del = async () => {
      if (!item || !confirm(T('collections.deleteRecordId', 'Delete record #{id}?', { id: item.id }))) return;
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
              {item ? <button class='cms-btn small' style='color:#d1242f' onClick={() => void del()}>{T('collections.deleteIt', 'Delete it')}</button> : null}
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
    const d = def()!;
    let base = `/${d.name.replace(/_/g, '-')}`;
    let prefix = d.name.replace(/_/g, '-');
    const which = new Set<CrudPage>(['list', 'detail', 'create', 'edit']);
    let open = !(d.access?.list?.length || d.access?.get?.length);
    const [result, setResult] = createSignal<{ id: string; path?: string; ok: boolean; message?: string }[]>([]);
    const PAGES: [CrudPage, string, string][] = [
      ['list', T('collections.list', 'List'), ''],
      ['detail', T('collections.aRecord', 'A record'), '/:id'],
      ['create', T('collections.new', 'New'), '/new'],
      ['edit', T('collections.change', 'Change'), '/:id/edit'],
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
              {PAGES.map(([k, text, rest]) => (
                <label class='cms-line'>
                  <input type='checkbox' checked onChange={(e: any) => (e.target.checked ? which.add(k) : which.delete(k))} /> {text} <span class='cms-hint cms-code'>{`${base}${rest}`}</span>
                </label>
              ))}
            </div>
          </Row>
          <Row label={T('collections.visitors', 'Visitors')}>
            <label class='cms-line'>
              <input type='checkbox' checked={open} onChange={(e: any) => (open = e.target.checked)} /> {T('collections.everybodyMaySeeThem', 'Everybody may see them (list, record)')}
            </label>
          </Row>
          {() =>
            result().length ? (
              <div style='padding:4px 10px'>
                {result().map((x) => (
                  <div class={x.ok ? 'cms-hint' : 'cms-error'}>
                    {x.ok ? '✓ ' : '× '}
                    {x.ok && p.designUrl ? <a class='cms-link' href={`${p.designUrl}?id=${encodeURIComponent(x.id)}`} target='_blank'>{x.id}</a> : x.id} {x.path || ''} {x.message || ''}
                  </div>
                ))}
              </div>
            ) : null
          }
        </div>
      ),
      ok: async () => {
        if (result().length) return true;
        if (dirty()) {
          setError(T('collections.saveTheCollectionFirst', 'Save the collection first'));
          return true;
        }
        const docs = crudPages(d, { base, id: prefix, pages: [...which] });
        const out: { id: string; path?: string; ok: boolean; message?: string }[] = [];
        for (const doc of docs) {
          const r = await call('admin/page/create', { id: doc.id, kind: 'page', path: doc.path, doc });
          out.push({ id: doc.id, path: doc.path, ok: r.status === 'ok', message: r.status === 'ok' ? '' : r.message || r.code });
        }
        if (open) {
          const access = { ...(d.access || {}) };
          if (!access.list?.length) access.list = [{ roles: ['public'] }];
          if (!access.get?.length) access.get = [{ roles: ['public'] }];
          const r = await call('admin/collection/save', { def: { ...d, access }, rev: rev() });
          if (r.status === 'ok') {
            await reload();
            const name = d.name;
            setCurrent(null);
            select(name);
          } else out.push({ id: T('collections.rules', 'Rules'), ok: false, message: r.message || r.code });
        }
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
          <button class='cms-btn small primary' onClick={create}>+ {T('collections.new', 'New')}</button>
          <button class='cms-btn small' onClick={() => void reload()}>↻</button>
        </div>
        <div style='overflow:auto;flex:1'>
          {() =>
            list().map((c) => (
              <div
                class='cms-line' style={() => `padding:6px 10px;cursor:pointer;justify-content:space-between;${current() === c.name ? 'background:#e8f1ff' : ''}`}
                onClick={() => select(c.name)}
              >
                <span>{labelOf(c.def.label, designerLang()) || c.name}</span>
                <span class='cms-hint'>{`${c.name} · ${c.count}`}</span>
              </div>
            ))
          }
          {() => (list().length ? null : <div class='cms-hint' style='padding:10px'>{T('collections.noCollectionsYetA', 'No collections yet. A collection is a table: news, products, messages …')}</div>)}
        </div>
      </div>
      <div class='cms-split-main'>
        {() =>
          opened() ? (
            <>
              <div class='cms-line cms-split-bar'>
                <b>{() => def()?.name || ''}</b>
                <div class='cms-seg'>
                  <button class={() => (tab() === 'fields' ? 'on' : '')} onClick={() => setTab('fields')}>{T('collections.fields', 'Fields')}</button>
                  <button class={() => (tab() === 'access' ? 'on' : '')} onClick={() => setTab('access')}>{T('collections.rules', 'Rules')}</button>
                  <button class={() => (tab() === 'records' ? 'on' : '')} disabled={() => !rev()} onClick={() => setTab('records')}>{T('collections.records', 'Records')}</button>
                </div>
                <span class='cms-grow'></span>
                <button class='cms-btn small' disabled={() => !rev()} onClick={generate}>{T('collections.makePages', 'Make pages…')}</button>
                <button class='cms-btn small' onClick={() => void remove()}>{T('collections.delete', 'Delete')}</button>
                <button class='cms-btn small primary' disabled={() => !dirty()} onClick={() => void save()}>{T('collections.save', 'Save')}</button>
              </div>
              <div class='cms-error' style='padding:4px 12px'>{error}</div>
              <div style='flex:1;overflow:auto;padding:4px 12px 16px'>
                {() => {
                  shape();
                  const t = tab();
                  return untrack(() => (t === 'fields' ? <FieldsTab /> : t === 'access' ? <AccessTab /> : <RecordsTab />));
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
