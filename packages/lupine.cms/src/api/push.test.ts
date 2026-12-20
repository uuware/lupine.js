// Push: the app gives its device token (the member signed in owns it), a flow step (push.send) or a notice with push
// sends to members' devices or to all, in each device's language; a token the platform no longer knows is forgotten.
import test from 'node:test';
import assert from 'node:assert';
import { asyncLocalStorage } from 'lupine.api';
import { cmsTestSite } from './testing';
import './flow-actions';
import { db } from './db';
import { CmsApi } from './index';
import { definePushSender, PushMessage, pushTo } from './push';
import { notify } from './notices';

const bundle: any = {
  lupineCms: 1,
  site: { langs: ['en', 'zh'] },
  flows: [
    {
      name: 'news',
      trigger: { type: 'manual' },
      steps: [{ id: 'p', type: 'push.send', opts: { to: 'all', title: { en: 'News', zh: '新闻' }, body: 'Read it', link: '/news/{{input.id}}' } }],
    },
    {
      name: 'tell',
      trigger: { type: 'manual' },
      steps: [{ id: 'n', type: 'notify', opts: { to: '{{input.to}}', title: 'Your order', push: '{{input.push}}', me: true } }],
    },
  ],
};

test('push: devices, push.send, notices with push, tokens gone', async (t) => {
  const site = await cmsTestSite(bundle);
  t.after(() => site.close());
  const sent: { platform: string; token: string; m: PushMessage }[] = [];
  const nothing = await pushTo('all', { title: 'x' });
  assert.strictEqual(nothing.devices, 0, 'no senders: nothing sent');
  for (const platform of ['ios', 'android'] as const)
    definePushSender({ platform, send: async (token, m) => (sent.push({ platform, token, m }), token.startsWith('gone') ? { ok: false, gone: true } : { ok: true }) });

  // the route: the member signed in owns the device; a visitor's device has none
  let user: any = null;
  const router = new CmsApi({ langs: ['en', 'zh'], backups: false, currentUser: async () => user }).getRouter();
  const call = async (url: string, b: object) => {
    const raw = Buffer.from(JSON.stringify(b));
    const req: any = { method: 'POST', url, headers: { host: 'a.example.com' }, socket: { remoteAddress: '10.1.1.' + Math.floor(Math.random() * 250) }, locals: { urlWithoutQuery: url, query: new URLSearchParams(), cookies: () => ({ get: (_k: string, d: string) => d }), body: raw, json: () => JSON.parse(raw.toString()) } };
    const out = { status: 0, json: null as any };
    const res: any = { headersSent: false, writableEnded: false, destroyed: false, setHeader() {}, getHeader() {}, writeHead(s: number) { out.status = s; this.headersSent = true; }, end(x?: unknown) { out.json = x ? JSON.parse(String(x)) : null; this.writableEnded = true; } };
    await asyncLocalStorage.run({ uuid: 't', appName: 'push-test', lang: 'en', hostPath: {} as any, locals: req.locals, req }, () => router.handleRequest(url, req, res));
    return out;
  };
  user = { id: 'm1', roles: ['member'] };
  let r = await call('/push/device', { platform: 'ios', token: 'a'.repeat(64), lang: 'zh' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.deepStrictEqual([r.json.member, r.json.platforms], ['m1', ['ios', 'android']]);
  await call('/push/device', { platform: 'android', token: 'fcm:token-of-ann-1234', lang: 'en' });
  user = { id: 'm2', roles: ['member'] };
  await call('/push/device', { platform: 'android', token: 'gone-token-of-bob-1234' });
  user = null;
  assert.strictEqual((await call('/push/device', { platform: 'harmony', token: 'visitor-device-0001' })).json.member, null);
  assert.strictEqual((await call('/push/device', { platform: 'web', token: 'x'.repeat(20) })).status, 400);
  assert.strictEqual((await call('/push/device', { platform: 'ios', token: 'short' })).status, 400);
  // the same token again: its new owner
  user = { id: 'm2', roles: ['member'] };
  await call('/push/device', { platform: 'android', token: 'gone-token-of-bob-1234' });
  const devices = async () => (await (await db()).select<any>('SELECT token, platform, member_id FROM $__cms_push_device ORDER BY token')).map((d) => `${d.platform}:${d.member_id ?? '-'}`);
  assert.deepStrictEqual(await devices(), ['ios:1', 'android:1', 'android:2', 'harmony:-']);

  // push.send to all: each in its language; no sender for harmony here; the gone token is forgotten
  const out = await site.run('news', { id: 7 });
  assert.ok(out.ok, JSON.stringify(out));
  const titles = Object.fromEntries(sent.map((s) => [s.token, s.m.title]));
  assert.deepStrictEqual(titles, { ['a'.repeat(64)]: '新闻', 'fcm:token-of-ann-1234': 'News', 'gone-token-of-bob-1234': 'News' });
  assert.deepStrictEqual(sent[0].m.data, { link: '/news/7' });
  assert.strictEqual(sent[0].m.body, 'Read it');
  assert.deepStrictEqual(await devices(), ['ios:1', 'android:1', 'harmony:-']);

  // a notice with push goes to the member's devices too; without push, only the notice
  sent.length = 0;
  await site.run('tell', { to: 'm1', push: false });
  assert.strictEqual(sent.length, 0);
  await site.run('tell', { to: 'm1', push: true });
  assert.deepStrictEqual(sent.map((s) => [s.token, s.m.title]), [['a'.repeat(64), 'Your order'], ['fcm:token-of-ann-1234', 'Your order']]);
  assert.strictEqual((await site.notices('m1')).items.length, 2);
  sent.length = 0;
  await notify({ to: ['m2'], title: 'x', push: true });
  assert.strictEqual(sent.length, 0, 'm2 has no device left');

  // a device signs out
  r = await call("/push/device/remove", { token: "fcm:token-of-ann-1234" });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.deepStrictEqual(await devices(), ['ios:1', 'harmony:-']);
});
