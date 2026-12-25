// Two-step sign-in of the admin (/admin): a code of an authenticator app after the password. Each person turns it on
// for themselves (Two-step sign-in page): a secret as a QR code, one code to confirm, 10 backup codes shown once.
//
// Where it is kept: the dev admin's in lupine.api's own storage (encrypted with DEV_CRYPTO_KEY), or in the .env:
// DEV_ADMIN_TOTP=<the secret in base32> (servers in several pods share the .env, not the storage), DEV_ADMIN_TOTP=off
// (turned off: the way back for a lost phone, with the .env of the server). An app admin's (the members of lupine.cms)
// where the app keeps it: adminApiHelper.setTwoStepStore.
import { ServerResponse } from 'http';
import { apiStorage, ApiHelper, ApiRouter, CryptoUtils, IApiBase, ServerRequest } from 'lupine.api';
import { adminApiHelper, loginGuard } from './admin-api-helper';
import { sharedLimit } from '../api/shared-limit';
import { endOtherSessions } from './admin-auth';
import { adminAudit } from './admin-audit';
import { DEV_ADMIN_CRYPTO_KEY_NAME, DEV_ADMIN_USER_KEY_NAME } from '../lib/utils/dev-session';
import { checkTwoStep, newBackupCodes, newTotpSecret, otpauthUrl, TwoStep, verifyTotp } from '../lib/utils/totp';

/** the state of a person (the key: 'dev' for the dev admin, the id of an app admin), and one being set up */
export interface TwoStepStore {
  get(user: string): Promise<TwoStep | null>;
  /** null: turned off */
  set(user: string, t: TwoStep | null): Promise<void>;
}

/** a state as text for a store: encrypted with DEV_CRYPTO_KEY (a copy of the database doesn't give the secrets) */
export const sealTwoStep = (t: TwoStep | null): string => {
  if (!t) return '';
  const key = process.env[DEV_ADMIN_CRYPTO_KEY_NAME];
  const json = JSON.stringify(t);
  return key ? 'enc:' + CryptoUtils.encrypt(json, key) : json;
};
export const openTwoStep = (s: string | null | undefined): TwoStep | null => {
  if (!s) return null;
  try {
    const json = s.startsWith('enc:') ? CryptoUtils.decrypt(s.slice(4), process.env[DEV_ADMIN_CRYPTO_KEY_NAME] || '') : s;
    const t = JSON.parse(json);
    return t && typeof t.secret === 'string' ? t : null;
  } catch {
    return null;
  }
};

const STORAGE_KEY = 'devadmin-two-step';
const devStore: TwoStepStore = {
  get: async () => {
    const env = (process.env['DEV_ADMIN_TOTP'] || '').trim();
    if (env.toLowerCase() === 'off') return null;
    if (env) return { secret: env, backups: [], at: '' };
    return openTwoStep(await apiStorage.getApi(STORAGE_KEY));
  },
  set: async (_user, t) => {
    if ((process.env['DEV_ADMIN_TOTP'] || '').trim()) return; // (used codes: takeCode)
    await apiStorage.setApi(STORAGE_KEY, sealTwoStep(t));
  },
};
/** the dev admin's: in the .env or the storage */
export const devAdminTwoStep = devStore;

/** the state after a right code of t, or null. A code works once, also when two requests bring it to two workers */
const takeCode = async (user: string, t: TwoStep, code: string): Promise<TwoStep | null> => {
  const next = checkTwoStep(t, code);
  if (!next || !(await sharedLimit.once(`two-step:${user}:${CryptoUtils.sha256(code.toLowerCase().replace(/[\s-]/g, ''))}`, 180))) return null;
  return next;
};

// the ones being set up (a secret not confirmed yet), for 10 minutes; for all workers, encrypted
const PENDING_SECONDS = 600;
const setPending = (key: string, secret?: string) =>
  apiStorage.setTemp(`two-step-pending:${key}`, secret && CryptoUtils.encrypt(secret, process.env[DEV_ADMIN_CRYPTO_KEY_NAME] || ''), PENDING_SECONDS);
