/** @jsxImportSource lupine.web */
// Site › Steps (devadmin): every step that flows may use (those of lupine.cms, of the app's code, and those written
// here), and new ones written in code: the type, the options the step shows in Flows, the code (the body of an async
// function (opts, ctx, lib)), a test run. Saved, it is in Flows at once.

import { createSignal, onMount, untrack } from 'lupine.web';
import type { ActionInfo, CodeStep, OptionDef, OptionKind, StepMode } from '../shared/flows';
import { labelOf } from '../blocks/registry';
import { call } from './store';
import { askSure, designerLang, ModalHost, panelCss, Row, saveChecked, T } from './ui';
import { Column, ListTable } from './list-table';
import { when } from './pages';

type StepInfo = ActionInfo & { code?: string; updated_at?: string; updated_by?: string };

const KINDS: OptionKind[] = ['value', 'text', 'longtext', 'number', 'bool', 'select', 'expr', 'collection', 'flow', 'fields', 'filter', 'data', 'json', 'paths'];
const GROUPS = ['other', 'check', 'record', 'logic', 'message', 'data'];
const MODES: StepMode[] = ['any', 'check', 'save', 'init'];
const SOURCES: ['code' | 'app' | 'built-in', string, string][] = [
  ['code', 'stepsPanel.srcCode', 'Here'],
  ['app', 'stepsPanel.srcApp', 'App code'],
  ['built-in', 'stepsPanel.srcBuiltIn', 'lupine.cms'],
];

const SAMPLE: CodeStep = {
  type: 'text.slug',
  label: 'A slug of a text',
  group: 'data',
  mode: 'any',
  options: [{ name: 'text', type: 'value', label: 'Text', required: true }],
  code: [
    '// opts: the options (resolved); cms: the run (input, user, steps, vars, env, mode), the data (records, step),',
    '// the server (db, config, store, temp, app, mail, fetch, crypto, log): see "What the code gets"',
    "const text = String(opts.text || '');",
    "return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');",
  ].join('\n'),
};

const HELP = `async (opts, cms) => value               the value: steps.<id> for the next steps
opts            the options of the step, resolved ({{ }} and expressions done)

the run         cms.input  cms.user  cms.steps  cms.vars  cms.env  cms.mode ('init' | 'check' | 'save')
cms.invalid(field, message)               a check failed: the form shows it under the field
cms.respond(value)  cms.stop()            what the run answers; the run ends, and it went right
cms.fail(message, status)                 the run fails with this message
cms.runFlow(name, input)                  another flow, as part of this run

the data        cms.records.list(c, { filter, sort, limit }) / get(c, id) / create(c, data) / update(c, id, data)
                / delete(c, id) / count(c, filter)   (their writes are undone when the run fails)
cms.step('mail.send', { to, subject, text })   another step

the server      cms.db.select(sql, params) / execute(sql, params)   tables as $__name; not undone
cms.config.web(key) / api(key)            the settings of the app (Admin › Config)
cms.store.get(key) / set(key, value)      kept (the database)
cms.temp.get(key) / set(key, value, ttl)  not kept (an hour; a restart)
cms.app.name / dataPath / lang   cms.mail({ to, subject, text })   cms.fetch  cms.crypto  cms.log(...)
cms.lupine.apiCache / apiStorage / appCache   lupine.api itself

ctx and lib (earlier names) are the same object as cms.`;

