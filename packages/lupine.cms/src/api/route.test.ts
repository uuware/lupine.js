import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import { newDoc, PageDoc } from '../shared/model';
import { createPage, publishPage } from './store';
import { CmsUser, defineData, resolveRoute } from './route';

const req: any = { headers: {}, socket: { remoteAddress: '10.0.0.1' }, locals: { cookies: () => ({ get: (_k: string, d: string) => d }) } };
const as = (user: CmsUser | null) => async () => user;

test('a page for some roles: who sees it, with its data; the designer (a draft by its id) always', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 't_' });
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });

  // the numbers of the staff: for the staff, and for an editor who builds the page
  defineData('test.stats', (_args, ctx) => (ctx.editor || ctx.user?.roles?.includes('staff') ? { orders: 3 } : null));
  const staff: PageDoc = { ...newDoc('stats', 'page', '/stats'), access: { roles: ['staff'] }, data: { s: { from: 'call', name: 'test.stats' } } };
  for (const doc of [staff, newDoc('403', 'page', '/403')]) {
    await createPage(doc, 'me');
    await publishPage(doc.id, 'me');
  }

  const open = async (q: { path?: string; id?: string; draft?: boolean }, user: CmsUser | null) => {
    const { route } = await resolveRoute(q, req, as(user));
    return [route.status, route.page?.id, (route.data as any)?.s?.orders ?? null];
  };
  // a visitor, a member: the page "not allowed"
  assert.deepStrictEqual(await open({ path: '/stats' }, null), [403, '403', null]);
  assert.deepStrictEqual(await open({ path: '/stats' }, { id: 'm1', roles: ['member'] }), [403, '403', null]);
  // the staff
  assert.deepStrictEqual(await open({ path: '/stats' }, { id: 'm2', roles: ['member', 'staff'] }), [200, 'stats', 3]);
  // the designer: the page it edits, with its data
  assert.deepStrictEqual(await open({ id: 'stats', draft: true }, null), [200, 'stats', 3]);
  // the preview of the drafts (by its address) shows what a visitor sees
  assert.deepStrictEqual(await open({ path: '/stats', draft: true }, null), [403, '403', null]);
});
