// Members who sign in with another account: Apple, Google, WeChat (the app, a mini program), a Douyin mini program, or
// a phone number and a code by SMS. The app gets the proof (lupine.native.plugins: apple-signin, google-signin, wechat;
// mini.login in a mini program; Google or Apple on the web), the server checks it here and signs the member in: a new
// member the first time, or the member with the same email (one that Apple or Google says is theirs).
//
// The settings, in the .env (KEY:<app> before KEY):
//   MEMBER_APPLE_CLIENT_IDS    what a token of Apple may be for: the bundle id of the app, a services id of the web
//   MEMBER_GOOGLE_CLIENT_IDS   the client ids of Google (web, iOS, Android)
//   MEMBER_WECHAT_APP_ID, MEMBER_WECHAT_APP_SECRET    an app of the WeChat open platform
//   MEMBER_WEAPP_APP_ID, MEMBER_WEAPP_APP_SECRET      a WeChat mini program
//   MEMBER_DOUYIN_APP_ID, MEMBER_DOUYIN_APP_SECRET    a Douyin mini program
//   MEMBER_PHONE_COUNTRY       the country code of phone numbers written without one (86): without it they need +86 …
//   MEMBER_SMS_PER_HOUR        the codes that all visitors together may ask for in an hour (300)
// A phone: the app's defineSmsSender(fn) sends the code (the SMS service is the app's: Aliyun, Tencent Cloud, Twilio …).
//
// One member may have several of them ($__cms_member_identity). A member without an email has a name of what they
// signed in with in its place (phone:+8613800000000, wechat:<id>): no mail goes there.

import crypto from 'crypto';
import { getClientIp, ipLimitKey, ServerRequest, sharedLimit } from 'lupine.api';
import { changed, db, now } from './db';
import { appEnv, siteMail } from './mail';
import { askSecondStep, CODE_TRIES, codeFor, codeRight, codeTry, createMember, emailShown, field, markEmailShown, memberById, MemberError, memberOptions, signIn, takeOver } from './members';
import { L } from '../shared/i18n';

export type LoginProvider = 'apple' | 'google' | 'wechat' | 'weapp' | 'douyin';
export const LOGIN_PROVIDERS: LoginProvider[] = ['apple', 'google', 'wechat', 'weapp', 'douyin'];

const list = (v: string | undefined) => (v || '').split(',').map((x) => x.trim()).filter(Boolean);

/** the ways to sign in that this site has (for the buttons of a page) */
export const loginsOn = (): string[] => {
  const on: string[] = [];
  if (list(appEnv('MEMBER_APPLE_CLIENT_IDS')).length) on.push('apple');
  if (list(appEnv('MEMBER_GOOGLE_CLIENT_IDS')).length) on.push('google');
  for (const p of ['wechat', 'weapp', 'douyin'] as const) if (appEnv(`MEMBER_${p.toUpperCase()}_APP_ID`) && appEnv(`MEMBER_${p.toUpperCase()}_APP_SECRET`)) on.push(p);
  if (smsSender) on.push('phone');
  return on;
};

// ---- the requests to Apple, Google, WeChat, Douyin (tests put their own)

type Fetch = (url: string, init?: { method?: string; headers?: { [k: string]: string }; body?: string }) => Promise<{ ok: boolean; status: number; json: () => Promise<any> }>;
let fetcher: Fetch = (url, init) => fetch(url, init as any) as any;
/** (tests) the requests to the providers */
export const setLoginFetch = (f: Fetch | null) => {
  fetcher = f || ((url, init) => fetch(url, init as any) as any);
  keys.clear();
};
const getJson = async (url: string, init?: Parameters<Fetch>[1]) => {
  let r;
  try {
    r = await fetcher(url, { ...init, headers: { Accept: 'application/json', ...init?.headers } });
  } catch {
    throw new MemberError(502, 'provider_down', 'The sign-in service could not be reached.');
  }
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new MemberError(502, 'provider_down', `The sign-in service answered ${r.status}.`);
  return j;
};

// ---- tokens of Apple and Google: JWTs signed with RS256, by keys they publish (JWKS)

