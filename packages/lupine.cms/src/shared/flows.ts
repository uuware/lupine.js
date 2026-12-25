// Flows: what happens on the server when a form is sent, a record is written, at a time, or when a page or the
// admin runs one. A flow is a list of steps (actions of a registry, no scripts); each step's options are values
// with {{ }} templates, $expr expressions and $bind paths into the data of the run:
//   input (what it was given: a form's values, the record being written), user, env (CMS_FLOW_* of .env),
//   steps.<id> (what a step gave), vars (set), item / index (in a loop), trigger (record runs), error (onError).
// Shared by the server (runs) and the designer (editing).

import { evaluate, evaluateFilter, shareCost } from './expr';
import { resolveValue } from './values';
import { I18nText, isObject, Value } from './model';
import { bindFilter, FieldKind } from './collections';

export type FlowTriggerType = 'manual' | 'form' | 'record.before' | 'record.after' | 'schedule' | 'webhook';
export const TRIGGERS: FlowTriggerType[] = ['manual', 'form', 'record.before', 'record.after', 'schedule', 'webhook'];

export interface FlowTrigger {
  type: FlowTriggerType;
  /** record.*: the collection ('*': all) and the writes (none: all of them) */
  collection?: string;
  actions?: ('create' | 'update' | 'delete')[];
  /** record.*: only when this is true; it sees input (the record) and trigger.old (before an update or a delete):
   * { $expr: "input.status == 'done' && trigger.old.status != 'done'" } */
  when?: Value;
  /** schedule: every this many minutes (5 to 1440, from midnight), or at 'HH:MM' (more: '03:30, 15:00') */
  every?: number;
  at?: string;
  /** schedule: only on these days of the week (0 = Sunday) / of the month (-1 = the last); none: every day */
  days?: number[];
  monthDays?: number[];
  /** schedule: the time zone of the times (default: the server's) */
  tz?: string;
}

/**
 * When a step runs: check (checks: when the input is checked, and when it is saved), save (writes: only when it is
 * saved), init (only when the form or page is opened), any (every time).
 */
export type StepMode = 'any' | 'init' | 'check' | 'save';
/** how a flow is run: init (open: data for a page or a form), check (only the checks: a page that asks to confirm), save */
export type RunMode = 'init' | 'check' | 'save';

export interface FlowStep {
  /** a-z 0-9 _ (steps.<id> is what it gave) */
  id: string;
  /** the action: record.create, check.required, if, loop … */
  type: string;
  opts?: { [key: string]: Value };
  /** default: the action's */
  mode?: StepMode;
  /** the steps of one group all run and their errors are reported together; a run stops at the end of a group with errors */
  group?: string;
  /** only when this is true ({ $expr: 'input.amount > 100' }) */
  when?: Value;
  /** an error of this step: stop the run (default), or go on (error is the error) */
  onError?: 'stop' | 'continue';
  /** later runs (after a record was written, at a time): try again this many times, waiting delay seconds (doubled each time) */
  retry?: { max: number; delay?: number };
  /** if: the steps when true / when false; loop: the steps for each item; switch: its cases / none matched; case: its steps */
  steps?: FlowStep[];
  else?: FlowStep[];
  note?: string;
  /** switched off: skipped */
  off?: boolean;
  /** check.rule: a form runs it too, before it sends (its condition goes to the visitors); the other checks do anyway */
  client?: boolean;
}

/** a field of the input (the test runner offers them; the designer's data picker shows them) */
export interface FlowInput {
  name: string;
  type?: FieldKind;
  label?: I18nText | string;
}

export interface FlowDef {
  /** a-z 0-9 _ - */
  name: string;
  label?: I18nText | string;
  trigger: FlowTrigger;
  /** who may run it from a page (form, action, data): 'public', 'login', roles; none: only editors and code */
  access?: { roles: string[] };
  /** form: the collection whose fields the form shows (the flow saves them); its input */
  collection?: string;
  input?: FlowInput[];
  steps: FlowStep[];
}

// ---- the actions (the registry is on the server; the designer gets these descriptions)

export type OptionKind = 'text' | 'longtext' | 'expr' | 'value' | 'number' | 'bool' | 'select' | 'collection' | 'flow' | 'fields' | 'filter' | 'data' | 'json' | 'paths';
export interface OptionDef {
  name: string;
  type: OptionKind;
  label?: I18nText | string;
  hint?: I18nText | string;
  required?: boolean;
  options?: { value: string; label?: I18nText | string }[];
  /** not resolved before the action gets it (paths, conditions that the action reads itself) */
  raw?: boolean;
}
export interface ActionInfo {
  type: string;
  label: I18nText | string;
  /** check, record, logic, message, data, other */
  group: string;
  options: OptionDef[];
  mode: StepMode;
  /** the steps inside: if (then, else), loop */
  nested?: 'if' | 'loop' | 'switch' | 'case';
  hint?: I18nText | string;
  /** where it comes from: lupine.cms, the app's code (defineAction), or a step of code that devadmin wrote (Steps) */
  source?: 'built-in' | 'app' | 'code';
}

