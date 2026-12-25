// The checks of values that need nothing but the values: the steps check.* of a flow, the rules of a collection, and a
// form before it is sent. The same code on the server and in the browser or the app. A check is written once, in the
// collection (every write) or in a flow; the server always runs it, and a form that has what it reads runs it first
// (the message comes at once). A form alone is no protection: there is no check that only runs there.

import type { RecordErrors } from './collections';
import { getPath, reads } from './expr';
import type { FlowStep } from './flows';
import { flowValue } from './flows';
import { isObject, Value } from './model';

/** a rule of a collection: written as a step of a flow (check.rule: { cond, field, message }) */
export interface CheckRule {
  id: string;
  type: CheckType;
  opts?: { [key: string]: Value };
  /** only when this is true: { $expr: 'input.invoice' } */
  when?: Value;
  note?: string;
}
export type CheckType = 'check.required' | 'check.email' | 'check.length' | 'check.range' | 'check.same' | 'check.format' | 'check.rule';
export const CHECK_TYPES: readonly CheckType[] = ['check.required', 'check.email', 'check.length', 'check.range', 'check.same', 'check.format', 'check.rule'];
export const isCheck = (type: string): type is CheckType => (CHECK_TYPES as readonly string[]).includes(type);

const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

/** a date that exists (2026-02-30 does not) */
const realDate = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};
const realTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(s);
export const FORMATS: { [name: string]: (s: string) => boolean } = {
  digits: (s) => /^[0-9]+$/.test(s),
  letters: (s) => /^[A-Za-z]+$/.test(s),
  alnum: (s) => /^[A-Za-z0-9]+$/.test(s),
  phone: (s) => /^\+?[0-9][0-9 \-()]{5,19}$/.test(s),
  mobile_cn: (s) => /^1[3-9][0-9]{9}$/.test(s),
  zip_cn: (s) => /^[0-9]{6}$/.test(s),
  date: realDate,
  time: realTime,
  datetime: (s) => {
    const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(:\d{2})?)$/.exec(s);
    return !!m && realDate(m[1]) && realTime(m[2]);
  },
  url: (s) => /^https?:\/\/[^\s]+$/.test(s),
};

/** the names of an option like 'name, email' or ['name', 'email'] */
export const namesOf = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : String(v ?? '').split(',')).map((x) => x.trim()).filter(Boolean);

/** what a check finds: the field, the error (a key of errorText), its params */
export type Found = (field: string, error: string, params?: { [key: string]: unknown }) => void;

/**
 * Runs a check. o: its options, worked out (fields, field, format as they are written); scope: input and what is
 * around it. Gives what the step gives: true, false, or the names that are missing.
 */
