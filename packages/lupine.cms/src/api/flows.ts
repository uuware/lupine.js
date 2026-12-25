// Flows on the server: the registry of actions, runs (right away, or later from a queue), the versions of a flow,
// the log of runs, and the triggers (a form, a record being written, a time).
//
// A run that answers right away (a form, a record before it is written) undoes its own record writes when it fails
// (a step that created a record deletes it again, an update is changed back, a deleted record is put back): sqlite
// has one connection, so a database transaction around steps that wait would take in other requests' writes too.
// Runs for later (after a record was written, at a time) go through cms_flow_job: a step with retry is tried again
// later; a failed job can be run again from the step that failed.
//
// Mails are the exception: they go out while the page waits and are never tried again by themselves (a mail server that
// is down would fill the queue, and nobody would know). A mail that fails is an error of the form at once (mail_failed);
// a flow after a record was written that sends one runs with the request that wrote it, whose answer has warnings.

import { AsyncLocalStorage } from 'async_hooks';
import { apiCache, defineJob, defineJobSource, JobWhen, openValue, sealValue } from 'lupine.api';
import { randomBytes, timingSafeEqual } from 'crypto';
import { changed, db, now } from './db';
import { DataError, getCollection, onRecord, RecordEvent, Who } from './collections';
import { getSetting, setSetting } from './store';
import type { CmsUser } from './route';
import type { RecordErrors } from '../shared/collections';
import { MailError, MailMessage } from './mail';
import { limitCost, MAX_STEPS_REQUEST, shareCost } from '../shared/expr';
import { ActionInfo, checkFlow, findStep, FlowDef, FlowProblem, FlowStep, flowFilter, flowValue, forLog, OptionDef, RunMode, runsIn, StepMode, walkSteps } from '../shared/flows';
import { isObject, Value } from '../shared/model';

export class FlowError extends Error {
  constructor(public status: number, public code: string, message: string, public errors?: RecordErrors, public extra?: { [key: string]: unknown }) {
    super(message);
  }
}
/** the stop action: the run ends, and it went right */
class Stop {}
export const isStop = (e: unknown) => e instanceof Stop;

export type { MailMessage };
export interface FlowServices {
  /** sends a mail (the app's way: SMTP, a service); none: mail.send fails */
  mail?: (m: MailMessage) => Promise<void>;
}
let services: FlowServices = {};
export const setFlowServices = (s: FlowServices) => void (services = { ...services, ...s });

/** the data of a run (what options read) */
export interface RunScope {
  input: unknown;
  user: { id: string; name?: string; roles: string[] } | null;
  env: { [name: string]: string };
  steps: { [id: string]: unknown };
  vars: { [name: string]: unknown };
  trigger?: unknown;
  now: string;
  [name: string]: unknown;
}

export interface FlowContext {
  flow: FlowDef;
  mode: RunMode;
  /** who started it: records it writes are theirs (created_by); a flow may write what they themselves may not */
  who: Who;
  scope: RunScope;
  /** it answers right away (a form, a record being written); false: later, from the queue */
  now: boolean;
  /** a check found something wrong with a field of the input; the run goes on to the end of the group */
  invalid: (field: string, error: string, params?: { [key: string]: unknown }) => void;
  /** how to undo a write, if the run fails later (runs that answer right away) */
  undo: (fn: () => Promise<unknown>) => void;
  services: FlowServices;
  /** another flow, as part of this run */
  runFlow: (name: string, input: unknown) => Promise<unknown>;
  /** what the run answers (a form's success gets it as record; record.before: written with the record) */
  respond: (value: unknown) => void;
  /** the run ends here, and it went right */
  stop: () => never;
}

export interface ActionDef extends ActionInfo {
  /** opts: the options, resolved (raw ones as written); the answer is steps.<id> */
  run?: (opts: { [key: string]: any }, ctx: FlowContext, step: FlowStep) => unknown | Promise<unknown>;
}
const actions = new Map<string, ActionDef>();
/** an action that flows may use (the app's too): defineAction({ type: 'sms.send', label, group, options, mode, run }) */
export const defineAction = (a: ActionDef) => void actions.set(a.type, { ...a, source: a.source || 'app' });
/** an action taken away (a step of code that was deleted) */
export const removeAction = (type: string) => actions.delete(type);
export const getAction = (type: string) => actions.get(type);
export const actionInfos = (): ActionInfo[] => [...actions.values()].map(({ run, ...info }) => info);
export const actionTypes = () => new Set(actions.keys());

/**
 * Before the actions are used (a run, a save, the list for the designer): the steps of code that devadmin wrote
 * (code-steps.ts) are loaded again when another process changed them.
 */
let syncActions: () => Promise<void> = async () => undefined;
export const setActionsSync = (fn: () => Promise<void>) => void (syncActions = fn);
export const actionsReady = () => syncActions();

// ---- a run

export interface StepLog {
  id: string;
  type: string;
  status: 'ok' | 'skip' | 'error' | 'invalid';
  ms: number;
  output?: unknown;
  error?: string;
}
export interface RunResult {
  ok: boolean;
  output?: unknown;
  status?: number;
  code?: string;
  message?: string;
  errors?: RecordErrors;
  steps: StepLog[];
  runId?: number;
  /** the step that failed */
  step?: string;
  /** more for editors and the log: what the mail server said */
  detail?: string;
}

// ---- what the page is told besides the answer: the write went right, a mail of it didn't

