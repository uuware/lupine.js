import * as fs from 'fs/promises';
import { backupEnv, targetSecret } from 'lupine.api';

/** a storage added in the admin (Cloud storage): its name (id) and label; nothing of it comes from the .env then */
export type TargetName = { name?: string; label?: string };
/** the settings of the .env, not for a storage of the admin */
export const envFor = (o: TargetName) => (key: string) => (o.name ? '' : backupEnv(key));

// What the targets of the backups share: parts of a file, errors of a service, the tokens of an account (OAuth).

export const CHUNK = 320 * 1024 * 100; // 32,768,000: a multiple of 320 KB (OneDrive) and of 256 KB (Google Drive)

/** the parts of a file, one after the other */
export async function* fileParts(file: string, size: number, chunk = CHUNK) {
  const h = await fs.open(file, 'r');
  try {
    for (let start = 0; start < size || (start === 0 && size === 0); start += chunk) {
      const len = Math.min(chunk, size - start);
      const b = Buffer.alloc(len);
      const { bytesRead } = await h.read(b, 0, len, start);
      if (bytesRead !== len) throw new Error('The file changed while it was sent');
      yield { start, end: start + len, data: b, last: start + len >= size };
      if (size === 0) break;
    }
  } finally {
    await h.close();
  }
}

/** an Error with the message of a service's answer (error_description, error_summary, message), else its start */
export const failure = async (name: string, res: Response | null) => {
  if (!res) return new Error(`${name}: network error`);
  const body = await res.text().catch(() => '');
  const m = /"(?:error_description|error_summary|message)"\s*:\s*"([^"]*)"/.exec(body);
  return new Error(`${name}: ${res.status} ${m ? m[1] : body.slice(0, 200)}`);
};

export const bytesOf = (b: Buffer) => new Uint8Array(b.buffer as ArrayBuffer, b.byteOffset, b.length);

export type OAuthApp = {
  /** the target's name: its key is kept as the secret of it */
  name: string;
  label: string;
  authUrl: string;
  tokenUrl: string;
  scope?: string;
  /** more of the address to sign in at */
  authParams?: Record<string, string>;
  clientId: () => string;
  clientSecret: () => string;
  /** the env key of a refresh token given by hand (instead of connecting) */
  refreshEnv: string;
  env: (key: string) => string;
  /** the name of the account (its address), asked once when it is connected */
  whoami?: (request: (url: string, init?: RequestInit, timeout?: number) => Promise<Response>) => Promise<string>;
  /** the env key of the id, for the message when it is missing */
  idEnv: string;
};

/**
 * The tokens of an account: the admin connects (Backups › Connect: the address of authorizeUrl, the code comes back
 * to exchange), the refresh token is kept encrypted (targetSecret); access tokens come from it when needed. Some
 * services give a new refresh token with each (OneDrive): it is kept.
 */
export const oauthAccount = (app: OAuthApp) => {
  let access = '';
  let until = 0;
  let of = ''; // the refresh token that it came from (another process may have connected another account)
  const refreshToken = async (): Promise<string> => (await targetSecret.get(app.name))?.refreshToken || app.env(app.refreshEnv);
  const token = async (fresh = false): Promise<string> => {
    const refresh = await refreshToken();
    if (access && !fresh && of === refresh && Date.now() < until) return access;
    if (!refresh) throw new Error(`${app.label}: not connected`);
    const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: app.clientId() });
    if (app.clientSecret()) body.set('client_secret', app.clientSecret());
    if (app.scope) body.set('scope', app.scope);
    const res = await fetch(app.tokenUrl, { method: 'POST', body, signal: AbortSignal.timeout(30000) }).catch(() => null);
    if (!res?.ok) throw await failure(app.label, res);
    const t = await res.json();
    access = t.access_token;
    until = Date.now() + (Number(t.expires_in) || 3600) * 1000 - 120000;
    of = t.refresh_token || refresh;
    if (t.refresh_token && t.refresh_token !== refresh) await targetSecret.set(app.name, { refreshToken: t.refresh_token });
    return access;
  };
  /** a request with the access token; once more with a new one when it has expired */
  const request = async (url: string, init: RequestInit = {}, timeout = 300000) => {
    const go = async (fresh: boolean) =>
      fetch(url, { ...init, headers: { ...(init.headers as any), Authorization: `Bearer ${await token(fresh)}` }, signal: AbortSignal.timeout(timeout) });
    const res = await go(false);
    if (res.status !== 401) return res;
    await res.arrayBuffer().catch(() => undefined);
    return go(true);
  };
  const ready = async () => {
    if (!app.clientId()) return `${app.idEnv} is not set`;
    if (!(await refreshToken())) return 'Not connected: Connect';
    return null;
  };
  const connect = {
    authorizeUrl: (redirectUri: string, state: string) => {
      const q = new URLSearchParams({ client_id: app.clientId(), redirect_uri: redirectUri, response_type: 'code', state, ...(app.scope ? { scope: app.scope } : {}), ...app.authParams });
      return `${app.authUrl}?${q}`;
    },
    exchange: async (code: string, redirectUri: string) => {
      const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: app.clientId() });
      if (app.clientSecret()) body.set('client_secret', app.clientSecret());
      const res = await fetch(app.tokenUrl, { method: 'POST', body, signal: AbortSignal.timeout(30000) }).catch(() => null);
      if (!res?.ok) throw await failure(app.label, res);
      const t = await res.json();
      if (!t.refresh_token) throw new Error(`${app.label}: no refresh token came (offline access)`);
      await targetSecret.set(app.name, { refreshToken: t.refresh_token });
      access = t.access_token || '';
      of = t.refresh_token;
      until = access ? Date.now() + (Number(t.expires_in) || 3600) * 1000 - 120000 : 0;
      return app.whoami ? app.whoami(request).then((n) => String(n || '').slice(0, 200), () => '') : '';
    },
    disconnect: async () => {
      await targetSecret.set(app.name, null);
      access = '';
      until = 0;
    },
  };
  return { token, request, ready, connect };
};
