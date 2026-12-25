import test from 'node:test';
import assert from 'node:assert';
import crypto from 'crypto';
import { apiCache, DbHelper } from 'lupine.api';
import { defineSmsSender, identitiesOf, loginsOn, loginWith, loginWithPhone, sendPhoneCode, setLoginFetch, verifyIdToken } from './member-login';
import { deleteMember, forgotPassword, login, memberOf, MemberError, memberTwoStep, register, resetPassword, userOf } from './members';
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
  const g = (claims: object) => sign({ iss: 'https://accounts.google.com', aud: 'g-ios', sub: 'google-7', email: 'bob@example.com', email_verified: true, name: 'Bob G', exp: nowS() + 600, iat: nowS(), ...claims });
  assert.strictEqual(await code(loginWith(browser().req(), { provider: 'google', token: g({}) })), 'email_not_shown');
  // a new password by a code sent to the email shows it
  const mails: any[] = [];
  setSiteMail(async (m) => void mails.push(m));
  t.after(() => setSiteMail(undefined));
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