export interface Warning {
  code: string;
  message: string;
}
const request = new AsyncLocalStorage<{ runs: number; warnings: Warning[] }>();
/** a request (CmsApi): flows with mails that a write starts run in it */
export const inRequest = <T>(fn: () => Promise<T>) => request.run({ runs: 0, warnings: [] }, fn);
export const warningsNow = () => request.getStore()?.warnings || [];
/** in the answer of this request (each code once) */
export const warn = (w: Warning) => {
  const list = request.getStore()?.warnings;
  if (list && !list.some((x) => x.code === w.code)) list.push({ code: w.code, message: w.message });
};
const MAIL_CODES = ['mail_failed', 'no_mail'];
/** mail.send, and code: an error of a mail as one of the flow */
export const mailError = (e: unknown) => (e instanceof MailError ? new FlowError(e.status, e.code, e.message, undefined, { detail: e.detail }) : e);

interface RunState {
  def: FlowDef;
  mode: RunMode;
  who: Who;
  scope: RunScope;
  now: boolean;
  errors: RecordErrors;
  log: StepLog[];
  undo: (() => Promise<unknown>)[];
  output?: unknown;
  started: number;
  count: number;
  prefix: string;
  /** init: a check was passed over (it runs when the input is checked or saved): nothing is answered after it */
  unchecked?: boolean;
}

export interface RunOptions {
  input?: unknown;
  mode?: RunMode;
  who: Who;
  /** what started it (record runs: { collection, action, id }) */
  trigger?: unknown;
  /** answers right away (default) or later (from the queue) */
  now?: boolean;
  /** write it in the log of runs (default true; 'failed': only when it fails) */
  log?: boolean | 'failed';
  /** later runs, again: from this top step, with what the steps before gave */
  resume?: { from: number; steps: { [id: string]: unknown }; vars: { [name: string]: unknown } };
  jobId?: number;
  /** the trigger's name for the log (form, manual, record.before …) */
  via?: string;
}

const LIMIT_MS = 30000;
const LIMIT_STEPS = 5000;
const LOOP_MAX = 1000;
const LOG_LINES = 300;
const chain = new AsyncLocalStorage<string[]>();

const userOf = (who: Who) => (who.user ? { id: who.user.id, name: who.user.name, roles: who.user.roles || [] } : null);
/** CMS_FLOW_* of the environment, without the prefix (CMS_FLOW_SITE_MAIL is env.SITE_MAIL): nothing else */
const envOf = () => {
  const out: { [name: string]: string } = {};
  for (const [k, v] of Object.entries(process.env)) if (k.startsWith('CMS_FLOW_') && typeof v === 'string') out[k.slice(9)] = v;
  return out;
};
/** the names of env (not their values): the designer offers them */
export const envNames = () => Object.keys(envOf()).sort();
const messageOf = (e: unknown) => String((e as any)?.message || e);
/** what the log of runs says: with what the mail server said */
const logged = (e: unknown) => (e instanceof FlowError && e.extra?.detail ? `${messageOf(e)} (${e.extra.detail})` : messageOf(e));
const codeOf = (e: unknown) => (e instanceof FlowError || e instanceof DataError ? e.code : 'error');

const groupOf = (s: FlowStep) => s.group || (actions.get(s.type)?.group === 'check' ? '#check' : `#${s.id}`);
const invalidError = (st: RunState) => new FlowError(400, 'invalid', 'Some values are not valid.', { ...st.errors });

const optsOf = (a: ActionDef, s: FlowStep, scope: RunScope) => {
  const out: { [key: string]: unknown } = {};
  for (const o of a.options) {
    const v = s.opts?.[o.name];
    if (o.type === 'filter' && !o.raw) {
      try {
        out[o.name] = flowFilter(v, scope);
      } catch (e) {
        throw new FlowError(400, 'bad_filter', messageOf(e));
      }
    } else out[o.name] = o.raw ? v : flowValue(v, scope);
    // a condition is needed as it is written: what it works out to may be anything (undefined: false)
    const given = o.type === 'expr' ? v : out[o.name];
    if (o.required && (given === undefined || given === null || given === ''))
      throw new FlowError(500, 'bad_step', `${s.id}: ${o.name} is needed.`);
  }
  return out;
};

const ctxOf = (st: RunState): FlowContext => ({
  flow: st.def,
  mode: st.mode,
  who: st.who,
  scope: st.scope,
  now: st.now,
  services,
  invalid: (field, error, params) => {
    if (!st.errors[field]) st.errors[field] = params ? { error, params } : { error };
  },
  undo: (fn) => void (st.now && st.undo.push(fn)),
  runFlow: async (name, input) => {
    const def = await getFlow(name);
    if (!def) throw new FlowError(404, 'no_flow', `No flow ${name}.`);
    const r = await runFlow(def, { input, mode: st.mode, who: st.who, now: st.now, log: false, parent: st } as RunOptions);
    if (!r.ok) throw new FlowError(r.status || 500, r.code || 'error', r.message || 'The flow failed.', r.errors, r.detail ? { detail: r.detail } : undefined);
    return r.output;
  },
  respond: (value) => void (st.output = value),
  stop: () => {
    throw new Stop();
  },
});

const runSteps = async (st: RunState, list: FlowStep[], from = 0, onTop?: (i: number) => void) => {
  let group: string | undefined;
  for (let i = from; i < list.length; i++) {
    const s = list[i];
    const g = groupOf(s);
    if (g !== group) {
      if (Object.keys(st.errors).length) throw invalidError(st);
      group = g;
    }
    onTop?.(i);
    await runStep(st, s);
  }
};

