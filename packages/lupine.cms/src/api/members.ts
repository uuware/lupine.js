// Members: the accounts of visitors (CmsApi({ members: true })): they sign up with an email and a password, sign in, and
// pages, collections and flows know them (user: { id: 'm12', name, roles }). Editors give them roles (member, staff,
// admin …) in the designer (Members).
//
// A sign-in is a token: its hash is in $__cms_member_session, it lasts 30 days after it was last used. A browser keeps it
// in a cookie that scripts can't read (cms_member; the server renders the pages of a member with it); an app keeps the
// token the answer gives and sends it as "Authorization: Bearer <token>".

import crypto from 'crypto';
import { adminApiHelper, ApiHelper, AppAdminHookCheckLoginProps, CryptoUtils, getClientIp, ipLimitKey, isHttpsRequest, openTwoStep, sealTwoStep, secondStep, ServerRequest, sharedLimit, TwoStepStore } from 'lupine.api';
import { changed, db, now } from './db';
import { allCollections, table } from './collections';
import type { CmsUser } from './route';
import { likeOf } from '../shared/collections';
import { cmsText, L } from '../shared/i18n';
import { pickText } from '../shared/values';
import { checkSiteMail, siteMail } from './mail';
import { getSite } from './store';

export interface MemberOptions {
  /** visitors may sign up (default true); false: only editors add members */
  signup?: boolean;
  /** the roles of a new member (default ['member']) */
  roles?: string[];
  /** a sign-in lasts this many days after it was last used (default 30) */
  days?: number;
}

export interface Member {
  id: number;
  email: string;
  name: string;
  roles: string[];
  status: 'active' | 'disabled';
  created_at: string;
  last_login: string;
}

export class MemberError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public errors?: { [field: string]: { error: string; params?: { [k: string]: unknown } } },
    /** more of the answer ({ step }: the ticket of the second step) */
    public more?: { [k: string]: unknown }
  ) {
    super(message);
  }
}

