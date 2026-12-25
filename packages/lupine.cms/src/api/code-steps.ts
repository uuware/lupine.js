// Steps of flows written in code by devadmin (Site › Steps): when no action does what a flow needs, one is written
// here, saved, and flows use it at once like the others. The code is the body of an async function:
//
//   async (opts, cms) => { ... return value }   // value: steps.<id> for the next steps
//
//   opts  the options of the step, resolved ({{ }} and expressions done), as the options list of the step says
//   cms   all there is, in one object (CmsStepApi below):
//         the run       cms.input, cms.user, cms.steps, cms.vars, cms.env, cms.mode, cms.invalid(field, message),
//                       cms.respond(value), cms.stop(), cms.fail(message, status), cms.runFlow(name, input)
//         the data      cms.records.list / get / create / update / delete / count, cms.step(type, opts)
//         the server    cms.db (lupine.api's Db), cms.config.web(key) / api(key), cms.store (kept) / cms.temp (not
//                       kept), cms.app (name, dataPath, lang), cms.mail(message), cms.fetch, cms.crypto, cms.log
//         lupine.api    cms.lupine: apiCache, apiStorage, appCache (what the above doesn't cover)
//
// ctx and lib, the names of earlier versions, are the same object: code written for them runs as it is.
//
// They run on the server with its rights (a step of code may do anything the server may): only devadmin writes them,
// and they are kept in the setting 'code-steps' of the CMS. The types of lupine.cms and of the app can't be replaced.
// The app's own actions (defineAction, in code) get the same object with cmsOf(ctx, step).

import crypto from 'crypto';
import { apiCache, apiStorage, getAppCache } from 'lupine.api';
import type { ActionInfo, CodeStep, OptionKind, StepMode } from '../shared/flows';
import { isObject } from '../shared/model';
import { DataError } from './collections';
import { actionInfos, defineAction, FlowContext, FlowError, getAction, isStop, mailError, MailMessage, removeAction, setActionsSync } from './flows';
import { sendNow, siteMail } from './mail';
import { getSetting, setSetting } from './store';
import { now } from './db';

export type { CodeStep };

export class StepError extends Error {
  constructor(public status: number, public code: string, message: string, public extra?: { [key: string]: unknown }) {
    super(message);
  }
}

export const CODE_STEP_TYPE = /^[a-z][a-z0-9_-]{0,29}(\.[a-z0-9][a-z0-9_-]{0,29}){1,2}$/;
const KINDS: OptionKind[] = ['text', 'longtext', 'expr', 'value', 'number', 'bool', 'select', 'collection', 'flow', 'fields', 'filter', 'data', 'json', 'paths'];
const GROUPS = ['check', 'record', 'logic', 'message', 'data', 'other'];
const MODES: StepMode[] = ['any', 'init', 'check', 'save'];
const CODE_MAX = 100_000;
const SETTING = 'code-steps';
const VERSION = 'code-steps-version';

// eslint-disable-next-line @typescript-eslint/no-empty-function
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...args: string[]) => (...a: unknown[]) => Promise<unknown>;

/** the code made into a function (a syntax error: thrown, with its message) */
const compile = (code: string) => new AsyncFunction('opts', 'cms', 'ctx', 'lib', `"use strict";\n${code}`);

/** what is wrong with a step (nothing: '') */
export const codeStepProblem = (s: CodeStep): string => {
  if (!isObject(s)) return 'Not a step.';
  if (typeof s.type !== 'string' || !CODE_STEP_TYPE.test(s.type)) return 'The type: a-z 0-9 _ - with one or two dots (text.slug).';
  if (typeof s.code !== 'string' || !s.code.trim()) return 'The code is empty.';
  if (s.code.length > CODE_MAX) return `The code is longer than ${CODE_MAX} characters.`;
  if (s.group !== undefined && !GROUPS.includes(s.group)) return `The group: ${GROUPS.join(', ')}.`;
  if (s.mode !== undefined && !MODES.includes(s.mode)) return `When it runs: ${MODES.join(', ')}.`;
  if (s.options !== undefined) {
    if (!Array.isArray(s.options)) return 'The options: a list.';
    const names = new Set<string>();
    for (const o of s.options) {
      if (!isObject(o) || typeof o.name !== 'string' || !/^[a-zA-Z_][a-zA-Z0-9_]{0,39}$/.test(o.name)) return 'An option has no name (a-z A-Z 0-9 _).';
      if (names.has(o.name)) return `The option ${o.name} is there twice.`;
      names.add(o.name);
      if (!KINDS.includes(o.type)) return `The option ${o.name}: its kind is one of ${KINDS.join(', ')}.`;
    }
  }
  try {
    compile(s.code);
  } catch (e: any) {
    return `The code: ${e?.message || e}`;
  }
  return '';
};

type Opts = { [key: string]: unknown };