export const runCheck = (type: CheckType, o: { [key: string]: unknown }, scope: { [name: string]: unknown }, found: Found): unknown => {
  const message = o.message;
  const more = (p?: { [key: string]: unknown }) => (message ? { ...p, message } : p);
  const fail = (error: string, p?: { [key: string]: unknown }) => (found(String(o.field || ''), error, more(p)), false);
  if (type === 'check.required') {
    const missing: string[] = [];
    for (const p of namesOf(o.fields)) {
      const v = p.includes('.') ? getPath(scope, p) : getPath(scope.input, p);
      if (!empty(typeof v === 'string' ? v.trim() : v)) continue;
      const name = p.split('.').pop()!;
      missing.push(name);
      found(name, 'required', more());
    }
    return missing.length ? { missing } : true;
  }
  if (type === 'check.same') return String(o.value ?? '') === String(o.other ?? '') || fail('same');
  if (type === 'check.rule') return !!o.cond || fail('message');
  if (empty(o.value)) return true;
  if (type === 'check.email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(o.value).trim()) || fail('email');
  if (type === 'check.length') {
    const n = [...String(o.value)].length;
    if (!empty(o.min) && n < Number(o.min)) return fail('too_short', { min: o.min });
    if (!empty(o.max) && n > Number(o.max)) return fail('too_long', { max: o.max });
    return true;
  }
  if (type === 'check.range') {
    const n = Number(o.value);
    if (!Number.isFinite(n)) return fail('number');
    if (!empty(o.min) && n < Number(o.min)) return fail('too_small', { min: o.min });
    if (!empty(o.max) && n > Number(o.max)) return fail('too_big', { max: o.max });
    return true;
  }
  const test = FORMATS[String(o.format)];
  if (!test) throw new Error(`No format ${o.format}.`);
  return test(String(o.value).trim()) || fail('format');
};

/** options that are names or a kind, not values worked out */
const RAW = new Set(['fields', 'field', 'format']);
/** the rules run one after another, all their errors together (one for a field: the first) */
export const runRules = (rules: CheckRule[], scope: { [name: string]: unknown }): RecordErrors => {
  const errors: RecordErrors = {};
  for (const r of rules) {
    if (r.when !== undefined && r.when !== '' && !flowValue(r.when, scope)) continue;
    const o: { [key: string]: unknown } = {};
    for (const [k, v] of Object.entries(r.opts || {})) o[k] = RAW.has(k) ? v : flowValue(v, scope);
    runCheck(r.type, o, scope, (field, error, params) => void (errors[field] ||= params ? { error, params } : { error }));
  }
  return errors;
};

/** what a value reads ({{ }}, $expr, $bind, also inside lists and objects): paths of two names at most. Throws: a wrong expression */
export const valueReads = (v: unknown): string[] => {
  if (typeof v === 'string') return [...v.matchAll(/\{\{([\s\S]+?)\}\}/g)].flatMap((m) => reads(m[1].trim()));
  if (Array.isArray(v)) return v.flatMap(valueReads);
  if (!isObject(v)) return [];
  if (typeof v.$expr === 'string') return reads(v.$expr);
  if (typeof v.$bind === 'string') return reads(v.$bind);
  return Object.values(v).flatMap(valueReads);
};
/** what the values of a rule read: the names after input. ({{input.end}}: end), and the other names (user, env …) */
export const ruleReads = (r: Pick<CheckRule, 'type' | 'opts' | 'when'>): { input: Set<string>; names: Set<string> } => {
  const input = new Set<string>();
  const names = new Set<string>();
  const add = (p: string) => {
    const [first, second] = p.split('.');
    names.add(first);
    // the whole input: not known what of it
    if (first === 'input') input.add(second || '*');
  };
  valueReads(r.when).forEach(add);
  for (const [k, v] of Object.entries(r.opts || {})) {
    if (k === 'fields' && r.type === 'check.required') namesOf(v).forEach((n) => add(n.includes('.') ? n : `input.${n}`));
    else if (!RAW.has(k)) valueReads(v).forEach(add);
  }
  return { input, names };
};

/** what only the server has: a rule that reads one of them is not for a form */
const SERVER = ['env', 'steps', 'vars', 'trigger', 'error', 'old'];
export const forForms = (r: Pick<CheckRule, 'type' | 'opts' | 'when'>) => {
  const { names } = ruleReads(r);
  return !SERVER.some((n) => names.has(n));
};

/**
 * The checks of a flow that a form may run before it sends: those it starts with (a step after another one may never
 * come to be). A condition (check.rule) only when its step says so (client): its text goes to the visitors, and may
 * say what they should not know (input.code == 'VIP').
 */
export const formChecksOf = (steps: FlowStep[]): CheckRule[] => {
  const out: CheckRule[] = [];
  for (const s of steps || []) {
    if (s.off || s.mode === 'init') continue;
    if (!s.type.startsWith('check.')) break;
    if (!isCheck(s.type) || (s.type === 'check.rule' && !s.client) || !forForms(s as CheckRule)) continue;
    out.push({ id: s.id, type: s.type, ...(s.opts ? { opts: s.opts } : {}), ...(s.when !== undefined ? { when: s.when } : {}) });
  }
  return out;
};

export interface RuleProblem {
  rule: string;
  message: string;
}
/** what is wrong with the rules of a collection */
export const checkRules = (rules: unknown, fields: Set<string>): RuleProblem[] => {
  if (!Array.isArray(rules)) return [{ rule: '', message: 'rules: a list.' }];
  if (rules.length > 100) return [{ rule: '', message: 'rules: 100 at most.' }];
  const out: RuleProblem[] = [];
  const ids = new Set<string>();
  for (const r of rules) {
    const id = String(isObject(r) ? r.id ?? '' : '');
    const bad = (message: string) => out.push({ rule: id, message });
    if (!isObject(r) || !/^[A-Za-z_][\w-]{0,39}$/.test(id)) {
      bad('A rule has no id (letters, digits, _ -).');
      continue;
    }
    if (ids.has(id)) bad(`Two rules are ${id}.`);
    ids.add(id);
    if (!isCheck(String(r.type))) {
      bad(`${id}: a rule is one of ${CHECK_TYPES.join(', ')}.`);
      continue;
    }
    const o = (isObject(r.opts) ? r.opts : {}) as { [key: string]: unknown };
    const at = r.type === 'check.required' ? namesOf(o.fields).map((n) => n.replace(/^input\./, '')) : [String(o.field || '')];
    if (!at.length || at.some((n) => !fields.has(n))) bad(`${id}: ${r.type === 'check.required' ? 'fields' : 'field'}: a field of the collection.`);
    if (r.type === 'check.rule' && (o.cond === undefined || o.cond === '' || typeof o.cond === 'boolean')) bad(`${id}: cond: the condition ({ "$expr": "input.end >= input.start" }).`);
    if (r.type === 'check.format' && !FORMATS[String(o.format)]) bad(`${id}: format: one of ${Object.keys(FORMATS).join(', ')}.`);
    let read: { input: Set<string>; names: Set<string> };
    try {
      read = ruleReads(r as unknown as CheckRule);
    } catch (e: any) {
      bad(`${id}: ${e?.message || e}`);
      continue;
    }
    for (const n of read.input) if (n !== '*' && !fields.has(n) && !['id', 'created_by', 'created_at', 'updated_at'].includes(n)) bad(`${id}: there is no field ${n}.`);
    for (const n of read.names) if (['env', 'steps', 'vars', 'trigger'].includes(n)) bad(`${id}: ${n} is not known to a collection (use a flow).`);
    // a text where a condition belongs is always true
    for (const v of [r.when, r.type === 'check.rule' ? o.cond : undefined]) if (typeof v === 'string' && v && !v.includes('{{')) bad(`${id}: a condition is { "$expr": "…" } or "{{ … }}".`);
  }
  return out;
};