const getPending = async (key: string): Promise<string> => {
  try {
    return CryptoUtils.decrypt((await apiStorage.getTemp(`two-step-pending:${key}`)) || '', process.env[DEV_ADMIN_CRYPTO_KEY_NAME] || '');
  } catch {
    return '';
  }
};

/** who is signed in to the admin, and their store; null: nobody, or an app admin without a store */
const whoOf = async (req: ServerRequest, res: ServerResponse): Promise<{ user: string; name: string; store: TwoStepStore } | null> => {
  const level = await adminApiHelper.getLoginLevel(req, res);
  if (level.isDevAdmin) return { user: 'dev', name: process.env[DEV_ADMIN_USER_KEY_NAME] || 'admin', store: devStore };
  const store = adminApiHelper.getTwoStepStore();
  const id = level.appUser?.id;
  if (level.isAppLogin && store && typeof id === 'string' && id) return { user: id, name: String(level.appUser?.u || level.appUser?.name || id), store };
  return null;
};
// the id of an app admin may be 'dev' too
const pendingKey = (w: { user: string; store: TwoStepStore }) => `${w.store === devStore ? 'dev' : 'app'}:${w.user}`;

const issuer = (req: ServerRequest) => String(req.headers.host || 'lupine').split(':')[0];

export class AdminTwoStep implements IApiBase {
  protected router = new ApiRouter();
  constructor() {
    this.router.use('/status', this.status.bind(this));
    this.router.post('/start', this.start.bind(this));
    this.router.post('/confirm', this.confirm.bind(this));
    this.router.post('/off', this.off.bind(this));
    this.router.post('/end-others', this.endOthers.bind(this));
  }
  public getRouter() {
    return this.router;
  }

  private async who(req: ServerRequest, res: ServerResponse) {
    const w = await whoOf(req, res);
    if (!w) ApiHelper.sendJson(req, res, { status: 'error', message: 'Sign in to the admin first (an account that may have it).' });
    return w;
  }

  async status(req: ServerRequest, res: ServerResponse) {
    const w = await this.who(req, res);
    if (!w) return true;
    const t = await w.store.get(w.user);
    const fromEnv = w.store === devStore && !!(process.env['DEV_ADMIN_TOTP'] || '').trim();
    ApiHelper.sendJson(req, res, { status: 'ok', on: !!t, backupsLeft: t ? t.backups.length : 0, fromEnv, since: t?.at || '' });
    return true;
  }

  /** the code sent is a right one of the state (kept as used); else the answer is sent. Wrong ones count as failed logins */
  private async checked(req: ServerRequest, res: ServerResponse, user: string, check: (code: string) => Promise<boolean>): Promise<boolean> {
    const who = `two-step:${user}`;
    if (!(await loginGuard.begin(req, who))) {
      loginGuard.sendLocked(req, res);
      return false;
    }
    if (await check(String((req.locals.json() as any)?.code || ''))) {
      loginGuard.clear(req, who);
      return true;
    }
    ApiHelper.sendJson(req, res, { status: 'error', code: 'wrong_code', message: 'The code is wrong. Check the time of the phone.' });
    return false;
  }

  private fromEnv(w: { store: TwoStepStore }, req: ServerRequest, res: ServerResponse): boolean {
    if (w.store !== devStore || !(process.env['DEV_ADMIN_TOTP'] || '').trim()) return false;
    ApiHelper.sendJson(req, res, { status: 'error', code: 'from_env', message: 'It is set in the .env (DEV_ADMIN_TOTP): change it there.' });
    return true;
  }

