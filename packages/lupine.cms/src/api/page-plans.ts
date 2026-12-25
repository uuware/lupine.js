// What a page of an app's pack needs of the server (its data sources, the forms, the menus of records: PagePlan), kept
// here by its id when the pack is made or released. The app sends the id, the address and its params, nothing else: the
// server only works out what the editors of the site wrote (as the "persisted queries" of GraphQL). The id is the hash
// of the plan: a page that changes gets another one, and the packs of older apps go on with theirs.
//
// An app may be older than what the site expects: a plan that isn't here (a pack of another site, a database without
// it), a form or a button that doesn't give what its flow or collection needs by now. Then the answer is
// page_outdated, and the app offers the new page instead of a form that can't be sent (render/view.tsx).

import crypto from 'node:crypto';
import type { ServerRequest } from 'lupine.api';
import type { PageDoc, SiteInfo } from '../shared/model';
import { isObject, sameLang } from '../shared/model';
import { DocPicker, PagePlan, partsOf, planOf, Sends } from '../shared/page-parts';
import { splitCopy } from '../shared/routes';
import { getCollection } from './collections';
import { db, now } from './db';
import { getFlow } from './flows';
import { CmsUser, pageData } from './route';

/** the JSON of a value with the keys of its objects in order: the same plan has the same id */
const stable = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : stable(x))).join(',')}]`;
  if (isObject(v))
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)
      .join(',')}}`;
  return JSON.stringify(v) ?? 'null';
};
export const planId = (p: PagePlan) => crypto.createHash('sha256').update(stable(p)).digest('hex').slice(0, 32);

/** the plans of the pages of a pack: by the id of each page, and in each language where it differs ('zh:home') */
export const plansOf = (docs: Map<string, PageDoc>, site: SiteInfo): { ids: { [key: string]: string }; plans: Map<string, PagePlan> } => {
  const ids: { [key: string]: string } = {};
  const plans = new Map<string, PagePlan>();
  const cards = [...docs].filter(([key, d]) => d.kind === 'card' && !key.includes(':')).map(([key]) => key);
  const bases = new Set([...docs].filter(([, d]) => d.kind === 'page' || d.kind === 'global').map(([key]) => splitCopy(key).base));
  // the first language is the page itself: the others only when they differ
  for (const base of [...bases].sort())
    for (const lang of ['', ...site.langs]) {
      const picker: DocPicker = { pick: (id) => (lang && docs.get(`${lang}:${id}`)) || docs.get(id), cards: () => cards, defaultFrame: site.defaultFrame };
      const doc = picker.pick(base);
      const parts = doc && partsOf(doc, picker);
      if (!parts) continue;
      const plan = planOf(doc, parts);
      const id = planId(plan);
      if (lang && ids[base] === id) continue;
      ids[lang ? `${lang}:${base}` : base] = id;
      plans.set(id, plan);
    }
  return { ids, plans };
};

const EMPTY = (v: unknown) => v === undefined || v === null || v === '';
/** the values that a flow or a collection needs now and a form or button doesn't give: ['flow order: phone'] */
const lacksOf = async (sends: Sends[]): Promise<string[]> => {
  const out = new Set<string>();
  for (const s of sends) {
    const need: string[] = [];
    let of = '';
    if (s.flow) {
      of = `flow ${s.flow}`;
      const def = await getFlow(s.flow);
      if (!def) need.push('*');
      // what it checks first of all: the required values (not those needed only sometimes)
      for (const step of def?.steps || []) {
        if (step.type !== 'check.required' || step.off || step.when !== undefined || step.mode === 'init') continue;
        const f = step.opts?.fields;
        need.push(...(Array.isArray(f) ? f.map(String) : String(f || '').split(',')).map((x) => x.trim().replace(/^input\./, '')).filter((x) => /^\w+$/.test(x)));
      }
    } else if (s.collection) {
      of = `collection ${s.collection}`;
      const def = await getCollection(s.collection);
      if (!def) need.push('*');
      const rules = def?.access?.create || [];
      for (const f of def?.fields || [])
        if (f.required && EMPTY(f.default) && !f.rollup && !f.compute && rules.some((r) => !r.fields || r.fields.includes(f.name))) need.push(f.name);
    }
    for (const n of need) if (n === '*' || !s.gives.includes(n)) out.add(`${of}: ${n}`);
  }
  return [...out].sort();
};

const known = new Map<string, PagePlan>();
let knownOf: unknown;
/** kept: what the pages of a pack need (again: what they lack now is what the editors released) */
export const keepPlans = async (plans: Map<string, PagePlan>) => {
  const d = await db();
  for (const [id, plan] of plans) {
    const lacks = JSON.stringify(await lacksOf(plan.sends));
    const there = await d.selectOneRow<{ lacks: string }>('$__cms_plan', ['lacks'], { id });
    if (!there) {
      // (another process may keep the same just now)
      await d.insertObject('$__cms_plan', { id, def: JSON.stringify(plan), lacks, updated_at: now() }).catch(async (e: unknown) => {
        if (!(await d.selectOneRow('$__cms_plan', ['id'], { id }))) throw e;
      });
    } else if (there.lacks !== lacks) await d.updateObject('$__cms_plan', { lacks, updated_at: now() }, { id });
  }
};
const planBy = async (id: string) => {
  const d = await db();
  if (knownOf !== d) {
    known.clear();
    knownOf = d;
  }
  // the plan of an id never changes; what it may lack does (the pack was released again)
  const there = known.get(id);
  const row = await d.selectOneRow<{ def?: string; lacks: string }>('$__cms_plan', there ? ['lacks'] : ['def', 'lacks'], { id });
  if (!row) return undefined;
  const def = there || (JSON.parse(row.def!) as PagePlan);
  if (!there) {
    if (known.size > 500) known.clear();
    known.set(id, def);
  }
  return { def, lacks: JSON.parse(row.lacks) as string[] };
};

/** what an app sends for a page of its pack: POST /api/cms/page-data */
export interface PlanQuery {
  plan?: unknown;
  /** the address of the page (without the language); its params come with it */
  path?: unknown;
  lang?: unknown;
  params?: unknown;
}
/** the data of a page of a pack by the id of its plan, with the visitor's rights; null: the page is outdated */
export const planData = async (q: PlanQuery, req: ServerRequest, currentUser: (req: ServerRequest) => Promise<CmsUser | null>, langs: readonly string[] = []) => {
  const plan = typeof q.plan === 'string' && /^[0-9a-f]{32}$/.test(q.plan) ? await planBy(q.plan) : undefined;
  if (!plan) return null;
  const lacks = await lacksOf(plan.def.sends);
  if (lacks.some((x) => !plan.lacks.includes(x))) return null;
  const lang = typeof q.lang === 'string' ? (langs.length ? sameLang(langs, q.lang) : q.lang) : undefined;
  const { sources, forms, menus } = plan.def;
  return pageData({ path: typeof q.path === 'string' ? q.path : '/', lang, params: isObject(q.params) ? q.params : {}, sources, forms, menus }, req, currentUser);
};
