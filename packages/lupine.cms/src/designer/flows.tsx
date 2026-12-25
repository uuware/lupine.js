/** @jsxImportSource lupine.web */
// Flows: what happens on the server when a form is sent, a record is written, at a time, or from a button. A flow is a
// column of step cards (checks, records, if, for each, mail …); a card opens to its options, made from the action's
// description. The data of the run is picked from a list ({{ }}). A test run shows what each step did; the log keeps
// the runs. In the admin: Site > Flows; from the designer: the ⋯ beside a flow (a tab of its own).

import { createSignal, onMount, untrack } from 'lupine.web';
import {
  ActionInfo, findStep, FlowDef, FlowStep, FlowTriggerType, FLOW_NAME, newStepId, OptionDef, StepMode, walkSteps,
} from '../shared/flows';
import { check } from '../shared/expr';
import { I18nText, isObject } from '../shared/model';
import { errorText } from '../shared/collections';
import type { CollectionField, ValueError } from '../shared/collections';
import { labelOf } from '../blocks/registry';
import { call, CollectionInfo } from './store';
import { FilterEditor } from './filter';
import { insertAt } from './fields';
import { askName, askSure, closeModal, designerLang, ModalHost, openModal, panelCss, Row, saveChecked, T, tell } from './ui';
import { Column, ListTable } from './list-table';
import { when } from './pages';
import { exportParts, openPartsExport } from './export-parts';

export interface FlowInfo {
  name: string;
  def: FlowDef | null;
  version: number;
  updated_at: string;
  updated_by: string;
  last: { status: string; started_at: string } | null;
  failedJobs: number;
}

const TRIGGER_LABEL: { [k in FlowTriggerType]: string } = {
  manual: 'By hand (a button, the data of a page, a test)',
  form: 'A form is sent',
  'record.before': 'Before a record is written',
  'record.after': 'After a record was written (in the background)',
  schedule: 'At times (in the background)',
  webhook: 'Called from outside (a webhook)',
};
/** in the list of flows */
const TRIGGER_SHORT: { [k in FlowTriggerType]: string } = {
  manual: 'By hand', form: 'A form', 'record.before': 'Before a write', 'record.after': 'After a write', schedule: 'At times', webhook: 'From outside',
};
const TRIGGER_HINT: { [k in FlowTriggerType]: string } = {
  manual: 'The action "Run a flow" of a button, a data source "flow" of a page, or a test here. Who may run it: below.',
  form: 'A form whose "Send to a flow" is this one: input is what was filled in; "Answer" goes to the form\'s success.',
  'record.before':
    'Before a record of the collection is written (any way: forms, the admin, the API, flows): input is the values; the object it answers is written too; a refusal or a failed check stops the write.',
  'record.after':
    'Runs in the background after the write (which stands). input is the whole record. A step that fails is tried again as its retry says; failed runs can be run again from the log. With a mail in it, it runs with the write: a mail goes out at once, is not tried again, and who wrote the record is told when it failed.',
  schedule: 'Runs in the background at times (the time of the server).',
  webhook:
    'Runs when another service (a payment, another site) POSTs to the address below: input is what it sent (JSON, a form or { text }); trigger.query, trigger.headers and trigger.body are the query, the headers and the text. A text answer is sent as it is (some services want "success"), others as JSON.',
};
const GROUPS: [string, string, string][] = [
  ['check', 'Checks', '#d48806'],
  ['record', 'Records', '#1677ff'],
  ['logic', 'Logic', '#722ed1'],
  ['message', 'Messages', '#13a8a8'],
  ['data', 'Data', '#2e9d4b'],
  ['other', 'Other', '#8c8c8c'],
];
const colorOf = (group: string) => GROUPS.find((g) => g[0] === group)?.[2] || '#8c8c8c';
const MODES: [StepMode | '', string][] = [
  ['', 'Default'],
  ['any', 'Always'],
  ['init', 'Only to open'],
  ['check', 'To check and to save'],
  ['save', 'Only to save'],
];
const STATUS_COLOR: { [s: string]: string } = { ok: '#2e9d4b', skip: '#9a9aa0', invalid: '#d48806', error: '#e5383b' };
const STATUS_LABEL: { [s: string]: string } = { ok: 'done', skip: 'skipped', invalid: 'not valid', error: 'failed' };

const clone = <X,>(v: X): X => JSON.parse(JSON.stringify(v));
const clean = <X extends object>(o: X): X => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as X;
const short = (v: unknown, n = 60) => {
  const s = typeof v === 'string' ? v : v === undefined ? '' : JSON.stringify(v);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};
const exprOf = (v: unknown) => (isObject(v) && typeof (v as any).$expr === 'string' ? (v as any).$expr : typeof v === 'string' ? v : '');

// ---- the tree of steps (pure)

const mapSteps = (list: FlowStep[], fn: (s: FlowStep) => FlowStep): FlowStep[] =>
  list.map((s) => {
    const x = fn(s);
    return { ...x, ...(x.steps ? { steps: mapSteps(x.steps, fn) } : {}), ...(x.else ? { else: mapSteps(x.else, fn) } : {}) };
  });
/** the list that holds a step, changed */
const inList = (list: FlowStep[], id: string, fn: (list: FlowStep[], i: number) => FlowStep[]): FlowStep[] => {
  const i = list.findIndex((s) => s.id === id);
  if (i >= 0) return fn(list, i);
  return list.map((s) => ({ ...s, ...(s.steps ? { steps: inList(s.steps, id, fn) } : {}), ...(s.else ? { else: inList(s.else, id, fn) } : {}) }));
};
/** a branch of a step (parent '': the flow's own list), changed */
const inBranch = (list: FlowStep[], parent: string, branch: 'steps' | 'else', fn: (list: FlowStep[]) => FlowStep[]): FlowStep[] => {
  if (!parent) return fn(list);
  return list.map((s) =>
    s.id === parent
      ? { ...s, [branch]: fn(s[branch] || []) }
      : { ...s, ...(s.steps ? { steps: inBranch(s.steps, parent, branch, fn) } : {}), ...(s.else ? { else: inBranch(s.else, parent, branch, fn) } : {}) },
  );
};
/** a copy with new ids (they are unique in the flow) */
const copyStep = (all: FlowStep[], s: FlowStep): FlowStep => {
  const taken = [...all];
  const again = (x: FlowStep): FlowStep => {
    const id = newStepId(taken, x.type);
    const y: FlowStep = { ...clone(x), id };
    taken.push(y);
    if (x.steps) y.steps = x.steps.map(again);
    if (x.else) y.else = x.else.map(again);
    return y;
  };
  return again(s);
};

/** a flow to start from */
const TEMPLATES: { key: string; label: string; make: (name: string) => FlowDef }[] = [
  { key: 'blank', label: 'Blank (by hand)', make: (name) => ({ name, trigger: { type: 'manual' }, steps: [] }) },
  {
    key: 'form', label: 'A form: check, save, answer the record',
    make: (name) => ({
      name, trigger: { type: 'form' }, access: { roles: ['public'] },
      steps: [
        { id: 'required1', type: 'check.required', opts: { fields: [] } },
        // (field by field: a visitor may send more than the form has; the answer: not what only editors see)
        { id: 'create1', type: 'record.create', opts: { collection: '', data: {} } },
        { id: 'respond1', type: 'respond', opts: { value: { id: '{{steps.create1.id}}' } } },
      ] as FlowStep[],
    }),
  },
  {
    key: 'notify', label: 'After a record was written: a mail',
    make: (name) => ({
      name, trigger: { type: 'record.after', collection: '', actions: ['create'] },
      steps: [{ id: 'send1', type: 'mail.send', opts: { to: '{{env.SITE_MAIL}}', subject: 'New: {{input.id}}', text: '{{input}}' } }],
    }),
  },
  { key: 'schedule', label: 'Every day', make: (name) => ({ name, trigger: { type: 'schedule', at: '03:00' }, steps: [] }) },
];

