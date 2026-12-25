import test from 'node:test';
import assert from 'node:assert';
import crypto from 'crypto';
import { apiCache, DbHelper } from 'lupine.api';
import { defineSmsSender, identitiesOf, loginsOn, loginWith, loginWithPhone, sendPhoneCode, setLoginFetch, verifyIdToken } from './member-login';
import { changePassword, deleteMember, forgotPassword, login, memberOf, MemberError, memberTwoStep, register, resetPassword, secondSignIn, userOf } from './members';
import { registerDevice } from './push';
import { setSiteMail } from './mail';
import { testDb } from './test-db';

const browser = (ip = '10.1.0.1') => {
  const jar = new Map<string, string>();
  const req = (): any => ({
    headers: {},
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

// a key of "Apple" and "Google", and tokens signed with it
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...(publicKey.export({ format: 'jwk' }) as any), kid: 'k1', alg: 'RS256', use: 'sig' };
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = (claims: { [k: string]: unknown }, kid = 'k1', key = privateKey) => {
  const head = `${b64({ alg: 'RS256', kid })}.${b64(claims)}`;
  return `${head}.${crypto.sign('RSA-SHA256', Buffer.from(head), key).toString('base64url')}`;
};
const nowS = () => Math.floor(Date.now() / 1000);

test('id tokens: signature, issuer, audience, time', async () => {
  let asked = 0;
  setLoginFetch(async () => {
    asked++;
    return { ok: true, status: 200, json: async () => ({ keys: [jwk] }) };
  });
  const o = { jwks: 'https://keys.example/a', issuers: ['https://iss.example'], audiences: ['app.one'] };
  const good = { iss: 'https://iss.example', aud: 'app.one', sub: 'u1', exp: nowS() + 600, iat: nowS() };
  assert.strictEqual((await verifyIdToken(sign(good), o)).sub, 'u1');
  assert.strictEqual((await verifyIdToken(sign(good), o)).sub, 'u1');
  assert.strictEqual(asked, 1, 'the keys are kept');
  const wrong = async (t: string) => {
    try {
      await verifyIdToken(t, o);
      return 'accepted';
    } catch (e: any) {
      return e.message;
    }
  };
  assert.match(await wrong(sign({ ...good, aud: 'other.app' })), /audience/);
  assert.match(await wrong(sign({ ...good, iss: 'https://evil.example' })), /issuer/);
  assert.match(await wrong(sign({ ...good, exp: nowS() - 3600 })), /expired/);
  assert.match(await wrong(sign(good, 'k1', crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey)), /signature/);
  assert.match(await wrong(sign(good, 'k9')), /key/);
  assert.match(await wrong('not.a.token'), /form/);
  const [h, c] = sign(good).split('.');
  assert.match(await wrong(`${h}.${c}.`), /signature/);
  setLoginFetch(null);
});

test('members sign in with Apple, Google, WeChat, a mini program, a phone', async (t) => {
  const d = await testDb('ml_');
  apiCache.set(apiCache.KEYS.DB, d);
  const env = { MEMBER_APPLE_CLIENT_IDS: 'com.example.app', MEMBER_GOOGLE_CLIENT_IDS: 'g-web,g-ios', MEMBER_WECHAT_APP_ID: 'wxapp', MEMBER_WECHAT_APP_SECRET: 's1', MEMBER_WEAPP_APP_ID: 'wxmini', MEMBER_WEAPP_APP_SECRET: 's2' };
  Object.assign(process.env, env);
  t.after(() => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    for (const k of Object.keys(env)) delete process.env[k];
    setLoginFetch(null);
    defineSmsSender(null);
  });
  const urls: string[] = [];
  setLoginFetch(async (url) => {
    urls.push(url.replace(/secret=[^&]+/, 'secret=…'));
    const json =
      url.includes('/auth/keys') || url.includes('/oauth2/v3/certs') ? { keys: [jwk] }
      : url.includes('/sns/oauth2/access_token') ? { access_token: 'at', openid: 'o-app', unionid: 'union-1' }
      : url.includes('/sns/userinfo') ? { nickname: 'Wei' }
      : url.includes('/sns/jscode2session') ? (url.includes('js_code=bad') ? { errcode: 40029, errmsg: 'invalid code' } : { openid: 'o-mini', unionid: 'union-1', session_key: 'x' })
      : {};
    return { ok: true, status: 200, json: async () => json };
  });
  assert.deepStrictEqual(loginsOn(), ['apple', 'google', 'wechat', 'weapp']);

  // Apple: the nonce of the plugin (its SHA-256 in the token), the name from the app the first time
  const nonce = 'n-123';
  const apple = sign({ iss: 'https://appleid.apple.com', aud: 'com.example.app', sub: 'apple-1', email: 'ann@privaterelay.appleid.com', email_verified: 'true', nonce: crypto.createHash('sha256').update(nonce).digest('hex'), exp: nowS() + 600, iat: nowS() });
  assert.strictEqual(await code(loginWith(browser().req(), { provider: 'apple', token: apple, nonce: 'other' })), 'wrong_token');
  const b = browser();
  const a1 = await loginWith(b.req(), { provider: 'apple', token: apple, nonce, name: 'Ann' });
  assert.strictEqual(a1.created, true);
  assert.strictEqual(a1.user.name, 'Ann');
  assert.strictEqual(a1.user.email, 'ann@privaterelay.appleid.com');
  assert.ok(b.jar.get('cms_member'));
  const a2 = await loginWith(browser().req(), { provider: 'apple', token: apple, nonce });
  assert.deepStrictEqual([a2.created, a2.user.id], [false, a1.user.id]);

  // Google with the email of a member who signed up with a password: only once that member showed the email is theirs
  // (anyone may sign up with any email: Eve's account with Bob's email would get Bob's sign-in, and keep her password)
  const bob = await register(browser().req(), { email: 'bob@example.com', password: 'long enough', name: 'Bob' });
  const mails: any[] = [];
  setSiteMail(async (m) => void mails.push(m));
  t.after(() => setSiteMail(undefined));
  const g = (claims: object) => sign({ iss: 'https://accounts.google.com', aud: 'g-ios', sub: 'google-7', email: 'bob@example.com', email_verified: true, name: 'Bob G', exp: nowS() + 600, iat: nowS(), ...claims });
  assert.strictEqual(await code(loginWith(browser().req(), { provider: 'google', token: g({}) })), 'email_not_shown');
  // a new password by a code sent to the email shows it
  await forgotPassword(browser().req(), { email: 'bob@example.com' }, 'en');
  await new Promise((done) => setTimeout(done, 10));
  const mailed = /\d{6}/.exec(mails[0].text)![0];
  await resetPassword(browser().req(), { email: 'bob@example.com', code: mailed, password: 'another long one' });
  const g1 = await loginWith(browser().req(), { provider: 'google', token: g({}) });
  assert.deepStrictEqual([g1.created, g1.user.id], [false, bob.user.id]);
  assert.deepStrictEqual((await identitiesOf(Number(String(bob.user.id).replace(/^m/, '')))).map((i) => i.provider), ['google'], 'the shown email is not a way to sign in');
  // a member made by a provider with its email: that email is shown (Apple's relay address of Ann)
  const ann = await loginWith(browser().req(), { provider: 'google', token: g({ sub: 'google-9', email: 'ann@privaterelay.appleid.com' }) });
  assert.deepStrictEqual([ann.created, ann.user.id], [false, a1.user.id]);
  // an email not verified: a new member, not Bob
  const g2 = await loginWith(browser().req(), { provider: 'google', token: g({ sub: 'google-8', email_verified: false }) });
  assert.notStrictEqual(g2.user.id, bob.user.id);
  assert.strictEqual(g2.user.email, undefined);

  // WeChat in the app, then the mini program: the same union id, the same member; no email
  const w1 = await loginWith(browser().req(), { provider: 'wechat', code: 'c1' });
  assert.strictEqual(w1.user.name, 'Wei');
  assert.strictEqual(w1.user.email, undefined);
  const w2 = await loginWith(browser().req(), { provider: 'weapp', code: 'c2' });
  assert.strictEqual(w2.user.id, w1.user.id);
  assert.strictEqual(await code(loginWith(browser().req(), { provider: 'weapp', code: 'bad' })), 'wrong_token');
  assert.strictEqual(await code(loginWith(browser().req(), { provider: 'douyin', code: 'c3' })), 'no_login');
  assert.strictEqual(await code(loginWith(browser().req(), { provider: 'nope' })), 'invalid');
  assert.ok(urls.some((u) => u.includes('secret=…')), 'the secret goes to WeChat');

  // a phone: no sender, then one
  assert.strictEqual(await code(sendPhoneCode(browser().req(), { phone: '+86 138 0000 0000' }, (c) => c)), 'no_sms');
  const sms: { to: string; text: string }[] = [];
  defineSmsSender(async (to, text) => void sms.push({ to, text }));
  assert.ok(loginsOn().includes('phone'));
  assert.strictEqual(await code(sendPhoneCode(browser().req(), { phone: 'call me' }, (c) => c)), 'invalid');
  assert.deepStrictEqual(await sendPhoneCode(browser().req(), { phone: '+86 138-0000-0000' }, (c, m) => `${c} (${m} min)`), { phone: '+8613800000000' });
  assert.strictEqual(sms.length, 1);
  assert.strictEqual(sms[0].to, '+8613800000000');
  const sent = sms[0].text.slice(0, 6);
  assert.match(sms[0].text, /^\d{6} \(10 min\)$/);
  // again within a minute: no
  assert.strictEqual(await code(sendPhoneCode(browser().req(), { phone: '+8613800000000' }, (c) => c)), 'too_many');
  const wrongOne = sent === '000000' ? '111111' : '000000';
  assert.strictEqual(await code(loginWithPhone(browser().req(), { phone: '+8613800000000', code: wrongOne })), 'invalid');
  const pb = browser();
  const p1 = await loginWithPhone(pb.req(), { phone: '+86 13800000000', code: sent });
  assert.strictEqual(p1.created, true);
  assert.strictEqual((p1.user as any).phone, '+8613800000000');
  assert.strictEqual(p1.user.email, undefined);
  assert.strictEqual(p1.user.name, '…0000');
  // the code works once
  assert.strictEqual(await code(loginWithPhone(browser().req(), { phone: '+8613800000000', code: sent })), 'invalid');
  assert.strictEqual(userOf((await memberOf(pb.req()))!).id, p1.user.id);

  // deleted: what they signed in with goes too; Apple again makes a new member
  const id = Number(a1.user.id.slice(1));
  assert.deepStrictEqual((await identitiesOf(id)).map((x) => x.provider), ['apple', 'google']);
  await deleteMember(id);
  assert.deepStrictEqual(await identitiesOf(id), []);
  const a3 = await loginWith(browser().req(), { provider: 'apple', token: apple, nonce });
  assert.strictEqual(a3.created, true);
  assert.notStrictEqual(a3.user.id, a1.user.id);
});

test('two-step sign-in of a member: the code after the password', async (t) => {
  const d = await testDb('mt_');
  apiCache.set(apiCache.KEYS.DB, d);
  t.after(() => apiCache.set(apiCache.KEYS.DB, undefined));
  process.env['DEV_CRYPTO_KEY'] = process.env['DEV_CRYPTO_KEY'] || 'a-key-for-the-test-only';
  const r = await register(browser('10.2.0.1').req(), { email: 'eve@example.com', password: 'long enough' });
  const { newTotpSecret, newBackupCodes, totpCode, totpCounter } = await import('lupine.api');
  const secret = newTotpSecret();
  const { codes, hashes } = newBackupCodes();
  await memberTwoStep.set(r.user.id, { secret, backups: hashes, at: new Date().toISOString() });

  const ip = browser('10.2.0.2');
  assert.strictEqual(await code(login(ip.req(), { email: 'eve@example.com', password: 'long enough' })), 'two_step');
  assert.strictEqual(ip.jar.get('cms_member'), undefined, 'not signed in yet');
  const now = totpCode(secret, totpCounter());
  const wrong = now === '000000' ? '111111' : '000000';
  assert.strictEqual(await code(login(ip.req(), { email: 'eve@example.com', password: 'long enough', code: wrong })), 'wrong_code');
  // a wrong password says nothing of the code
  assert.strictEqual(await code(login(ip.req(), { email: 'eve@example.com', password: 'wrong one', code: now })), 'wrong_login');
  const ok = await login(ip.req(), { email: 'eve@example.com', password: 'long enough', code: now });
  assert.strictEqual(ok.user.id, r.user.id);
  assert.strictEqual(await code(login(browser('10.2.0.3').req(), { email: 'eve@example.com', password: 'long enough', code: now })), 'wrong_code', 'a code once');
  await login(browser('10.2.0.4').req(), { email: 'eve@example.com', password: 'long enough', code: codes[0] });
  assert.strictEqual((await memberTwoStep.get(r.user.id))!.backups.length, 9);
  // deleted with the member
  await deleteMember(Number(r.user.id.slice(1)));
  assert.strictEqual(await memberTwoStep.get(r.user.id), null);
});

/** the error of a sign-in (its code and what it gives more), or 'done' */
const answerOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof MemberError, String(e));
    return { code: e.code, step: e.more?.step as string | undefined };
  }
  return { code: 'done', step: undefined };
};