/** what a step of code gets as cms: the run, the data, the server, in one object */
export interface CmsStepApi extends FlowContext {
  /** the run's data: what started it, who, the answers of the steps before, the variables, the site's env */
  readonly input: any;
  readonly user: FlowContext['scope']['user'];
  readonly steps: { [id: string]: any };
  readonly vars: { [name: string]: any };
  readonly env: { [name: string]: string };
  /** the run fails with this message (status: 400 by default) */
  fail: (message: string, status?: number) => never;
  /** another action (record.create …: its writes are undone when the run fails) */
  step: (type: string, opts?: Opts) => Promise<any>;
  records: {
    list: (collection: string, q?: { filter?: unknown; sort?: string[]; limit?: number; offset?: number }) => Promise<any>;
    get: (collection: string, id: unknown) => Promise<any>;
    create: (collection: string, data: object) => Promise<any>;
    update: (collection: string, id: unknown, data: object) => Promise<any>;
    delete: (collection: string, id: unknown) => Promise<any>;
    count: (collection: string, filter?: unknown) => Promise<number>;
  };
  /** a mail (setFlowServices, CMS_MAIL): sent now, it throws when it didn't go out (mail_failed) */
  mail: (m: MailMessage) => Promise<void>;
  /** the database (lupine.api's Db: select, execute; tables as $__name). Its writes are not undone when the run fails */
  readonly db: ReturnType<typeof apiCache.getDb>;
  /** the settings of the app (Admin › Config): WEB.* (the pages see them too) and API.* (the server only) */
  config: { web: (key: string) => Promise<string>; api: (key: string) => Promise<string>; webAll: () => Promise<any>; apiAll: () => Promise<any> };
  /** values kept in the database of the CMS (all processes, restarts) */
  store: { get: <T = unknown>(key: string) => Promise<T | undefined>; set: (key: string, value: unknown) => Promise<void> };
  /** values not kept: they go after ttl seconds (an hour) or a restart; all processes see them */
  temp: { get: (key: string) => Promise<string | undefined>; set: (key: string, value: string | undefined, ttlSeconds?: number) => void };
  /** the app: its name, its folder of data, the language of the request */
  readonly app: { name: string; dataPath: string; lang: string };
  fetch: typeof fetch;
  crypto: typeof crypto;
  log: (...a: unknown[]) => void;
  /** lupine.api itself */
  lupine: { apiCache: typeof apiCache; apiStorage: typeof apiStorage; appCache: ReturnType<typeof getAppCache> };
}

/** the object a step of code gets (cms); the app's actions may use it too: run: (opts, ctx, step) => cmsOf(ctx, step)… */
export const cmsOf = (ctx: FlowContext, step: { id: string }): CmsStepApi => {
  const run = async (type: string, opts?: Opts) => {
    const a = getAction(type);
    if (!a?.run) throw new FlowError(500, 'no_action', `No action ${type}.`);
    return a.run(opts || {}, ctx, { id: `${step.id}_${type.replace(/\W/g, '_')}`, type, opts: (opts || {}) as any });
  };
  const fail = (message: string, status = 400): never => {
    throw new FlowError(status, 'failed', String(message));
  };
  const shared = () => apiStorage.getAppSharedStorage();
  // a run in the background (the queue, a schedule) is outside a request: the app's name from its data
  const appName = () => {
    try {
      return apiCache.getAppName();
    } catch {
      return apiCache.getAppData()?.appName;
    }
  };
  const lang = () => {
    try {
      return apiCache.getLang();
    } catch {
      return '';
    }
  };
  return {
    ...ctx,
    get input() {
      return ctx.scope.input;
    },
    get user() {
      return ctx.scope.user;
    },
    get steps() {
      return ctx.scope.steps;
    },
    get vars() {
      return ctx.scope.vars;
    },
    get env() {
      return ctx.scope.env;
    },
    fail,
    step: run,
    records: {
      list: (collection, q = {}) => run('record.list', { collection, ...q }),
      get: (collection, id) => run('record.get', { collection, id }),
      create: (collection, data) => run('record.create', { collection, data }),
      update: (collection, id, data) => run('record.update', { collection, id, data }),
      delete: (collection, id) => run('record.delete', { collection, id }),
      count: async (collection, filter) => Number(await run('record.count', { collection, filter })),
    },
    mail: async (m) => {
      const send = ctx.services.mail || siteMail();
      if (!send) return fail('The site has no way to send mail (CMS_MAIL).', 500);
      await sendNow(send, m).catch((e) => {
        throw mailError(e);
      });
    },
    get db() {
      return apiCache.getDb();
    },
    config: { web: (key) => shared().getWeb(appName(), key), api: (key) => shared().getApi(appName(), key), webAll: () => shared().getWebAll(appName()), apiAll: () => shared().getApiAll(appName()) },
    store: { get: (key) => getSetting(`code:${key}`), set: (key, value) => setSetting(`code:${key}`, value) },
    temp: { get: (key) => shared().getTemp(appName(), `cms-code:${key}`), set: (key, value, ttl) => shared().setTemp(appName(), `cms-code:${key}`, value, ttl) },
    get app() {
      return { name: appName(), dataPath: apiCache.getAppData()?.dataPath, lang: lang() };
    },
    fetch: (...a: Parameters<typeof fetch>) => fetch(...a),
    crypto,
    log: (...a: unknown[]) => console.log(`cms step ${step.id}:`, ...a),
    lupine: { apiCache, apiStorage, appCache: getAppCache() },
  };
};

