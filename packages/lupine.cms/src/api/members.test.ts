import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import { memberOfPurchaseId, purchaseIdOf, changePassword, deleteMember, forgotPassword, listMembers, login, logout, memberOf, MemberError, register, resetPassword, saveMember, saveProfile, setMemberOptions } from './members';
import { setSiteMail } from './mail';
import type { MailMessage } from './flows';
import { testDb } from './test-db';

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
  const db = await testDb('t_');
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
  const db = await testDb('t_');
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  await register(browser().req(), { email: 'dee@example.com', password: 'long enough' });
  // one account: 8 tries from one address (its owner elsewhere is not locked out), 60 from all of them
  for (let i = 0; i < 8; i++) await fails(login(browser('10.0.2.1').req(), { email: 'dee@example.com', password: `wrong ${i}` }), 'wrong_login');
  await fails(login(browser('10.0.2.1').req(), { email: 'dee@example.com', password: 'long enough' }), 'too_many');
  await login(browser('10.0.2.2').req(), { email: 'dee@example.com', password: 'long enough' });
  for (let i = 0; i < 52; i++) await fails(login(browser(`10.0.1.${i % 26}`).req(), { email: 'dee@example.com', password: `wrong ${i}` }), 'wrong_login');
  await fails(login(browser('10.0.2.3').req(), { email: 'dee@example.com', password: 'long enough' }), 'too_many');
  // where they signed in before, they still do while others try (nobody can lock them out)
  await login(browser('10.0.2.2').req(), { email: 'dee@example.com', password: 'long enough' });
  // one address: 30, whichever accounts
  for (let i = 0; i < 30; i++) await fails(login(browser('10.0.3.1').req(), { email: `x${i}@example.com`, password: 'wrong' }), 'wrong_login');
  await fails(login(browser('10.0.3.1').req(), { email: 'eve@example.com', password: 'wrong' }), 'too_many');
});

