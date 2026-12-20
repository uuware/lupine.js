// Two-step sign-in with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password …): TOTP of
// RFC 6238 (HMAC-SHA1, 6 digits, a step of 30 seconds), the secret in base32 as the apps want it, and backup codes
// for a lost phone (each works once; only their hashes are kept).
import crypto from 'crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const base32Encode = (buf: Buffer): string => {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
};

/** the bytes of a base32 text (spaces, dashes and = left out, any case); null: not base32 */
export const base32Decode = (text: string): Buffer | null => {
  const s = String(text || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of s) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) return null;
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
};

/** a new secret (20 random bytes, base32) */
export const newTotpSecret = () => base32Encode(crypto.randomBytes(20));

const STEP = 30;
/** the code of a step (HOTP of RFC 4226) */
export const totpCode = (secret: string, counter: number): string => {
  const key = base32Decode(secret);
  if (!key || !key.length) return '';
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.max(0, Math.floor(counter))));
  const h = crypto.createHmac('sha1', key).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1000000).padStart(6, '0');
};
export const totpCounter = (ms = Date.now()) => Math.floor(ms / 1000 / STEP);

/**
 * The step a code is of (now, or one step before or after: the clocks of phones), or null. A code of the step `last`
 * or before was used already: refused (no second use of a code that someone saw).
 */
export const verifyTotp = (secret: string, code: string, o: { now?: number; last?: number } = {}): number | null => {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const now = totpCounter(o.now);
  for (const step of [now, now - 1, now + 1]) {
    if (o.last !== undefined && step <= o.last) continue;
    const want = totpCode(secret, step);
    if (want && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(c))) return step;
  }
  return null;
};

/** the address an authenticator app reads from a QR code */
export const otpauthUrl = (issuer: string, account: string, secret: string) =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP}`;

const hashCode = (code: string) => crypto.createHash('sha256').update(code.toLowerCase().replace(/[\s-]/g, '')).digest('hex');
/** 10 backup codes (xxxx-xxxx) to show once, and their hashes to keep */
export const newBackupCodes = (n = 10) => {
  const codes = Array.from({ length: n }, () => {
    const s = base32Encode(crypto.randomBytes(5)).toLowerCase();
    return `${s.slice(0, 4)}-${s.slice(4, 8)}`;
  });
  return { codes, hashes: codes.map(hashCode) };
};
/** the hashes without the one of this code (it is used now), or null: not one of them */
export const useBackupCode = (hashes: string[], code: string): string[] | null => {
  // (as written down: with a dash, a space or none, any case)
  const c = String(code || '').replace(/[\s-]/g, '');
  if (!/^[a-z2-7]{8}$/i.test(c)) return null;
  const h = hashCode(c);
  const i = hashes.findIndex((x) => x.length === h.length && crypto.timingSafeEqual(Buffer.from(x), Buffer.from(h)));
  return i < 0 ? null : hashes.filter((_, j) => j !== i);
};

/** the stored state of one person's two-step sign-in */
export interface TwoStep {
  secret: string;
  /** the hashes of the backup codes left */
  backups: string[];
  /** the step of the last code used */
  last?: number;
  at: string;
}

/** a code of the app or a backup code: the state after it (to keep), or null */
export const checkTwoStep = (t: TwoStep, code: string, now = Date.now()): TwoStep | null => {
  const step = verifyTotp(t.secret, code, { now, last: t.last });
  if (step !== null) return { ...t, last: step };
  const left = useBackupCode(t.backups, code);
  return left ? { ...t, backups: left } : null;
};