export const CmsFlowsPanel = (p: { initial?: string } = {}) => {
  const [list, setList] = createSignal<FlowInfo[]>([]);
  const [infos, setInfos] = createSignal<ActionInfo[]>([]);
  const [envs, setEnvs] = createSignal<string[]>([]);
  const [colls, setColls] = createSignal<CollectionInfo[]>([]);
  const [current, setCurrent] = createSignal<string | null>(null);
  // the search of the list and the page of it that is shown
  const [q, setQ] = createSignal('');
  const found = () => list().filter((f) => !q() || `${f.name} ${labelOf(f.def?.label, designerLang())}`.toLowerCase().includes(q()));
  const [def, setDef] = createSignal<FlowDef | null>(null);
  const [version, setVersion] = createSignal(0);
  const [versions, setVersions] = createSignal<{ version: number; created_at: string; created_by: string }[]>([]);
  const [dirty, setDirty] = createSignal(false);
  const [error, setError] = createSignal('');
  const [tab, setTab] = createSignal<'steps' | 'runs' | 'test'>('steps');
  const [shape, setShape] = createSignal(0);
  const bump = () => setShape((n) => n + 1);
  /** the cards that are open */
  const opened = new Set<string>();

  const info = (type: string) => infos().find((a) => a.type === type);
  const collection = (name: unknown) => colls().find((c) => c.name === name)?.def;

  const reload = async () => {
    const r = await call('admin/flows');
    if (r.status !== 'ok') return setError(r.message || r.code);
    setList(r.flows as FlowInfo[]);
    return true;
  };
  /** the changes that are not saved may go (asked) */
  const mayDrop = async () => !dirty() || (await askSure(T('flows.dropTheChangesThat', 'Drop the changes that are not saved?'), { okText: T('ui.drop', 'Drop them'), destructive: true }));
  const select = async (name: string) => {
    if (!(await mayDrop())) return;
    const r = await call(`admin/flow?name=${encodeURIComponent(name)}`);
    if (r.status !== 'ok') return setError(r.message || r.code);
    setCurrent(name);
    setDef(r.def);
    setVersion(r.version);
    setVersions(r.versions || []);
    setDirty(false);
    setError(r.problems?.length ? r.problems.map((x: any) => (x.step ? `${x.step}: ${x.message}` : x.message)).join(' ') : '');
    opened.clear();
    bump();
  };
  onMount(async () => {
    const [a, c] = await Promise.all([call('admin/flow/actions'), call('admin/collections')]);
    if (a.status === 'ok') {
      setInfos(a.actions);
      setEnvs(a.env || []);
    }
    if (c.status === 'ok') setColls((c.collections as CollectionInfo[]).filter((x) => x.def));
    await reload();
    const want = p.initial || new URLSearchParams(location.search).get('f') || '';
    if (want && list().some((f) => f.name === want)) await select(want);
  });

  const change = (fn: (d: FlowDef) => FlowDef, structural = false) => {
    const d = def();
    if (!d) return;
    setDef(fn(d));
    setDirty(true);
    if (structural) bump();
  };
  const setSteps = (fn: (steps: FlowStep[]) => FlowStep[], structural = true) => change((d) => ({ ...d, steps: fn(d.steps || []) }), structural);
  const patchStep = (id: string, patch: Partial<FlowStep>, structural = false) =>
    setSteps((l) => mapSteps(l, (s) => (s.id === id ? clean({ ...s, ...patch }) : s)), structural);
  const setOpt = (id: string, name: string, v: unknown, structural = false) =>
    setSteps((l) => mapSteps(l, (s) => (s.id === id ? { ...s, opts: clean({ ...(s.opts || {}), [name]: v as any }) } : s)), structural);
  const stepNow = (id: string) => findStep(def()?.steps || [], id);

  /** a new flow: its name (checked while it is typed) and what it starts from, in one window */
  const create = async () => {
    if (!(await mayDrop())) return;
    const [from, setFrom] = createSignal(TEMPLATES[0].key);
    askName({
      title: T('flows.newFlow', 'New flow'),
      label: T('flows.name', 'Name'),
      hint: T('flows.nameRules', 'a-z, 0-9, _ and -: contact, order-paid. Forms and buttons call it by this name.'),
      placeholder: 'contact',
      check: (name) =>
        !name
          ? T('flows.nameFirst', 'A name first.')
          : !FLOW_NAME.test(name)
            ? T('flows.theNameHasA', 'The name has a-z, 0-9, _ and -.')
            : list().some((f) => f.name === name)
              ? T('flows.thereIsAFlow', 'There is a flow with this name.')
              : '',
      more: () => (
        <Row label={T('flows.startFrom', 'Start from')} wide>
          <div class='cms-choices'>
            {TEMPLATES.map((t) => (
              <label class={() => `cms-choice${from() === t.key ? ' on' : ''}`}>
                <input type='radio' name='cms-flow-from' checked={from() === t.key} onChange={() => setFrom(t.key)} />
                <span>{T(`flows.template.${t.key}`, t.label)}</span>
              </label>
            ))}
          </div>
        </Row>
      ),
      okText: T('flows.make', 'Make it'),
      done: (name) => {
        const t = TEMPLATES.find((x) => x.key === from()) || TEMPLATES[0];
        setCurrent(name);
        setDef(t.make(name));
        setVersion(0);
        setVersions([]);
        setDirty(true);
        setError('');
        setTab('steps');
        opened.clear();
        bump();
      },
    });
  };

  const save = async () => {
    const d = def();
    if (!d) return;
    // saved by someone else after it was opened here: asked whether to overwrite
    const r = await saveChecked((base?: number) => call('admin/flow/save', { def: d, version: base ?? version() }), (x) => x.version);
    if (r.status !== 'ok') return setError(r.message || r.code);
    setVersion(r.version);
    setDirty(false);
    // (saved all the same: what is not wise)
    setError((r.warnings || []).map((x: any) => `${x.step ? x.step + ': ' : ''}${x.message}`).join(' '));
    await reload();
    const v = await call(`admin/flow?name=${encodeURIComponent(d.name)}`);
    if (v.status === 'ok') setVersions(v.versions || []);
  };
  const remove = async () => {
    const d = def();
    if (!d) return;
    const sure = version()
      ? await askSure(T('flows.deleteTheFlowName', 'Delete the flow {name}? (its versions, runs and waiting jobs too)', { name: d.name }), { okText: T('flows.delete', 'Delete'), destructive: true })
      : await askSure(T('flows.dropTheNewFlow', 'Drop the new flow {name}? It is not saved yet.', { name: d.name }), { okText: T('ui.drop', 'Drop it'), destructive: true });
    if (!sure) return;
    if (version()) {
      const r = await call('admin/flow/delete', { name: d.name });
      if (r.status !== 'ok') return setError(r.message || r.code);
    }
    setDirty(false);
    setDef(null);
    setCurrent(null);
    await reload();
  };
  const loadVersion = async (v: number) => {
    const d = def();
    if (!d || !v) return;
    if (!(await mayDrop())) return;
    const r = await call(`admin/flow?name=${encodeURIComponent(d.name)}&version=${v}`);
    if (r.status !== 'ok') return setError(r.message || r.code);
    setDef(r.def);
    setDirty(v !== version());
    setError(v !== version() ? T('flows.thisIsVersionV', 'This is version {v}: saving makes it the newest', { v }) : '');
    bump();
  };

  // ---- the data a step may use (picked into {{ }})

  const inputFields = (): CollectionField[] => {
    const d = def();
    if (!d) return [];
    const c = d.trigger.type === 'record.before' || d.trigger.type === 'record.after' ? d.trigger.collection : d.collection;
    return collection(c)?.fields || [];
  };
  const namesAt = (id: string): string[] => {
    const d = def();
    if (!d) return [];
    const out: string[] = ['input'];
    if (d.input?.length) for (const f of d.input) out.push(`input.${f.name}`);
    for (const f of inputFields()) out.push(`input.${f.name}`);
    if (d.trigger.type === 'record.after' || d.trigger.type === 'record.before') out.push('input.id', 'trigger.action', 'trigger.collection', 'trigger.id', 'trigger.old');
    if (d.trigger.type === 'webhook') out.push('trigger.query', 'trigger.headers', 'trigger.body');
    out.push('user.id', 'user.name', 'now');
    for (const e of envs()) out.push(`env.${e}`);
    // the steps before (in the order they run), the variables they set, the loops around
    let done = false;
    let tolerant = false;
    const loops: string[] = [];
    const around = (list: FlowStep[]): boolean => {
      for (const s of list) {
        if (s.id === id) return true;
        if ((s.steps && s.steps.some((x) => x.id === id || findStep([x], id))) || (s.else && s.else.some((x) => x.id === id || findStep([x], id)))) {
          if (s.type === 'loop') loops.push(String(s.opts?.as || 'item'));
          if (around([...(s.steps || []), ...(s.else || [])])) return true;
        }
      }
      return false;
    };
    around(d.steps || []);
    walkSteps(d.steps || [], (s) => {
      if (done) return;
      if (s.id === id) {
        done = true;
        return;
      }
      if (s.onError === 'continue') tolerant = true;
      out.push(`steps.${s.id}`);
      if (s.type === 'record.create' || s.type === 'record.update' || s.type === 'record.save' || s.type === 'record.get') {
        out.push(`steps.${s.id}.id`);
        for (const f of collection(s.opts?.collection)?.fields || []) out.push(`steps.${s.id}.${f.name}`);
      }
      if (s.type === 'set' && typeof s.opts?.name === 'string' && s.opts.name) out.push(`vars.${s.opts.name}`);
    });
    for (const l of loops) out.push(l, 'index');
    if (tolerant) out.push('error.message', 'error.code', 'error.step');
    return [...new Set(out)];
  };

  /** a choice of the data; picked: put in where the cursor is */
  const Picker = (q: { id: string; onPick: (name: string) => void }) => (
    <select class='cms-input cms-names' title={T('flows.insertData', 'Insert data')} onChange={(e: any) => {
      const v = e.target.value;
      e.target.value = '';
      if (v) q.onPick(v);
    }}>
      <option value=''>{'{{ }}'}</option>
      {namesAt(q.id).map((n) => <option value={n}>{n}</option>)}
    </select>
  );

  // ---- the editors of options

  const TextOpt = (q: { s: FlowStep; o: OptionDef; lines?: boolean }) => {
    let el: any;
    const v = untrack(() => stepNow(q.s.id)?.opts?.[q.o.name]);
    const text = typeof v === 'string' || typeof v === 'number' ? String(v) : v === undefined ? '' : JSON.stringify(v);
    const set = (t: string) => setOpt(q.s.id, q.o.name, q.o.raw ? t.trim() || undefined : t || undefined);
    return (
      <div class='cms-line' style='align-items:flex-start'>
        {q.lines ? (
          <textarea class='cms-input' rows={4} value={text} ref={(x: any) => (el = x)} onInput={(e: any) => set(e.target.value)}></textarea>
        ) : (
          <input class='cms-input' value={text} placeholder={labelOf(q.o.hint, designerLang())} ref={(x: any) => (el = x)} onInput={(e: any) => set(e.target.value)} />
        )}
        {q.o.raw ? null : <Picker id={q.s.id} onPick={(n) => insertAt(el, `{{${n}}}`)} />}
      </div>
    );
  };
  /** a value: a text with {{ }}, or JSON ({ … } [ … ] numbers true false) */
  const ValueOpt = (q: { s: FlowStep; o: OptionDef }) => {
    let el: any;
    const v = untrack(() => stepNow(q.s.id)?.opts?.[q.o.name]);
    const text = typeof v === 'string' ? v : v === undefined ? '' : JSON.stringify(v);
    const [bad, setBad] = createSignal('');
    return (
      <>
        <div class='cms-line'>
          <input class='cms-input cms-code' value={text} placeholder={labelOf(q.o.hint, designerLang()) || '{{input.name}}'} ref={(x: any) => (el = x)} onInput={(e: any) => {
            const t: string = e.target.value;
            const tt = t.trim();
            setBad('');
            if (/^[[{]/.test(tt) || /^-?\d+(\.\d+)?$/.test(tt) || tt === 'true' || tt === 'false' || tt === 'null') {
              try {
                return setOpt(q.s.id, q.o.name, JSON.parse(tt));
              } catch (x: any) {
                if (/^[[{]/.test(tt) && !tt.startsWith('{{')) setBad(String(x?.message || x));
              }
            }
            setOpt(q.s.id, q.o.name, t === '' ? undefined : t);
          }} />
          <Picker id={q.s.id} onPick={(n) => insertAt(el, `{{${n}}}`)} />
        </div>
        <div class='cms-error'>{bad}</div>
      </>
    );
  };
  const ExprOpt = (q: { s: FlowStep; o: OptionDef }) => {
    let el: any;
    const [bad, setBad] = createSignal('');
    const text = exprOf(untrack(() => stepNow(q.s.id)?.opts?.[q.o.name]));
    return (
      <>
        <div class='cms-line'>
          <input class={() => `cms-input cms-code${bad() ? ' bad' : ''}`} value={text} placeholder={labelOf(q.o.hint, designerLang()) || 'input.amount > 100'} ref={(x: any) => (el = x)} onInput={(e: any) => {
            const src = e.target.value.trim();
            setBad(src ? check(src) || '' : '');
            setOpt(q.s.id, q.o.name, src ? { $expr: src } : undefined);
          }} />
          <Picker id={q.s.id} onPick={(n) => insertAt(el, n)} />
        </div>
        <div class='cms-error'>{bad}</div>
      </>
    );
  };
  /** an object: a value for each key (a field of the collection), or one value for all ({{input}}) */
  const DataOpt = (q: { s: FlowStep; o: OptionDef }) => {
    const v = untrack(() => stepNow(q.s.id)?.opts?.[q.o.name]);
    const whole = !isObject(v);
    let rows: [string, string][] = isObject(v) ? Object.entries(v as object).map(([k, x]) => [k, typeof x === 'string' ? x : JSON.stringify(x)]) : [];
    const fields = () => collection(stepNow(q.s.id)?.opts?.collection)?.fields || inputFields();
    const emit = () => setOpt(q.s.id, q.o.name, Object.fromEntries(rows.filter(([k]) => k.trim()).map(([k, x]) => [k.trim(), x])));
    if (whole)
      return (
        <div>
          <TextOpt s={q.s} o={q.o} />
          {typeof v === 'string' && /^\s*\{\{\s*input\s*\}\}\s*$/.test(v) ? <div class='cms-hint'>{T('flows.wholeInputHint', 'Who runs the flow may then set every field, also those the form does not have (a price, a status). Better field by field.')}</div> : null}
          <button class='cms-btn small' style='margin-top:4px' onClick={() => {
            rows = fields().filter((f: any) => !f.compute && !f.rollup && !f.views).map((f) => [f.name, `{{input.${f.name}}}`]);
            emit();
            bump();
          }}>{T('flows.fieldByField', 'Field by field')}</button>
        </div>
      );
    const listId = `cms-keys-${q.s.id}-${q.o.name}`;
    return (
      <div>
        {rows.map(([k, x], i) => {
          let el: any;
          return (
            <div class='cms-line' style='margin-bottom:4px'>
              <input class='cms-input cms-code' style='width:130px;flex:none' list={listId} value={k} onInput={(e: any) => ((rows[i] = [e.target.value, rows[i][1]]), emit())} />
              <input class='cms-input' value={x} ref={(y: any) => (el = y)} onInput={(e: any) => ((rows[i] = [rows[i][0], e.target.value]), emit())} />
              <Picker id={q.s.id} onPick={(n) => insertAt(el, `{{${n}}}`)} />
              <button class='cms-btn small' onClick={() => ((rows = rows.filter((_, j) => j !== i)), emit(), bump())}>×</button>
            </div>
          );
        })}
        <datalist id={listId}>{fields().map((f) => <option value={f.name}></option>)}</datalist>
        <div class='cms-line' style='gap:6px'>
          <button class='cms-btn small' onClick={() => ((rows = [...rows, ['', '']]), bump())}>+ {T('flows.field', 'Field')}</button>
          <button class='cms-btn small' onClick={() => setOpt(q.s.id, q.o.name, '{{input}}', true)}>{T('flows.theWholeInput', 'The whole input')}</button>
        </div>
      </div>
    );
  };
  const ListOpt = (q: { s: FlowStep; o: OptionDef }) => {
    const v = untrack(() => stepNow(q.s.id)?.opts?.[q.o.name]);
    const now = Array.isArray(v) ? v.map(String) : typeof v === 'string' && v ? v.split(',').map((x) => x.trim()) : [];
    const known = q.o.type === 'paths' ? inputFields().map((f) => f.name) : [];
    const set = (names: string[]) => setOpt(q.s.id, q.o.name, names.length ? names : undefined);
    if (known.length)
      return (
        <div class='cms-line' style='flex-wrap:wrap;gap:8px'>
          {known.map((n) => (
            <label class='cms-line'>
              <input type='checkbox' checked={now.includes(n)} onChange={(e: any) => {
                const cur = (stepNow(q.s.id)?.opts?.[q.o.name] as string[] | undefined) || [];
                set(e.target.checked ? [...cur.filter((x) => x !== n), n] : cur.filter((x) => x !== n));
              }} /> {n}
            </label>
          ))}
        </div>
      );
    return (
      <input class='cms-input cms-code' value={now.join(', ')} placeholder={labelOf(q.o.hint, designerLang())} onInput={(e: any) =>
        set(e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean))} />
    );
  };
  const OptionEditor = (q: { s: FlowStep; o: OptionDef }) => {
    const v = () => untrack(() => stepNow(q.s.id)?.opts?.[q.o.name]);
    switch (q.o.type) {
      case 'longtext':
        return <TextOpt s={q.s} o={q.o} lines />;
      case 'value':
        return <ValueOpt s={q.s} o={q.o} />;
      case 'expr':
        return <ExprOpt s={q.s} o={q.o} />;
      case 'number':
        return <input class='cms-input' type='number' value={v() === undefined ? '' : String(v())} onInput={(e: any) => setOpt(q.s.id, q.o.name, e.target.value === '' ? undefined : Number(e.target.value))} />;
      case 'bool':
        return <input type='checkbox' checked={v() === true} onChange={(e: any) => setOpt(q.s.id, q.o.name, e.target.checked || undefined)} />;
      case 'select':
        return (
          <select class='cms-input' onChange={(e: any) => setOpt(q.s.id, q.o.name, e.target.value || undefined)}>
            <option value=''>{T('flows.choose', '(choose)')}</option>
            {(q.o.options || []).map((o) => <option value={o.value} selected={v() === o.value}>{labelOf(o.label, designerLang()) || o.value}</option>)}
          </select>
        );
      case 'collection':
        return (
          <select class='cms-input' onChange={(e: any) => setOpt(q.s.id, q.o.name, e.target.value || undefined, true)}>
            <option value=''>{T('flows.aCollection', '(a collection)')}</option>
            {colls().map((c) => <option value={c.name} selected={v() === c.name}>{`${labelOf(c.def.label, designerLang()) || c.name} (${c.name})`}</option>)}
          </select>
        );
      case 'flow':
        return (
          <select class='cms-input' onChange={(e: any) => setOpt(q.s.id, q.o.name, e.target.value || undefined)}>
            <option value=''>{T('flows.aFlow', '(a flow)')}</option>
            {list().filter((f) => f.name !== def()?.name).map((f) => <option value={f.name} selected={v() === f.name}>{labelOf(f.def?.label, designerLang()) || f.name}</option>)}
          </select>
        );
      case 'fields':
      case 'paths':
        return <ListOpt s={q.s} o={q.o} />;
      case 'filter':
        return (
          <FilterEditor
            value={() => stepNow(q.s.id)?.opts?.[q.o.name]} onChange={(f) => setOpt(q.s.id, q.o.name, f)} binds
            fields={() => collection(stepNow(q.s.id)?.opts?.collection)?.fields || []}
          />
        );
      case 'data':
        return <DataOpt s={q.s} o={q.o} />;
      case 'json':
        return (
          <input class='cms-input cms-code' value={v() === undefined ? '' : JSON.stringify(v())} onInput={(e: any) => {
            try {
              setOpt(q.s.id, q.o.name, e.target.value.trim() ? JSON.parse(e.target.value) : undefined);
            } catch {
              // not yet
            }
          }} />
        );
      default:
        return <TextOpt s={q.s} o={q.o} />;
    }
  };

  // ---- steps

  const summary = (s: FlowStep): string => {
    const o = s.opts || {};
    const a = info(s.type);
    switch (s.type) {
      case 'check.required':
        return (Array.isArray(o.fields) ? o.fields : []).join(', ');
      case 'set':
        return `vars.${o.name ?? '?'} = ${short(exprOf(o.value) || o.value, 40)}`;
      case 'if':
        return exprOf(o.cond);
      case 'loop':
        return `${short(o.list, 30)} → ${o.as || 'item'}`;
      case 'mail.send':
        return `${short(o.to, 30)} · ${short(o.subject, 30)}`;
      case 'respond':
        return short(o.value);
      case 'reject':
        return short(labelOf(o.message as any, designerLang()) || o.message);
    }
    if (o.collection) return `${o.collection}${o.id !== undefined ? ` #${short(o.id, 20)}` : ''}`;
    const first = a?.options.find((x) => o[x.name] !== undefined);
    return first ? short(exprOf(o[first.name]) || o[first.name]) : '';
  };

  const newCase = (all: FlowStep[]): FlowStep => ({ id: newStepId(all, 'case'), type: 'case', opts: { equals: '' }, steps: [] });
  const addCase = (parent: string) => {
    const c = newCase(def()?.steps || []);
    opened.add(c.id);
    setSteps((l) => inBranch(l, parent, 'steps', (x) => [...x, c]));
  };
  const addStep = (parent: string, branch: 'steps' | 'else') => {
    const pick = (a: ActionInfo) => {
      closeModal();
      const all = def()?.steps || [];
      const s: FlowStep = { id: newStepId(all, a.type), type: a.type, opts: a.type === 'loop' ? { as: 'item' } : {} };
      if (a.nested) s.steps = [];
      if (a.nested === 'switch') {
        const c = newCase(all);
        s.steps = [c];
        s.else = [];
        opened.add(c.id);
      }
      opened.add(s.id);
      setSteps((l) => inBranch(l, parent, branch, (x) => [...x, s]));
    };
    openModal({
      title: T('flows.addAStep', 'Add a step'),
      wide: true,
      body: (
        <div>
          {GROUPS.map(([g, en, color]) => {
            const of = infos().filter((a) => a.nested !== 'case' && (a.group === g || (g === 'other' && !GROUPS.some((x) => x[0] === a.group))));
            if (!of.length) return null;
            return (
              <div style='margin-bottom:10px'>
                <div style={`font-weight:600;color:${color};margin-bottom:4px`}>{T(`flows.group.${g}`, en)}</div>
                <div class='cms-line' style='flex-wrap:wrap;gap:6px'>
                  {of.map((a) => <button class='cms-btn small' title={labelOf(a.hint, designerLang())} onClick={() => pick(a)}>{labelOf(a.label, designerLang()) || a.type}</button>)}
                </div>
              </div>
            );
          })}
        </div>
      ),
    });
  };

  const StepList = (q: { list: FlowStep[]; parent: string; branch: 'steps' | 'else'; title?: string; cases?: boolean }) => (
    <div class={q.parent ? 'cms-nest' : ''}>
      {q.title ? <div class='cms-hint' style='margin-bottom:4px'>{q.title}</div> : null}
      {q.list.map((s) => <StepCard s={s} />)}
      {q.cases ? (
        <button class='cms-btn small' onClick={() => addCase(q.parent)}>+ {T('flows.case', 'Case')}</button>
      ) : (
        <button class='cms-btn small' onClick={() => addStep(q.parent, q.branch)}>+ {T('flows.step', 'Step')}</button>
      )}
    </div>
  );

  const StepCard = (q: { s: FlowStep }) => {
    const s = q.s;
    const a = info(s.type);
    const open = opened.has(s.id);
    const toggle = () => {
      if (opened.has(s.id)) opened.delete(s.id);
      else opened.add(s.id);
      bump();
    };
    const move = (d: number) =>
      setSteps((l) =>
        inList(l, s.id, (x, i) => {
          const j = i + d;
          if (j < 0 || j >= x.length) return x;
          const y = [...x];
          [y[i], y[j]] = [y[j], y[i]];
          return y;
        }),
      );
    const later = def()?.trigger.type === 'record.after' || def()?.trigger.type === 'schedule';
    return (
      <div class='cms-step' style={`border:1px solid var(--cms-line);border-left:3px solid ${colorOf(a?.group || 'other')};border-radius:6px;background:var(--cms-bg);margin-bottom:6px;${s.off ? 'opacity:.55' : ''}`}>
        <div class='cms-line cms-step-head' style='padding:6px 8px;gap:6px;cursor:pointer' onClick={toggle}>
          <span style='width:12px;color:var(--cms-muted)'>{open ? '▾' : '▸'}</span>
          <b>{a ? labelOf(a.label, designerLang()) : s.type}</b>
          <span class='cms-hint cms-code'>{s.id}</span>
          <span class='cms-hint cms-grow' style='overflow:hidden;white-space:nowrap;text-overflow:ellipsis'>{summary(s)}</span>
          {s.when !== undefined ? <span class='cms-hint' title={exprOf(s.when)}>{T('flows.if', 'if')}</span> : null}
          {s.group ? <span class='cms-hint'>{`[${s.group}]`}</span> : null}
          {s.onError === 'continue' ? <span class='cms-hint'>{T('flows.goesOn', 'goes on')}</span> : null}
          <span class='cms-line' style='gap:2px' onClick={(e: any) => e.stopPropagation()}>
            <button class='cms-btn small' title={T('flows.up', 'Up')} onClick={() => move(-1)}>↑</button>
            <button class='cms-btn small' title={T('flows.down', 'Down')} onClick={() => move(1)}>↓</button>
            <button class='cms-btn small' title={T('flows.duplicate', 'Duplicate')} onClick={() => {
              const all = def()?.steps || [];
              const copy = copyStep(all, stepNow(s.id) || s);
              setSteps((l) => inList(l, s.id, (x, i) => [...x.slice(0, i + 1), copy, ...x.slice(i + 1)]));
            }}>⧉</button>
            <button class='cms-btn small' title={T('flows.delete', 'Delete')} onClick={() => setSteps((l) => inList(l, s.id, (x, i) => x.filter((_, j) => j !== i)))}>×</button>
          </span>
        </div>
        {open ? (
          <div style='padding:4px 10px 8px 26px;border-top:1px solid var(--cms-line)'>
            {a?.hint ? <div class='cms-hint' style='margin:4px 0'>{labelOf(a.hint, designerLang())}</div> : null}
            {(a?.options || []).map((o) => (
              <Row label={`${labelOf(o.label, designerLang()) || o.name}${o.required ? ' *' : ''}`} hint={o.type === 'value' || o.type === 'longtext' || o.type === 'text' ? undefined : labelOf(o.hint, designerLang()) || undefined}>
                <OptionEditor s={s} o={o} />
              </Row>
            ))}
            {s.type === 'check.rule' ? (
              <Row label={T('flows.alsoInForms', 'Also in the form')} hint={T('flows.alsoInFormsHint', 'The form runs it before it sends: its condition goes to the visitors (not one with a secret in it)')}>
                <input type='checkbox' checked={!!s.client} onChange={(e: any) => patchStep(s.id, { client: e.target.checked || undefined })} />
              </Row>
            ) : null}
            {!a ? <div class='cms-error'>{T('flows.noActionType', 'No action {type}', { type: s.type })}</div> : null}
            <details style='margin-top:6px'>
              <summary class='cms-hint' style='cursor:pointer'>{T('flows.moreItsNameWhen', 'More: its name, when it runs, errors…')}</summary>
              <Row label={T('flows.nameStepsName', 'Name (steps.name)')}>
                <input class='cms-input cms-code' value={s.id} onChange={(e: any) => {
                  const id = e.target.value.trim();
                  const all = def()?.steps || [];
                  if (!/^[a-z_][a-z0-9_]{0,39}$/.test(id) || findStep(all, id)) return void ((e.target.value = s.id), tell(T('flows.nameAZ0', 'Name: a-z 0-9 _, not used')));
                  opened.delete(s.id);
                  opened.add(id);
                  patchStep(s.id, { id }, true);
                }} />
              </Row>
              <Row label={T('flows.runsIn', 'Runs in')} hint={T('flows.defaultMode', 'Default: {mode}', { mode: a?.mode ? T(`flows.mode.${a.mode}`, MODES.find((m) => m[0] === a.mode)?.[1] || a.mode) : '' })}>
                <select class='cms-input' onChange={(e: any) => patchStep(s.id, { mode: (e.target.value || undefined) as StepMode | undefined })}>
                  {MODES.map(([m, en]) => <option value={m} selected={(s.mode || '') === m}>{T(`flows.mode.${m || 'default'}`, en)}</option>)}
                </select>
              </Row>
              <Row label={T('flows.onlyWhen', 'Only when')}>
                <input class='cms-input cms-code' value={exprOf(s.when)} placeholder='input.amount > 100' onInput={(e: any) => {
                  const src = e.target.value.trim();
                  patchStep(s.id, { when: src ? { $expr: src } : undefined });
                }} />
              </Row>
              <Row label={T('flows.checkGroup', 'Check group')} hint={T('flows.theChecksOfA', 'The checks of a group all run, their errors come together (checks are one group by default)')}>
                <input class='cms-input' value={s.group || ''} onInput={(e: any) => patchStep(s.id, { group: e.target.value.trim() || undefined })} />
              </Row>
              <Row label={T('flows.onAnError', 'On an error')}>
                <select class='cms-input' onChange={(e: any) => patchStep(s.id, { onError: e.target.value === 'continue' ? 'continue' : undefined }, true)}>
                  <option value='' selected={s.onError !== 'continue'}>{T('flows.stopWritesOfA', 'Stop (writes of a run that answers right away are undone)')}</option>
                  <option value='continue' selected={s.onError === 'continue'}>{T('flows.goOnErrorIs', 'Go on (error is the error)')}</option>
                </select>
              </Row>
              {later && s.type !== 'mail.send' ? (
                <Row label={T('flows.retry', 'Retry')} hint={T('flows.inTheBackgroundTries', 'In the background: tries again, waiting twice as long each time')}>
                  <div class='cms-line'>
                    <input class='cms-input' type='number' min='0' max='10' value={String(s.retry?.max ?? '')} placeholder={T('flows.times', 'times')} onInput={(e: any) => {
                      const max = Number(e.target.value);
                      patchStep(s.id, { retry: max > 0 ? { max: Math.min(10, max), delay: stepNow(s.id)?.retry?.delay ?? 60 } : undefined });
                    }} />
                    <input class='cms-input' type='number' min='0' value={String(s.retry?.delay ?? '')} placeholder={T('flows.seconds', 'seconds')} onInput={(e: any) => {
                      const r = stepNow(s.id)?.retry;
                      if (r) patchStep(s.id, { retry: { ...r, delay: Math.max(0, Number(e.target.value) || 0) } });
                    }} />
                  </div>
                </Row>
              ) : null}
              <Row label={T('flows.note', 'Note')}>
                <input class='cms-input' value={s.note || ''} onInput={(e: any) => patchStep(s.id, { note: e.target.value || undefined })} />
              </Row>
              <Row label={T('flows.switchedOff', 'Switched off')}>
                <input type='checkbox' checked={!!s.off} onChange={(e: any) => patchStep(s.id, { off: e.target.checked || undefined }, true)} />
              </Row>
            </details>
          </div>
        ) : null}
        {a?.nested === 'if' ? (
          <>
            <StepList list={s.steps || []} parent={s.id} branch='steps' title={T('flows.whenTrue', 'When true')} />
            <StepList list={s.else || []} parent={s.id} branch='else' title={T('flows.else', 'Else')} />
          </>
        ) : a?.nested === 'switch' ? (
          <>
            <StepList list={s.steps || []} parent={s.id} branch='steps' title={T('flows.casesTheFirstThat', 'Cases (the first that matches runs)')} cases />
            <StepList list={s.else || []} parent={s.id} branch='else' title={T('flows.noneMatched', 'None matched')} />
          </>
        ) : a?.nested === 'case' ? (
          <StepList list={s.steps || []} parent={s.id} branch='steps' title={T('flows.then', 'Then')} />
        ) : a?.nested === 'loop' ? (
          <StepList list={s.steps || []} parent={s.id} branch='steps' title={T('flows.forEach', 'For each')} />
        ) : null}
      </div>
    );
  };

  // ---- the flow's settings

  const Settings = () => {
    const d = untrack(def)!;
    const t = d.trigger;
    const setTrigger = (patch: Partial<FlowDef['trigger']>, structural = false) => change((x) => ({ ...x, trigger: clean({ ...x.trigger, ...patch }) as FlowDef['trigger'] }), structural);
    const recordish = t.type === 'record.before' || t.type === 'record.after';
    return (
      <div style='border:1px solid var(--cms-line);border-radius:6px;padding:8px 10px;margin:8px 0 12px;background:var(--cms-soft)'>
        <Row label={T('flows.label', 'Label')}>
          <input class='cms-input' value={labelOf(d.label, designerLang())} onInput={(e: any) =>
            change((x) => ({ ...x, label: { ...(isObject(x.label) ? (x.label as I18nText) : {}), [designerLang()]: e.target.value } }))} />
        </Row>
        <Row label={T('flows.runsWhen', 'Runs when')} hint={T(`flows.triggerHint.${t.type}`, TRIGGER_HINT[t.type])}>
          <select class='cms-input' onChange={(e: any) => {
            const type = e.target.value as FlowTriggerType;
            change((x) => ({ ...x, trigger: type === 'schedule' ? { type, every: 60 } : type.startsWith('record.') ? { type, collection: '', actions: ['create'] } : { type } }), true);
          }}>
            {(Object.keys(TRIGGER_LABEL) as FlowTriggerType[]).map((k) => <option value={k} selected={t.type === k}>{T(`flows.trigger.${k}`, TRIGGER_LABEL[k])}</option>)}
          </select>
        </Row>
        {recordish ? (
          <>
            <Row label={T('flows.collection', 'Collection')}>
              <select class='cms-input' onChange={(e: any) => setTrigger({ collection: e.target.value }, true)}>
                <option value=''>{T('flows.aCollection', '(a collection)')}</option>
                <option value='*' selected={t.collection === '*'}>{T('flows.everyCollection', '* every collection')}</option>
                {colls().map((c) => <option value={c.name} selected={t.collection === c.name}>{`${labelOf(c.def.label, designerLang()) || c.name} (${c.name})`}</option>)}
              </select>
            </Row>
            <Row label={T('flows.whichWrites', 'Which writes')}>
              <div class='cms-line' style='gap:10px'>
                {(['create', 'update', 'delete'] as const).map((k) => (
                  <label class='cms-line'>
                    <input type='checkbox' checked={!t.actions?.length || t.actions.includes(k)} onChange={(e: any) => {
                      const now = untrack(def)!.trigger.actions?.length ? untrack(def)!.trigger.actions! : ['create', 'update', 'delete'];
                      const next = e.target.checked ? [...new Set([...now, k])] : now.filter((x) => x !== k);
                      setTrigger({ actions: next as any });
                    }} /> {T(`flows.written.${k}`, { create: 'created', update: 'changed', delete: 'deleted' }[k] || k)}
                  </label>
                ))}
              </div>
            </Row>
            <Row label={T('flows.onlyWhen', 'Only when')} hint={T('flows.onlyWhenHint', "An expression of input (the record) and trigger.old (before a change): input.status == 'done' && trigger.old.status != 'done'")}>
              <input class='cms-input cms-code' value={typeof t.when === 'object' && t.when && '$expr' in (t.when as any) ? (t.when as any).$expr : ''} onInput={(e: any) => {
                const v = String(e.target.value).trim();
                setTrigger({ when: v ? { $expr: v } : undefined });
              }} />
            </Row>
          </>
        ) : null}
        {t.type === 'schedule' ? (
          <Row label={T('flows.when', 'When')} hint={T('flows.everySomeMinutes5', 'Every some minutes (5 to 1440, from midnight), or every day at HH:MM')}>
            <div class='cms-line'>
              <select class='cms-input' style='width:120px;flex:none' onChange={(e: any) => setTrigger(e.target.value === 'at' ? { at: '03:00', every: undefined } : { every: 60, at: undefined }, true)}>
                <option value='every' selected={!t.at}>{T('flows.everyMinutes', 'Every (minutes)')}</option>
                <option value='at' selected={!!t.at}>{T('flows.everyDayAt', 'Every day at')}</option>
              </select>
              {t.at ? (
                <input class='cms-input' type='time' value={t.at} onInput={(e: any) => setTrigger({ at: e.target.value })} />
              ) : (
                <input class='cms-input' type='number' min='5' max='1440' value={String(t.every ?? 60)} onInput={(e: any) => setTrigger({ every: Math.min(1440, Math.max(5, Number(e.target.value) || 5)) })} />
              )}
            </div>
          </Row>
        ) : null}
        {t.type === 'schedule' ? (
          <>
            <Row label={T('flows.onDays', 'Days of the week')} hint={T('flows.onDaysHint', 'None: every day')}>
              <div class='cms-line' style='flex-wrap:wrap;gap:8px'>
                {T('flows.weekdays', 'Sun Mon Tue Wed Thu Fri Sat').split(' ').map((name, i) => (
                  <label style='display:inline-flex;align-items:center;gap:3px'>
                    <input type='checkbox' checked={(t.days || []).includes(i)} onChange={(e: any) => {
                      const days = e.target.checked ? [...new Set([...(t.days || []), i])].sort() : (t.days || []).filter((x) => x !== i);
                      setTrigger({ days: days.length && days.length < 7 ? days : undefined });
                    }} />
                    {name}
                  </label>
                ))}
              </div>
            </Row>
            <Row label={T('flows.onMonthDays', 'Days of the month')} hint={T('flows.onMonthDaysHint', '1 to 31, -1 = the last day; none: every day')}>
              <input class='cms-input' placeholder='1, 15, -1' value={(t.monthDays || []).join(', ')} onChange={(e: any) => {
                const list = String(e.target.value).split(/[\s,]+/).filter(Boolean).map(Number).filter((n) => Number.isInteger(n));
                setTrigger({ monthDays: list.length ? list : undefined });
              }} />
            </Row>
            <Row label={T('flows.timeZone', 'Time zone')} hint={T('flows.timeZoneHint', "Empty: the server's (Asia/Shanghai, Europe/Berlin …)")}>
              <input class='cms-input' value={t.tz || ''} placeholder={Intl.DateTimeFormat().resolvedOptions().timeZone} onChange={(e: any) => setTrigger({ tz: String(e.target.value).trim() || undefined })} />
            </Row>
          </>
        ) : null}
        {t.type === 'form' ? (
          <Row label={T('flows.collectionOfTheForm', 'Collection of the form')} hint={T('flows.theFormShowsAnd', 'The form shows and checks its fields; the flow saves')}>
            <select class='cms-input' onChange={(e: any) => change((x) => clean({ ...x, collection: e.target.value || undefined }), true)}>
              <option value=''>{T('flows.aCollection', '(a collection)')}</option>
              {colls().map((c) => <option value={c.name} selected={d.collection === c.name}>{`${labelOf(c.def.label, designerLang()) || c.name} (${c.name})`}</option>)}
            </select>
          </Row>
        ) : null}
        {t.type === 'webhook' ? <HookUrl /> : null}
        {t.type === 'form' || t.type === 'manual' ? (
          <Row label={T('flows.whoMayRunIt', 'Who may run it')} hint={T('flows.publicEverybodyLoginSigned', 'public (everybody), login (signed in) or roles of the app; empty: editors only')}>
            <input class='cms-input cms-code' value={(d.access?.roles || []).join(', ')} onInput={(e: any) => {
              const roles = e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean);
              change((x) => clean({ ...x, access: roles.length ? { roles } : undefined }));
            }} />
          </Row>
        ) : null}
      </div>
    );
  };

  /** the address of a webhook flow, with its key (saved flows only) */
  const HookUrl = () => {
    const name = untrack(def)!.name;
    const [key, setKey] = createSignal('');
    const [note, setNote] = createSignal('');
    const load = async (renew = false) => {
      const r = renew ? await call('admin/flow/rekey', { name }) : await call(`admin/flow/hook?name=${encodeURIComponent(name)}`);
      if (r.status === 'ok') {
        setKey(r.key);
        setNote('');
      } else setNote(T('flows.saveItToSee', 'Save it to see its address'));
    };
    const url = () => (key() ? `${location.origin}/api/cms/hook/${encodeURIComponent(name)}?key=${key()}` : '');
    onMount(() => void load());
    return (
      <Row label={T('flows.address', 'Address')} hint={T('flows.whoeverHasTheAddress', 'Whoever has the address (its key) can run it: give it only to the service. The key may go in the header X-Cms-Key instead')}>
        <div class='cms-line'>
          <input class='cms-input cms-code cms-hook-url' readonly value={() => url()} placeholder={() => note()} onFocus={(e: any) => e.target.select()} />
          <button class='cms-btn small' disabled={() => !key()} onClick={() => void navigator.clipboard?.writeText(url())}>{T('flows.copy', 'Copy')}</button>
          <button class='cms-btn small' disabled={() => !key()} title={T('flows.theOldAddressStops', 'The old address stops working')} onClick={async () => {
            if (await askSure(T('flows.aNewKeyThe', 'A new key? The old address stops working at once.'), { okText: T('flows.newKey', 'New key'), destructive: true })) void load(true);
          }}>{T('flows.newKey', 'New key')}</button>
        </div>
      </Row>
    );
  };

  // ---- a test run, the log

  const StepsTable = (q: { steps: any[] }) => (
    <table class='cms-table' style='width:100%;font-size:12px'>
      <tr>
        <th style='text-align:left'>{T('flows.step', 'Step')}</th>
        <th style='text-align:left'>{T('flows.result', 'Result')}</th>
        <th style='text-align:right'>ms</th>
        <th style='text-align:left'>{T('flows.gaveError', 'Gave / error')}</th>
      </tr>
      {(q.steps || []).map((x) => (
        <tr>
          <td class='cms-code'>{`${x.id} `}<span class='cms-hint'>{labelOf(info(x.type)?.label, designerLang()) || x.type}</span></td>
          <td><span style={`color:${STATUS_COLOR[x.status] || 'var(--cms-text)'};font-weight:600`}>{STATUS_LABEL[x.status] ? T(`flows.status.${x.status}`, STATUS_LABEL[x.status]) : x.status}</span></td>
          <td style='text-align:right'>{String(x.ms ?? '')}</td>
          <td class='cms-code' style='word-break:break-all' title={x.error || JSON.stringify(x.output ?? '')}>{x.error ? <span class='cms-error'>{short(x.error, 120)}</span> : short(x.output, 120)}</td>
        </tr>
      ))}
    </table>
  );

  const TestTab = () => {
    const d = untrack(def)!;
    const sample: { [k: string]: string } = {};
    for (const n of namesAt('').filter((x) => /^input\.\w+$/.test(x))) sample[n.slice(6)] = '';
    const [input, setInput] = createSignal(JSON.stringify(sample, null, 2));
    const [mode, setMode] = createSignal<'save' | 'check' | 'init'>('save');
    const [result, setResult] = createSignal<any>(null);
    const [busy, setBusy] = createSignal(false);
    const run = async () => {
      let value: unknown;
      try {
        value = input().trim() ? JSON.parse(input()) : {};
      } catch (e: any) {
        return setResult({ ok: false, message: `JSON: ${e?.message || e}` });
      }
      setBusy(true);
      const r = await call('admin/flow/test', { def: untrack(def), input: value, mode: mode(), trigger: d.trigger.type.startsWith('record.') ? { collection: d.trigger.collection, action: 'create' } : undefined });
      setBusy(false);
      setResult(r.status === 'ok' ? r.result : { ok: false, code: r.code, message: r.message, problems: r.problems });
    };
    return (
      <div style='padding-top:8px'>
        <div class='cms-hint' style='margin-bottom:6px'>{T('flows.runsTheFlowAs', 'Runs the flow as it is edited (not saved first), as the editor. It really writes records and sends mail.')}</div>
        <Row label={T('flows.inputJson', 'Input JSON')}>
          <textarea class='cms-input cms-code' rows={6} value={input()} onInput={(e: any) => setInput(e.target.value)}></textarea>
        </Row>
        <Row label={T('flows.mode', 'Mode')}>
          <div class='cms-line'>
            <select class='cms-input' style='width:200px;flex:none' onChange={(e: any) => setMode(e.target.value)}>
              <option value='save'>{T('flows.saveEveryStep', 'Save (every step)')}</option>
              <option value='check'>{T('flows.onlyCheck', 'Only check')}</option>
              <option value='init'>{T('flows.openReadingOnly', 'Open (reading only)')}</option>
            </select>
            <button class='cms-btn primary' disabled={busy} onClick={() => void run()}>{() => (busy() ? T('flows.running', 'Running…') : T('flows.run', 'Run'))}</button>
          </div>
        </Row>
        {() => {
          const r = result();
          if (!r) return null;
          return (
            <div style='margin-top:10px'>
              <div style={`font-weight:600;color:${r.ok ? '#2e9d4b' : '#e5383b'}`}>
                {r.ok ? T('flows.done', 'Done') : r.code === 'invalid' ? T('flows.notValid', 'Not valid') : `${T('flows.failed', 'Failed')}: ${r.code || ''} ${r.message || ''}`}
              </div>
              {r.problems?.length ? <div class='cms-error'>{r.problems.map((x: any) => `${x.step ? x.step + ': ' : ''}${x.message}`).join(' ')}</div> : null}
              {r.errors ? <div class='cms-error'>{Object.entries(r.errors).map(([k, v]) => `${k}: ${errorText(v as ValueError, designerLang())}`).join('；')}</div> : null}
              {r.ok ? <div class='cms-code' style='margin:6px 0;word-break:break-all'>{`${T('flows.answer', 'Answer')}: ${JSON.stringify(r.output ?? null)}`}</div> : null}
              <StepsTable steps={r.steps || []} />
            </div>
          );
        }}
      </div>
    );
  };

  const RunsTab = () => {
    const name = untrack(current)!;
    const [runs, setRuns] = createSignal<any[]>([]);
    const [jobs, setJobs] = createSignal<any[]>([]);
    const load = async () => {
      const [r, j] = await Promise.all([call(`admin/flow/runs?name=${encodeURIComponent(name)}`), call(`admin/flow/jobs?name=${encodeURIComponent(name)}`)]);
      if (r.status === 'ok') setRuns(r.runs || []);
      if (j.status === 'ok') setJobs(j.jobs || []);
    };
    void load();
    const show = async (id: number) => {
      const r = await call(`admin/flow/run?id=${id}`);
      if (r.status !== 'ok') return;
      const run = r.run;
      openModal({
        title: `${T('flows.run', 'Run')} #${run.id} · ${run.started_at.replace('T', ' ').slice(0, 19)}`,
        wide: true,
        body: (
          <div>
            <div class='cms-hint'>{`v${run.version} · ${run.trig} · ${run.mode} · ${run.who} · ${run.ms} ms`}</div>
            {run.error ? <div class='cms-error' style='margin:6px 0'>{`${run.error.code}: ${run.error.message}${run.error.step ? ` (${run.error.step})` : ''}`}</div> : null}
            <div style='margin:6px 0'><b>input</b> <span class='cms-code' style='word-break:break-all'>{JSON.stringify(run.input)}</span></div>
            <StepsTable steps={run.steps || []} />
          </div>
        ),
      });
    };
    return (
      <div style='padding-top:8px'>
        <div class='cms-line' style='margin-bottom:6px'>
          <b class='cms-grow'>{T('flows.runsTheLatestFirst', 'Runs (the latest first, kept 30 days)')}</b>
          <button class='cms-btn small' onClick={() => void load()}>↻</button>
        </div>
        {() => {
          const failed = jobs().filter((j) => j.status === 'failed' || j.status === 'queued' || j.status === 'running');
          if (!failed.length) return null;
          return (
            <div style='margin-bottom:10px'>
              <b>{T('flows.backgroundJobs', 'Background jobs')}</b>
              <table class='cms-table' style='width:100%;font-size:12px'>
                {failed.map((j) => (
                  <tr>
                    <td>{`#${j.id}`}</td>
                    <td style={`color:${j.status === 'failed' ? 'var(--cms-red)' : 'var(--cms-muted)'}`}>{j.status}</td>
                    <td>{`${T('flows.tries', 'tries')} ${j.attempts}`}</td>
                    <td>{j.run_at.replace('T', ' ').slice(0, 19)}</td>
                    <td class='cms-error'>{j.error ? `${j.error.step ? j.error.step + ': ' : ''}${j.error.message || j.error.code}` : ''}</td>
                    <td>
                      {j.status === 'failed' ? (
                        <button class='cms-btn small' onClick={async () => {
                          await call('admin/flow/retry', { id: j.id });
                          setTimeout(() => void load(), 800);
                        }}>{T('flows.againFromTheFailed', 'Again from the failed step')}</button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </table>
            </div>
          );
        }}
        {() =>
          runs().length ? (
            <table class='cms-table' style='width:100%;font-size:12px'>
              <tr>
                <th style='text-align:left'>{T('flows.at', 'At')}</th>
                <th style='text-align:left'>{T('flows.result', 'Result')}</th>
                <th style='text-align:left'>{T('flows.from', 'From')}</th>
                <th style='text-align:left'>{T('flows.who', 'Who')}</th>
                <th style='text-align:right'>ms</th>
                <th style='text-align:left'>{T('flows.error', 'Error')}</th>
              </tr>
              {runs().map((r) => (
                <tr style='cursor:pointer' onClick={() => void show(r.id)}>
                  <td>{r.started_at.replace('T', ' ').slice(0, 19)}</td>
                  <td><span style={`color:${STATUS_COLOR[r.status] || 'var(--cms-text)'};font-weight:600`}>{STATUS_LABEL[r.status] ? T(`flows.status.${r.status}`, STATUS_LABEL[r.status]) : r.status}</span></td>
                  <td>{`${r.trig} · ${r.mode} · v${r.version}`}</td>
                  <td>{r.who}</td>
                  <td style='text-align:right'>{String(r.ms)}</td>
                  <td class='cms-error'>{r.error ? short(`${r.error.step ? r.error.step + ': ' : ''}${r.error.message || r.error.code}`, 80) : ''}</td>
                </tr>
              ))}
            </table>
          ) : (
            <div class='cms-hint'>{T('flows.noRunsYet', 'No runs yet.')}</div>
          )
        }
      </div>
    );
  };

  return (
    <div css={panelCss} class='cms-flows cms-split'>
      <div class='cms-split-list'>
        <div class='cms-line' style='padding:10px;gap:6px'>
          <b class='cms-grow'>{T('flows.flows', 'Flows')}</b>
          <button class='cms-btn small' onClick={() => void create()}>+ {T('flows.new', 'New')}</button>
          <button class='cms-btn small' onClick={() => void reload()}>↻</button>
        </div>
        <div class='cms-line' style='padding:0 10px 6px;gap:6px'>
          <input class='cms-input' placeholder={T('pages.search', 'Search…')} onInput={(e: any) => setQ(e.target.value.toLowerCase())} />
          <button
            class='cms-btn'
            title={T('flows.exportHint', 'Flows in a file, to import in Site › Export / import')}
            onClick={() => openPartsExport('flows', list().map((f) => ({ id: f.name, label: labelOf(f.def?.label, designerLang()) || f.name, hint: f.name })), current() ? [current()!] : [])}
          >
            {T('flows.exportSome', 'Export…')}
          </button>
        </div>
        <div class='cms-split-rows'>
          <ListTable
            id='flows' narrow rows={found} rowKey={(f) => f.name} active={current} onRowPress={(f) => void select(f.name)}
            columns={[
              {
                key: 'name', title: T('flows.flow', 'Flow'), sortable: true, value: (f) => labelOf(f.def?.label, designerLang()) || f.name,
                render: (f) => (
                  <div>
                    <div>{labelOf(f.def?.label, designerLang()) || f.name}</div>
                    <div class='cms-hint'>
                      {f.failedJobs ? <span style='color:#e5383b'>{`${f.failedJobs}✕ `}</span> : null}
                      {f.last ? <span style={`color:${STATUS_COLOR[f.last.status] || 'var(--cms-muted)'}`}>● </span> : null}
                      {f.def ? T(`flows.triggerShort.${f.def.trigger.type}`, TRIGGER_SHORT[f.def.trigger.type] || f.def.trigger.type) : ''}
                    </div>
                  </div>
                ) as any,
              },
              { key: 'updated_at', title: T('pages.updated', 'Updated'), width: 96, sortable: true, render: (f) => (<span class='cms-hint'>{when(f.updated_at)}</span>) as any },
            ] as Column<FlowInfo>[]}
          />
          {() => (list().length ? null : <div class='cms-hint' style='padding:10px'>{T('flows.noFlowsYetA', 'No flows yet. A flow is steps on the server: check and save a form, mail after a record was written, tidy data at night …')}</div>)}
        </div>
      </div>
      <div class='cms-split-main'>
        {() => {
          shape();
          const d = untrack(def);
          if (!d) return <div class='cms-hint' style='padding:24px'>{T('flows.chooseAFlowOr', 'Choose a flow, or make one.')}</div>;
          return untrack(() => (
            <>
              <div class='cms-line cms-split-bar'>
                <b>{d.name}</b>
                <div class='cms-seg'>
                  <button class={() => (tab() === 'steps' ? 'on' : '')} onClick={() => (setTab('steps'), bump())}>{T('flows.steps', 'Steps')}</button>
                  <button class={() => (tab() === 'test' ? 'on' : '')} onClick={() => (setTab('test'), bump())}>{T('flows.test', 'Test')}</button>
                  <button class={() => (tab() === 'runs' ? 'on' : '')} disabled={!version()} onClick={() => (setTab('runs'), bump())}>{T('flows.runs', 'Runs')}</button>
                </div>
                <span class='cms-grow'></span>
                {versions().length ? (
                  <select class='cms-input' style='width:auto;flex:none;max-width:100%' title={T('flows.versions', 'Versions')} onChange={(e: any) => void loadVersion(Number(e.target.value))}>
                    {versions().map((v) => <option value={String(v.version)} selected={v.version === version()}>{`v${v.version} · ${v.created_at.slice(0, 16).replace('T', ' ')} · ${v.created_by}`}</option>)}
                  </select>
                ) : null}
                <button class='cms-btn small' disabled={!version()} title={T('flows.exportOneHint', 'This flow in a file, to import in Site › Export / import')} onClick={() => void exportParts('flows', [d.name])}>{T('flows.exportOne', 'Export')}</button>
                <button class='cms-btn small' style='color:var(--cms-red)' onClick={() => void remove()}>{T('flows.delete', 'Delete')}</button>
                <button class='cms-btn small primary' disabled={() => !dirty()} onClick={() => void save()}>{T('flows.save', 'Save')}</button>
              </div>
              <div class='cms-error' style='padding:4px 12px'>{error}</div>
              <div style='flex:1;overflow:auto;padding:0 12px 16px'>
                {tab() === 'steps' ? (
                  <>
                    <Settings />
                    <StepList list={d.steps || []} parent='' branch='steps' />
                  </>
                ) : tab() === 'test' ? (
                  <TestTab />
                ) : (
                  <RunsTab />
                )}
              </div>
            </>
          ));
        }}
      </div>
      <ModalHost />
    </div>
  );
};