test('members: a forgotten password, a code by mail', async (t) => {
  const db = await testDb('r_');
  apiCache.set(apiCache.KEYS.DB, db);
  const sent: MailMessage[] = [];
  t.after(async () => {
    setSiteMail(undefined);
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  setMemberOptions({});
  const b = browser('10.0.1.1');
  await register(b.req(), { email: 'bo@example.com', password: 'first password', name: 'Bo' });
  const other = browser('10.0.1.2');
  await login(other.req(), { email: 'bo@example.com', password: 'first password' });

  // no mail: no codes
  await fails(forgotPassword(b.req(), { email: 'bo@example.com' }, 'en'), 'no_mail');
  setSiteMail(async (m) => void sent.push(m));
  const codeOf = async () => {
    for (let i = 0; i < 20 && !sent.length; i++) await new Promise((r) => setTimeout(r, 5));
    return /\b(\d{6})\b/.exec(sent[sent.length - 1].subject)![1];
  };

  // the same answer for an account and for none (no mail to the one without)
  assert.deepStrictEqual(await forgotPassword(browser('10.0.1.3').req(), { email: 'nobody@example.com' }, 'en'), { email: 'nobody@example.com' });
  await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual(sent.length, 0);
  assert.deepStrictEqual(await forgotPassword(b.req(), { email: 'Bo@Example.com' }, 'zh'), { email: 'bo@example.com' });
  const code = await codeOf();
  assert.deepStrictEqual(sent[0].to, ['bo@example.com']);
  assert.match(sent[0].subject, /你的验证码/);
  assert.match(sent[0].text!, new RegExp(code));

  // a wrong code, a short password, then the code: a new password, every sign-in ends and this one starts
  const wrong = code === '000000' ? '111111' : '000000';
  await fails(resetPassword(b.req(), { email: 'bo@example.com', code: wrong, password: 'second password' }), 'invalid', 'code');
  await fails(resetPassword(b.req(), { email: 'bo@example.com', code, password: 'short' }), 'invalid', 'password');
  const r = await resetPassword(b.req(), { email: 'bo@example.com', code: ` ${code.slice(0, 3)} ${code.slice(3)} `, password: 'second password', password2: 'second password' });
  assert.strictEqual(r.user.email, 'bo@example.com');
  assert.strictEqual((await memberOf(b.req()))?.email, 'bo@example.com');
  assert.strictEqual(await memberOf(other.req()), null);
  await fails(login(browser('10.0.1.4').req(), { email: 'bo@example.com', password: 'first password' }), 'wrong_login');
  await login(browser('10.0.1.4').req(), { email: 'bo@example.com', password: 'second password' });
  // a code works once
  await fails(resetPassword(b.req(), { email: 'bo@example.com', code, password: 'third password' }), 'invalid', 'code');

  // five wrong tries from one address, twenty from all of them end a code; a new one works
  sent.length = 0;
  await forgotPassword(browser('10.0.1.5').req(), { email: 'bo@example.com' }, 'en');
  const code2 = await codeOf();
  assert.match(sent[0].subject, /is your code/);
  const wrong2 = code2 === '000000' ? '111111' : '000000';
  for (let i = 0; i < 6; i++) await fails(resetPassword(browser('10.0.6.1').req(), { email: 'bo@example.com', code: i === 5 ? code2 : wrong2, password: 'third password' }), 'invalid', 'code');
  for (let i = 0; i < 15; i++) await fails(resetPassword(browser(`10.0.2.${i}`).req(), { email: 'bo@example.com', code: wrong2, password: 'third password' }), 'invalid', 'code');
  await fails(resetPassword(browser('10.0.2.29').req(), { email: 'bo@example.com', code: code2, password: 'third password' }), 'invalid', 'code');

  // codes asked for again and again: 3 for an email in 15 minutes
  await forgotPassword(browser('10.0.3.1').req(), { email: 'bo@example.com' }, 'en');
  await fails(forgotPassword(browser('10.0.3.2').req(), { email: 'bo@example.com' }, 'en'), 'too_many');

  // the mail doesn't go out: said at once, and no code is left that nobody got
  await register(browser('10.0.4.1').req(), { email: 'cy@example.com', password: 'first password', name: 'Cy' });
  setSiteMail(async () => {
    throw new Error('SMTP 421');
  });
  await fails(forgotPassword(browser('10.0.4.2').req(), { email: 'cy@example.com' }, 'en'), 'mail_failed');
  assert.strictEqual((await db.select('SELECT member_id FROM $__cms_member_reset r WHERE member_id = (SELECT id FROM $__cms_member WHERE email = ?)', ['cy@example.com'])).length, 0);
  // a mail server that is down: the same answer for an email without an account
  setSiteMail(undefined);
  process.env.CMS_MAIL = 'smtp://127.0.0.1:9';
  process.env.CMS_MAIL_FROM = 'shop@example.com';
  try {
    for (const email of ['cy@example.com', 'nobody2@example.com']) await fails(forgotPassword(browser('10.0.4.3').req(), { email }, 'en'), 'mail_failed');
  } finally {
    delete process.env.CMS_MAIL;
    delete process.env.CMS_MAIL_FROM;
  }
});

test('members: asked again, the same code comes while it is good (nobody makes it useless); an id for the stores', async (t) => {
  const db = await testDb('s_');
  apiCache.set(apiCache.KEYS.DB, db);
  process.env.CRYPTO_KEY = 'a key for tests of 32 characters';
  const sent: MailMessage[] = [];
  setSiteMail(async (m) => void sent.push(m));
  t.after(async () => {
    delete process.env.CRYPTO_KEY;
    setSiteMail(undefined);
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  const { user } = await register(browser('10.1.1.1').req(), { email: 'fay@example.com', password: 'first password' });
  await forgotPassword(browser('10.1.1.1').req(), { email: 'fay@example.com' }, 'en');
  await forgotPassword(browser('10.1.1.66').req(), { email: 'fay@example.com' }, 'en');
  const codes = sent.map((m) => /\b(\d{6})\b/.exec(m.subject)![1]);
  assert.strictEqual(codes[0], codes[1]);
  await resetPassword(browser('10.1.1.1').req(), { email: 'fay@example.com', code: codes[0], password: 'second password' });
  await forgotPassword(browser('10.1.1.1').req(), { email: 'fay@example.com' }, 'en');
  assert.notStrictEqual(/\b(\d{6})\b/.exec(sent[2].subject)![1], codes[0], 'a used one never again');

  const id = Number(user.id.slice(1));
  assert.match(purchaseIdOf(id), /^m\d+-[0-9a-f]{20}$/);
  assert.strictEqual(memberOfPurchaseId(purchaseIdOf(id)), id);
  assert.strictEqual(memberOfPurchaseId(purchaseIdOf(id).replace(/^m\d+/, 'm999')), null);
});