type Jwk = { kid: string; kty: string; n: string; e: string; alg?: string };
const keys = new Map<string, { at: number; list: Jwk[] }>();
const KEYS_FOR = 6 * 3600000;
const keysOf = async (url: string, fresh = false): Promise<Jwk[]> => {
  const k = keys.get(url);
  if (k && !fresh && Date.now() - k.at < KEYS_FOR) return k.list;
  // (asked again at most once a minute: a token with an unknown key id can't make us ask all the time)
  if (k && fresh && Date.now() - k.at < 60000) return k.list;
  const j = await getJson(url);
  const listed: Jwk[] = Array.isArray(j?.keys) ? j.keys : [];
  keys.set(url, { at: Date.now(), list: listed });
  return listed;
};

const b64 = (s: string) => Buffer.from(s, 'base64url');
const wrongToken = (why: string) => new MemberError(401, 'wrong_token', `The sign-in is not valid (${why}).`);

/** the claims of an id token, checked: its signature, who made it, who it is for, its time */
export const verifyIdToken = async (token: string, o: { jwks: string; issuers: string[]; audiences: string[] }): Promise<{ [k: string]: any }> => {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || token.length > 8000) throw wrongToken('form');
  let header: any, claims: any;
  try {
    header = JSON.parse(b64(parts[0]).toString('utf8'));
    claims = JSON.parse(b64(parts[1]).toString('utf8'));
  } catch {
    throw wrongToken('form');
  }
  if (header?.alg !== 'RS256' || typeof header.kid !== 'string') throw wrongToken('algorithm');
  let jwk = (await keysOf(o.jwks)).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await keysOf(o.jwks, true)).find((k) => k.kid === header.kid);
  if (!jwk) throw wrongToken('key');
  const key = crypto.createPublicKey({ key: { kty: jwk.kty, n: jwk.n, e: jwk.e } as any, format: 'jwk' });
  if (!crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, b64(parts[2]))) throw wrongToken('signature');
  if (!o.issuers.includes(claims.iss)) throw wrongToken('issuer');
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.some((a: unknown) => o.audiences.includes(String(a)))) throw wrongToken('audience');
  const nowS = Date.now() / 1000;
  if (!(Number(claims.exp) > nowS - 60)) throw wrongToken('expired');
  if (Number(claims.iat) > nowS + 300) throw wrongToken('time');
  if (typeof claims.sub !== 'string' || !claims.sub) throw wrongToken('subject');
  return claims;
};

const isTrue = (v: unknown) => v === true || v === 'true';

// ---- each provider: { subject, email (theirs, checked), name }

type Proof = { subject: string; email?: string; name?: string; provider: string };

const apple = async (input: { [k: string]: unknown }): Promise<Proof> => {
  const audiences = list(appEnv('MEMBER_APPLE_CLIENT_IDS'));
  if (!audiences.length) throw new MemberError(404, 'no_login', 'Signing in with Apple is not set up.');
  const c = await verifyIdToken(String(input.token || ''), { jwks: 'https://appleid.apple.com/auth/keys', issuers: ['https://appleid.apple.com'], audiences });
  // the app's nonce: the token has its SHA-256 (lupine.native.plugins/apple-signin), or the nonce itself (the web)
  if (c.nonce || input.nonce) checkNonce(c.nonce, input.nonce);
  // (the name comes only the first time, from the app, not in the token)
  return { provider: 'apple', subject: c.sub, email: c.email && isTrue(c.email_verified) ? String(c.email) : undefined, name: typeof input.name === 'string' ? input.name : undefined };
};

/** the token was made for this sign-in: its nonce is the app's, or the SHA-256 of it */
const checkNonce = (inToken: unknown, given: unknown) => {
  const n = String(given || '');
  const hash = crypto.createHash('sha256').update(n).digest('hex');
  if (!n || (inToken !== n && inToken !== hash && inToken !== HASHED + hash)) throw wrongToken('nonce');
  // (what the token says itself is no proof: whoever caught it has read it there)
  if (n.startsWith(HASHED)) throw wrongToken('nonce');
};
/** in a token of a sign-in through the browser (lupine.native.plugins/google-signin): only the app has the nonce */
const HASHED = 's256.';

/**
 * A nonce of this server (POST /member/nonce): good for 10 minutes and one sign-in. A token of Apple or Google that has it
 * was made for this sign-in: one that somebody caught can't be used again. The app gives it to the plugin and sends it
 * with the token (nonce; WeChat: state). MEMBER_NONCE=required: no sign-in without one (when all apps out there send it).
 */