  /**
   * A new secret to scan: { secret, url } (on after confirm). While it is on, another phone takes its place only with a
   * code of the one now ({ code }): a session left open is not enough.
   */
  async start(req: ServerRequest, res: ServerResponse) {
    const w = await this.who(req, res);
    if (!w || this.fromEnv(w, req, res)) return true;
    const now = await w.store.get(w.user);
    if (now) {
      const ok = await this.checked(req, res, w.user, async (code) => {
        const next = await takeCode(w.user, now, code);
        if (next) await w.store.set(w.user, next);
        return !!next;
      });
      if (!ok) return true;
    }
    const secret = newTotpSecret();
    setPending(pendingKey(w), secret);
    ApiHelper.sendJson(req, res, { status: 'ok', secret, url: otpauthUrl(issuer(req), w.name, secret) });
    return true;
  }

  /** { code }: the secret being set up works: on, and the backup codes (shown once) */
  async confirm(req: ServerRequest, res: ServerResponse) {
    const w = await this.who(req, res);
    if (!w) return true;
    const secret = await getPending(pendingKey(w));
    if (!secret) {
      ApiHelper.sendJson(req, res, { status: 'error', code: 'expired', message: 'Start again: the QR code is too old.' });
      return true;
    }
    let step: number | null = null;
    if (!(await this.checked(req, res, w.user, async (code) => (step = verifyTotp(secret, code)) !== null))) return true;
    setPending(pendingKey(w));
    const { codes, hashes } = newBackupCodes();
    await w.store.set(w.user, { secret, backups: hashes, last: step!, at: new Date().toISOString() });
    // who was signed in before, elsewhere, signs in again (with the code)
    await endOtherSessions(req, res);
    await adminAudit(req, 'two-step.on', undefined, w.name);
    ApiHelper.sendJson(req, res, { status: 'ok', backupCodes: codes });
    return true;
  }

  /** { code }: a code of the app (or a backup code) turns it off */
  async off(req: ServerRequest, res: ServerResponse) {
    const w = await this.who(req, res);
    if (!w) return true;
    const t = await w.store.get(w.user);
    if (!t) {
      ApiHelper.sendJson(req, res, { status: 'ok' });
      return true;
    }
    if (this.fromEnv(w, req, res)) return true;
    if (!(await this.checked(req, res, w.user, async (code) => !!(await takeCode(w.user, t, code))))) return true;
    await w.store.set(w.user, null);
    await endOtherSessions(req, res);
    await adminAudit(req, 'two-step.off', undefined, w.name);
    ApiHelper.sendJson(req, res, { status: 'ok' });
    return true;
  }

  /** the sessions of this person on other devices end (each admin their own) */
  async endOthers(req: ServerRequest, res: ServerResponse) {
    const level = await adminApiHelper.getLoginLevel(req, res);
    if (!level.isLogin || !(await endOtherSessions(req, res))) {
      ApiHelper.sendJson(req, res, { status: 'error', message: level.isLogin ? 'This app has no such list of sessions.' : 'Sign in to the admin first.' });
      return true;
    }
    await adminAudit(req, 'sessions.end-others', undefined, level.isDevAdmin ? undefined : String(level.appUser?.u || level.appUser?.name || level.appUser?.id || 'admin'));
    ApiHelper.sendJson(req, res, { status: 'ok' });
    return true;
  }
}

/**
 * The second step of a sign-in whose password was right: null when it may go on (off, or a right code: kept), else
 * the answer to send ({ code: 'two_step' }: ask for the code; 'wrong_code').
 */
export const secondStep = async (store: TwoStepStore, user: string, code: unknown): Promise<null | { status: 'error'; code: 'two_step' | 'wrong_code'; message: string }> => {
  const t = await store.get(user);
  if (!t) return null;
  const c = typeof code === 'string' ? code.trim() : '';
  if (!c) return { status: 'error', code: 'two_step', message: 'Enter the code of the authenticator app.' };
  const next = await takeCode(user, t, c);
  if (!next) return { status: 'error', code: 'wrong_code', message: 'The code is wrong.' };
  await store.set(user, next);
  return null;
};