test('two-step sign-in: a phone, a provider and a new password by mail ask for it too', async (t) => {
  const d = await testDb('ms_');
  apiCache.set(apiCache.KEYS.DB, d);
  process.env['DEV_CRYPTO_KEY'] = process.env['DEV_CRYPTO_KEY'] || 'a-key-for-the-test-only';
  process.env['MEMBER_GOOGLE_CLIENT_IDS'] = 'g-web';
  const mails: any[] = [];
  setSiteMail(async (m) => void mails.push(m));
  let sent = '';
  defineSmsSender(async (_to, _text, o) => void (sent = o.code));
  setLoginFetch(async () => ({ ok: true, status: 200, json: async () => ({ keys: [jwk] }) }));
  t.after(() => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    delete process.env['MEMBER_GOOGLE_CLIENT_IDS'];
    setSiteMail(undefined);
    defineSmsSender(null);
    setLoginFetch(null);
  });
  const { newTotpSecret, newBackupCodes } = await import('lupine.api');
  const { codes, hashes } = newBackupCodes();
  const on = (id: string) => memberTwoStep.set(id, { secret: newTotpSecret(), backups: hashes, at: '' });

  // a phone: the ticket, then the code
  await sendPhoneCode(browser('10.3.0.1').req(), { phone: '+8613800000001' }, (c) => c);
  const p1 = await loginWithPhone(browser('10.3.0.1').req(), { phone: '+8613800000001', code: sent });
  await on(p1.user.id);
  await new Promise((r) => setTimeout(r, 5));
  await d.execute("UPDATE $__cms_member_code SET tries = 0 WHERE target = 'x'");
  await d.insertObject('$__cms_member_code', { target: 'phone:+8613800000001', code_hash: crypto.createHash('sha256').update('phone:+8613800000001:123456').digest('hex'), expires_at: Date.now() + 60000, tries: 0 });
  const pb = browser('10.3.0.2');
  const asked = await answerOf(loginWithPhone(pb.req(), { phone: '+8613800000001', code: '123456' }));
  assert.strictEqual(asked.code, 'two_step');
  assert.strictEqual(pb.jar.get('cms_member'), undefined, 'not signed in');
  assert.strictEqual(await code(secondSignIn(pb.req(), { step: 'none', code: codes[0] })), 'too_late');
  assert.strictEqual(await code(secondSignIn(pb.req(), { step: asked.step, code: '' })), 'two_step');
  assert.strictEqual(await code(secondSignIn(pb.req(), { step: asked.step, code: 'aaaa-2222' })), 'wrong_code');
  assert.strictEqual((await secondSignIn(pb.req(), { step: asked.step, code: codes[0] })).user.id, p1.user.id);
  assert.ok(pb.jar.get('cms_member'));
  assert.strictEqual(await code(secondSignIn(pb.req(), { step: asked.step, code: codes[1] })), 'too_late', 'a ticket once');

  // Google
  const token = sign({ iss: 'https://accounts.google.com', aud: 'g-web', sub: 'g-1', email: 'zoe@example.com', email_verified: true, nonce: 'n1', exp: nowS() + 600, iat: nowS() });
  assert.strictEqual(await code(loginWith(browser('10.3.0.3').req(), { provider: 'google', token, nonce: 'other' })), 'wrong_token');
  const g = await loginWith(browser('10.3.0.3').req(), { provider: 'google', token, nonce: 'n1' });
  await on(g.user.id);
  assert.strictEqual((await answerOf(loginWith(browser('10.3.0.3').req(), { provider: 'google', token, nonce: 'n1' }))).code, 'two_step');
  // through the browser of a phone: the token has the hash of the nonce, so another app that caught it can't use it
  const hashed = 's256.' + crypto.createHash('sha256').update('n2').digest('hex');
  const caught = sign({ iss: 'https://accounts.google.com', aud: 'g-web', sub: 'g-1', email: 'zoe@example.com', email_verified: true, nonce: hashed, exp: nowS() + 600, iat: nowS() });
  for (const nonce of [undefined, '', hashed, 'n1']) assert.strictEqual(await code(loginWith(browser('10.3.0.5').req(), { provider: 'google', token: caught, nonce })), 'wrong_token');
  assert.strictEqual((await answerOf(loginWith(browser('10.3.0.5').req(), { provider: 'google', token: caught, nonce: 'n2' }))).code, 'two_step');

  // a new password by mail: the code of the mail stays good while the second one is asked for; the devices end
  await registerDevice({ platform: 'ios', token: 'device-token-0000001', member: Number(g.user.id.slice(1)) });
  await forgotPassword(browser('10.3.0.4').req(), { email: 'zoe@example.com' }, 'en');
  await new Promise((r) => setTimeout(r, 10));
  const mailed = /\d{6}/.exec(mails[0].text)![0];
  const reset = (more: object) => resetPassword(browser('10.3.0.4').req(), { email: 'zoe@example.com', code: mailed, password: 'a new long one', ...more });
  assert.strictEqual(await code(reset({})), 'two_step');
  assert.strictEqual(await code(login(browser('10.3.0.4').req(), { email: 'zoe@example.com', password: 'a new long one' })), 'wrong_login', 'not changed yet');
  assert.strictEqual(await code(reset({ second: 'aaaa-2222' })), 'wrong_code');
  assert.strictEqual((await reset({ second: codes[2] })).user.id, g.user.id);
  assert.strictEqual(await code(reset({ second: codes[3] })), 'invalid', 'the code of the mail once');
  assert.deepStrictEqual(await d.select('SELECT token FROM $__cms_push_device', []), []);
});

