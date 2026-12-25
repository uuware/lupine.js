import { CryptoUtils } from './crypto';
import { isTrustedProxyIp } from './client-ip';
import type { ServerRequest } from '../../models/locals-props';

export const DEV_ADMIN_TYPE = 'dev-admin';
export const DEV_ADMIN_USER_KEY_NAME = 'DEV_ADMIN_USER';
export const DEV_ADMIN_PASS_KEY_NAME = 'DEV_ADMIN_PASS';
export const DEV_ADMIN_CRYPTO_KEY_NAME = 'DEV_CRYPTO_KEY';
export const DEV_ADMIN_SESSION_INVALID_BEFORE_KEY_NAME = 'DEV_ADMIN_SESSION_INVALID_BEFORE';
export const DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME = 'DEV_ADMIN_SESSION_EXPIRE_DAYS';
export const DEV_ADMIN_SESSION_NAME = '_token_dev';
export const DEFAULT_ADMIN_SESSION_EXPIRE_DAYS = 90;

export type DevAdminTokenPayload = {
  u: string;
  t: string;
  ip?: string;
  h: string;
  l?: number;
  [key: string]: any;
};

export const getSessionExpireDays = (
  envVarName: string,
  defaultDays: number = DEFAULT_ADMIN_SESSION_EXPIRE_DAYS
): number => {
  const raw = process.env[envVarName];
  if (!raw) {
    return defaultDays;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return defaultDays;
  }
  return parsed;
};

export const isSessionExpired = (loginTimeMs: number | undefined, expireDays: number): boolean => {
  if (typeof loginTimeMs !== 'number' || !Number.isFinite(loginTimeMs) || loginTimeMs <= 0) {
    return true;
  }
  const maxAgeMs = expireDays * 24 * 3600000;
  return Date.now() - loginTimeMs > maxAgeMs;
};

/** the browser uses https: the connection itself, or the proxy says so (only a trusted one: TRUSTED_PROXY_IPS) */
export const isHttpsRequest = (req: ServerRequest): boolean => {
  if ((req.socket as any)?.encrypted) return true;
  if (!isTrustedProxyIp(req.socket?.remoteAddress || '')) return false;
  const xfProto = req.headers?.['x-forwarded-proto'];
  const proto = Array.isArray(xfProto) ? xfProto[0] : xfProto;
  return Boolean(proto && proto.split(',')[0].trim().toLowerCase() === 'https');
};

export type VerifyDevAdminResult =
  | { valid: true; session: DevAdminTokenPayload }
  | { valid: false; reason: 'wrong_data' | 'invalid_session' };

/**
 * Verifies a serialized encrypted dev-admin session cookie/token against
 * DEV_CRYPTO_KEY, DEV_ADMIN_USER, layered scrypt DEV_ADMIN_PASS hash,
 * invalid-before timestamp, and configurable expiration (default 90 days).
 */
export const verifyDevAdminToken = (token: string, cryptoKey?: string): VerifyDevAdminResult => {
  const key = cryptoKey || process.env[DEV_ADMIN_CRYPTO_KEY_NAME];
  if (!token || !key) {
    return { valid: false, reason: 'invalid_session' };
  }

  let json: DevAdminTokenPayload;
  try {
    const decrypted = CryptoUtils.decrypt(token, key);
    json = JSON.parse(decrypted) as DevAdminTokenPayload;
  } catch {
    return { valid: false, reason: 'invalid_session' };
  }

  if (!json || json.t !== DEV_ADMIN_TYPE) {
    return { valid: false, reason: 'wrong_data' };
  }

  const expectedUser = process.env[DEV_ADMIN_USER_KEY_NAME];
  const expectedPass = process.env[DEV_ADMIN_PASS_KEY_NAME];
  if (
    !json.h ||
    !expectedUser ||
    !expectedPass ||
    !CryptoUtils.timingSafeEqual(String(json.u || ''), expectedUser)
  ) {
    return { valid: false, reason: 'invalid_session' };
  }

  const invalidBefore = Number(process.env[DEV_ADMIN_SESSION_INVALID_BEFORE_KEY_NAME] || 0);
  if (invalidBefore > 0 && (!json.l || json.l < invalidBefore)) {
    return { valid: false, reason: 'invalid_session' };
  }

  const expireDays = getSessionExpireDays(DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME);
  if (isSessionExpired(json.l, expireDays)) {
    return { valid: false, reason: 'invalid_session' };
  }

  if (CryptoUtils.verifyPasswordLayeredKey(String(json.h), expectedPass)) {
    return { valid: true, session: json };
  }

  return { valid: false, reason: 'invalid_session' };
};