const NONCE = 'n1.';
export const newNonce = async (): Promise<string> => {
  const nonce = NONCE + crypto.randomBytes(24).toString('base64url');
  const d = await db();
  await d.execute("DELETE FROM $__cms_member_code WHERE target LIKE 'nonce:%' AND expires_at < ?", [Date.now()]);
  await d.insertObject('$__cms_member_code', { target: `nonce:${hashOf(nonce)}`, code_hash: '', expires_at: Date.now() + CODE_MINUTES * 60000, tries: 0 });
  return nonce;
};
const takeNonce = async (given: unknown) => {
  const n = String(given || '');
  if (!n.startsWith(NONCE)) {
    if (appEnv('MEMBER_NONCE') === 'required') throw wrongToken('nonce');
    return;
  }
  if (!changed(await (await db()).execute('DELETE FROM $__cms_member_code WHERE target = ? AND expires_at > ?', [`nonce:${hashOf(n)}`, Date.now()]))) throw wrongToken('nonce');
};

const google = async (input: { [k: string]: unknown }): Promise<Proof> => {
  const audiences = list(appEnv('MEMBER_GOOGLE_CLIENT_IDS'));
  if (!audiences.length) throw new MemberError(404, 'no_login', 'Signing in with Google is not set up.');
  const c = await verifyIdToken(String(input.token || ''), { jwks: 'https://www.googleapis.com/oauth2/v3/certs', issuers: ['https://accounts.google.com', 'accounts.google.com'], audiences });
  // (an app that says its nonce wants it checked; Google's button on a page has none)
  // A token that came through the browser of a phone, where another app may have caught it, always wants it.
  if (input.nonce || String(c.nonce || '').startsWith(HASHED)) checkNonce(c.nonce, input.nonce);
  return { provider: 'google', subject: c.sub, email: c.email && isTrue(c.email_verified) ? String(c.email) : undefined, name: typeof c.name === 'string' ? c.name : undefined };
};

/** WeChat and Douyin: a code of the app, swapped by the server for the user's id (with the secret of the app) */
const swap = async (provider: 'wechat' | 'weapp' | 'douyin', input: { [k: string]: unknown }): Promise<Proof> => {
  const P = provider.toUpperCase();
  const appId = appEnv(`MEMBER_${P}_APP_ID`) || '';
  const secret = appEnv(`MEMBER_${P}_APP_SECRET`) || '';
  if (!appId || !secret) throw new MemberError(404, 'no_login', `Signing in with ${provider} is not set up.`);
  const code = String(input.code || '');
  if (!/^[\w-]{1,200}$/.test(code)) throw new MemberError(400, 'invalid', 'The code is missing.', field('code', 'required'));
  const q = (o: { [k: string]: string }) => new URLSearchParams(o).toString();
  let openid = '';
  let unionid = '';
  let name: string | undefined;
  if (provider === 'douyin') {
    const j = await getJson('https://developer.toutiao.com/api/apps/v2/jscode2session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appid: appId, secret, code }),
    });
    if (j.err_no) throw new MemberError(401, 'wrong_token', `Douyin: ${j.err_tips || j.err_no}`);
    openid = j.data?.openid || '';
    unionid = j.data?.unionid || '';
  } else if (provider === 'weapp') {
    const j = await getJson(`https://api.weixin.qq.com/sns/jscode2session?${q({ appid: appId, secret, js_code: code, grant_type: 'authorization_code' })}`);
    if (j.errcode) throw new MemberError(401, 'wrong_token', `WeChat: ${j.errmsg || j.errcode}`);
    openid = j.openid || '';
    unionid = j.unionid || '';
  } else {
    const j = await getJson(`https://api.weixin.qq.com/sns/oauth2/access_token?${q({ appid: appId, secret, code, grant_type: 'authorization_code' })}`);
    if (j.errcode) throw new MemberError(401, 'wrong_token', `WeChat: ${j.errmsg || j.errcode}`);
    openid = j.openid || '';
    unionid = j.unionid || '';
    // the nickname (scope snsapi_userinfo); without it, no name
    if (j.access_token && openid) {
      const u = await getJson(`https://api.weixin.qq.com/sns/userinfo?${q({ access_token: j.access_token, openid })}`).catch(() => null);
      if (u && !u.errcode && typeof u.nickname === 'string') name = u.nickname;
    }
  }
  if (!openid) throw new MemberError(401, 'wrong_token', 'The sign-in is not valid (no user).');
  // the same person in the app and the mini programs of one WeChat open platform: the union id
  const family = provider === 'douyin' ? 'douyin' : 'wechat';
  return { provider: family, subject: unionid || `${openid}@${appId}`, name };
};