const textOf = (v: unknown) => (v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
/** a case's values: a list, or a text with commas (paid, done) */
const caseHas = (equals: unknown, key: string) =>
  Array.isArray(equals) ? equals.some((x) => textOf(x) === key) : textOf(equals).split(',').some((x) => x.trim() === key.trim());

const runStep = async (st: RunState, s: FlowStep) => {
  if (s.off) return;
  if (++st.count > LIMIT_STEPS || Date.now() - st.started > LIMIT_MS) throw new FlowError(500, 'too_long', 'The run took too long.');
  const a = actions.get(s.type);
  if (!a) throw new FlowError(500, 'no_action', `No action ${s.type}.`);
  const entry: StepLog = { id: st.prefix + s.id, type: s.type, status: 'ok', ms: 0 };
  if (st.log.length < LOG_LINES) st.log.push(entry);
  const mode: StepMode = s.mode || a.mode;
  if (mode === 'check' && st.mode === 'init') st.unchecked = true;
  if (st.unchecked && s.type === 'respond' && s.mode !== 'init') {
    entry.status = 'skip';
    return;
  }
  if (!runsIn(mode, st.mode) || (s.when !== undefined && !flowValue(s.when, st.scope))) {
    entry.status = 'skip';
    return;
  }
  const t = Date.now();
  const had = Object.keys(st.errors).length;
  try {
    let out: unknown;
    if (a.nested === 'if') {
      const yes = !!flowValue(s.opts?.cond, st.scope);
      out = yes;
      await runSteps(st, (yes ? s.steps : s.else) || []);
    } else if (a.nested === 'switch') {
      const key = textOf(flowValue(s.opts?.value, st.scope));
      const hit = (s.steps || []).find((c) => !c.off && c.type === 'case' && caseHas(flowValue(c.opts?.equals, st.scope), key));
      if (hit) await runStep(st, hit);
      else await runSteps(st, s.else || []);
      out = hit ? hit.id : null;
    } else if (a.nested === 'case') {
      await runSteps(st, s.steps || []);
      out = true;
    } else if (a.nested === 'loop') {
      const list = flowValue(s.opts?.list, st.scope);
      const items = Array.isArray(list) ? list.slice(0, LOOP_MAX) : [];
      const as = typeof s.opts?.as === 'string' && /^[A-Za-z_]\w{0,30}$/.test(s.opts.as) ? s.opts.as : 'item';
      const keep = { item: st.scope[as], index: st.scope.index };
      // collect: a value worked out after the steps of each item ('{{ { product: item.id, sum: item.qty * steps.p.price } }}'):
      // the loop gives the list of them (otherwise how many items)
      const collect = s.opts?.collect;
      const collected: unknown[] = [];
      try {
        for (let i = 0; i < items.length; i++) {
          st.scope[as] = items[i];
          st.scope.index = i;
          await runSteps(st, s.steps || []);
          if (collect !== undefined && collect !== '') collected.push(flowValue(collect as Value, st.scope));
        }
      } finally {
        st.scope[as] = keep.item;
        st.scope.index = keep.index;
      }
      out = collect !== undefined && collect !== '' ? collected : items.length;
    } else out = await a.run!(optsOf(a, s, st.scope), ctxOf(st), s);
    st.scope.steps[s.id] = out;
    entry.output = forLog(out);
    const now = Object.keys(st.errors);
    if (now.length > had) {
      entry.status = 'invalid';
      entry.error = now.slice(had).join(', ');
    }
  } catch (e) {
    if (e instanceof Stop) throw e;
    entry.status = e instanceof FlowError && e.code === 'invalid' ? 'invalid' : 'error';
    entry.error = logged(e);
    if (s.onError === 'continue' && entry.status === 'error') {
      if (MAIL_CODES.includes(codeOf(e))) warn({ code: codeOf(e), message: messageOf(e) });
      st.scope.error = { step: s.id, code: codeOf(e), message: messageOf(e) };
      st.scope.steps[s.id] = null;
      return;
    }
    if (isObject(e) && !(e as any).step) (e as any).step = s.id;
    throw e;
  } finally {
    entry.ms = Date.now() - t;
  }
};

/**
 * Runs a flow: { ok, output (what respond gave), errors (of fields) … }. Writes it in the log of runs. A flow that is
 * running already (it started this run, through a record it wrote) is not run again inside it.
 */
export const runFlow = async (def: FlowDef, o: RunOptions): Promise<RunResult> => {
  await actionsReady();
  const outer = chain.getStore() || [];
  if (outer.includes(def.name)) return { ok: false, status: 409, code: 'loop', message: `${def.name} is running already (it would run itself).`, steps: [] };
  if (outer.length >= 6) return { ok: false, status: 500, code: 'too_deep', message: 'Flows inside flows: 6 at most.', steps: [] };
  return chain.run([...outer, def.name], () => runInside(def, o));
};

const runInside = async (def: FlowDef, o: RunOptions & { parent?: RunState }): Promise<RunResult> => {
  const parent = o.parent;
  const st: RunState = {
    def,
    mode: o.mode || 'save',
    who: o.who,
    scope: {
      input: o.input ?? {},
      user: userOf(o.who),
      env: envOf(),
      steps: { ...(o.resume?.steps || {}) },
      vars: { ...(o.resume?.vars || {}) },
      trigger: o.trigger,
      now: now(),
    },
    now: o.now !== false,
    errors: {},
    log: [],
    undo: [],
    started: parent?.started ?? Date.now(),
    count: parent?.count ?? 0,
    prefix: parent ? `${parent.prefix}${def.name}/` : '',
  };
  // all the expressions of the run together (a flow inside a flow: with the outer one's)
  if (parent) shareCost(st.scope, parent.scope);
  else limitCost(st.scope, 5 * MAX_STEPS_REQUEST);
  let at = o.resume?.from || 0;
  let result: RunResult;
  try {
    await runSteps(st, def.steps || [], at, (i) => (at = i));
    if (Object.keys(st.errors).length) throw invalidError(st);
    result = { ok: true, output: st.output, steps: st.log };
  } catch (e) {
    if (e instanceof Stop) result = { ok: true, output: st.output, steps: st.log };
    else {
      if (st.now && !parent) await undoAll(st);
      const fe = e instanceof FlowError || e instanceof DataError ? e : null;
      if (!fe) console.error(`cms flow ${def.name}: ${(e as any)?.stack || e}`);
      result = {
        ok: false,
        status: fe?.status || 500,
        code: fe?.code || 'error',
        message: messageOf(e),
        errors: fe?.errors,
        steps: st.log,
        step: (e as any)?.step,
        ...(fe instanceof FlowError && fe.extra?.detail ? { detail: String(fe.extra.detail) } : {}),
      };
    }
  }
  (result as any).at = at;
  (result as any).scope = st.scope;
  if (parent) {
    // a flow inside a flow: its writes are undone with the outer run's, its steps are in the outer log
    parent.undo.push(...st.undo);
    parent.count = st.count;
    for (const l of st.log) if (parent.log.length < LOG_LINES) parent.log.push(l);
  }
  if ((o.log === undefined || o.log === true || (o.log === 'failed' && !result.ok)) && !parent) result.runId = await logRun(def, o, st, result).catch((e) => (console.error(`cms flow log: ${e?.message || e}`), undefined));
  return result;
};

const undoAll = async (st: RunState) => {
  for (const fn of st.undo.reverse()) {
    try {
      await fn();
    } catch (e: any) {
      console.error(`cms flow ${st.def.name}: could not undo a write: ${e?.message || e}`);
    }
  }
  st.undo = [];
};

/** who may run a flow from a page (a form, a button, a data source): editors, and the roles of its access */
export const mayRunFlow = (def: FlowDef, who: Who) => {
  if (who.editor) return true;
  if (def.trigger?.type !== 'form' && def.trigger?.type !== 'manual') return false;
  const roles = def.access?.roles || [];
  if (roles.includes('public')) return true;
  if (!who.user) return false;
  return roles.includes('login') || roles.some((r) => who.user!.roles?.includes(r));
};

// ---- the flows (stored)

const cacheOf: { db: unknown; version: number; flows: Map<string, { def: FlowDef; version: number }> } = { db: null, version: -1, flows: new Map() };
const setVersion = async () => setSetting('flows', ((await getSetting<number>('flows')) ?? 0) + 1);

const allFlows = async () => {
  const v = (await getSetting<number>('flows')) ?? 0;
  const d = await db();
  if (cacheOf.db === d && cacheOf.version === v) return cacheOf.flows;
  const rows = await d.select<{ name: string; def: string; version: number }>('SELECT name, def, version FROM $__cms_flow');
  const flows = new Map<string, { def: FlowDef; version: number }>();
  for (const r of rows) {
    try {
      flows.set(r.name, { def: { ...JSON.parse(r.def), name: r.name }, version: Number(r.version) });
    } catch {
      // broken: left out
    }
  }
  cacheOf.db = d;
  cacheOf.version = v;
  cacheOf.flows = flows;
  return flows;
};
export const getFlow = async (name: string) => (await allFlows()).get(name)?.def;
const versionOf = async (name: string) => (await allFlows()).get(name)?.version ?? 0;

export const listFlows = async () => {
  const d = await db();
  const rows = await d.select<{ name: string; def: string; version: number; updated_at: string; updated_by: string }>(
    'SELECT name, def, version, updated_at, updated_by FROM $__cms_flow ORDER BY name',
  );
  const out = [];
  for (const r of rows) {
    let def: FlowDef | null = null;
    try {
      def = { ...JSON.parse(r.def), name: r.name };
    } catch {
      // broken
    }
    const last = await d.select<{ status: string; started_at: string }>('SELECT status, started_at FROM $__cms_flow_run WHERE flow = ? ORDER BY id DESC LIMIT 1', [r.name]);
    const failed = await d.select<{ n: number }>("SELECT COUNT(*) AS n FROM $__cms_flow_job WHERE flow = ? AND status = 'failed'", [r.name]);
    out.push({ name: r.name, def, version: Number(r.version), updated_at: r.updated_at, updated_by: r.updated_by, last: last[0] || null, failedJobs: Number(failed[0]?.n || 0) });
  }
  return out;
};

/** saves a flow as a new version (version: the one it was edited from; 0: a new flow) */
/**
 * Conditions written as a text in code ({ cond: 'input.n > 1' }): a text is always true. An expression is
 * { $expr: 'input.n > 1' } or '{{ input.n > 1 }}' (the designer writes the first).
 */
const textConditions = (def: FlowDef) => {
  const out: { step: string; message: string }[] = [];
  if (!Array.isArray(def?.steps)) return out;
  const text = (v: unknown) => typeof v === 'string' && !!v.trim() && !/^\s*\{\{[\s\S]*\}\}\s*$/.test(v);
  walkSteps(def.steps, (s) => {
    const say = (name: string, v: unknown) => out.push({ step: String(s.id), message: `${name} is an expression: { $expr: ${JSON.stringify(v)} } (a text is always true).` });
    if (text(s?.when)) say('when', s.when);
    for (const o of actions.get(s?.type)?.options || []) if (o.type === 'expr' && text(s.opts?.[o.name])) say(o.name, s.opts![o.name]);
  });
  return out;
};

/** options that a step must have and doesn't (a value of a template that comes out empty is found when it runs) */
const missingOptions = (def: FlowDef) => {
  const out: { step: string; message: string }[] = [];
  if (!Array.isArray(def?.steps)) return out;
  walkSteps(def.steps, (s) => {
    if (!isObject(s) || s.off) return;
    const missing = (actions.get(s.type)?.options || []).filter((o) => o.required && [undefined, null, ''].includes(s.opts?.[o.name] as any)).map((o) => o.name);
    if (missing.length) out.push({ step: String(s.id), message: `${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} needed.` });
  });
  return out;
};

export const saveFlow = async (def: FlowDef, version: number, user: string): Promise<number> => {
  await actionsReady();
  const problems = problemsOf(def);
  if (problems.length) throw new FlowError(400, 'bad_flow', problems.map((p) => (p.step ? `${p.step}: ${p.message}` : p.message)).join(' '), undefined);
  const d = await db();
  const json = JSON.stringify(def);
  const next = version + 1;
  if (version > 0) {
    const r = await d.execute('UPDATE $__cms_flow SET def = ?, version = ?, updated_at = ?, updated_by = ? WHERE name = ? AND version = ?', [json, next, now(), user, def.name, version]);
    if (!changed(r)) {
      // saved after it was opened here: when and by whom (saved again with that version: overwritten)
      const row = (await d.select<{ version: number; updated_at: string; updated_by: string }>('SELECT version, updated_at, updated_by FROM $__cms_flow WHERE name = ?', [def.name]))[0];
      throw new FlowError(409, 'conflict', 'Someone else saved this flow after you opened it.', undefined, row ? { version: row.version, at: row.updated_at, by: row.updated_by } : undefined);
    }
  } else {
    const there = await d.select('SELECT name FROM $__cms_flow WHERE name = ?', [def.name]);
    if (there.length) throw new FlowError(409, 'exists', `There is a flow ${def.name} already.`);
    await d.insertObject('$__cms_flow', { name: def.name, def: json, version: next, updated_at: now(), updated_by: user });
  }
  await d.insertObject('$__cms_flow_version', { name: def.name, version: next, def: json, created_at: now(), created_by: user });
  await setVersion();
  return next;
};

export const deleteFlow = async (name: string) => {
  const d = await db();
  await d.execute('DELETE FROM $__cms_flow WHERE name = ?', [name]);
  await d.execute('DELETE FROM $__cms_flow_version WHERE name = ?', [name]);
  await d.execute("DELETE FROM $__cms_flow_job WHERE flow = ? AND status <> 'running'", [name]);
  await d.execute('DELETE FROM $__cms_flow_run WHERE flow = ?', [name]);
  await d.execute('DELETE FROM $__cms_setting WHERE name = ?', [HOOK_KEY + name]);
  await setVersion();
  return true;
};

// ---- webhooks: POST /api/cms/hook/<name>?key=…

/** the key of a webhook flow: kept apart from its definition (an export never carries it), encrypted with CRYPTO_KEY */
const HOOK_KEY = 'hook-key:';
export const hookKey = async (name: string, renew = false): Promise<string> => {
  let key = renew ? undefined : openValue<string>(await getSetting(HOOK_KEY + name));
  if (!key) {
    key = randomBytes(24).toString('base64url');
    await setSetting(HOOK_KEY + name, sealValue(key));
  }
  return key;
};
export const hookKeyIs = async (name: string, given: string | undefined) => {
  const key = openValue<string>(await getSetting(HOOK_KEY + name));
  if (!key || !given) return false;
  const a = Buffer.from(key);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
};

export const flowVersions = async (name: string) => {
  const d = await db();
  return d.select<{ version: number; created_at: string; created_by: string }>(
    'SELECT version, created_at, created_by FROM $__cms_flow_version WHERE name = ? ORDER BY version DESC LIMIT 50',
    [name],
  );
};
export const flowVersion = async (name: string, version: number): Promise<FlowDef | null> => {
  const d = await db();
  const rows = await d.select<{ def: string }>('SELECT def FROM $__cms_flow_version WHERE name = ? AND version = ?', [name, version]);
  try {
    return rows[0] ? { ...JSON.parse(rows[0].def), name } : null;
  } catch {
    return null;
  }
};

/** what is wrong with a definition: its shape, conditions that are texts, options that are missing */
export const problemsOf = (def: FlowDef): FlowProblem[] => {
  const shape = checkFlow(def, actionTypes());
  return shape.length ? shape : [...textConditions(def), ...missingOptions(def)];
};

/**
 * What is not wrong but not wise either (it is saved all the same): a flow that everybody may run and that writes the
 * whole input into a record, so that a visitor sets fields that the form doesn't show.
 */
export const warningsOf = (def: FlowDef): FlowProblem[] => {
  if (!(def.access?.roles || []).includes('public')) return [];
  const out: FlowProblem[] = [];
  walkSteps(def.steps || [], (s) => {
    const data = s.opts?.data as unknown;
    const whole = (typeof data === 'string' && /^\s*\{\{\s*input\s*\}\}\s*$/.test(data)) || (isObject(data) && ((data as any).$bind === 'input' || String((data as any).$expr || '').trim() === 'input'));
    if (whole && ['record.create', 'record.update', 'record.save'].includes(s.type)) {
      out.push({ step: s.id, message: `Everybody may run this flow and it writes the whole input: a visitor can set every field of ${String(s.opts?.collection || 'the collection')}. Name the fields one by one.` });
    }
  });
  return out;
};

// ---- the log of runs

const cut = (v: unknown, max: number) => {
  const s = JSON.stringify(v ?? null);
  return s.length > max ? JSON.stringify({ cut: true, text: s.slice(0, max) }) : s;
};
const logRun = async (def: FlowDef, o: RunOptions, st: RunState, r: RunResult) => {
  const d = await db();
  const result = await d.execute(
    'INSERT INTO $__cms_flow_run (flow, version, trig, mode, status, started_at, ms, who, input, steps, error, job_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      def.name,
      await versionOf(def.name),
      o.via || def.trigger?.type || 'manual',
      st.mode,
      r.ok ? 'ok' : r.code === 'invalid' ? 'invalid' : 'error',
      new Date(st.started).toISOString(),
      Date.now() - st.started,
      String(o.who.user?.name || o.who.user?.id || (o.who.editor ? 'editor' : 'visitor')).slice(0, 80),
      cut(forLog(o.input), 20000),
      cut(st.log, 60000),
      r.ok ? null : cut({ code: r.code, message: r.message, detail: r.detail, errors: r.errors, step: r.step }, 4000),
      o.jobId ?? null,
    ],
  );
  return Number(result?.[0]?.insertId ?? result?.insertId) || undefined;
};

