import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import { createRecord, saveCollection, table } from './collections';
import { addComment, listComments } from './comments';
import { listNotices, notify } from './notices';
import { deleteMember, deleteOwnAccount, login, memberOf, MemberError, onMemberDeleted, register } from './members';
import { db } from './db';
import { testDb } from './test-db';

const browser = (ip = '10.0.0.9') => {
  const jar = new Map<string, string>();
  const req = (headers: { [k: string]: string } = {}): any => ({
    headers: { ...headers },
    socket: { remoteAddress: ip },
    locals: {
      cookies: () => ({ get: (k: string, d: string) => jar.get(k) ?? d }),
      setCookie: (k: string, v: string, o: { expireDays?: number }) => (o.expireDays !== undefined && o.expireDays < 0 ? jar.delete(k) : jar.set(k, v)),
    },
  });
  return { req, jar };
};
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof MemberError, String(e));
    return e.code;
  }
  return 'done';
};

test('a member deletes their account: what is theirs goes, orders stay without them', async (t) => {
  const d = await testDb('md_');
  apiCache.set(apiCache.KEYS.DB, d);
  t.after(() => apiCache.set(apiCache.KEYS.DB, undefined));

  const order: CollectionDef = {
    name: 'orders', fields: [{ name: 'total', type: 'int' }],
    access: { create: [{ roles: ['login'] }], list: [{ roles: ['login'] }], get: [{ roles: ['login'] }] },
    comments: {},
  };
  const note: CollectionDef = { name: 'notes', memberDeleted: 'delete', fields: [{ name: 'text', type: 'text' }], access: { create: [{ roles: ['login'] }] } };
  await saveCollection(order, 0, 'ed');
  await saveCollection(note, 0, 'ed');

  const ann = browser();
  const a = await register(ann.req(), { email: 'ann@example.com', password: 'long enough', name: 'Ann' });
  const bob = browser('10.0.0.8');
  const b = await register(bob.req(), { email: 'bob@example.com', password: 'long enough', name: 'Bob' });
  const asAnn = { user: a.user };
  const asBob = { user: b.user };

  await createRecord(order, { total: 12 }, asAnn);
  await createRecord(order, { total: 30 }, asBob);
  await createRecord(note, { text: 'mine' }, asAnn);
  await createRecord(note, { text: 'his' }, asBob);
  // Ann's comment, Bob's answer to it; a notice for Ann
  const c = await addComment(order, 2, { body: 'Nice' }, asAnn, { lang: 'en' });
  await addComment(order, 2, { body: 'Thanks', parent: c.id }, asBob, { lang: 'en' });
  await notify({ to: a.user.id, title: 'Hello' });
  assert.strictEqual((await listNotices(a.user.id)).items.length, 2, 'Hello, and the answer of Bob');

  const told: string[] = [];
  onMemberDeleted((m) => void told.push(`${m.user} ${m.email}`));

  // the password says it is them
  assert.strictEqual(await code(deleteOwnAccount(browser().req(), { password: 'long enough' })), 'sign_in');
  assert.strictEqual(await code(deleteOwnAccount(ann.req(), { password: 'wrong one' })), 'invalid');
  assert.deepStrictEqual(await deleteOwnAccount(ann.req(), { password: 'long enough' }), {});
  assert.strictEqual(ann.jar.get('cms_member'), undefined, 'signed out');
  assert.strictEqual(await memberOf(ann.req()), null);
  assert.strictEqual(await code(login(browser().req(), { email: 'ann@example.com', password: 'long enough' })), 'wrong_login');
  assert.deepStrictEqual(told, [`${a.user.id} ann@example.com`]);

  const dd = await db();
  // the order stays, without her; her note is gone, Bob's stays
  const orders = await dd.select<{ total: number; created_by: string | null }>(`SELECT total, created_by FROM ${table('orders')} ORDER BY id`);
  assert.deepStrictEqual(orders.map((o) => [Number(o.total), o.created_by]), [[12, null], [30, b.user.id]]);
  const notes = await dd.select<{ text: string }>(`SELECT text FROM ${table('notes')}`);
  assert.deepStrictEqual(notes.map((n) => n.text), ['his']);
  // her comment is gone, Bob's answer is still there (now on its own)
  const list = await listComments(order, 2, asBob);
  assert.deepStrictEqual(list.items.map((x) => [x.body, x.parent_id]), [['Thanks', null]]);
  assert.strictEqual((await listNotices(a.user.id)).items.length, 0);

  // an editor deletes Bob; a second time: no such member
  await deleteMember(Number(b.user.id.slice(1)));
  assert.strictEqual(await memberOf(bob.req()), null);
  assert.strictEqual(await code(deleteMember(Number(b.user.id.slice(1)))), 'no_member');
});

test('an account without a password: deleted only after a recent sign-in', async (t) => {
  const d = await testDb('mn_');
  apiCache.set(apiCache.KEYS.DB, d);
  t.after(() => apiCache.set(apiCache.KEYS.DB, undefined));
  const cy = browser();
  const c = await register(cy.req(), { email: 'cy@example.com', password: 'long enough' });
  const dd = await db();
  const id = Number(c.user.id.slice(1));
  // (signed in with Apple: no password) and the sign-in is old
  await dd.execute('UPDATE $__cms_member SET password = ? WHERE id = ?', ['', id]);
  await dd.execute('UPDATE $__cms_member_session SET created_at = ? WHERE member_id = ?', [new Date(Date.now() - 3600000).toISOString(), id]);
  assert.strictEqual(await code(deleteOwnAccount(cy.req(), {})), 'sign_in_again');
  await dd.execute('UPDATE $__cms_member_session SET created_at = ? WHERE member_id = ?', [new Date().toISOString(), id]);
  assert.deepStrictEqual(await deleteOwnAccount(cy.req(), {}), {});
  assert.strictEqual(await memberOf(cy.req()), null);
});