// ---- sign in (a new member the first time)

/**
 * Links what they signed in with to a member (a new one, or the one with its email), signs them in: { user, token,
 * created }. The account with the email only when it has shown that the email is its own (a code sent to it, an
 * earlier sign-in with a provider): anyone may make an account with any email and a password, which would otherwise
 * get the sign-in of the email's owner (and keep its password).
 */
const signInWith = async (req: ServerRequest, p: Proof) => {
  const d = await db();
  const subject = p.subject.slice(0, 200);
  const known = await d.selectOneRow<{ member_id: number }>('$__cms_member_identity', ['member_id'], { provider: p.provider, subject });
  let id = known ? Number(known.member_id) : 0;
  let created = false;
  if (!id && p.email) {
    const same = await d.selectOneRow<{ id: number }>('$__cms_member', ['id'], { email: p.email.toLowerCase() });
    const theirs = same ? await emailShown(Number(same.id), p.email) : true;
    if (same && !theirs && siteMail())
      throw new MemberError(409, 'email_not_shown', 'There is an account with this email, but it has not shown that the email is its own. Set a new password by email (Forgot password) to show it, then sign in this way again.');
    // a site that sends no mail has no other way to show it: the owner of the email gets the account
    if (same && !theirs) await takeOver(Number(same.id), p.email);
    if (same) id = Number(same.id);
  }
  if (!id) {
    if (!memberOptions().signup) throw new MemberError(403, 'no_signup', 'Signing up is closed.');
    id = await createMember({ email: p.email ? p.email.toLowerCase() : `${p.provider}:${subject}`, name: (p.name || '').trim().slice(0, 60), password: '' });
    created = true;
    // the provider says the email is theirs
    if (p.email) await markEmailShown(id, p.email);
  }
  if (!known) {
    try {
      await d.insertObject('$__cms_member_identity', { provider: p.provider, subject, member_id: id, created_at: now() });
    } catch {
      // another request linked it just now
    }
  }
  const m = await memberById(id);
  if (!m) throw new MemberError(404, 'no_member', 'No such member.');
  await askSecondStep(m);
  return { ...(await signIn(req, m)), created };
};

/** { provider, token, nonce, name } (Apple, Google) or { provider, code, state } (WeChat, a mini program, Douyin) */
export const loginWith = async (req: ServerRequest, input: { [k: string]: unknown }) => {
  const provider = String(input.provider || '') as LoginProvider;
  if (!LOGIN_PROVIDERS.includes(provider)) throw new MemberError(400, 'invalid', 'No such way to sign in.', field('provider', 'format'));
  const proof = provider === 'apple' ? await apple(input) : provider === 'google' ? await google(input) : await swap(provider, input);
  // (a mini program has no sign-in page that another could send somebody through: no state there)
  if (provider === 'apple' || provider === 'google') await takeNonce(input.nonce);
  if (provider === 'wechat') await takeNonce(input.state);
  return signInWith(req, proof);
};

/** the ways a member signs in ([{ provider, created_at }]) */
export const identitiesOf = async (memberId: number) =>
  (await (await db()).select<{ provider: string; created_at: string }>("SELECT provider, created_at FROM $__cms_member_identity WHERE member_id = ? AND provider <> 'email' ORDER BY created_at", [memberId])).map((r) => ({ provider: r.provider, created_at: r.created_at }));

// ---- a phone: a code by SMS, then { phone, code }

export type SmsSender = (to: string, text: string, o: { code: string; lang: string }) => Promise<void>;
let smsSender: SmsSender | null = null;
/** how the app sends an SMS (the code of a phone sign-in): its service, its sign and template */
export const defineSmsSender = (fn: SmsSender | null) => void (smsSender = fn);

const PHONE = /^\+[1-9][0-9]{6,14}$/;
/**
 * The number as +<country><number> (E.164): one phone is one member and one limit, however it is written. Without a
 * country code: that of MEMBER_PHONE_COUNTRY; a site without it asks for one.
 */
