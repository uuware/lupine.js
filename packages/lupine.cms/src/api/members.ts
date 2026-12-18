// Members: the accounts of visitors (CmsApi({ members: true })): they sign up with an email and a password, sign in, and
// pages, collections and flows know them (user: { id: 'm12', name, roles }). Editors give them roles (member, staff,
// admin …) in the designer (Members).
//
// A sign-in is a token: its hash is in $__cms_member_session, it lasts 30 days after it was last used. A browser keeps it
// in a cookie that scripts can't read (cms_member; the server renders the pages of a member with it); an app keeps the
// token the answer gives and sends it as "Authorization: Bearer <token>".

import crypto from 'crypto';
import { CryptoUtils, isHttpsRequest, ServerRequest } from 'lupine.api';
import { changed, db, now } from './db';
import type { CmsUser } from './route';
import { L } from '../shared/i18n';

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
  constructor(public status: number, public code: string, message: string, public errors?: { [field: string]: { error: string; params?: { [k: string]: unknown } } }) {
    super(message);
  }
}

export const COOKIE = 'cms_member';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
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
/** what pages, collections and flows know of a member */
export const userOf = (m: Member): CmsUser => ({ id: `m${m.id}`, name: m.name || m.email.split('@')[0], roles: m.roles, email: m.email });

const hashOf = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
const field = (name: string, error: string, params?: { [k: string]: unknown }) => ({ [name]: { error, ...(params ? { params } : {}) } });

// ---- tries: a wrong password, again and again, from one address or for one account: wait a while
// (an address: more, people of an office share one)
const tries = new Map<string, { at: number; n: number }>();
const TRIES = 8;
const ADDRESS_TRIES = 30;
const TRY_WINDOW = 15 * 60000;
const blocked = (key: string) => {
  const t = tries.get(key);
  return !!t && Date.now() - t.at < TRY_WINDOW && t.n >= (key.startsWith('ip:') ? ADDRESS_TRIES : TRIES);
};
const failed = (key: string) => {
  const nowMs = Date.now();
  if (tries.size > 5000) for (const [k, v] of tries) if (nowMs - v.at > TRY_WINDOW) tries.delete(k);
  const t = tries.get(key);
  if (!t || nowMs - t.at > TRY_WINDOW) tries.set(key, { at: nowMs, n: 1 });
  else t.n++;
};
const ipOf = (req: ServerRequest) => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
// a hash to check against when there is no such account (the answer takes as long as with one)
let dummy = '';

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
  const name = String(v ?? '').trim();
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
export const login = async (req: ServerRequest, input: { [k: string]: unknown }) => {
  const email = String(input.email ?? '').trim().toLowerCase();
  const password = typeof input.password === 'string' ? input.password : '';
  if (!email) throw new MemberError(400, 'invalid', 'The email is missing.', field('email', 'required'));
  if (!password) throw new MemberError(400, 'invalid', 'The password is missing.', field('password', 'required'));
  const ipKey = `ip:${ipOf(req)}`;
  const emailKey = `email:${email}`;
  if (blocked(ipKey) || blocked(emailKey)) throw new MemberError(429, 'too_many', 'Too many tries. Wait a few minutes.');
  const d = await db();
  const r = await d.selectOneRow<Row>('$__cms_member', undefined, { email });
  if (!dummy) dummy = await CryptoUtils.hashPasswordAsync(crypto.randomBytes(12).toString('hex'));
  const good = await CryptoUtils.verifyPasswordAsync(password, r?.password || dummy);
  if (!r || !good) {
    failed(ipKey);
    failed(emailKey);
    throw new MemberError(401, 'wrong_login', 'The email or the password is wrong.', field('password', 'format', { message: L('account.wrongLogin', 'The email or the password is wrong') }));
  }
  if (r.status === 'disabled') throw new MemberError(403, 'disabled', 'This account is switched off.');
  tries.delete(emailKey);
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
  if (!r || !(await CryptoUtils.verifyPasswordAsync(typeof input.old === 'string' ? input.old : '', r.password)))
    throw new MemberError(400, 'invalid', 'The password is wrong.', field('old', 'format', { message: L('account.wrongPassword', 'The password is wrong') }));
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
  const where = text ? "WHERE email LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\'" : '';
  const like = `%${text.replace(/[\\%_]/g, (m) => '\\' + m)}%`;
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
  if (set.status === 'disabled' || set.password) await d.execute('DELETE FROM $__cms_member_session WHERE member_id = ?', [id]);
  return shape({ ...r, ...(set as Partial<Row>) });
};

export const deleteMember = async (id: number) => {
  const d = await db();
  await d.execute('DELETE FROM $__cms_member_session WHERE member_id = ?', [id]);
  if (!changed(await d.execute('DELETE FROM $__cms_member WHERE id = ?', [id]))) throw new MemberError(404, 'no_member', 'No such member.');
};
