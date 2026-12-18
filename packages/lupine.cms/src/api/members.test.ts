import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import { changePassword, deleteMember, listMembers, login, logout, memberOf, MemberError, register, saveMember, saveProfile, setMemberOptions } from './members';

/** a request as the members see it: headers, the cookies (set ones are kept, as a browser does) */
const browser = (ip = '10.0.0.1') => {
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
const fails = async (p: Promise<unknown>, code: string, field?: string) => {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof MemberError, String(e));
    assert.strictEqual(e.code, code);
    if (field) assert.ok(e.errors?.[field], `an error of ${field}: ${JSON.stringify(e.errors)}`);
    return e;
  }
  assert.fail(`no error ${code}`);
};

test('members: sign up, sign in, the token of an app, a new password, switched off', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 't_' });
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  setMemberOptions({ roles: ['reader'] });

  // a browser signs up: a cookie
  const b = browser();
  await fails(register(b.req(), { email: 'not an email', password: 'long enough' }), 'invalid', 'email');
  await fails(register(b.req(), { email: 'ann@example.com', password: 'short' }), 'invalid', 'password');
  await fails(register(b.req(), { email: 'ann@example.com', password: 'long enough', password2: 'other one' }), 'invalid', 'password2');
  const r = await register(b.req(), { email: 'Ann@Example.com ', password: 'long enough', name: 'Ann' });
  assert.match(r.user.id, /^m\d+$/);
  assert.deepStrictEqual(r.user.roles, ['reader']);
  assert.strictEqual(r.user.email, 'ann@example.com');
  assert.ok(b.jar.get('cms_member'));
  assert.strictEqual((await memberOf(b.req()))?.name, 'Ann');
  await fails(register(browser().req(), { email: 'ann@example.com', password: 'another one' }), 'invalid', 'email');

  // an app signs in: the token as a header
  const app = browser();
  await fails(login(app.req(), { email: 'ann@example.com', password: 'wrong password' }), 'wrong_login', 'password');
  const l = await login(app.req(), { email: 'ANN@example.com', password: 'long enough' });
  assert.ok(l.token);
  const bearer = () => app.req({ authorization: `Bearer ${l.token}` });
  assert.strictEqual((await memberOf(bearer()))?.email, 'ann@example.com');
  assert.strictEqual(await memberOf(app.req({ authorization: 'Bearer not-a-token' })), null);

  // the name; a new password: the other sign-ins end, this one stays
  assert.strictEqual((await saveProfile(bearer(), { name: 'Ann B' })).user.name, 'Ann B');
  await fails(changePassword(bearer(), { old: 'wrong', password: 'a new one!' }), 'invalid', 'old');
  await changePassword(bearer(), { old: 'long enough', password: 'a new one!' });
  assert.ok(await memberOf(bearer()));
  assert.strictEqual(await memberOf(b.req()), null, 'the browser was signed out');
  await fails(login(browser().req(), { email: 'ann@example.com', password: 'long enough' }), 'wrong_login');
  assert.ok((await login(browser().req(), { email: 'ann@example.com', password: 'a new one!' })).token);

  // signed out
  await logout(bearer());
  assert.strictEqual(await memberOf(bearer()), null);

  // editors: the list, roles, switched off (signed out everywhere), deleted
  const list = await listMembers({ q: 'ann' });
  assert.strictEqual(list.total, 1);
  const id = list.items[0].id;
  assert.deepStrictEqual((await saveMember({ id, roles: ['reader', 'admin'] })).roles, ['reader', 'admin']);
  await fails(saveMember({ id, roles: ['Not A Role'] }), 'invalid', 'roles');
  const c = browser();
  await login(c.req(), { email: 'ann@example.com', password: 'a new one!' });
  assert.deepStrictEqual((await memberOf(c.req()))?.roles, ['reader', 'admin']);
  await saveMember({ id, status: 'disabled' });
  assert.strictEqual(await memberOf(c.req()), null);
  await fails(login(browser().req(), { email: 'ann@example.com', password: 'a new one!' }), 'disabled');
  const made = await saveMember({ email: 'bob@example.com', password: 'bobs password', roles: ['staff'] });
  assert.deepStrictEqual(made.roles, ['staff']);
  await deleteMember(id);
  assert.strictEqual((await listMembers({})).total, 1);

  // no signing up: only editors add members
  setMemberOptions({ signup: false });
  await fails(register(browser().req(), { email: 'cy@example.com', password: 'long enough' }), 'no_signup');
  setMemberOptions({});
});

test('members: too many wrong passwords wait', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 't_' });
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  await register(browser().req(), { email: 'dee@example.com', password: 'long enough' });
  // one account: 8 tries, from any address
  for (let i = 0; i < 8; i++) await fails(login(browser(`10.0.1.${i}`).req(), { email: 'dee@example.com', password: `wrong ${i}` }), 'wrong_login');
  await fails(login(browser('10.0.2.1').req(), { email: 'dee@example.com', password: 'long enough' }), 'too_many');
  // one address: 30, whichever accounts
  for (let i = 0; i < 30; i++) await fails(login(browser('10.0.3.1').req(), { email: `x${i}@example.com`, password: 'wrong' }), 'wrong_login');
  await fails(login(browser('10.0.3.1').req(), { email: 'eve@example.com', password: 'wrong' }), 'too_many');
});