const register = (s: CodeStep) => {
  const fn = compile(s.code);
  defineAction({
    type: s.type,
    label: s.label || s.type,
    hint: s.hint,
    group: s.group || 'other',
    mode: s.mode || 'any',
    options: s.options || [],
    source: 'code',
    run: async (opts, ctx, step) => {
      try {
        // cms; ctx and lib (earlier names) are the same object
        const cms = cmsOf(ctx, step);
        return await fn(opts, cms, cms, cms);
      } catch (e: any) {
        if (e instanceof FlowError || e instanceof DataError || isStop(e)) throw e;
        throw new FlowError(500, 'step_failed', `${s.type}: ${e?.message || e}`);
      }
    },
  });
};

// ---- kept in a setting; every process loads them again when the version changed

let loaded = -1;
const mine = new Set<string>();
const listRaw = async (): Promise<CodeStep[]> => {
  const v = await getSetting<CodeStep[]>(SETTING);
  return Array.isArray(v) ? v : [];
};
const sync = async () => {
  const version = (await getSetting<number>(VERSION)) ?? 0;
  if (version === loaded) return;
  const steps = await listRaw();
  for (const t of mine) removeAction(t);
  mine.clear();
  for (const s of steps) {
    // a type of lupine.cms or of the app wins
    const there = getAction(s.type);
    if (there && there.source !== 'code') continue;
    try {
      register(s);
      mine.add(s.type);
    } catch (e: any) {
      console.error(`cms step ${s.type}: ${e?.message || e}`);
    }
  }
  loaded = version;
};
let syncing: Promise<void> | null = null;
/** the steps of code as they are now (one load at a time) */
export const syncCodeSteps = () => (syncing ??= sync().finally(() => (syncing = null)));
setActionsSync(syncCodeSteps);

export const listCodeSteps = async (): Promise<CodeStep[]> => listRaw();

/** a step saved (a new one, or one of the same type changed); 'type' of another kind: refused */
/** base: the updated_at of the step when it was opened (refused when it was saved after that: a conflict) */
export const saveCodeStep = async (s: CodeStep, user: string, oldType?: string, base?: string): Promise<CodeStep> => {
  await syncCodeSteps();
  const problem = codeStepProblem(s);
  if (problem) throw new StepError(400, 'bad_step', problem);
  const there = getAction(s.type);
  if (there && there.source !== 'code') throw new StepError(409, 'type_taken', `${s.type} is a step of ${there.source === 'built-in' ? 'lupine.cms' : 'the app'}.`);
  const list = await listRaw();
  if (s.type !== oldType && list.some((x) => x.type === s.type)) throw new StepError(409, 'type_taken', `There is a step ${s.type}.`);
  const was = oldType ? list.find((x) => x.type === oldType) : undefined;
  if (base !== undefined && was && (was.updated_at || '') !== base)
    throw new StepError(409, 'conflict', 'Someone else saved this step after you opened it.', { base: was.updated_at || '', at: was.updated_at || '', by: was.updated_by || '' });
  const clean: CodeStep = {
    type: s.type,
    ...(s.label ? { label: s.label } : {}),
    ...(s.hint ? { hint: s.hint } : {}),
    ...(s.group ? { group: s.group } : {}),
    ...(s.mode ? { mode: s.mode } : {}),
    options: (s.options || []).map((o) => ({
      name: o.name,
      type: o.type,
      ...(o.label ? { label: o.label } : {}),
      ...(o.hint ? { hint: o.hint } : {}),
      ...(o.required ? { required: true } : {}),
      ...(o.raw ? { raw: true } : {}),
      ...(o.options?.length ? { options: o.options } : {}),
    })),
    code: s.code,
    updated_at: now(),
    updated_by: user,
  };
  const next = list.filter((x) => x.type !== s.type && x.type !== oldType);
  next.push(clean);
  next.sort((a, b) => a.type.localeCompare(b.type));
  await setSetting(SETTING, next);
  await setSetting(VERSION, ((await getSetting<number>(VERSION)) ?? 0) + 1);
  await syncCodeSteps();
  return clean;
};

export const deleteCodeStep = async (type: string): Promise<boolean> => {
  const list = await listRaw();
  const next = list.filter((x) => x.type !== type);
  if (next.length === list.length) return false;
  await setSetting(SETTING, next);
  await setSetting(VERSION, ((await getSetting<number>(VERSION)) ?? 0) + 1);
  await syncCodeSteps();
  return true;
};

/** every step there is, for the list of Steps: the info, where it comes from, and the code of those of code */
/** code: with the code of those written here (devadmin) */
export const allSteps = async (withCode = true): Promise<(ActionInfo & { code?: string; updated_at?: string; updated_by?: string })[]> => {
  await syncCodeSteps();
  const code = new Map((await listRaw()).map((s) => [s.type, s]));
  return actionInfos().map((a) => {
    const c = a.source === 'code' ? code.get(a.type) : undefined;
    return c ? { ...a, ...(withCode ? { code: c.code } : {}), updated_at: c.updated_at, updated_by: c.updated_by } : a;
  });
};