export const COOKIE = 'cms_member';
// (no characters that mean something in a mail header: x<other@example.com>, a@b.c,d@e.f)
const EMAIL = /^[^\s@<>"',;:()[\]\\\p{C}]+(?:'[^\s@<>"',;:()[\]\\\p{C}]+)*@[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?)+$/u;
const ROLE = /^[a-z][a-z0-9_-]{0,29}$/;
const PASSWORD_MIN = 8;

let options: Required<MemberOptions> = { signup: true, roles: ['member'], days: 30 };
export const setMemberOptions = (o: MemberOptions) => {
  options = { signup: o.signup !== false, roles: (o.roles || ['member']).filter((r) => ROLE.test(r)), days: Math.max(1, Math.min(365, o.days || 30)) };
};
export const memberOptions = () => options;

type Row = { id: number; email: string; name: string; password: string; roles: string; status: string; created_at: string; last_login: string | null };
const shape = (r: Row): Member => ({
  id: Number(r.id),
  email: r.email,
  name: r.name,
  roles: rolesOf(r.roles),
  status: r.status === 'disabled' ? 'disabled' : 'active',
  created_at: r.created_at,
  last_login: r.last_login || '',
});
const rolesOf = (s: string) => (s || '').split(',').map((x) => x.trim()).filter(Boolean);
/**
 * A member who signed in with a phone, WeChat … has no email: a name of it is in its place (phone:+86…, wechat:…),
 * which is not an address (no mail goes there, and it is not shown as one).
 */
const PLACEHOLDER = /^[a-z]+:/;
export const realEmail = (email: string) => (PLACEHOLDER.test(email) ? '' : email);
/** what pages, collections and flows know of a member */
export const userOf = (m: Member): CmsUser => {
  const email = realEmail(m.email);
  const phone = m.email.startsWith('phone:') ? m.email.slice(6) : '';
  return { id: `m${m.id}`, name: m.name || (email ? email.split('@')[0] : phone ? `…${phone.slice(-4)}` : 'Member'), roles: m.roles, ...(email ? { email } : {}), ...(phone ? { phone } : {}) };
};

const hashOf = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
export const field = (name: string, error: string, params?: { [k: string]: unknown }) => ({ [name]: { error, ...(params ? { params } : {}) } });

// ---- tries: a wrong password, again and again: wait a while. 8 for one account from one address; 30 from one address
// (people of an office share one); 60 for one account from everywhere (an attacker with many addresses; more than one
// address needs, so that nobody can lock others out by typing wrong passwords for them). The last one isn't for an address
// where the account signed in lately: its owner gets in while others try. Counted over all workers of the server.
const TRIES = 8;
const ADDRESS_TRIES = 30;
const ACCOUNT_TRIES = 60;
const TRY_WINDOW = 15 * 60000;
// (the address as lupine.api knows it: a header of a proxy only from a trusted one, else a client could choose it; an
// IPv6 one by its /64)
const ipOf = (req: ServerRequest) => ipLimitKey(getClientIp(req as any));
/**
 * Before a password or a code is checked: the try is counted at once, so that many at the same time are no more than
 * one after the other. Then right() when it was right, undo() when it was neither, nothing when it was wrong.
 */
const beginTry = async (req: ServerRequest, account: string) => {
  const ip = ipOf(req);
  const pair = `pair:${account}|${ip}`;
  const counts: [string, number][] = [[`ip:${ip}`, ADDRESS_TRIES], [pair, TRIES]];
  if (!(await signedInHere(account, ip))) counts.push([`account:${account}`, ACCOUNT_TRIES]);
  const taken: string[] = [];
  const undo = () => taken.splice(0).forEach((k) => sharedLimit.undo(`try:${k}`));
  for (const [key, most] of counts) {
    if (await sharedLimit.over(`try:${key}`, most, TRY_WINDOW / 1000)) {
      undo();
      throw new MemberError(429, 'too_many', 'Too many tries. Wait a few minutes.');
    }
    taken.push(key);
  }
  return {
    undo,
    right: async () => {
      undo();
      sharedLimit.clear(`try:${pair}`);
      await noteSignedIn(account, ip);
    },
  };
};

// where an account signed in (30 days): a row of cms_member_code with the HMAC of both (no address can be read from it)
const HERE_DAYS = 30;
const hereOf = (account: string, ip: string) => `seen:${crypto.createHmac('sha256', process.env['CRYPTO_KEY'] || 'cms').update(`${account}|${ip}`).digest('hex')}`;
const signedInHere = async (account: string, ip: string) =>
  account.includes('@') && !!(await (await db()).select('SELECT target FROM $__cms_member_code WHERE target = ? AND expires_at > ?', [hereOf(account, ip), Date.now()])).length;
const noteSignedIn = async (account: string, ip: string) => {
  if (!account.includes('@')) return;
  const d = await db();
  const target = hereOf(account, ip);
  const until = Date.now() + HERE_DAYS * 86400000;
  if (changed(await d.execute('UPDATE $__cms_member_code SET expires_at = ? WHERE target = ?', [until, target]))) return;
  await d.execute("DELETE FROM $__cms_member_code WHERE target LIKE 'seen:%' AND expires_at < ?", [Date.now()]);
  await d.insertObject('$__cms_member_code', { target, code_hash: '', expires_at: until, tries: 0 }).catch(() => undefined);
};

/**
 * A code of 6 digits that can be sent again as it is while it is good: made from the secret of the server and the time it
 * ends, so it is kept nowhere. Asking again must not make a code useless that somebody is typing (anybody can ask).
 */
export const codeFor = (target: string, expiresAt: number) => {
  const key = process.env['CRYPTO_KEY'];
  if (!key) return String(crypto.randomInt(0, 1000000)).padStart(6, '0'); // no secret: another one each time
  const h = crypto.createHmac('sha256', key).update(`cms code|${target}|${expiresAt}`).digest();
  return String(h.readUInt32BE(0) % 1000000).padStart(6, '0');
};
/** wrong tries of a code: 5 from one address, 20 from all (sql), 100 a day for one account: guesses stay hopeless */
export const CODE_TRIES = 20;
export const codeTry = async (req: ServerRequest, target: string, codeHash: string) => {
  const ip = ipOf(req);
  return !(await sharedLimit.over(`code:${codeHash.slice(0, 24)}|${ip}`, 5, 1800)) && !(await sharedLimit.over(`code-day:${target}`, 100, 86400));
};
export const codeRight = (target: string) => sharedLimit.undo(`code-day:${target}`);
// a hash to check against when there is no such account (the answer takes as long as with one)
let dummy = '';

/**
 * The id a member has in the stores (RevenueCat's app user id): m12-<20 letters made with the secret of the server>. From
 * the number alone nobody makes it. Without CRYPTO_KEY: m12.
 */
const purchaseSign = (id: number, key: string) => crypto.createHmac('sha256', key).update(`cms purchase|${id}`).digest('hex').slice(0, 20);
export const purchaseIdOf = (id: number) => (process.env['CRYPTO_KEY'] ? `m${id}-${purchaseSign(id, process.env['CRYPTO_KEY'])}` : `m${id}`);
export const memberOfPurchaseId = (text: string): number | null => {
  const m = /^m(\d{1,15})-([0-9a-f]{20})$/.exec(text);
  if (!m) return null;
  const keys = [process.env['CRYPTO_KEY'], ...(process.env['CRYPTO_KEY_OLD'] || '').split(',')].map((k) => (k || '').trim()).filter(Boolean);
  return keys.some((k) => crypto.timingSafeEqual(Buffer.from(purchaseSign(Number(m[1]), k)), Buffer.from(m[2]))) ? Number(m[1]) : null;
};

// ---- sessions

const startSession = async (memberId: number): Promise<string> => {
  const d = await db();
  const token = crypto.randomBytes(32).toString('base64url');
  const at = now();
  await d.insertObject('$__cms_member_session', { token_hash: hashOf(token), member_id: memberId, created_at: at, last_seen: at, expires_at: Date.now() + options.days * 86400000 });
  return token;
};

/** the token of a request: the header of an app, or the cookie of a browser */
export const tokenOf = (req: ServerRequest): string => {
  const auth = String(req.headers.authorization || '');
  if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
  return String(req.locals?.cookies?.().get(COOKIE, '') || '');
};

const seen = new WeakMap<object, Promise<Member | null>>();
/** the member signed in with the request (one look a request), or null */
export const memberOf = (req: ServerRequest): Promise<Member | null> => {
  let p = seen.get(req);
  if (!p) {
    p = lookup(tokenOf(req));
    seen.set(req, p);
  }
  return p;
};
const lookup = async (token: string): Promise<Member | null> => {
  if (!token || token.length > 100) return null;
  const d = await db();
  const s = await d.selectOneRow<{ member_id: number; expires_at: number; last_seen: string }>('$__cms_member_session', ['member_id', 'expires_at', 'last_seen'], { token_hash: hashOf(token) });
  if (!s || Number(s.expires_at) < Date.now()) return null;
  const r = await d.selectOneRow<Row>('$__cms_member', undefined, { id: s.member_id });
  if (!r || r.status === 'disabled') return null;
  // used again: it lasts longer (written at most once an hour)
  if (Date.now() - Date.parse(s.last_seen) > 3600000)
    await d.execute('UPDATE $__cms_member_session SET last_seen = ?, expires_at = ? WHERE token_hash = ?', [now(), Date.now() + options.days * 86400000, hashOf(token)]).catch(() => undefined);
  return shape(r);
};
export const memberUser = async (req: ServerRequest): Promise<CmsUser | null> => {
  const m = await memberOf(req);
  return m ? userOf(m) : null;
};

const setCookie = (req: ServerRequest, token: string) =>
  req.locals.setCookie(COOKIE, token, { expireDays: token ? options.days : -1, path: '/', httpOnly: true, secure: isHttpsRequest(req), sameSite: 'lax' });

/** a new member ({ email, name, password: a hash or '' }): its id */
export const createMember = async (m: { email: string; name: string; password: string }): Promise<number> => {
  const d = await db();
  const at = now();
  await d.insertObject('$__cms_member', { email: m.email, name: m.name, password: m.password, roles: options.roles.join(','), status: 'active', created_at: at, last_login: at });
  const r = await d.selectOneRow<{ id: number }>('$__cms_member', ['id'], { email: m.email });
  return Number(r!.id);
};
export const memberById = async (id: number): Promise<Member | null> => {
  const r = await (await db()).selectOneRow<Row>('$__cms_member', undefined, { id });
  return r ? shape(r) : null;
};
/** adds and removes roles of a member (a purchase in an app, its end): the member's roles after, or null (no member) */
export const changeMemberRoles = async (id: number, add: string[], remove: string[] = []): Promise<string[] | null> => {
  const m = await memberById(id);
  if (!m) return null;
  const roles = [...new Set([...m.roles.filter((r) => !remove.includes(r)), ...add.filter((r) => ROLE.test(r))])];
  if (roles.join(',') !== m.roles.join(',')) await (await db()).execute('UPDATE $__cms_member SET roles = ? WHERE id = ?', [roles.join(','), id]);
  return roles;
};
/** signs a member in (one who signed in with another account; the second step, when it is on, is done): { user, token } */
export const signIn = async (req: ServerRequest, m: Member) => {
  if (m.status === 'disabled') throw new MemberError(403, 'disabled', 'This account is switched off.');
  await (await db()).execute('UPDATE $__cms_member SET last_login = ? WHERE id = ?', [now(), m.id]);
  const token = await startSession(m.id);
  setCookie(req, token);
  return { user: userOf(m), token };
};

// ---- two-step sign-in (a code of an authenticator app after the password): turned on in the admin (/admin › Account)
// by a member who signs in there; then every sign-in of theirs with the password asks for it (the site's too)

export const memberTwoStep: TwoStepStore = {
  get: async (user) => {
    const id = Number(String(user).replace(/^m/, ''));
    if (!id) return null;
    const r = await (await db()).selectOneRow<{ data: string }>('$__cms_member_two_step', ['data'], { member_id: id });
    return openTwoStep(r?.data);
  },
  set: async (user, t) => {
    const id = Number(String(user).replace(/^m/, ''));
    if (!id) return;
    const d = await db();
    if (!t) {
      await d.execute('DELETE FROM $__cms_member_two_step WHERE member_id = ?', [id]);
      return;
    }
    const data = sealTwoStep(t);
    if (!changed(await d.execute('UPDATE $__cms_member_two_step SET data = ?, updated_at = ? WHERE member_id = ?', [data, now(), id])))
      await d.insertObject('$__cms_member_two_step', { member_id: id, data, updated_at: now() });
  },
};

const STEP_MINUTES = 5;
/**
 * A member who signed in without the password (Apple, a phone …) and has the two-step sign-in on: no session yet, the
 * error two_step with a ticket ({ step }), which /member/two-step takes with the code. Nothing when it is off.
 */
export const askSecondStep = async (m: Member) => {
  if (m.status === 'disabled') throw new MemberError(403, 'disabled', 'This account is switched off.');
  if (!(await memberTwoStep.get(`m${m.id}`))) return;
  const d = await db();
  const step = crypto.randomBytes(24).toString('base64url');
  await d.execute("DELETE FROM $__cms_member_code WHERE target LIKE 'step:%' AND expires_at < ?", [Date.now()]);
  await d.insertObject('$__cms_member_code', { target: `step:${hashOf(step)}`, code_hash: String(m.id), expires_at: Date.now() + STEP_MINUTES * 60000, tries: 0 });
  throw new MemberError(401, 'two_step', 'Enter the code of the authenticator app.', field('code', 'required'), { step });
};

/** { step, code }: the second step of askSecondStep: { user, token } */
export const secondSignIn = async (req: ServerRequest, input: { [k: string]: unknown }) => {
  const step = typeof input.step === 'string' ? input.step : '';
  const target = `step:${hashOf(step)}`;
  const d = await db();
  const row = step ? await d.selectOneRow<{ code_hash: string; expires_at: number }>('$__cms_member_code', ['code_hash', 'expires_at'], { target }) : null;
  const m = row && Number(row.expires_at) > Date.now() ? await memberById(Number(row.code_hash)) : null;
  if (!m) throw new MemberError(401, 'too_late', 'Sign in again: it took too long.');
  await checkSecondStep(req, m.id, input.code, { step });
  // (once: another request with the ticket at the same time gets nothing)
  if (!changed(await d.execute('DELETE FROM $__cms_member_code WHERE target = ?', [target]))) throw new MemberError(401, 'too_late', 'Sign in again: it took too long.');
  return signIn(req, m);
};

/** the code of the authenticator app of a member who has it on: else an error (two_step: asked for; wrong_code) */
const checkSecondStep = async (req: ServerRequest, id: number, code: unknown, more?: { [k: string]: unknown }, name = 'code') => {
  const t = await beginTry(req, `step:${id}`);
  const second = await secondStep(memberTwoStep, `m${id}`, code);
  if (!second) return void (await t.right());
  if (second.code === 'two_step') t.undo();
  throw new MemberError(401, second.code, second.message, field(name, second.code === 'two_step' ? 'required' : 'format'), more);
};

/** what may tell a device of an account who took it: its sign-ins and its push notifications end */
const endDevices = async (id: number) => {
  const d = await db();
  await d.execute('DELETE FROM $__cms_member_session WHERE member_id = ?', [id]);
  await d.execute('DELETE FROM $__cms_push_device WHERE member_id = ?', [id]);
};

/**
 * An account whose email nobody showed to be theirs goes to the one who did (Apple or Google say so): the password, the
 * sign-ins and the devices of whoever made it end. (With the two-step sign-in on, that is still asked for.)
 */
export const takeOver = async (id: number, email: string) => {
  const d = await db();
  await d.execute("UPDATE $__cms_member SET password = '' WHERE id = ?", [id]);
  await d.execute('DELETE FROM $__cms_member_reset WHERE member_id = ?', [id]);
  await d.execute('DELETE FROM $__cms_member_identity WHERE member_id = ?', [id]);
  await endDevices(id);
  await markEmailShown(id, email);
};

// ---- what visitors do

const checkEmail = (v: unknown): string => {
  const email = String(v ?? '').trim().toLowerCase();
  if (!email) throw new MemberError(400, 'invalid', 'The email is missing.', field('email', 'required'));
  if (email.length > 200 || !EMAIL.test(email)) throw new MemberError(400, 'invalid', 'Not an email address.', field('email', 'email'));
  return email;
};
const checkPassword = (v: unknown, name = 'password'): string => {
  const p = typeof v === 'string' ? v : '';
  if (!p) throw new MemberError(400, 'invalid', 'The password is missing.', field(name, 'required'));
  if (p.length < PASSWORD_MIN) throw new MemberError(400, 'invalid', 'The password is too short.', field(name, 'too_short', { min: PASSWORD_MIN }));
  if (p.length > 200) throw new MemberError(400, 'invalid', 'The password is too long.', field(name, 'too_long', { max: 200 }));
  return p;
};
const checkName = (v: unknown): string => {
  // (no characters that are not seen, or that turn the text around: a name that looks like another one)
  const name = String(v ?? '').replace(/[\p{Cc}\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]+/gu, ' ').trim();
  if (name.length > 60) throw new MemberError(400, 'invalid', 'The name is too long.', field('name', 'too_long', { max: 60 }));
  return name;
};

/** a new account (signed in at once): { user, token } */
export const register = async (req: ServerRequest, input: { [k: string]: unknown }) => {
  if (!options.signup) throw new MemberError(403, 'no_signup', 'Signing up is closed.');
  const email = checkEmail(input.email);
  const password = checkPassword(input.password);
  if (input.password2 !== undefined && input.password2 !== input.password) throw new MemberError(400, 'invalid', 'The passwords are not the same.', field('password2', 'same'));
  const name = checkName(input.name);
  const d = await db();
  if (await d.selectOneRow('$__cms_member', ['id'], { email })) throw new MemberError(409, 'invalid', 'There is an account with this email.', field('email', 'unique'));
  const at = now();
  try {
    await d.insertObject('$__cms_member', { email, name, password: await CryptoUtils.hashPasswordAsync(password), roles: options.roles.join(','), status: 'active', created_at: at, last_login: at });
  } catch {
    throw new MemberError(409, 'invalid', 'There is an account with this email.', field('email', 'unique'));
  }
  const r = await d.selectOneRow<Row>('$__cms_member', undefined, { email });
  const m = shape(r!);
  const token = await startSession(m.id);
  setCookie(req, token);
  return { user: userOf(m), token };
};

/** { user, token } */
/** only: the account may sign in here (the admin: members with the role admin), checked after the password */
export const login = async (req: ServerRequest, input: { [k: string]: unknown }, only?: (u: CmsUser) => boolean) => {
  const email = String(input.email ?? '').trim().toLowerCase();
  const password = typeof input.password === 'string' ? input.password : '';
  if (!email) throw new MemberError(400, 'invalid', 'The email is missing.', field('email', 'required'));
  if (!password) throw new MemberError(400, 'invalid', 'The password is missing.', field('password', 'required'));
  const attempt = await beginTry(req, email);
  const d = await db();
  const r = await d.selectOneRow<Row>('$__cms_member', undefined, { email });
  if (!dummy) dummy = await CryptoUtils.hashPasswordAsync(crypto.randomBytes(12).toString('hex'));
  const good = await CryptoUtils.verifyPasswordAsync(password, r?.password || dummy);
  if (!r || !good) {
    throw new MemberError(401, 'wrong_login', 'The email or the password is wrong.', field('password', 'format', { message: L('account.wrongLogin', 'The email or the password is wrong') }));
  }
  if (r.status === 'disabled') throw new MemberError(403, 'disabled', 'This account is switched off.');
  if (only && !only(userOf(shape(r)))) throw new MemberError(403, 'not_allowed', 'This account may not sign in here.');
  // the code of the authenticator app, when it is on ({ code }): asked for, or wrong (a failed try)
  const second = await secondStep(memberTwoStep, `m${r.id}`, input.code);
  if (second) {
    if (second.code === 'two_step') attempt.undo();
    throw new MemberError(401, second.code, second.message, field('code', second.code === 'two_step' ? 'required' : 'format'));
  }
  await attempt.right();
  await d.execute('UPDATE $__cms_member SET last_login = ? WHERE id = ?', [now(), r.id]);
  const token = await startSession(Number(r.id));
  setCookie(req, token);
  return { user: userOf(shape(r)), token };
};

export const logout = async (req: ServerRequest) => {
  const token = tokenOf(req);
  if (token) await (await db()).execute('DELETE FROM $__cms_member_session WHERE token_hash = ?', [hashOf(token)]);
  setCookie(req, '');
};

/** a new password ({ old, password }): the other sign-ins end */
export const changePassword = async (req: ServerRequest, input: { [k: string]: unknown }) => {
  const m = await memberOf(req);
  if (!m) throw new MemberError(401, 'sign_in', 'Sign in first.');
  const d = await db();
  const r = await d.selectOneRow<Row>('$__cms_member', ['password'], { id: m.id });
  // (an account without a password, signed in with Apple, a phone …: sets one without the old one)
  const attempt = await beginTry(req, `member:${m.id}`);
  if (!r || (r.password && !(await CryptoUtils.verifyPasswordAsync(typeof input.old === 'string' ? input.old : '', r.password))))
    throw new MemberError(400, 'invalid', 'The password is wrong.', field('old', 'format', { message: L('account.wrongPassword', 'The password is wrong') }));
  await attempt.right();
  const password = checkPassword(input.password);
  if (input.password2 !== undefined && input.password2 !== input.password) throw new MemberError(400, 'invalid', 'The passwords are not the same.', field('password2', 'same'));
  await d.execute('UPDATE $__cms_member SET password = ? WHERE id = ?', [await CryptoUtils.hashPasswordAsync(password), m.id]);
  await d.execute('DELETE FROM $__cms_member_session WHERE member_id = ? AND token_hash <> ?', [m.id, hashOf(tokenOf(req))]);
  return { user: userOf(m) };
};

/** { name } */
export const saveProfile = async (req: ServerRequest, input: { [k: string]: unknown }) => {
  const m = await memberOf(req);
  if (!m) throw new MemberError(401, 'sign_in', 'Sign in first.');
  const name = checkName(input.name);
  await (await db()).execute('UPDATE $__cms_member SET name = ? WHERE id = ?', [name, m.id]);
  return { user: userOf({ ...m, name }) };
};

// ---- editors

/** { items, total }: by email or name (q), the newest first */
export const listMembers = async (q: { q?: string; offset?: number; limit?: number }) => {
  const d = await db();
  const limit = Math.min(Math.max(Math.floor(Number(q.limit) || 50), 1), 200);
  const offset = Math.max(Math.floor(Number(q.offset) || 0), 0);
  const text = String(q.q || '').trim().slice(0, 100);
  const where = text ? "WHERE email LIKE ? ESCAPE '!' OR name LIKE ? ESCAPE '!'" : '';
  const like = `%${likeOf(text)}%`;
  const params = text ? [like, like] : [];
  const rows = await d.select<Row>(`SELECT id, email, name, roles, status, created_at, last_login FROM $__cms_member ${where} ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`, params);
  const count = (await d.select<{ n: number }>(`SELECT COUNT(*) AS n FROM $__cms_member ${where}`, params))[0];
  return { items: rows.map((r) => shape({ ...r, password: '' })), total: Number(count?.n || 0) };
};

/** a new member ({ email, password, name, roles }) or a change ({ id, name, roles, status, password }) */
export const saveMember = async (input: { [k: string]: unknown }): Promise<Member> => {
  const d = await db();
  const roles = Array.isArray(input.roles) ? input.roles.map(String).map((x) => x.trim()).filter(Boolean) : undefined;
  if (roles && roles.some((r) => !ROLE.test(r))) throw new MemberError(400, 'invalid', 'A role has a-z, 0-9, _ and - (a letter first).', field('roles', 'format'));
  const id = Number(input.id) || 0;
  if (!id) {
    const email = checkEmail(input.email);
    const password = checkPassword(input.password);
    if (await d.selectOneRow('$__cms_member', ['id'], { email })) throw new MemberError(409, 'invalid', 'There is an account with this email.', field('email', 'unique'));
    await d.insertObject('$__cms_member', {
      email, name: checkName(input.name), password: await CryptoUtils.hashPasswordAsync(password), roles: (roles || options.roles).join(','), status: 'active', created_at: now(), last_login: '',
    });
    return shape((await d.selectOneRow<Row>('$__cms_member', undefined, { email }))!);
  }
  const r = await d.selectOneRow<Row>('$__cms_member', undefined, { id });
  if (!r) throw new MemberError(404, 'no_member', 'No such member.');
  const set: { [k: string]: unknown } = {};
  if (input.name !== undefined) set.name = checkName(input.name);
  if (roles) set.roles = roles.join(',');
  if (input.status === 'active' || input.status === 'disabled') set.status = input.status;
  if (typeof input.password === 'string' && input.password) set.password = await CryptoUtils.hashPasswordAsync(checkPassword(input.password));
  const keys = Object.keys(set);
  if (keys.length) await d.execute(`UPDATE $__cms_member SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...keys.map((k) => set[k]), id]);
  // switched off, or a new password: signed out everywhere
  if (set.status === 'disabled' || set.password) await endDevices(id);
  return shape({ ...r, ...(set as Partial<Row>) });
};

// ---- a forgotten password: a code by mail (6 digits, 15 minutes), then a new password with it. The answer to
// "send me a code" is the same whether there is such an account or not (and as quick: the mail goes after it).

const RESET_MINUTES = 15;
/** the answer of a forgotten password comes after a multiple of this */
const ANSWER_STEP_MS = 500;
/** asks for codes: so many for one email, more for one address, in 15 minutes */
const tooManyAsks = (key: string, max: number) => sharedLimit.over(`ask:${key}`, max, TRY_WINDOW / 1000);

// ---- an email shown to be the member's (a code sent to it, or a sign-in with Apple or Google that says so): a row
// of the identities (provider email). Only such an email links a sign-in with Apple or Google to the account; an
// account made with a password and an email that nobody checked never gets the sign-in of the email's owner.

/** the email is the member's (shown by a code or a provider); an email given to another member before is not theirs */
export const markEmailShown = async (memberId: number, email: string) => {
  const d = await db();
  const subject = email.toLowerCase().slice(0, 200);
  await d.execute("DELETE FROM $__cms_member_identity WHERE provider = 'email' AND (subject = ? OR member_id = ?)", [subject, memberId]);
  await d.insertObject('$__cms_member_identity', { provider: 'email', subject, member_id: memberId, created_at: now() });
};

/** the member has shown that this email is theirs (it is still their email) */
export const emailShown = async (memberId: number, email: string) =>
  !!(await (await db()).selectOneRow('$__cms_member_identity', ['member_id'], { provider: 'email', subject: email.toLowerCase().slice(0, 200), member_id: memberId }));

/** { email }: a code goes to the email if it has an account (the site must send mail: CMS_MAIL or CmsApi({ mail })) */
export const forgotPassword = async (req: ServerRequest, input: { [k: string]: unknown }, lang: string) => {
  const started = Date.now();
  const send = siteMail();
  if (!send) throw new MemberError(404, 'no_mail', "This site can't send mail.");
  const email = checkEmail(input.email);
  if ((await tooManyAsks(`ip:${ipOf(req)}`, 10)) || (await tooManyAsks(`email:${email}`, 3))) throw new MemberError(429, 'too_many', 'Too many codes asked for. Wait a few minutes.');
  const d = await db();
  const r = await d.selectOneRow<Row>('$__cms_member', ['id', 'status'], { email });
  // The mail goes out now, and the page hears at once when it doesn't. For an email without an account the mail server is
  // asked too (nothing is sent), and both answers take whole steps of time: they don't tell which accounts exist.
  let failed: any = null;
  if (r && r.status === 'active') {
    // the code of before while it is good (5 minutes left, tries left), else a new one
    const was = await d.selectOneRow<{ code_hash: string; expires_at: number; tries: number }>('$__cms_member_reset', ['code_hash', 'expires_at', 'tries'], { member_id: r.id });
    const old = was && Number(was.expires_at) > Date.now() + 5 * 60000 && Number(was.tries) < CODE_TRIES ? codeFor(`reset:${r.id}`, Number(was.expires_at)) : '';
    const again = !!old && hashOf(`${r.id}:${old}`) === was!.code_hash;
    const until = again ? Number(was!.expires_at) : Date.now() + RESET_MINUTES * 60000;
    const code = again ? old : codeFor(`reset:${r.id}`, until);
    if (!again) {
      await d.execute('DELETE FROM $__cms_member_reset WHERE member_id = ?', [r.id]);
      await d.insertObject('$__cms_member_reset', { member_id: r.id, code_hash: hashOf(`${r.id}:${code}`), expires_at: until, tries: 0 });
    }
    const site = await getSite().catch(() => null);
    const name = (typeof site?.name === 'string' ? site.name : site?.name ? pickText(site.name, lang, site.langs?.[0] || lang) : '') || String(req.headers.host || '').split(':')[0];
    const t = (key: string, english: string) => cmsText(key, english, lang, { code, site: name, minutes: Math.max(1, Math.round((until - Date.now()) / 60000)) });
    await send({
      to: [email],
      subject: t('account.codeSubject', '{code} is your code for {site}'),
      text: [t('account.codeLine', 'Your code to set a new password: {code}'), t('account.codeMinutes', 'It works for {minutes} minutes.'), t('account.codeNotYou', "If you didn't ask for it, nothing needs to be done.")].join('\n\n'),
    }).catch((e) => (failed = e));
    // (no code that nobody got)
    if (failed && !again) await d.execute('DELETE FROM $__cms_member_reset WHERE member_id = ?', [r.id]);
  } else await checkSiteMail().catch((e) => (failed = e));
  const took = Date.now() - started;
  await new Promise((done) => setTimeout(done, ANSWER_STEP_MS - (took % ANSWER_STEP_MS)));
  if (failed) {
    console.error(`cms mail to a member: ${failed.detail || failed.message || failed}`);
    throw new MemberError(500, 'mail_failed', 'The mail could not be sent. Try again later.');
  }
  return { email };
};

/**
 * { email, code, password, password2, second }: the new password; every sign-in ends, and this one starts: { user, token }.
 * second: the code of the authenticator app, asked for (two_step) when the member has it on; the code of the mail stays good.
 */
export const resetPassword = async (req: ServerRequest, input: { [k: string]: unknown }) => {
  const email = checkEmail(input.email);
  const code = String(input.code ?? '').replace(/\s+/g, '');
  const password = checkPassword(input.password);
  if (input.password2 !== undefined && input.password2 !== input.password) throw new MemberError(400, 'invalid', 'The passwords are not the same.', field('password2', 'same'));
  const attempt = await beginTry(req, email);
  const d = await db();
  const r = await d.selectOneRow<Row>('$__cms_member', undefined, { email });
  // (the try is counted in the same step that asks if one is left: many at the same time are no more than CODE_TRIES)
  const now1 = r && (await d.selectOneRow<{ code_hash: string }>('$__cms_member_reset', ['code_hash'], { member_id: r.id }));
  const left = !!r && !!now1 && (await codeTry(req, `reset:${r.id}`, now1.code_hash)) && changed(await d.execute('UPDATE $__cms_member_reset SET tries = tries + 1 WHERE member_id = ? AND tries < ? AND expires_at > ?', [r.id, CODE_TRIES, Date.now()]));
  const reset = r && left ? await d.selectOneRow<{ code_hash: string }>('$__cms_member_reset', ['code_hash'], { member_id: r.id }) : null;
  const want = Buffer.from(String(reset?.code_hash || '').padEnd(64, '0'));
  const good = !!reset && /^\d{6}$/.test(code) && crypto.timingSafeEqual(Buffer.from(hashOf(`${r!.id}:${code}`)), want);
  if (!r || !good) {
    throw new MemberError(400, 'invalid', 'The code is wrong or too old.', field('code', 'format', { message: L('account.wrongCode', 'The code is wrong or too old') }));
  }
  if (r.status === 'disabled') throw new MemberError(403, 'disabled', 'This account is switched off.');
  codeRight(`reset:${r.id}`);
  await attempt.right();
  // the mail is not enough for a member who has the two-step sign-in on (this try of the code is given back)
  await d.execute('UPDATE $__cms_member_reset SET tries = tries - 1 WHERE member_id = ?', [r.id]);
  await checkSecondStep(req, Number(r.id), input.second, undefined, 'second');
  if (!changed(await d.execute('DELETE FROM $__cms_member_reset WHERE member_id = ? AND code_hash = ?', [r.id, reset.code_hash])))
    throw new MemberError(400, 'invalid', 'The code is wrong or too old.', field('code', 'format', { message: L('account.wrongCode', 'The code is wrong or too old') }));
  await d.execute('UPDATE $__cms_member SET password = ?, last_login = ? WHERE id = ?', [await CryptoUtils.hashPasswordAsync(password), now(), r.id]);
  await endDevices(Number(r.id));
  // the code came to the email: it is theirs
  await markEmailShown(Number(r.id), email);
  const token = await startSession(Number(r.id));
  setCookie(req, token);
  return { user: userOf(shape(r)), token };
};

// ---- a deleted account: by the member (the stores want it in the app) or by an editor

type MemberDeletedHook = (member: { id: number; user: string; email: string }) => Promise<void> | void;
const deletedHooks: MemberDeletedHook[] = [];
/** the app's own data of a member, when the account is deleted (before the member's row goes; an error stops it) */
export const onMemberDeleted = (fn: MemberDeletedHook) => void deletedHooks.push(fn);

/**
 * All of a member: sign-ins, codes, notices, comments (the answers to them go one up), payments and the records of
 * collections kept without them (created_by, updated_by empty) or deleted (memberDeleted: 'delete'), the app's data
 * (onMemberDeleted), the account. The history of records stays (what was done, by a name).
 */
export const deleteMember = async (id: number) => {
  const d = await db();
  const r = await d.selectOneRow<Row>('$__cms_member', ['id', 'email'], { id });
  if (!r) throw new MemberError(404, 'no_member', 'No such member.');
  const user = `m${id}`;
  for (const fn of deletedHooks) await fn({ id, user, email: r.email });
  for (const def of (await allCollections()).values()) {
    const t = table(def.name);
    if (def.memberDeleted === 'delete') await d.execute(`DELETE FROM ${t} WHERE created_by = ?`, [user]);
    else await d.execute(`UPDATE ${t} SET created_by = NULL WHERE created_by = ?`, [user]);
    await d.execute(`UPDATE ${t} SET updated_by = NULL WHERE updated_by = ?`, [user]);
  }
  for (const c of await d.select<{ id: number; parent_id: number | null }>('SELECT id, parent_id FROM $__cms_comment WHERE member_id = ?', [user])) {
    await d.execute('UPDATE $__cms_comment SET parent_id = ? WHERE parent_id = ?', [c.parent_id ?? null, c.id]);
    await d.execute('DELETE FROM $__cms_comment WHERE id = ?', [c.id]);
  }
  await d.execute('DELETE FROM $__cms_notice WHERE member_id = ?', [user]);
  await d.execute('UPDATE $__cms_payment SET member_id = NULL WHERE member_id = ?', [user]);
  await d.execute('DELETE FROM $__cms_member_reset WHERE member_id = ?', [id]);
  await d.execute('DELETE FROM $__cms_member_identity WHERE member_id = ?', [id]);
  await d.execute('DELETE FROM $__cms_member_two_step WHERE member_id = ?', [id]);
  await d.execute('DELETE FROM $__cms_push_device WHERE member_id = ?', [id]);
  if (r.email.startsWith('phone:')) await d.execute('DELETE FROM $__cms_member_code WHERE target = ?', [r.email]);
  await d.execute('DELETE FROM $__cms_member_session WHERE member_id = ?', [id]);
  if (!changed(await d.execute('DELETE FROM $__cms_member WHERE id = ?', [id]))) throw new MemberError(404, 'no_member', 'No such member.');
};

/** a sign-in this recent says it is them (an account without a password: signed in with Apple, Google …) */
const RECENT = 10 * 60000;

/** the member deletes their own account ({ password }); signed out at once */
export const deleteOwnAccount = async (req: ServerRequest, input: { [k: string]: unknown }) => {
  const m = await memberOf(req);
  if (!m) throw new MemberError(401, 'sign_in', 'Sign in first.');
  const attempt = await beginTry(req, `member:${m.id}`);
  const d = await db();
  const r = await d.selectOneRow<{ password: string }>('$__cms_member', ['password'], { id: m.id });
  if (r?.password) {
    if (!(await CryptoUtils.verifyPasswordAsync(typeof input.password === 'string' ? input.password : '', r.password))) {
      throw new MemberError(400, 'invalid', 'The password is wrong.', field('password', 'format', { message: L('account.wrongPassword', 'The password is wrong') }));
    }
  } else {
    const s = await d.selectOneRow<{ created_at: string }>('$__cms_member_session', ['created_at'], { token_hash: hashOf(tokenOf(req)) });
    if (!s || Date.now() - Date.parse(s.created_at) > RECENT) attempt.undo();
    if (!s || Date.now() - Date.parse(s.created_at) > RECENT) throw new MemberError(403, 'sign_in_again', 'Sign in again, then delete the account.');
  }
  await attempt.right();
  await deleteMember(m.id);
  setCookie(req, '');
  return {};
};

// ---- members in the admin of lupine.api: an editor gives a member the role admin (Members), and they sign in at
// /admin with their email and password, as the app's admin (the pages of Manage, the designer). The sign-in is the
// member's (the cookie cms_member): the site knows them too.

const MEMBER_ADMIN = Symbol('cms member admin');
/** what lupine.api's admin knows of a member who is an admin (user.admin '1': the admin pages let them in) */
const adminAnswer = (u: CmsUser) => ({ id: u.id, name: u.name, nickname: u.name, u: u.email || u.name, t: 'member', admin: '1' });

/**
 * Members with one of these roles (default: admin) sign in to the admin (/admin) with their email and password. It
 * goes after the app's own hooks (ADMIN_USER of .env): those are asked first.
 */
export const useMemberAdmins = (roles: string[] = ['admin']) => {
  const prevCheck = adminApiHelper.getAppAdminHookCheckLogin();
  if ((prevCheck as any)?.[MEMBER_ADMIN]) return;
  const prevLogout = adminApiHelper.getAppAdminHookLogout();
  const isAdmin = (u: CmsUser) => (u.roles || []).some((r) => roles.includes(r));
  const check: AppAdminHookCheckLoginProps = async (req, res, username, password, send) => {
    const before = prevCheck ? await prevCheck(req, res, username, password, send) : false;
    if (before) return before;
    if (!username || !password) {
      // the session check of every call of the admin: nothing is sent
      const u = await memberUser(req);
      return u && isAdmin(u) ? adminAnswer(u) : false;
    }
    try {
      // (the code of the two-step sign-in: c of the admin's sign-in)
      const r = await login(req, { email: username, password, code: (req.locals.json?.() as any)?.c }, isAdmin);
      if (send) ApiHelper.sendJson(req, res, { status: 'ok', message: 'Signed in.', appLogin: 1, user: adminAnswer(r.user) } as any);
      return true;
    } catch (e) {
      // the password was right: the admin asks for the code
      if (e instanceof MemberError && (e.code === 'two_step' || e.code === 'wrong_code')) {
        if (send) ApiHelper.sendJson(req, res, { status: 'error', code: e.code, message: e.message } as any);
        // (no sign-in: the failed tries of the client stay counted, and a wrong code is one)
        return e.code === 'two_step' ? 'answered' : 'failed';
      }
      return false;
    }
  };
  (check as any)[MEMBER_ADMIN] = true;
  adminApiHelper.setAppAdminHookCheckLogin(check);
  adminApiHelper.setTwoStepStore(memberTwoStep);
  const prevOthers = adminApiHelper.getAppAdminHookEndOthers();
  adminApiHelper.setAppAdminHookEndOthers(async (req, res) => {
    if (prevOthers && (await prevOthers(req, res))) return true;
    const m = await memberOf(req);
    if (!m) return false;
    await (await db()).execute('DELETE FROM $__cms_member_session WHERE member_id = ? AND token_hash <> ?', [m.id, hashOf(tokenOf(req))]);
    return true;
  });
  adminApiHelper.setAppAdminHookLogout(async (req, res) => {
    if (prevLogout) await prevLogout(req, res);
    await logout(req).catch(() => undefined);
  });
};
