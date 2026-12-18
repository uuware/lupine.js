// A site in memory for the tests of an app made in the CMS (its pages, collections and flows, without code of its own):
// cmsTestSite(bundle) writes the app's template (seedBundle) into a database of its own, then a test runs its flows and
// opens its pages as a visitor, a member or the staff would, and reads the records as the server.
//
//   const site = await cmsTestSite(await shopSite());
//   const ann = { id: 'm1', roles: ['member'] };
//   const r = await site.flow('place_order', { items: [{ product: 9, qty: 1 }], name: 'Ann' }, ann);
//   const page = await site.page('/o/' + r.output.code);          // { status, data, … } as the page has it
//   const lines = await site.records('order_line');
//   await site.close();
import { apiCache, DbHelper } from 'lupine.api';
import type { CmsBundle } from '../shared/bundle';
import { importBundle } from './bundle';
import { createRecord, DataError, deleteRecord, getCollection, getRecord, listRecords, updateRecord, Who } from './collections';
import { addComment, listComments } from './comments';
import { listNotices } from './notices';
import { getPayment, Payment, settlePayment } from './payments';
import { exportCsv } from './csv';
import { parseCsv } from '../shared/csv';
import { autoRunJobs, getFlow, hookFlows, mayRunFlow, runFlow, runJobs, RunResult } from './flows';
import { CmsUser, resolveRoute } from './route';
import type { Filter } from '../shared/collections';
import { sitemapXml, rssXml, robotsTxt } from './seo';

const SERVER: Who = { user: null, editor: true };

export interface CmsTestSite {
  /** runs a flow as the user (none: a visitor), as the site would (refused when they may not); then the jobs it queued
   * (record.after flows) */
  flow: (name: string, input?: { [k: string]: unknown }, user?: CmsUser | null) => Promise<RunResult>;
  /** a page by its path (with ?query), as the user sees it: { status, page, data, origin … } */
  page: (path: string, user?: CmsUser | null) => Promise<any>;
  /** the records of a collection, as the server sees them (every record, every field) */
  records: (collection: string, filter?: Filter, sort?: string[]) => Promise<any[]>;
  /** the data API as the user sees it (the rules of the collection): { ok: true, ...answer } or { ok: false, status, code } */
  data: (action: 'list' | 'get' | 'create' | 'update' | 'delete', args: { c: string; id?: number; data?: { [k: string]: unknown }; filter?: Filter; sort?: string[]; limit?: number }, user?: CmsUser | null | 'editor') => Promise<any>;
  /** a comment on a record as the user (a reply: parent), and the comments as they see them */
  comment: (c: string, id: number, input: { body: string; rating?: number; parent?: number }, user: CmsUser) => Promise<any>;
  comments: (c: string, id: number, user?: CmsUser | null) => Promise<any>;
  /** the notices of a member: { items, unread } */
  notices: (member: string, lang?: string) => Promise<any>;
  /** runs any flow as the server (one of a schedule, a record trigger by hand) */
  run: (name: string, input?: { [k: string]: unknown }) => Promise<RunResult>;
  /** the flows queued by changes of records (record.after), run now */
  jobs: () => Promise<number>;
  /** the records as CSV by the rules of export (the action csv of a page): rows of cells; refused: { ok: false, code } */
  csv: (collection: string, filter?: Filter, user?: CmsUser | null) => Promise<{ ok: boolean; rows?: string[][]; code?: string }>;
  /** what search engines read: the text of /sitemap.xml, /rss.xml (null: no feed) or /robots.txt */
  seo: (what: 'sitemap' | 'rss' | 'robots') => Promise<string | null>;
  /**
   * a payment of the step payment.create (its url, or its token) paid, failed or cancelled as on the page of the mock
   * provider (the test site's provider): its flow runs when it is paid; the payment then
   */
  pay: (url: string, result?: 'paid' | 'failed' | 'cancelled') => Promise<Payment | null>;
  close: () => Promise<void>;
}

/** the request of a page (the address the visitor came by: https://<host>) */
const requestOf = (host: string): any => ({ headers: { host, 'x-forwarded-proto': 'https' }, socket: {}, locals: { cookies: () => ({ get: (_k: string, d: string) => d }) } });