/** a step written in code by devadmin (Site › Steps; api/code-steps.ts): the body of an async function (opts, ctx, lib) */
export interface CodeStep {
  /** a-z 0-9 _ - with one or two dots: text.slug, my.points */
  type: string;
  label?: I18nText | string;
  hint?: I18nText | string;
  /** where the designer lists it: check, record, logic, message, data, other */
  group?: string;
  /** when it runs: any (default), check, save, init */
  mode?: StepMode;
  options?: OptionDef[];
  code: string;
  updated_at?: string;
  updated_by?: string;
}

// ---- checks of a definition

export const FLOW_NAME = /^[a-z0-9][a-z0-9_-]{0,59}$/;
export const STEP_ID = /^[a-z_][a-z0-9_]{0,39}$/;
const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const validTz = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
export const MAX_STEPS = 200;

export interface FlowProblem {
  /** the step (its id), or '' for the flow */
  step: string;
  message: string;
}

/** each step, the nested ones too, with the list it is in */
export const walkSteps = (steps: FlowStep[], fn: (s: FlowStep, depth: number) => void, depth = 0) => {
  for (const s of steps) {
    fn(s, depth);
    if (s.steps) walkSteps(s.steps, fn, depth + 1);
    if (s.else) walkSteps(s.else, fn, depth + 1);
  }
};

/** what is wrong with a flow (types: the actions there are) */
export const checkFlow = (def: FlowDef, types?: Set<string>): FlowProblem[] => {
  const out: FlowProblem[] = [];
  const bad = (step: string, message: string) => out.push({ step, message });
  if (!isObject(def)) return [{ step: '', message: 'Not a flow.' }];
  if (typeof def.name !== 'string' || !FLOW_NAME.test(def.name)) bad('', 'The name: a-z 0-9 _ - (60 at most), a letter or digit first.');
  const t = def.trigger;
  if (!isObject(t) || !TRIGGERS.includes(t.type)) bad('', `The trigger: ${TRIGGERS.join(', ')}.`);
  else {
    if ((t.type === 'record.before' || t.type === 'record.after') && (typeof t.collection !== 'string' || !t.collection)) bad('', 'Which collection (or *).');
    if (t.type === 'schedule') {
      const every = t.every !== undefined && (!Number.isInteger(t.every) || t.every < 5 || t.every > 1440);
      if (every) bad('', 'Every: whole minutes, 5 to 1440 (longer: at a time, on days of the week or month).');
      if (t.at !== undefined && !String(t.at).split(/[\s,]+/).filter(Boolean).every((x) => TIME.test(x))) bad('', 'At: HH:MM (more: 03:30, 15:00).');
      if (t.every === undefined && t.at === undefined) bad('', 'When: every some minutes, or at a time of day.');
      if (t.days !== undefined && (!Array.isArray(t.days) || t.days.some((d: any) => !Number.isInteger(d) || d < 0 || d > 6))) bad('', 'Days of the week: 0 (Sunday) to 6.');
      if (t.monthDays !== undefined && (!Array.isArray(t.monthDays) || t.monthDays.some((d: any) => !Number.isInteger(d) || d === 0 || d < -1 || d > 31)))
        bad('', 'Days of the month: 1 to 31, or -1 (the last day).');
      if (t.tz !== undefined && (typeof t.tz !== 'string' || !validTz(t.tz))) bad('', 'Unknown time zone: ' + t.tz);
    }
  }
  if (def.access !== undefined && (!isObject(def.access) || !Array.isArray(def.access.roles))) bad('', 'Access: { roles: [...] }.');
  if (!Array.isArray(def.steps)) return [...out, { step: '', message: 'No steps.' }];
  const ids = new Set<string>();
  let n = 0;
  walkSteps(def.steps, (s, depth) => {
    n++;
    const id = String(s?.id ?? '');
    if (!STEP_ID.test(id)) bad(id, `The id of a step: a-z 0-9 _ (${id || 'none'}).`);
    else if (ids.has(id)) bad(id, `Two steps are ${id}.`);
    ids.add(id);
    if (depth > 8) bad(id, 'Too deep (8 at most).');
    if (typeof s.type !== 'string' || (types && !types.has(s.type))) bad(id, `No action ${s.type}.`);
    if (s.opts !== undefined && !isObject(s.opts)) bad(id, 'Options: an object.');
    if (s.mode !== undefined && !['any', 'init', 'check', 'save'].includes(s.mode)) bad(id, 'Mode: any, init, check or save.');
    if (s.retry !== undefined && (!isObject(s.retry) || !Number.isInteger(s.retry.max) || s.retry.max < 0 || s.retry.max > 10)) bad(id, 'Retry: max 0–10.');
  });
  if (n > MAX_STEPS) bad('', `${MAX_STEPS} steps at most.`);
  // a case belongs in a switch; a switch holds cases only
  const shape = (list: unknown, inSwitch: boolean) => {
    if (!Array.isArray(list)) return;
    for (const s of list as FlowStep[]) {
      if (!isObject(s)) continue;
      if ((s.type === 'case') !== inSwitch) bad(String(s.id ?? ''), inSwitch ? 'A switch holds cases only.' : 'A case belongs in a switch.');
      shape(s.steps, s.type === 'switch');
      shape(s.else, false);
    }
  };
  shape(def.steps, false);
  return out;
};

