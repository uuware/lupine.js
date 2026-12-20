import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import { CmsNode, MenuLink, newDoc, PageDoc } from '../shared/model';
import { createPage, publishPage } from './store';
import { CmsUser, defineData, resolveRoute } from './route';
import { testDb } from './test-db';

const req: any = { headers: {}, socket: { remoteAddress: '10.0.0.1' }, locals: { cookies: () => ({ get: (_k: string, d: string) => d }) } };
const as = (user: CmsUser | null) => async () => user;

test('a page for some roles: who sees it, with its data; the designer (a draft by its id) always', async (t) => {
  const db = await testDb('t_');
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
  // the media elsewhere (a bucket, a CDN): the answers tell the pages
  assert.strictEqual((await resolveRoute({ path: '/stats' }, req, as(null))).route.media, undefined);
  process.env.MEDIA_PUBLIC_URL = 'https://media.example.com/';
  try {
    assert.strictEqual((await resolveRoute({ path: '/stats' }, req, as(null))).route.media, 'https://media.example.com');
  } finally {
    delete process.env.MEDIA_PUBLIC_URL;
  }
});

test('menus of the site: in the language, to pages with values, without what the visitor may not open, the current item', async (t) => {
  const db = await testDb('t_');
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  const item = (id: string, props: { [k: string]: unknown }, kids: CmsNode[] = [], more: Partial<CmsNode> = {}): CmsNode => ({ id, type: 'MenuItem', props: props as any, slots: { default: kids }, ...more });
  const menu = (id: string, items: CmsNode[]): PageDoc => ({ ...newDoc(id, 'menu'), root: { id: 'root', type: 'MenuRoot', slots: { default: items } } });
  const withMenu = (d: PageDoc, menus: string[]): PageDoc => ({ ...d, root: { ...d.root, slots: { default: menus.map((m, i) => ({ id: `m${i}`, type: 'Menu', props: { menu: m } })) } } });
  const zhEn = (zh: string, en: string) => ({ zh, en });
  const docs: PageDoc[] = [
    withMenu(newDoc('home', 'page', '/'), ['main', 'side']),
    withMenu(newDoc('about', 'page', '/about'), ['main', 'side']),
    withMenu(newDoc('news-item', 'page', '/news/:id'), ['main']),
    withMenu({ ...newDoc('staff', 'page', '/staff'), access: { roles: ['staff'] } }, ['main']),
    newDoc('mega', 'global'),
    menu('main', [
      item('home', { label: zhEn('首页', 'Home'), page: 'home' }),
      item('about', { label: zhEn('关于', 'About'), page: 'about' }, [item('team', { label: zhEn('团队', 'Team'), to: 'url', url: '/about#team' })]),
      item('n12', { label: zhEn('新闻 12', 'News 12'), page: 'news-item', params: { id: '12' } }),
      item('broken', { label: 'no value', page: 'news-item' }),
      item('staff', { label: 'Staff', page: 'staff' }),
      item('secret', { label: 'Secret', page: 'secret' }),
      item('guests', { label: zhEn('给游客', 'For guests'), to: 'url', url: '/login', show: 'guests' }),
      item('hi', { label: 'Hi {{user.name}}', to: 'none', show: 'members' }),
      item('out', { label: 'Sign out', to: 'logout' }),
      item('mega', { label: zhEn('大菜单', 'Mega'), to: 'none', panel: 'mega' }),
      item('off', { label: 'Off', page: 'home' }, [], { hidden: true }),
    ]),
    menu('side', [item('s1', { label: '中文的', page: 'home' })]),
    menu('en:side', [item('s1', { label: 'English one', page: 'about' })]),
  ];
  for (const d of docs) {
    await createPage(d, 'me');
    await publishPage(d.id, 'me');
  }
  // a page that is not published (only its draft)
  await createPage(newDoc('secret', 'page', '/secret'), 'me');
  const { saveSite } = await import('./store');
  await saveSite({ langs: ['zh', 'en'] });

  const labels = (l: MenuLink[]): unknown[] => l.map((x) => (x.items.length ? [x.label, labels(x.items)] : x.label));
  // a visitor on the news 12 (Chinese): the item of that news is the current one
  let { route } = await resolveRoute({ path: '/news/12' }, req, as(null));
  let main = route.menus!.main.items;
  assert.deepStrictEqual(labels(main), ['首页', ['关于', ['团队']], '新闻 12', '给游客', '大菜单']);
  assert.deepStrictEqual(main.map((x) => x.href ?? null), ['/', '/about', '/news/12', '/login', null]);
  assert.deepStrictEqual(main.filter((x) => x.active).map((x) => x.id), ['n12']);
  // the panel of the mega menu comes with the page
  assert.ok(route.globals.mega);
  // the staff, in English, on About: their items, the language's copy of a menu
  ({ route } = await resolveRoute({ path: '/en/about' }, req, as({ id: 's1', name: 'Ann', roles: ['staff'] })));
  main = route.menus!.main.items;
  assert.deepStrictEqual(labels(main), ['Home', ['About', ['Team']], 'News 12', 'Staff', 'Hi Ann', 'Sign out', 'Mega']);
  assert.deepStrictEqual(main.filter((x) => x.trail).map((x) => x.id), ['about']);
  assert.strictEqual(main.find((x) => x.id === 'out')!.action, 'logout');
  assert.deepStrictEqual(labels(route.menus!.side.items), ['English one']);
  // the designer (the drafts): an item of a page that isn't published is there
  ({ route } = await resolveRoute({ id: 'home', draft: true }, req, as({ id: 'e', roles: ['admin'] })));
  assert.ok(route.menus!.main.items.some((x) => x.id === 'secret'));
  assert.strictEqual(route.menus!.main.items.find((x) => x.id === 'home')!.active, true);
});