export const cmsTestSite = async (bundle: CmsBundle, o: { host?: string } = {}): Promise<CmsTestSite> => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 't_' });
  apiCache.set(apiCache.KEYS.DB, db);
  // the jobs run when the test says (site.jobs, or after site.flow), not on a timer
  autoRunJobs(false);
  hookFlows();
  // payments: the mock provider (a site of the app may name another one)
  if (!process.env.CMS_PAYMENT) process.env.CMS_PAYMENT = 'mock';
  const r = await importBundle(bundle, { write: true, replace: true, user: 'seed' });
  const bad = r.items.filter((it) => it.action === 'error');
  if (bad.length) throw new Error(`The template has what can't be written: ${bad.map((it) => `${it.kind} ${it.name}: ${it.message}`).join('; ')}`);
  const req = requestOf(o.host || 'example.com');
  const site: CmsTestSite = {
    flow: async (name, input = {}, user = null) => {
      const def = await getFlow(name);
      if (!def) throw new Error(`No flow ${name}.`);
      const who: Who = { user };
      if (!mayRunFlow(def, who)) return { ok: false, status: user ? 403 : 401, code: user ? 'forbidden' : 'sign_in', message: 'You may not run this.', steps: [] } as RunResult;
      const result = await runFlow(def, { input, who, via: def.trigger.type });
      await runJobs();
      return result;
    },
    pay: async (url, result = 'paid') => {
      const token = /[?&]t=([\w-]+)/.exec(url)?.[1] || url;
      const p = await settlePayment(token, result);
      await runJobs();
      return p ? await getPayment(token) : null;
    },
    page: async (path, user = null) => (await resolveRoute({ path }, req, async () => user)).route,
    records: async (name, filter, sort) => {
      const def = await getCollection(name);
      if (!def) throw new Error(`No collection ${name}.`);
      return (await listRecords(def, { filter, sort: sort || ['id'], limit: 1000 }, SERVER)).items as any[];
    },
    data: async (action, a, user = null) => {
      const def = await getCollection(a.c);
      if (!def) throw new Error(`No collection ${a.c}.`);
      // 'editor': the staff of the designer (no rule holds them)
      const who: Who = user === 'editor' ? { user: { id: 'editor', name: 'Editor' }, editor: true } : { user };
      try {
        const out =
          action === 'list' ? await listRecords(def, { filter: a.filter, sort: a.sort, limit: a.limit ?? 100 }, who)
          : action === 'get' ? { record: await getRecord(def, Number(a.id), who) }
          : action === 'create' ? { record: await createRecord(def, a.data || {}, who) }
          : action === 'update' ? { record: await updateRecord(def, Number(a.id), a.data || {}, who) }
          : (await deleteRecord(def, Number(a.id), who), {});
        await runJobs();
        if (action === 'get' && !(out as any).record) return { ok: false, status: 404, code: 'not_found', message: 'No such record.' };
        return { ok: true, ...out };
      } catch (e) {
        if (e instanceof DataError) return { ok: false, status: e.status, code: e.code, message: e.message, errors: e.errors };
        throw e;
      }
    },
    comment: async (c, id, input, user) => {
      const def = await getCollection(c);
      if (!def) throw new Error(`No collection ${c}.`);
      try {
        return { ok: true, item: await addComment(def, id, input, { user }) };
      } catch (e) {
        if (e instanceof DataError) return { ok: false, status: e.status, code: e.code, message: e.message };
        throw e;
      }
    },
    comments: async (c, id, user = null) => {
      const def = await getCollection(c);
      if (!def) throw new Error(`No collection ${c}.`);
      return listComments(def, id, { user });
    },
    notices: (member, lang) => listNotices(member, { lang }),
    run: async (name, input = {}) => {
      const def = await getFlow(name);
      if (!def) throw new Error(`No flow ${name}.`);
      const result = await runFlow(def, { input, who: SERVER, via: def.trigger.type });
      await runJobs();
      return result;
    },
    jobs: () => runJobs(),
    csv: async (c, filter, user = null) => {
      const def = await getCollection(c);
      if (!def) throw new Error(`No collection ${c}.`);
      try {
        return { ok: true, rows: parseCsv(await exportCsv(def, { user }, filter)) };
      } catch (e) {
        if (e instanceof DataError) return { ok: false, code: e.code };
        throw e;
      }
    },
    seo: async (what) => (what === 'sitemap' ? sitemapXml(req) : what === 'rss' ? rssXml(req) : robotsTxt(req)),
    close: async () => {
      apiCache.set(apiCache.KEYS.DB, undefined);
      await (db as any).close?.();
    },
  };
  return site;
};