const phoneOf = (v: unknown): string => {
  let p = String(v ?? '').replace(/[\s().-]/g, '').replace(/^00/, '+');
  const country = (appEnv('MEMBER_PHONE_COUNTRY') || '').replace(/\D/g, '');
  if (country && /^\d{4,14}$/.test(p)) p = `+${country}${p.replace(/^0+/, '')}`;
  if (!p) throw new MemberError(400, 'invalid', 'The phone number is missing.', field('phone', 'required'));
  if (!PHONE.test(p)) throw new MemberError(400, 'invalid', 'Not a phone number.', field('phone', 'format', { message: L('account.notAPhone', 'Not a phone number') }));
  return p;
};
const CODE_MINUTES = 10;
const hashOf = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

// how often: a phone once a minute and 5 times an hour, an address 20 times an hour
const tooOften = (key: string, max: number, seconds: number) => sharedLimit.over(`sms:${key}`, max, seconds);

/** a code to a phone ({ phone, lang }); the text: "<code> is your code for <site> (10 minutes)" in the lang */
export const sendPhoneCode = async (req: ServerRequest, input: { [k: string]: unknown }, text: (code: string, minutes: number) => string) => {
  if (!smsSender) throw new MemberError(404, 'no_sms', "This site can't send SMS.");
  const phone = phoneOf(input.phone);
  if (
    (await tooOften(`phone1:${phone}`, 1, 60)) || (await tooOften(`phone:${phone}`, 5, 3600)) || (await tooOften(`ip:${ipLimitKey(getClientIp(req as any))}`, 20, 3600)) ||
    (await tooOften('all', Math.max(1, Number(appEnv('MEMBER_SMS_PER_HOUR')) || 300), 3600))
  )
    throw new MemberError(429, 'too_many', 'Too many codes asked for. Wait a few minutes.');
  const d = await db();
  const target = `phone:${phone}`;
  // the code of before while it is good (3 minutes left, tries left): asking again doesn't make it useless
  const was = await d.selectOneRow<{ code_hash: string; expires_at: number; tries: number }>('$__cms_member_code', ['code_hash', 'expires_at', 'tries'], { target });
  const old = was && Number(was.expires_at) > Date.now() + 3 * 60000 && Number(was.tries) < CODE_TRIES ? codeFor(target, Number(was.expires_at)) : '';
  if (old && hashOf(`${target}:${old}`) === was!.code_hash) {
    await smsSender(phone, text(old, Math.max(1, Math.round((Number(was!.expires_at) - Date.now()) / 60000))), { code: old, lang: String(input.lang || '') });
    return { phone };
  }
  const until = Date.now() + CODE_MINUTES * 60000;
  const code = codeFor(target, until);
  const row = { code_hash: hashOf(`${target}:${code}`), expires_at: until, tries: 0 };
  if (!changed(await d.execute('UPDATE $__cms_member_code SET code_hash = ?, expires_at = ?, tries = 0 WHERE target = ?', [row.code_hash, row.expires_at, target])))
    await d.insertObject('$__cms_member_code', { target, ...row });
  await smsSender(phone, text(code, CODE_MINUTES), { code, lang: String(input.lang || '') });
  return { phone };
};

/** { phone, code }: signed in (a new member the first time) */
export const loginWithPhone = async (req: ServerRequest, input: { [k: string]: unknown }) => {
  const phone = phoneOf(input.phone);
  const code = String(input.code ?? '').trim();
  const target = `phone:${phone}`;
  const d = await db();
  // (counted in the same step that asks if a try is left)
  const sent = await d.selectOneRow<{ code_hash: string }>('$__cms_member_code', ['code_hash'], { target });
  const left = !!sent && (await codeTry(req, target, sent.code_hash)) && changed(await d.execute('UPDATE $__cms_member_code SET tries = tries + 1 WHERE target = ? AND tries < ? AND expires_at > ?', [target, CODE_TRIES, Date.now()]));
  const row = left ? await d.selectOneRow<{ code_hash: string }>('$__cms_member_code', ['code_hash'], { target }) : null;
  const good =
    !!row && /^\d{6}$/.test(code) &&
    crypto.timingSafeEqual(Buffer.from(hashOf(`${target}:${code}`)), Buffer.from(row.code_hash));
  // (and it works once: another request with it at the same time gets nothing)
  if (!good || !changed(await d.execute('DELETE FROM $__cms_member_code WHERE target = ? AND code_hash = ?', [target, row!.code_hash]))) {
    throw new MemberError(400, 'invalid', 'The code is wrong or too old.', field('code', 'format', { message: L('account.wrongCode', 'The code is wrong or too old') }));
  }
  codeRight(target);
  return signInWith(req, { provider: 'phone', subject: phone });
};