test('codes and passwords: tries at the same time, one account from many addresses', async (t) => {
  const d = await testDb('mr_');
  apiCache.set(apiCache.KEYS.DB, d);
  defineSmsSender(async () => undefined);
  t.after(() => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    defineSmsSender(null);
    delete process.env['MEMBER_PHONE_COUNTRY'];
    delete process.env['MEMBER_SMS_PER_HOUR'];
  });
  await register(browser('10.4.0.1').req(), { email: 'kim@example.com', password: 'long enough' });
  // 12 at once from one address: 8 are looked at
  const all = await Promise.all(Array.from({ length: 12 }, (_, i) => code(login(browser('10.4.0.2').req(), { email: 'kim@example.com', password: 'wrong ' + i }))));
  assert.strictEqual(all.filter((x) => x === 'too_many').length, 4, String(all));
  // the owner, elsewhere, is not locked out
  const kb = browser('10.4.0.3');
  assert.strictEqual((await login(kb.req(), { email: 'kim@example.com', password: 'long enough' })).user.email, 'kim@example.com');
  for (let i = 0; i < 8; i++) assert.strictEqual(await code(changePassword(kb.req(), { old: 'wrong', password: 'another long one' })), 'invalid');
  assert.strictEqual(await code(changePassword(kb.req(), { old: 'long enough', password: 'another long one' })), 'too_many');

  // a code by SMS: 5 tries, also when they come together
  await sendPhoneCode(browser('10.4.0.4').req(), { phone: '+8613800000002' }, (c) => c);
  await d.execute('UPDATE $__cms_member_code SET code_hash = ? WHERE target = ?', [crypto.createHash('sha256').update('phone:+8613800000002:424242').digest('hex'), 'phone:+8613800000002']);
  await Promise.all(Array.from({ length: 20 }, (_, i) => code(loginWithPhone(browser('10.4.0.5').req(), { phone: '+8613800000002', code: String(100000 + i) }))));
  assert.strictEqual(await code(loginWithPhone(browser('10.4.0.5').req(), { phone: '+8613800000002', code: '424242' })), 'invalid', 'no try is left');

  // one phone, however it is written
  assert.strictEqual(await code(sendPhoneCode(browser('10.4.0.6').req(), { phone: '13800000003' }, (c) => c)), 'invalid', 'which country?');
  process.env['MEMBER_PHONE_COUNTRY'] = '86';
  assert.deepStrictEqual(await sendPhoneCode(browser('10.4.0.6').req(), { phone: '138 0000 0003' }, (c) => c), { phone: '+8613800000003' });
  assert.strictEqual(await code(sendPhoneCode(browser('10.4.0.7').req(), { phone: '0086 13800000003' }, (c) => c)), 'too_many');
  process.env['MEMBER_SMS_PER_HOUR'] = '1';
  assert.strictEqual(await code(sendPhoneCode(browser('10.4.0.8').req(), { phone: '+8613800000009' }, (c) => c)), 'too_many', 'the limit of the site');
});