export const CmsStepsPanel = (p: { initial?: string } = {}) => {
  const [steps, setSteps] = createSignal<StepInfo[]>([]);
  const [mayWrite, setMayWrite] = createSignal(false);
  const [current, setCurrent] = createSignal<string | null>(null);
  const [q, setQ] = createSignal('');
  const [error, setError] = createSignal('');
  const [message, setMessage] = createSignal('');
  // the step being written (a new one: oldType '')
  // base: when the step was saved (it is opened): a save after that by someone else is asked about
  const [edit, setEdit] = createSignal<{ step: CodeStep; oldType: string; base?: string } | null>(null);
  const [dirty, setDirty] = createSignal(false);
  const [tick, setTick] = createSignal(0);
  const [test, setTest] = createSignal<any>(null);

  const reload = async () => {
    const r = await call('admin/steps');
    if (r.status !== 'ok') return setError(r.message || r.code);
    setSteps(r.steps || []);
    setMayWrite(!!r.mayWrite);
  };
  onMount(async () => {
    await reload();
    if (p.initial) void select(p.initial);
  });
  const lab = (x: unknown) => labelOf(x as any, designerLang());
  const found = () => {
    const s = q();
    // written here first, then those of the app, then the built-in ones (until a title sorts them)
    const order = (x: StepInfo) => SOURCES.findIndex(([src]) => src === (x.source || 'app'));
    return steps()
      .filter((x) => !s || `${x.type} ${lab(x.label)} ${x.group}`.toLowerCase().includes(s))
      .sort((a, b) => order(a) - order(b));
  };
  const info = () => steps().find((x) => x.type === current());

  const leave = async () => !untrack(dirty) || askSure(T('stepsPanel.leaveUnsaved', 'The step is not saved. Leave it?'));
  const select = async (type: string) => {
    if (!(await leave())) return;
    setCurrent(type);
    setTest(null);
    setError('');
    setMessage('');
    setDirty(false);
    const s = untrack(steps).find((x) => x.type === type);
    setEdit(s?.source === 'code' ? { step: { type: s.type, label: s.label, hint: s.hint, group: s.group, mode: s.mode, options: s.options, code: s.code || '' }, oldType: s.type, base: s.updated_at || '' } : null);
    setTick(tick() + 1);
  };
  const create = async () => {
    if (!(await leave())) return;
    const taken = new Set(untrack(steps).map((x) => x.type));
    let type = 'my.step';
    for (let i = 2; taken.has(type); i++) type = `my.step${i}`;
    setCurrent('');
    setEdit({ step: { ...JSON.parse(JSON.stringify(SAMPLE)), type: taken.has(SAMPLE.type) ? type : SAMPLE.type }, oldType: '' });
    setDirty(true);
    setTest(null);
    setError('');
    setMessage('');
    setTick(tick() + 1);
  };
  const change = (fn: (s: CodeStep) => CodeStep, redraw = false) => {
    const e = untrack(edit);
    if (!e) return;
    setEdit({ ...e, step: fn(e.step) });
    setDirty(true);
    if (redraw) setTick(untrack(tick) + 1);
  };
  const save = async () => {
    const e = edit();
    if (!e) return;
    setError('');
    // saved by someone else after it was opened here: asked whether to overwrite
    const r = await saveChecked(
      (base?: string) => call('admin/step/save', { step: e.step, oldType: e.oldType || undefined, base: e.oldType ? (base ?? e.base ?? '') : undefined }),
      (x) => x.base,
    );
    if (r.status !== 'ok') return setError(r.message || r.code);
    setDirty(false);
    setMessage(T('stepsPanel.savedItIsIn', 'Saved: flows may use it now.'));
    await reload();
    setCurrent(r.step.type);
    setEdit({ step: r.step, oldType: r.step.type, base: r.step.updated_at || '' });
    // drawn again: the test box, now that it is saved
    setTick(untrack(tick) + 1);
  };
  const remove = async () => {
    const e = edit();
    if (!e?.oldType) {
      setEdit(null);
      setCurrent(null);
      setDirty(false);
      setTick(untrack(tick) + 1);
      return;
    }
    if (!(await askSure(T('stepsPanel.deleteSure', 'Delete the step {type}? Flows that use it will fail at that step.', { type: e.oldType }), { destructive: true, okText: T('stepsPanel.delete', 'Delete') }))) return;
    const r = await call('admin/step/delete', { type: e.oldType });
    if (r.status !== 'ok') return setError(r.message || r.code);
    setDirty(false);
    setEdit(null);
    setCurrent(null);
    setTick(untrack(tick) + 1);
    await reload();
  };

  // ---- a test run: a flow of this one step
  let testOpts = '{\n  "text": "Hello World"\n}';
  let testInput = '{}';
  let testMode: 'check' | 'save' = 'check';
  const runTest = async () => {
    const e = edit();
    const type = e?.oldType || info()?.type;
    if (!type) return;
    if (e && dirty()) return setError(T('stepsPanel.saveFirst', 'Save it first: the test runs the saved step.'));
    let opts: unknown;
    let input: unknown;
    try {
      opts = JSON.parse(testOpts || '{}');
      input = JSON.parse(testInput || '{}');
    } catch {
      return setError(T('stepsPanel.notJson', 'The options and the input: JSON.'));
    }
    setError('');
    const def = { name: 'step-test', label: 'Test', trigger: { type: 'manual' }, steps: [{ id: 'test', type, opts }] };
    const r = await call('admin/flow/test', { def, input, mode: testMode });
    setTest(r.status === 'ok' ? r.result : { ok: false, code: r.code, message: r.message, problems: r.problems });
  };

  const OptionsTable = () => {
    const list = () => edit()?.step.options || [];
    const set = (i: number, patch: Partial<OptionDef>, redraw = false) =>
      change((s) => ({ ...s, options: (s.options || []).map((o, j) => (j === i ? clean({ ...o, ...patch }) : o)) }), redraw);
    const clean = (o: OptionDef) => {
      const out: any = { ...o };
      for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === '' || out[k] === false) delete out[k];
      return { name: o.name || '', type: o.type || 'value', ...out } as OptionDef;
    };
    return (
      <div>
        <table class='cms-table' style='width:100%;font-size:12px'>
          <tr>
            <th style='text-align:left'>{T('stepsPanel.optName', 'Name')}</th>
            <th style='text-align:left'>{T('stepsPanel.optKind', 'Kind')}</th>
            <th style='text-align:left'>{T('stepsPanel.optLabel', 'Label')}</th>
            <th title={T('stepsPanel.optRequiredHint', 'A flow is not saved without it')}>{T('stepsPanel.optRequired', 'Needed')}</th>
            <th title={T('stepsPanel.optRawHint', 'Given as written ({{ }} not resolved): the code reads it itself')}>{T('stepsPanel.optRaw', 'As written')}</th>
            <th></th>
          </tr>
          {list().map((o, i) => (
            <tr>
              <td><input class='cms-input cms-code' value={o.name} onInput={(e: any) => set(i, { name: e.target.value.trim() })} /></td>
              <td>
                <select class='cms-input' onChange={(e: any) => set(i, { type: e.target.value })}>
                  {KINDS.map((k) => <option value={k} selected={o.type === k}>{k}</option>)}
                </select>
              </td>
              <td><input class='cms-input' value={typeof o.label === 'string' ? o.label : lab(o.label)} onInput={(e: any) => set(i, { label: e.target.value })} /></td>
              <td style='text-align:center'><input type='checkbox' checked={!!o.required} onChange={(e: any) => set(i, { required: e.target.checked || undefined })} /></td>
              <td style='text-align:center'><input type='checkbox' checked={!!o.raw} onChange={(e: any) => set(i, { raw: e.target.checked || undefined })} /></td>
              <td><button class='cms-btn small' onClick={() => change((s) => ({ ...s, options: (s.options || []).filter((_, j) => j !== i) }), true)}>×</button></td>
            </tr>
          ))}
        </table>
        <button class='cms-btn small' style='margin-top:4px' onClick={() => change((s) => ({ ...s, options: [...(s.options || []), { name: `opt${(s.options || []).length + 1}`, type: 'value' }] }), true)}>+ {T('stepsPanel.addOption', 'Option')}</button>
      </div>
    );
  };

  const Editor = () => {
    const s = () => edit()!.step;
    return (
      <div>
        <Row label={T('stepsPanel.type', 'Type')} hint={T('stepsPanel.typeHint', 'a-z 0-9 _ - with a dot: text.slug, shop.points')}>
          <input class='cms-input cms-code cms-step-type' value={s().type} onInput={(e: any) => change((x) => ({ ...x, type: e.target.value.trim() }))} />
        </Row>
        <Row label={T('stepsPanel.label', 'Name in Flows')}>
          <input class='cms-input' value={typeof s().label === 'string' ? (s().label as string) : lab(s().label)} onInput={(e: any) => change((x) => ({ ...x, label: e.target.value }))} />
        </Row>
        <Row label={T('stepsPanel.hint', 'What it does')}>
          <input class='cms-input' value={typeof s().hint === 'string' ? (s().hint as string) : lab(s().hint)} onInput={(e: any) => change((x) => ({ ...x, hint: e.target.value || undefined }))} />
        </Row>
        <Row label={T('stepsPanel.group', 'Group')}>
          <select class='cms-input' onChange={(e: any) => change((x) => ({ ...x, group: e.target.value }))}>
            {GROUPS.map((g) => <option value={g} selected={(s().group || 'other') === g}>{g}</option>)}
          </select>
        </Row>
        <Row label={T('stepsPanel.whenItRuns', 'When it runs')} hint={T('stepsPanel.whenHint', 'any: always; check: also when a page only checks; save: only when it is saved (writes); init: when a page or form opens')}>
          <select class='cms-input' onChange={(e: any) => change((x) => ({ ...x, mode: e.target.value }))}>
            {MODES.map((m) => <option value={m} selected={(s().mode || 'any') === m}>{m}</option>)}
          </select>
        </Row>
        <Row label={T('stepsPanel.options', 'Options')} hint={T('stepsPanel.optionsHint', 'What the step asks for in Flows (opts.<name> in the code)')} wide>
          <OptionsTable />
        </Row>
        <Row label={T('stepsPanel.code', 'Code')} wide>
          <textarea
            class='cms-input cms-code cms-step-code' rows={18} spellcheck={false} style='width:100%;font-size:12px;line-height:1.5;white-space:pre;tab-size:2'
            onInput={(e: any) => change((x) => ({ ...x, code: e.target.value }))}
            onKeyDown={(e: any) => {
              // Tab: two spaces (not the next field)
              if (e.key !== 'Tab' || e.shiftKey) return;
              e.preventDefault();
              const t = e.target as HTMLTextAreaElement;
              const at = t.selectionStart;
              t.value = t.value.slice(0, at) + '  ' + t.value.slice(t.selectionEnd);
              t.selectionStart = t.selectionEnd = at + 2;
              change((x) => ({ ...x, code: t.value }));
            }}
          >{s().code}</textarea>
          <details style='margin-top:4px'>
            <summary class='cms-hint' style='cursor:pointer'>{T('stepsPanel.whatTheCodeGets', 'What the code gets')}</summary>
            <pre class='cms-code' style='font-size:11px;white-space:pre-wrap;margin:4px 0'>{HELP}</pre>
          </details>
        </Row>
      </div>
    );
  };

  const Readonly = (q: { s: StepInfo }) => (
    <div>
      <div class='cms-hint' style='margin:6px 0'>{lab(q.s.hint)}</div>
      <Row label={T('stepsPanel.type', 'Type')}><span class='cms-code'>{q.s.type}</span></Row>
      <Row label={T('stepsPanel.group', 'Group')}><span>{q.s.group}</span></Row>
      <Row label={T('stepsPanel.whenItRuns', 'When it runs')}><span>{q.s.mode}</span></Row>
      <Row label={T('stepsPanel.options', 'Options')} wide>
        <table class='cms-table' style='width:100%;font-size:12px'>
          {q.s.options.map((o) => (
            <tr>
              <td class='cms-code'>{o.name}{o.required ? ' *' : ''}</td>
              <td class='cms-hint'>{o.type}</td>
              <td>{lab(o.label)}</td>
              <td class='cms-hint'>{lab(o.hint)}</td>
            </tr>
          ))}
        </table>
      </Row>
      <div class='cms-hint' style='margin-top:8px'>
        {q.s.source === 'app' ? T('stepsPanel.appStepHint', 'A step of the app\'s code (defineAction): changed in the code.') : T('stepsPanel.builtInHint', 'A step of lupine.cms.')}
      </div>
    </div>
  );

  const TestBox = () => (
    <div style='margin-top:14px;border-top:1px solid var(--cms-border);padding-top:10px'>
      <b>{T('stepsPanel.test', 'Test')}</b>
      <div class='cms-hint'>{T('stepsPanel.testHint', 'Runs the saved step in a flow of its own. check: writes are not done (steps of mode save are skipped); save: for real.')}</div>
      <div class='cms-line' style='gap:8px;align-items:flex-start;margin-top:6px;flex-wrap:wrap'>
        <label style='flex:1;min-width:200px'>
          <div class='cms-hint'>{T('stepsPanel.testOptions', 'Options (JSON)')}</div>
          <textarea class='cms-input cms-code cms-step-test-opts' rows={5} style='width:100%' onInput={(e: any) => (testOpts = e.target.value)}>{testOpts}</textarea>
        </label>
        <label style='flex:1;min-width:200px'>
          <div class='cms-hint'>{T('stepsPanel.testInput', 'Input of the flow (JSON)')}</div>
          <textarea class='cms-input cms-code' rows={5} style='width:100%' onInput={(e: any) => (testInput = e.target.value)}>{testInput}</textarea>
        </label>
      </div>
      <div class='cms-line' style='gap:8px;margin-top:6px'>
        <select class='cms-input' style='width:auto' onChange={(e: any) => (testMode = e.target.value)}>
          <option value='check'>check</option>
          <option value='save'>save</option>
        </select>
        <button class='cms-btn cms-step-run' onClick={() => void runTest()}>{T('stepsPanel.run', 'Run')}</button>
      </div>
      {() => {
        const r = test();
        if (!r) return null;
        return (
          <pre class={`cms-code cms-step-result ${r.ok ? '' : 'cms-error'}`} style='font-size:12px;white-space:pre-wrap;margin-top:6px;padding:8px;border:1px solid var(--cms-border);border-radius:6px'>
            {r.ok
              ? JSON.stringify(r.steps?.find((x: any) => x.id === 'test')?.output ?? r.output ?? null, null, 2)
              : `${r.code || 'error'}: ${r.message || ''}${r.problems ? '\n' + r.problems.map((x: any) => x.message).join('\n') : ''}${r.steps ? '\n' + r.steps.map((x: any) => `${x.id} ${x.status}${x.error ? ': ' + x.error : ''}`).join('\n') : ''}`}
          </pre>
        );
      }}
    </div>
  );

  return (
    <div css={panelCss} class='cms-steps cms-split'>
      <div class='cms-split-list'>
        <div class='cms-line' style='padding:10px;gap:6px'>
          <b class='cms-grow'>{T('stepsPanel.steps', 'Steps')}</b>
          {() => (mayWrite() ? <button class='cms-btn small cms-step-new' onClick={() => void create()}>+ {T('stepsPanel.new', 'New')}</button> : null)}
          <button class='cms-btn small' onClick={() => void reload()}>↻</button>
        </div>
        <div class='cms-line' style='padding:0 10px 6px'>
          <input class='cms-input' placeholder={T('pages.search', 'Search…')} onInput={(e: any) => setQ(e.target.value.toLowerCase())} />
        </div>
        <div class='cms-split-rows'>
          <ListTable
            id='steps' narrow rows={found} rowKey={(x) => x.type} active={current} onRowPress={(x) => void select(x.type)}
            empty={T('stepsPanel.noneYet', 'None yet: + New writes one.')}
            columns={[
              {
                key: 'label', title: T('stepsPanel.step', 'Step'), sortable: true, value: (x) => lab(x.label) || x.type,
                render: (x) => (
                  <div>
                    <div>{lab(x.label) || x.type}</div>
                    <div class='cms-hint cms-code'>{x.type}{x.updated_at ? ` · ${when(x.updated_at)}` : ''}</div>
                  </div>
                ) as any,
              },
              {
                key: 'source', title: T('stepsPanel.source', 'Source'), width: 108, sortable: true, filter: true,
                value: (x) => {
                  const src = SOURCES.find(([k]) => k === (x.source || 'app'))!;
                  return T(src[1], src[2]);
                },
              },
            ] as Column<StepInfo>[]}
          />
        </div>
      </div>
      <div class='cms-split-main'>
        {() => {
          tick();
          const e = untrack(edit);
          const s = untrack(info);
          if (!e && !s) return <div class='cms-hint' style='padding:24px'>{T('stepsPanel.chooseOrWrite', 'Choose a step, or write a new one (+ New): when no step does what a flow needs, a few lines of code do.')}</div>;
          return (
            <>
              <div class='cms-line cms-split-bar'>
                <b>{e ? e.step.type || T('stepsPanel.new', 'New') : s!.type}</b>
                <span class='cms-hint'>{e ? T('stepsPanel.ofCode', 'Written here') : s!.source === 'app' ? T('stepsPanel.ofTheApp', 'Of the app (code)') : T('stepsPanel.ofLupineCms', 'Of lupine.cms')}</span>
                <span class='cms-grow'></span>
                {e && mayWrite() ? <button class='cms-btn small' style='color:var(--cms-red)' onClick={() => void remove()}>{T('stepsPanel.delete', 'Delete')}</button> : null}
                {e && mayWrite() ? <button class='cms-btn small primary cms-step-save' disabled={() => !dirty()} onClick={() => void save()}>{T('stepsPanel.save', 'Save')}</button> : null}
              </div>
              <div class='cms-error' style='padding:4px 12px'>{error}</div>
              <div class='cms-hint' style='padding:0 12px;color:var(--cms-green)'>{message}</div>
              <div style='flex:1;overflow:auto;padding:4px 12px 16px'>
                {e ? <Editor /> : <Readonly s={s!} />}
                {(e && e.oldType) || (!e && s) ? <TestBox /> : null}
              </div>
            </>
          );
        }}
      </div>
      <ModalHost />
    </div>
  );
};