export const listRuns = async (flow: string, limit = 50, before?: number) => {
  const d = await db();
  const rows = await d.select<any>(
    `SELECT id, flow, version, trig, mode, status, started_at, ms, who, error, job_id FROM $__cms_flow_run WHERE flow = ?${before ? ' AND id < ?' : ''} ORDER BY id DESC LIMIT ?`,
    before ? [flow, before, Math.min(200, limit)] : [flow, Math.min(200, limit)],
  );
  return rows.map((r: any) => ({ ...r, id: Number(r.id), error: parse(r.error) }));
};
export const getRun = async (id: number) => {
  const d = await db();
  const rows = await d.select<any>('SELECT * FROM $__cms_flow_run WHERE id = ?', [id]);
  const r = rows[0];
  return r ? { ...r, id: Number(r.id), input: parse(r.input), steps: parse(r.steps), error: parse(r.error) } : null;
};
const parse = (s: string | null) => {
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

/** runs older than this many days, and more than this many of a flow, are deleted */
const KEEP_DAYS = 30;
const KEEP_RUNS = 5000;
const cleanRuns = async () => {
  const d = await db();
  await d.execute('DELETE FROM $__cms_flow_run WHERE started_at < ?', [new Date(Date.now() - KEEP_DAYS * 86400000).toISOString()]);
  await d.execute("DELETE FROM $__cms_flow_job WHERE status = 'done' AND updated_at < ?", [new Date(Date.now() - 7 * 86400000).toISOString()]);
  for (const f of await d.select<{ flow: string; n: number }>('SELECT flow, COUNT(*) AS n FROM $__cms_flow_run GROUP BY flow')) {
    if (Number(f.n) <= KEEP_RUNS) continue;
    const edge = await d.select<{ id: number }>('SELECT id FROM $__cms_flow_run WHERE flow = ? ORDER BY id DESC LIMIT 1 OFFSET ?', [f.flow, KEEP_RUNS]);
    if (edge[0]) await d.execute('DELETE FROM $__cms_flow_run WHERE flow = ? AND id <= ?', [f.flow, edge[0].id]);
  }
};

// ---- runs for later (a queue in the database)

export interface Job {
  id: number;
  flow: string;
  version: number;
  trig: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  attempts: number;
  run_at: string;
  created_at: string;
  updated_at: string;
  error: unknown;
}

/** a run for later: the flow as it is now, its input and who started it */
// runs that start runs (a record written by a flow starts another flow, which writes one …): so many one after the other,
// then no more, or two flows that answer each other would never end
const DEPTH_MAX = 20;
const depthNow = new AsyncLocalStorage<number>();
export const enqueue = async (name: string, input: unknown, o: { who: Who; trigger?: unknown; via: string; at?: string; hold?: boolean }) => {
  const depth = o.via === 'record.after' ? (depthNow.getStore() ?? 0) + 1 : 0;
  if (depth > DEPTH_MAX) {
    console.error(`cms flow ${name}: not started, it is the end of ${DEPTH_MAX} flows that each started the next (two that write each other's records?)`);
    return 0;
  }
  const d = await db();
  const r = await d.execute(
    'INSERT INTO $__cms_flow_job (flow, version, trig, input, ctx, state, status, attempts, run_at, created_at, updated_at, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [name, await versionOf(name), o.via, JSON.stringify(input ?? null), JSON.stringify({ user: o.who.user, trigger: o.trigger ?? null, ...(depth > 1 ? { depth } : {}) }), null, o.hold ? 'running' : 'queued', 0, o.at || now(), now(), now(), null],
  );
  if (!o.hold) kick();
  return Number(r?.[0]?.insertId ?? r?.insertId);
};

/** a run after a write that is run now, with the request: a job like the others, taken by who queues it */
const runHeld = async (name: string, input: unknown, o: { who: Who; trigger?: unknown; via: string }) => {
  const id = await enqueue(name, input, { ...o, hold: true });
  if (id === 0) return;
  const d = await db();
  const rows = id
    ? await d.select<any>('SELECT * FROM $__cms_flow_job WHERE id = ?', [id])
    : await d.select<any>("SELECT * FROM $__cms_flow_job WHERE flow = ? AND status = 'running' ORDER BY id DESC LIMIT 1", [name]);
  if (!rows[0]) return;
  // (not inside the run that wrote the record: a run of its own, as from the queue)
  const r = await chain.run([], () => runJob(rows[0]));
  if (r && !r.ok && MAIL_CODES.includes(r.code || '')) warn({ code: r.code!, message: r.message || '' });
};

export const listJobs = async (flow: string, status?: string) => {
  const d = await db();
  const rows = await d.select<any>(
    `SELECT id, flow, version, trig, status, attempts, run_at, created_at, updated_at, error FROM $__cms_flow_job WHERE flow = ?${status ? ' AND status = ?' : ''} ORDER BY id DESC LIMIT 100`,
    status ? [flow, status] : [flow],
  );
  return rows.map((r: any) => ({ ...r, id: Number(r.id), error: parse(r.error) })) as Job[];
};

/** a failed job, again: from the step that failed (what the steps before gave is kept) */
export const retryJob = async (id: number) => {
  const d = await db();
  const r = await d.execute("UPDATE $__cms_flow_job SET status = 'queued', run_at = ?, updated_at = ? WHERE id = ? AND status = 'failed'", [now(), now(), id]);
  if (!changed(r)) throw new FlowError(404, 'no_job', 'No failed job of this id.');
  kick();
  return true;
};

const STUCK_MS = 10 * 60000;
/** runs the jobs that are due; returns how many ran */
export const runJobs = async (time = now()): Promise<number> => {
  const d = await db();
  // a process that died while running one
  await d.execute("UPDATE $__cms_flow_job SET status = 'queued' WHERE status = 'running' AND updated_at < ?", [new Date(Date.now() - STUCK_MS).toISOString()]);
  const due = await d.select<any>("SELECT * FROM $__cms_flow_job WHERE status = 'queued' AND run_at <= ? ORDER BY run_at, id LIMIT 20", [time]);
  let n = 0;
  for (const j of due) {
    // the process whose UPDATE took it runs it
    const took = await d.execute("UPDATE $__cms_flow_job SET status = 'running', updated_at = ? WHERE id = ? AND status = 'queued'", [now(), j.id]);
    if (!changed(took)) continue;
    n++;
    // a run of its own: kick() is called by the flow or the request that queued it, whose surroundings a timer keeps
    // (a flow that is running, "it would run itself"; the mails of a request)
    await request.exit(() => chain.run([], () => runJob(j))).catch((e) => console.error(`cms flow job ${j.id}: ${e?.stack || e}`));
  }
  return n;
};

const runJob = async (j: any) => {
  const d = await db();
  const id = Number(j.id);
  const def = (await flowVersion(j.flow, Number(j.version))) || (await getFlow(j.flow));
  const finish = async (status: string, extra: { [k: string]: unknown } = {}) =>
    void await d.execute(`UPDATE $__cms_flow_job SET status = ?, updated_at = ?${Object.keys(extra).map((k) => `, ${k} = ?`).join('')} WHERE id = ?`, [status, now(), ...Object.values(extra), id]);
  if (!def) return void (await finish('failed', { error: JSON.stringify({ code: 'no_flow', message: `No flow ${j.flow}.` }) }));
  const ctx = parse(j.ctx) || {};
  const state = parse(j.state);
  const r = await depthNow.run(Number(ctx.depth) || (j.trig === 'record.after' ? 1 : 0), () => runFlow(def, {
    input: parse(j.input),
    who: { user: (ctx.user as CmsUser) || null, editor: true },
    trigger: ctx.trigger ?? undefined,
    now: false,
    via: j.trig,
    jobId: id,
    resume: state ? { from: state.from, steps: state.steps || {}, vars: state.vars || {} } : undefined,
  }));
  if (r.ok) {
    await finish('done', { error: null });
    return r;
  }
  // where it failed: from there next time (what the steps before gave is kept)
  const scope = (r as any).scope as RunScope | undefined;
  const at = (r as any).at as number;
  const keep = JSON.stringify({ from: at, steps: scope?.steps || {}, vars: scope?.vars || {} });
  const attempts = Number(j.attempts) + 1;
  // the step that failed says (or the top step it is in); a mail is never sent again by itself
  const retry = MAIL_CODES.includes(r.code || '') ? undefined : (r.step ? findStep(def.steps, r.step)?.retry : undefined) ?? def.steps[at]?.retry;
  const error = JSON.stringify({ code: r.code, message: r.message, detail: r.detail, step: r.step, errors: r.errors });
  if (retry && attempts <= retry.max) {
    const wait = Math.min(86400, (retry.delay ?? 60) * 2 ** (attempts - 1));
    await finish('queued', { attempts, state: keep, run_at: new Date(Date.now() + wait * 1000).toISOString(), error });
  } else await finish('failed', { attempts, state: keep, error });
  return r;
};

// ---- triggers

/** record.before / record.after flows of a collection (and of '*') */
const recordFlows = async (when: 'record.before' | 'record.after', e: RecordEvent) => {
  const out: FlowDef[] = [];
  for (const { def } of (await allFlows()).values()) {
    const t = def.trigger;
    if (t?.type !== when) continue;
    if (t.collection !== '*' && t.collection !== e.collection.name) continue;
    if (t.actions?.length && !t.actions.includes(e.action)) continue;
    if (t.when !== undefined && t.when !== '' && !flowValue(t.when, { input: e.data, trigger: triggerOf(e) })) continue;
    out.push(def);
  }
  return out;
};

/** what a record flow knows of the write: trigger.collection, action, id, old (the record before an update or delete) */
const triggerOf = (e: RecordEvent) => ({ collection: e.collection.name, action: e.action, id: e.id, ...(e.old ? { old: e.old } : {}) });

/** a flow that sends mails: run with the request that wrote the record, who wrote it hears of a mail that failed */
const sendsMail = (def: FlowDef) => {
  let yes = false;
  walkSteps(def.steps, (s) => void (yes ||= !s.off && (s.type === 'mail.send' || (s.type === 'notify' && !!s.opts?.mail))));
  return yes;
};
/** so many of a request; those of more writes (an import) go one after the other from the queue */
const IN_REQUEST = 5;

let hooked = false;
/** record flows run from the hooks of collections (every way a record is written) */
export const hookFlows = () => {
  if (hooked) return;
  hooked = true;
  onRecord('*', {
    before: async (e) => {
      for (const def of await recordFlows('record.before', e)) {
        const r = await runFlow(def, { input: e.data, who: { user: e.who.user, editor: true }, trigger: triggerOf(e), via: 'record.before' });
        if (r.code === 'loop') continue;
        if (!r.ok) throw new DataError(r.status && r.status < 500 ? r.status : 400, r.code || 'rejected', r.message || 'Refused.', r.errors);
        // what it answers is written with the record
        if (isObject(r.output)) Object.assign(e.data, r.output);
      }
    },
    after: async (e) => {
      // a flow that writes records of its own collection does not start itself again
      const running = chain.getStore() || [];
      for (const def of await recordFlows('record.after', e))
        if (!running.includes(def.name)) {
          const o = { who: e.who, trigger: triggerOf(e), via: 'record.after' };
          const here = request.getStore();
          if (here && here.runs < IN_REQUEST && sendsMail(def)) {
            here.runs++;
            await runHeld(def.name, e.data, o);
          } else await enqueue(def.name, e.data, o);
        }
    },
  });
};

/**
 * The flows with a schedule are jobs of lupine.api (flow:<name>, Admin › Jobs): at their time one server of the site
 * queues a run. The time of a flow is read again before each look (a flow saved on another server too).
 */
export const scheduleOf = (t: { every?: number; at?: string | string[]; days?: number[]; monthDays?: number[]; tz?: string }): JobWhen => {
  const at = t.at ? (Array.isArray(t.at) ? t.at : String(t.at).split(/[\s,]+/).filter(Boolean)) : [];
  const when: JobWhen = at.length ? { at } : { every: Math.min(1440, Math.max(5, Number(t.every) || 60)) };
  if (t.days?.length) when.days = t.days;
  if (t.monthDays?.length) when.monthDays = t.monthDays;
  if (t.tz) when.tz = t.tz;
  return when;
};
export const flowJobs = async () => {
  const out: { name: string; when: JobWhen; fn: (ctx: { slot: string }) => Promise<unknown>; options: { label: string } }[] = [];
  if (!apiCache.getDb()) return out;
  for (const { def } of (await allFlows()).values()) {
    const t = def.trigger;
    if (t?.type !== 'schedule') continue;
    out.push({
      name: 'flow:' + def.name,
      when: scheduleOf(t),
      fn: ({ slot }) => enqueue(def.name, {}, { who: { user: null, editor: true }, via: 'schedule', trigger: { at: slot } }),
      options: { label: 'Flow: ' + def.name },
    });
  }
  return out;
};

// the queue looks often while there is work, else at the tick of the schedules
let kicked: ReturnType<typeof setTimeout> | undefined;
let autoRun = true;
/** jobs run soon after they are queued (default); off: only at the ticks and runJobs() (tests) */
export const autoRunJobs = (on: boolean) => void (autoRun = on);
const kick = () => {
  if (kicked || !autoRun) return;
  kicked = setTimeout(() => {
    kicked = undefined;
    runJobs().catch((e) => console.error(`cms flow jobs: ${e?.message || e}`));
  }, 50);
  (kicked as any).unref?.();
};
/** the flows' jobs: those of each flow with a schedule, the queue (runs for later, retries), the clean-up of old runs */
export const startFlowJobs = () => {
  defineJobSource('flow:', flowJobs);
  defineJob('cms:flow-queue', { every: 1 }, () => runJobs(), { label: 'CMS: flow runs for later (retries)', quiet: true });
  defineJob('cms:flow-clean', { every: 60 }, () => cleanRuns(), { label: 'CMS: old flow runs removed', quiet: true });
};

export type { OptionDef };