test('an email that nobody showed: strict addresses, the owner gets the account on a site without mail', async (t) => {
  const d = await testDb('mo_');
  apiCache.set(apiCache.KEYS.DB, d);
  process.env['MEMBER_GOOGLE_CLIENT_IDS'] = 'g-web';
  setLoginFetch(async () => ({ ok: true, status: 200, json: async () => ({ keys: [jwk] }) }));
  t.after(() => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    delete process.env['MEMBER_GOOGLE_CLIENT_IDS'];
    setLoginFetch(null);
  });
  for (const email of ['x<victim@example.com>', 'a@b.com,c@d.com', '"a"@b.com', 'a@b', 'a@-b.com', 'a;b@c.com', 'a@b..com', 'a b@c.com'])
    assert.strictEqual(await code(register(browser('10.5.0.1').req(), { email, password: 'long enough' })), 'invalid', email);
  for (const email of ["o'brien+tag@mail.example.co.uk", 'li@例子.中国']) assert.strictEqual(await code(register(browser('10.5.0.1').req(), { email, password: 'long enough' })), 'done', email);

  // someone made an account with Bob's email; the site sends no mail, Google says the email is Bob's
  const eve = browser('10.5.0.2');
  const made = await register(eve.req(), { email: 'bob2@example.com', password: 'long enough', name: 'E\u202ev\ne' });
  assert.strictEqual(made.user.name, 'E v e');
  await registerDevice({ platform: 'ios', token: 'device-of-eve-000001', member: Number(made.user.id.slice(1)) });
  const token = sign({ iss: 'https://accounts.google.com', aud: 'g-web', sub: 'g-bob', email: 'bob2@example.com', email_verified: true, exp: nowS() + 600, iat: nowS() });
  const bob = await loginWith(browser('10.5.0.3').req(), { provider: 'google', token });
  assert.deepStrictEqual([bob.created, bob.user.id], [false, made.user.id]);
  assert.strictEqual(await memberOf(eve.req()), null, 'signed out');
  assert.strictEqual(await code(login(eve.req(), { email: 'bob2@example.com', password: 'long enough' })), 'wrong_login', 'the old password is gone');
  assert.deepStrictEqual(await d.select('SELECT token FROM $__cms_push_device', []), []);
});