/** the step of an id (nested too) */
export const findStep = (steps: FlowStep[], id: string): FlowStep | undefined => {
  let found: FlowStep | undefined;
  walkSteps(steps, (s) => {
    if (!found && s.id === id) found = s;
  });
  return found;
};

/** a new id for a step: its type's last part and a number (save1, mail2) */
export const newStepId = (steps: FlowStep[], type: string) => {
  const used = new Set<string>();
  walkSteps(steps, (s) => used.add(s.id));
  const base = (type.split('.').pop() || 'step').replace(/[^a-z0-9_]/g, '_').replace(/^[^a-z_]/, 's');
  let i = 1;
  while (used.has(`${base}${i}`)) i++;
  return `${base}${i}`;
};

// ---- values of a run

/**
 * The value of an option: '{{ x }}' alone is the value of x itself (an object, a list, a number), other strings are
 * texts with the {{ }} parts filled in; $expr, $bind, lists and objects as in pages.
 */
const LANG_KEY = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i;
export const flowValue = (v: Value | undefined, scope: { [name: string]: unknown }): unknown => {
  if (typeof v === 'string') {
    const m = /^\s*\{\{([\s\S]+?)\}\}\s*$/.exec(v);
    if (m && !m[1].includes('}}')) return evaluate(m[1].trim(), scope);
    return resolveValue(v, { lang: '', defaultLang: '', scope });
  }
  if (Array.isArray(v)) return v.map((x) => flowValue(x, scope));
  if (isObject(v) && !('$expr' in v) && !('$bind' in v) && !('$t' in v)) {
    const out: { [key: string]: unknown } = {};
    const keys = Object.keys(v);
    // a text in languages ({ zh: '…', en: '…' }): each is worked out in its language (tr() in it)
    const langs = keys.length > 1 && keys.every((k) => LANG_KEY.test(k) && typeof (v as any)[k] === 'string');
    for (const k of keys) out[k] = flowValue((v as any)[k], langs ? shareCost({ ...scope, lang: k }, scope) : scope);
    return out;
  }
  return resolveValue(v, { lang: '', defaultLang: '', scope });
};

/**
 * A filter of a step: its fields and operators are those written in the step (also inside a {{ }} or $expr); what they
 * read from the input and the steps are values, never more operators. Throws when they aren't.
 */
export const flowFilter = (v: Value | undefined, scope: { [name: string]: unknown }): unknown => {
  if (typeof v === 'string') {
    const m = /^\s*\{\{([\s\S]+?)\}\}\s*$/.exec(v);
    return m && !m[1].includes('}}') ? evaluateFilter(m[1].trim(), scope) : flowValue(v, scope);
  }
  if (Array.isArray(v)) return v.map((x) => flowFilter(x, scope));
  if (!isObject(v)) return v;
  if ('$expr' in v || '$bind' in v) return bindFilter(v, scope);
  const out: { [key: string]: unknown } = {};
  for (const k of Object.keys(v)) out[k] = flowFilter((v as any)[k], scope);
  return out;
};

/** names that hold secrets: not kept in the log of runs */
const SECRET = /pass|secret|token|apikey|api_key|card|cvv|credential|private/i;
/** a value for the log: secrets hidden, long texts and big lists cut */
export const forLog = (v: unknown, depth = 0): unknown => {
  if (typeof v === 'string') return v.length > 500 ? `${v.slice(0, 500)}… (${v.length})` : v;
  if (v === null || typeof v !== 'object') return v;
  if (depth > 5) return '…';
  if (Array.isArray(v)) {
    const out = v.slice(0, 20).map((x) => forLog(x, depth + 1));
    return v.length > 20 ? [...out, `… (${v.length})`] : out;
  }
  const out: { [key: string]: unknown } = {};
  for (const [k, x] of Object.entries(v as object)) out[k] = SECRET.test(k) ? '***' : forLog(x, depth + 1);
  return out;
};

/** runs in this mode */
export const runsIn = (step: StepMode, mode: RunMode) =>
  step === 'any' || step === mode || (step === 'check' && mode === 'save');
