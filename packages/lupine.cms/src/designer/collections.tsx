/** @jsxImportSource lupine.web */
// The data of the site: collections (tables) with their fields, who may do what with their records (rules), the
// records themselves, and pages made for a collection (its list, a record, a new one, a change of one).
// In the admin: 网站 > 数据; from the designer: the ⋯ beside a collection (a tab of its own).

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

const KIND_LABEL: { [k in FieldKind]: [string, string] } = {
  text: ['一行文字', 'Text'],
  longtext: ['多行文字', 'Long text'],
  markdown: ['Markdown', 'Markdown'],
  i18n: ['多语言文字', 'Text in languages'],
  int: ['整数', 'Whole number'],
  number: ['数字', 'Number'],
  bool: ['是 / 否', 'Yes / no'],
  date: ['日期', 'Date'],
  datetime: ['日期时间', 'Date and time'],
  select: ['选项', 'Choice'],
  image: ['图片', 'Picture'],
  email: ['邮箱', 'Email'],
  url: ['网址', 'Address'],
  ref: ['关联', 'Reference'],
  json: ['JSON', 'JSON'],
};
const kindText = (k: FieldKind) => T(...KIND_LABEL[k]);
const ACTION_LABEL: { [a in CollectionAction]: [string, string, string, string] } = {
  list: ['列表', 'List', '查看多条（列表、搜索）', 'See many (lists, search)'],
  get: ['查看', 'See one', '按 id 查看一条（详情页）', 'One by its id (a page of a record)'],
  create: ['新建', 'Add', '新建记录（表单）', 'Add records (forms)'],
  update: ['修改', 'Change', '修改记录', 'Change records'],
  delete: ['删除', 'Delete', '删除记录', 'Delete records'],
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
    if (dirty() && !confirm(T('有没保存的修改，放弃？', 'Drop the changes that are not saved?'))) return;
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
    const name = prompt(T('集合的名字（a-z、0-9、_，字母开头），例如 news：', 'The name of the collection (a-z, 0-9, _, a letter first), e.g. news:'))?.trim();
    if (!name) return;
    if (!COLLECTION_NAME.test(name)) return alert(T('名字只能有 a-z、0-9 和 _，字母开头。', 'The name has a-z, 0-9 and _ (a letter first).'));
    if (list().some((c) => c.name === name)) return alert(T('已经有这个集合。', 'There is one with this name.'));
    setCurrent(name);
    setDef({ name, label: withLabel(undefined, name), fields: [{ name: 'title', type: 'text', required: true, label: withLabel(undefined, T('标题', 'Title')) }], titleField: 'title', access: {} });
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
    if (!confirm(T(`删除集合 ${c.name}？`, `Delete the collection ${c.name}?`))) return;
    let r = await call('admin/collection/delete', { name: c.name });
    if (r.code === 'has_data') {
      if (!confirm(T(`${c.name} 有 ${c.count} 条记录，连记录一起删除？不能恢复。`, `${c.name} has ${c.count} records. Delete them too? This can't be undone.`))) return;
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
      <Row label={T('名字', 'Name')}>
        <span class='cms-code'>{() => def()?.name}</span>
      </Row>
      <Row label={T('显示名', 'Label')}>
        <input class='cms-input' value={() => labelOf(def()?.label, designerLang())} onInput={(e: any) => change((d) => clean({ ...d, label: withLabel(d.label, e.target.value) }))} />
      </Row>
      <Row label={T('标题字段', 'Title field')} hint={T('列表和关联里用来称呼一条记录', 'What names a record in lists and references')}>
        {() => {
          shape();
          return (
            <select class='cms-input' onChange={(e: any) => change((d) => clean({ ...d, titleField: e.target.value || undefined }))}>
              <option value=''>{T('（无）', '(none)')}</option>
              {untrack(def)!.fields.filter((f) => ['text', 'i18n', 'email', 'int', 'select'].includes(f.type)).map((f) => (
                <option value={f.name} selected={untrack(def)!.titleField === f.name}>{f.name}</option>
              ))}
            </select>
          );
        }}
      </Row>
      <Row label={T('排序', 'Order')} hint={T('列表默认的顺序：字段名，前面加 - 是倒序。例如 -created_at', 'The order of lists: field names, - first for the other way. -created_at')}>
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
          <th>{T('字段名', 'Name')}</th>
          <th>{T('类型', 'Type')}</th>
          <th>{T('显示名', 'Label')}</th>
          <th title={T('必须填写', 'Must have a value')}>{T('必填', 'Required')}</th>
          <th title={T('不能和别的记录重复', 'No two records with the same value')}>{T('唯一', 'Unique')}</th>
          <th></th>
        </tr>
        {() => {
          shape();
          return untrack(def)!.fields.map((_, i) => <FieldRow i={i} />);
        }}
      </table>
      <div class='cms-line' style='margin-top:8px'>
        <button class='cms-btn small' onClick={() => change((d) => ({ ...d, fields: [...d.fields, { name: `field${d.fields.length + 1}`, type: 'text' }] }), true)}>+ {T('字段', 'Field')}</button>
        <span class='cms-hint'>{T(`每条记录都有：${SYSTEM_FIELDS.join('、')}`, `Every record has: ${SYSTEM_FIELDS.join(', ')}`)}</span>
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
            class='cms-input cms-code' value={() => f()?.name || ''} disabled={untrack(old)} title={untrack(old) ? T('已保存的字段不能改名（会丢数据）', 'A saved field keeps its name (its data)') : ''}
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
          <button class={() => `cms-btn small${needsMore(f()) ? ' on' : ''}`} title={T('更多：提示、默认值、范围、选项、关联', 'More: hint, default, limits, choices, reference')} onClick={() => more(q.i)}>⚙</button>{' '}
          <button class='cms-btn small' onClick={() => move(-1)}>↑</button>
          <button class='cms-btn small' onClick={() => move(1)}>↓</button>
          <button class='cms-btn small' title={T('删除字段', 'Remove the field')} onClick={() => change((d) => ({ ...d, fields: d.fields.filter((_, j) => j !== q.i) }), true)}>×</button>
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
          <Row label={T('提示', 'Hint')}>
            <input class='cms-input' value={labelOf(f.hint, designerLang())} onInput={(e: any) => set({ hint: withLabel(next.hint, e.target.value) })} />
          </Row>
          <Row label={T('默认值', 'Default')} hint={T('新记录没有填时用它', 'For new records without a value')}>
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
            <Row label={['int', 'number'].includes(f.type) ? T('最小 / 最大', 'Least / most') : T('最少 / 最多字数', 'Shortest / longest')}>
              <div class='cms-line'>
                <input class='cms-input' type='number' value={f.min ?? ''} onInput={(e: any) => set({ min: num(e.target.value) })} />
                <input class='cms-input' type='number' value={f.max ?? ''} placeholder={['text', 'email', 'url'].includes(f.type) ? '255' : ''} onInput={(e: any) => set({ max: num(e.target.value) })} />
              </div>
            </Row>
          ) : null}
          {f.type === 'select' ? (
            <Row label={T('选项', 'Choices')} hint={T('每行一个：值 = 显示名', 'One a line: value = label')}>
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
            <Row label={T('关联到', 'Points to')}>
              <select class='cms-input' onChange={(e: any) => set({ ref: e.target.value || undefined })}>
                <option value=''>{T('（选择集合）', '(choose one)')}</option>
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
        {T(
          '规则只能放开权限：没有规则就不允许（编辑者总是可以）。角色：public 所有人，login 已登录，或应用的角色。条件例子：创建者 等于 $USER（只能是自己的），已发布 等于 是。',
          'Rules only allow: without a rule nobody may (editors always may). Roles: public (everybody), login (signed in) or roles of the app. Filters: created by is $USER (their own), published is yes.',
        )}
      </div>
      {ACTIONS.map((a) => (
        <div style='padding:8px 0;border-bottom:1px solid var(--cms-line)'>
          <div class='cms-line' style='gap:8px'>
            <b>{T(ACTION_LABEL[a][0], ACTION_LABEL[a][1])}</b>
            <span class='cms-hint'>{T(ACTION_LABEL[a][2], ACTION_LABEL[a][3])}</span>
            <span class='cms-grow'></span>
            <select class='cms-input' style='width:130px;flex:none;height:24px;font-size:12px' onChange={(e: any) => {
              const v = e.target.value;
              e.target.value = '';
              const rule: AccessRule | null = v === 'public' ? { roles: ['public'] } : v === 'login' ? { roles: ['login'] } : v === 'own' ? { roles: ['login'], filter: { created_by: '$USER' } } : null;
              if (rule) change((d) => ({ ...d, access: { ...(d.access || {}), [a]: [...(d.access?.[a] || []), rule] } }), true);
            }}>
              <option value=''>+ {T('规则', 'Rule')}</option>
              <option value='public'>{T('所有人', 'Everybody')}</option>
              <option value='login'>{T('登录的人', 'Signed in')}</option>
              {a !== 'create' ? <option value='own'>{T('自己的记录', 'Their own records')}</option> : null}
            </select>
          </div>
          {() => {
            shape();
            const rules = untrack(def)!.access?.[a] || [];
            if (!rules.length) return <div class='cms-hint'>{T('不允许（只有编辑者）', 'Nobody (only editors)')}</div>;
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
          <input class='cms-input cms-code' title={T('角色，逗号隔开', 'Roles, with commas')} value={() => (rule()?.roles || []).join(', ')} onInput={(e: any) => setRule({ roles: e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean) })} />
          <div class='cms-hint'>{T('谁', 'Who')}</div>
        </div>
        {q.a !== 'create' ? (
          <div class='cms-grow'>
            <FilterEditor value={() => rule()?.filter} onChange={(f) => setRule({ filter: f })} fields={() => def()?.fields || []} />
            <div class='cms-hint'>{T('哪些记录（条件）', 'Which records (a filter)')}</div>
          </div>
        ) : (
          <span class='cms-grow'></span>
        )}
        {q.a !== 'delete' ? (
          <div style='width:200px'>
            <input
              class='cms-input cms-code' placeholder={T('所有字段', 'All fields')} value={() => (rule()?.fields || []).join(', ')}
              onInput={(e: any) => {
                const fields = e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean);
                setRule({ fields: fields.length ? fields : undefined });
              }}
            />
            <div class='cms-hint'>{q.a === 'list' || q.a === 'get' ? T('能看到的字段', 'Fields they see') : T('能填写的字段', 'Fields they fill in')}</div>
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
      if (file.size > 4.5 * 1024 * 1024) return setError(T('文件太大（最多约 4.5 MB）：请分成几个文件', 'The file is too big (4.5 MB at most): split it'));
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
      title: T(`导入 ${fileName}`, `Import ${fileName}`),
      wide: true,
      body: () => (
        <div class='cms-import' style='padding:4px 10px'>
          {() => {
            const r = done() || check;
            return (
              <div>
                <div style='margin-bottom:6px;font-weight:600'>
                  {done()
                    ? T(`导入了：新建 ${r.created} 条，修改 ${r.updated} 条${r.failed ? `；${r.failed} 行没有导入` : ''}`, `Imported: ${r.created} new, ${r.updated} changed${r.failed ? `; ${r.failed} rows not` : ''}`)
                    : T(`共 ${r.rows} 行：新建 ${r.created} 条，修改 ${r.updated} 条（有 id 的行）${r.failed ? `，${r.failed} 行有错（不导入）` : ''}`, `${r.rows} rows: ${r.created} new, ${r.updated} changed (rows with an id)${r.failed ? `, ${r.failed} with errors (left out)` : ''}`)}
                </div>
                {r.ignored.length ? <div class='cms-hint'>{T(`不是字段的列，不导入：${r.ignored.join('、')}`, `Columns that are no field, left out: ${r.ignored.join(', ')}`)}</div> : null}
                {r.lines.length ? (
                  <table class='cms-table' style='margin-top:6px;font-size:12px'>
                    <tr><th>{T('行', 'Line')}</th><th>id</th><th style='text-align:left'>{T('错误', 'Error')}</th></tr>
                    {r.lines.map((l) => <tr><td>{String(l.line)}</td><td>{l.id ? String(l.id) : ''}</td><td class='cms-error'>{lineText(l)}</td></tr>)}
                  </table>
                ) : null}
                {done() ? null : (
                  <div class='cms-hint' style='margin-top:8px'>
                    {T('第一行是字段名（或显示名）。这里检查了格式和必填；不重复、关联、权限在导入时检查，没通过的行不导入。每一行都像在后台新建或修改（钩子和流程照常运行）。',
                      'The first line names the fields (or their labels). Formats and required values are checked here; unique values, references and rules when importing (rows that fail are left out). Each row is like a new or changed record in the admin (hooks and flows run).')}
                  </div>
                )}
              </div>
            );
          }}
        </div>
      ),
      okText: () => (done() ? T('关闭', 'Close') : busy() ? '…' : T(`导入 ${check.created + check.updated} 条`, `Import ${check.created + check.updated}`)),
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
            class='cms-input' style='max-width:260px' placeholder={d.titleField ? T(`搜索 ${d.titleField}…`, `Search ${d.titleField}…`) : T('id…', 'id…')}
            onInput={(e: any) => {
              setQ(e.target.value);
              clearTimeout(timer);
              timer = setTimeout(() => (setPage(0), void load()), 300);
            }}
          />
          <button class='cms-btn small primary' onClick={() => editRecord(d, null, load)}>+ {T('新记录', 'New record')}</button>
          <button class='cms-btn small' onClick={() => void load()}>↻</button>
          <button class='cms-btn small cms-csv-out' title={T('导出 CSV（有搜索时只导出搜到的）', 'Export CSV (with a search: what it finds)')} onClick={() => {
            // a download (Content-Disposition): the page stays; not a link, which the router would take
            const search = searchOf();
            location.href = `/api/cms/admin/csv?c=${name}${search ? `&filter=${encodeURIComponent(JSON.stringify(search))}` : ''}`;
          }}>{T('导出', 'Export')}</button>
          <button class='cms-btn small cms-csv-in' title={T('从 CSV 导入：有 id 的行修改那条记录，没有的新建', 'Import CSV: a row with an id changes that record, others are new')} onClick={() => pickCsv(name, load)}>{T('导入…', 'Import…')}</button>
          <span class='cms-grow'></span>
          <span class='cms-hint'>{() => (busy() ? '…' : T(`共 ${total()} 条`, `${total()} records`))}</span>
          <button class='cms-btn small' disabled={() => page() === 0} onClick={() => (setPage(page() - 1), void load())}>‹</button>
          <span class='cms-hint'>{() => `${page() + 1} / ${Math.max(1, Math.ceil(total() / LIMIT))}`}</span>
          <button class='cms-btn small' disabled={() => (page() + 1) * LIMIT >= total()} onClick={() => (setPage(page() + 1), void load())}>›</button>
        </div>
        <table class='cms-table'>
          <tr>
            <th>id</th>
            {shownFields.map((f) => <th>{labelOf(f.label, designerLang()) || f.name}</th>)}
            <th>{T('更新', 'Updated')}</th>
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
              <option value=''>{T('（无）', '(none)')}</option>
              {(f.options || []).map((o) => <option value={o.value} selected={v === o.value}>{labelOf(o.label, designerLang()) || o.value}</option>)}
            </select>
          );
        case 'ref':
          return (
            <>
              {() => (
                <select class='cms-input' onChange={(e: any) => set(f.name, e.target.value ? Number(e.target.value) : null)}>
                  <option value=''>{T('（无）', '(none)')}</option>
                  {refOptions[f.name]().map((o) => <option value={String(o.id)} selected={v === o.id}>{`${o.title} (#${o.id})`}</option>)}
                </select>
              )}
            </>
          );
        case 'image':
          return (
            <div class='cms-line'>
              <input class='cms-input' value={typeof v === 'string' ? v : ''} ref={(el: any) => (imageInputs[f.name] = el)} onInput={(e: any) => set(f.name, e.target.value)} />
              <button class='cms-btn' onClick={() => openMediaLibrary({ only: 'image', pick: (url) => (set(f.name, url), imageInputs[f.name] && (imageInputs[f.name].value = url), reopen()) })}>{T('选择…', 'Choose…')}</button>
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
      if (!item || !confirm(T(`删除记录 #${item.id}？`, `Delete record #${item.id}?`))) return;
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
        title: item ? `${labelOf(d.label, designerLang()) || d.name} #${item.id}` : T(`新记录：${labelOf(d.label, designerLang()) || d.name}`, `New record: ${labelOf(d.label, designerLang()) || d.name}`),
        wide: true,
        body: () => (
          <div>
            {d.fields.map((f) => (
              <Row label={`${labelOf(f.label, designerLang()) || f.name}${f.required ? ' *' : ''}`} hint={f.name} wide>
                {input(f)}
                <div class='cms-error'>{() => errors()[f.name] || ''}</div>
              </Row>
            ))}
            {item ? <div class='cms-hint' style='padding:4px 10px'>{`${T('建立', 'Made')} ${when(String(values.created_at || ''))} ${values.created_by || ''} · ${T('更新', 'Updated')} ${when(String(values.updated_at || ''))} ${values.updated_by || ''}`}</div> : null}
            <div class='cms-line' style='padding:4px 10px'>
              <div class='cms-error cms-grow'>{general}</div>
              {item ? <button class='cms-btn small' style='color:#d1242f' onClick={() => void del()}>{T('删除这条', 'Delete it')}</button> : null}
            </div>
          </div>
        ),
        ok: saveIt,
        okText: T('保存', 'Save'),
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
      ['list', T('列表', 'List'), ''],
      ['detail', T('一条记录', 'A record'), '/:id'],
      ['create', T('新建', 'New'), '/new'],
      ['edit', T('修改', 'Change'), '/:id/edit'],
    ];
    openModal({
      title: T(`为 ${d.name} 生成页面`, `Pages for ${d.name}`),
      body: () => (
        <div>
          <Row label={T('地址', 'Address')}>
            <input class='cms-input cms-code' value={base} onInput={(e: any) => (base = e.target.value.trim())} />
          </Row>
          <Row label={T('页面 id 前缀', 'Page ids')}>
            <input class='cms-input cms-code' value={prefix} onInput={(e: any) => (prefix = e.target.value.trim())} />
          </Row>
          <Row label={T('页面', 'Pages')}>
            <div style='display:flex;flex-direction:column;gap:2px'>
              {PAGES.map(([k, text, rest]) => (
                <label class='cms-line'>
                  <input type='checkbox' checked onChange={(e: any) => (e.target.checked ? which.add(k) : which.delete(k))} /> {text} <span class='cms-hint cms-code'>{`${base}${rest}`}</span>
                </label>
              ))}
            </div>
          </Row>
          <Row label={T('访客', 'Visitors')}>
            <label class='cms-line'>
              <input type='checkbox' checked={open} onChange={(e: any) => (open = e.target.checked)} /> {T('允许所有人查看（列表、详情）', 'Everybody may see them (list, record)')}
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
          setError(T('先保存集合', 'Save the collection first'));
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
          } else out.push({ id: T('权限', 'Rules'), ok: false, message: r.message || r.code });
        }
        setResult(out);
        return false;
      },
      okText: T('生成', 'Make them'),
    });
  };

  return (
    <div css={panelCss} class='cms-coll cms-split'>
      <div class='cms-split-list'>
        <div class='cms-line' style='padding:10px;gap:6px'>
          <b class='cms-grow'>{T('集合', 'Collections')}</b>
          <button class='cms-btn small primary' onClick={create}>+ {T('新建', 'New')}</button>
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
          {() => (list().length ? null : <div class='cms-hint' style='padding:10px'>{T('还没有集合。集合是一张表：新闻、产品、留言……', 'No collections yet. A collection is a table: news, products, messages …')}</div>)}
        </div>
      </div>
      <div class='cms-split-main'>
        {() =>
          opened() ? (
            <>
              <div class='cms-line cms-split-bar'>
                <b>{() => def()?.name || ''}</b>
                <div class='cms-seg'>
                  <button class={() => (tab() === 'fields' ? 'on' : '')} onClick={() => setTab('fields')}>{T('字段', 'Fields')}</button>
                  <button class={() => (tab() === 'access' ? 'on' : '')} onClick={() => setTab('access')}>{T('权限', 'Rules')}</button>
                  <button class={() => (tab() === 'records' ? 'on' : '')} disabled={() => !rev()} onClick={() => setTab('records')}>{T('记录', 'Records')}</button>
                </div>
                <span class='cms-grow'></span>
                <button class='cms-btn small' disabled={() => !rev()} onClick={generate}>{T('生成页面…', 'Make pages…')}</button>
                <button class='cms-btn small' onClick={() => void remove()}>{T('删除', 'Delete')}</button>
                <button class='cms-btn small primary' disabled={() => !dirty()} onClick={() => void save()}>{T('保存', 'Save')}</button>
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
            <div class='cms-hint' style='padding:24px'>{T('选择或新建一个集合。', 'Choose a collection, or make one.')}</div>
          )
        }
      </div>
      <ModalHost />
    </div>
  );
};
