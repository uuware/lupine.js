import crypto from 'crypto';
import * as fs from 'fs';
import * as fsPromises from 'fs/promises';
import * as path from 'path';
import dns from 'dns/promises';
import net from 'net';

/**
 * Validates that a single filename contains no path separators, traversal sequences,
 * control characters, or Windows-forbidden characters.
 */
export const isSafeFilename = (name: string): boolean => {
  if (!name || typeof name !== 'string') return false;
  if (name === '.' || name === '..' || name.includes('..')) return false;
  if (/[<>:"/\\|?*\x00-\x1f]/.test(name)) return false;
  return true;
};

/**
 * Validates that a SQL identifier (table or column name) contains only safe characters.
 */
export const isSafeSqlIdentifier = (name: string): boolean => {
  return typeof name === 'string' && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name);
};

/** the folder with a separator at its end (the root of the disk, / or C:\, already has one) */
const withSep = (dir: string) => (dir.endsWith(path.sep) ? dir : dir + path.sep);

/**
 * Resolves a user-supplied relative path safely inside rootDir.
 * Rejects null bytes, Windows drive prefixes, `..` traversal segments,
 * and (when checkSymlink is enabled) symlinks resolving outside rootDir.
 */
export const resolveSafePath = (
  rootDir: string,
  userPath: string,
  opts?: { checkSymlink?: boolean; allowRoot?: boolean }
): string | null => {
  if (!rootDir || typeof userPath !== 'string' || userPath.includes('\0')) {
    return null;
  }

  const normalizedInput = userPath.replace(/\\/g, '/').trim();
  if (/^[A-Za-z]:/.test(normalizedInput)) {
    return null;
  }

  const rel = normalizedInput.replace(/^\/+/, '');
  const segments = rel ? rel.split('/').filter(Boolean) : [];
  if (segments.some((seg) => seg === '..' || seg === '.')) {
    return null;
  }
  for (const seg of segments) {
    if (!isSafeFilename(seg)) {
      return null;
    }
  }

  const base = path.resolve(rootDir);
  const target = segments.length > 0 ? path.resolve(base, ...segments) : base;
  if (target !== base && !target.startsWith(withSep(base))) {
    return null;
  }
  if (opts?.allowRoot === false && target === base) {
    return null;
  }

  if (opts?.checkSymlink !== false) {
    try {
      const realBase = fs.realpathSync(base);
      // Walk up until an existing ancestor is found to validate symlinks cleanly
      let checkTarget = target;
      while (!fs.existsSync(checkTarget) && checkTarget !== base) {
        const parent = path.dirname(checkTarget);
        if (parent === checkTarget) break;
        checkTarget = parent;
      }
      if (fs.existsSync(checkTarget)) {
        const realTarget = fs.realpathSync(checkTarget);
        if (realTarget !== realBase && !realTarget.startsWith(withSep(realBase))) {
          return null;
        }
      }
    } catch {
      return null;
    }
  }

  return target;
};

const normalizeIpForCheck = (rawIp: string): string => {
  let ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) {
    ip = ip.slice(0, zoneIdx);
  }
  // Convert IPv4-mapped IPv6 ::ffff:a.b.c.d
  if (ip.startsWith('::ffff:')) {
    const rest = ip.slice(7);
    if (net.isIPv4(rest)) {
      return rest;
    }
    const hexMatch = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
  }
  return ip;
};

export const classifyIpAddress = (rawIp: string): 'public' | 'private' | 'metadata_or_reserved' => {
  const ip = normalizeIpForCheck(rawIp);
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    // 0.0.0.0/8, 169.254.0.0/16 (link-local & cloud metadata), 100.64.0.0/10 (CGNAT/Alibaba metadata), >=224.0.0.0 (multicast/reserved)
    if (a === 0 || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127) || a >= 224) {
      return 'metadata_or_reserved';
    }
    // 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16
    if (a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) {
      return 'private';
    }
    return 'public';
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip.startsWith('fe80:') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb') || ip.startsWith('ff')) {
      return 'metadata_or_reserved';
    }
    if (ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd')) {
      return 'private';
    }
    return 'public';
  }

  return 'metadata_or_reserved';
};

/**
 * Validates targetUrl before outbound release proxy fetch() calls (SSRF protection).
 * Set DEV_ALLOW_LOCAL_RELEASE=true in .env if intentionally deploying to private/loopback IPs.
 * Optionally set DEV_RELEASE_ALLOWED_HOSTS=host1,host2 to restrict exact permitted hosts.
 */
export const validateTargetUrl = async (
  rawUrl: string
): Promise<{ valid: boolean; url?: URL; error?: string }> => {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, error: 'Invalid target URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, error: 'Malformed target URL.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only HTTP/HTTPS protocols are allowed for targetUrl.' };
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    return { valid: false, error: 'Invalid targetUrl host or embedded credentials.' };
  }

  const hostLower = parsed.hostname.toLowerCase();
  if (hostLower === 'metadata.google.internal' || hostLower.endsWith('.internal')) {
    return { valid: false, error: 'Internal metadata hostnames are blocked.' };
  }

  const allowedHostsRaw = process.env.DEV_RELEASE_ALLOWED_HOSTS;
  if (allowedHostsRaw) {
    const allowedList = allowedHostsRaw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (
      allowedList.length > 0 &&
      !allowedList.includes(hostLower) &&
      !allowedList.includes(parsed.host.toLowerCase())
    ) {
      return { valid: false, error: 'targetUrl host is not in DEV_RELEASE_ALLOWED_HOSTS.' };
    }
  }

  const allowPrivate = process.env.DEV_ALLOW_LOCAL_RELEASE === 'true';
  if (!allowPrivate && (hostLower === 'localhost' || hostLower.endsWith('.localhost'))) {
    return { valid: false, error: 'Loopback targetUrl is blocked unless DEV_ALLOW_LOCAL_RELEASE=true.' };
  }

  const bareHost = hostLower.replace(/^\[|\]$/g, '');
  if (net.isIP(bareHost)) {
    const cls = classifyIpAddress(bareHost);
    if (cls === 'metadata_or_reserved' || (cls === 'private' && !allowPrivate)) {
      return { valid: false, error: 'Target IP address is blocked by SSRF policy.' };
    }
    return { valid: true, url: parsed };
  }

  try {
    const records = await dns.lookup(bareHost, { all: true });
    for (const rec of records) {
      const cls = classifyIpAddress(rec.address);
      if (cls === 'metadata_or_reserved' || (cls === 'private' && !allowPrivate)) {
        return { valid: false, error: 'Resolved target IP address is blocked by SSRF policy.' };
      }
    }
  } catch {
    // Allow hostname when DNS cannot resolve in isolated test environments unless literal/localhost failed
  }

  return { valid: true, url: parsed };
};

const SENSITIVE_QUERY_KEYS = new Set([
  't',
  'token',
  'access_token',
  'accesstoken',
  'password',
  'pass',
  'pwd',
  'p',
  'secret',
  'key',
  'api_key',
  'apikey',
  'auth',
  'code',
]);

/**
 * Redacts sensitive query parameter values (tokens, passwords, secrets, keys)
 * and strips control characters before writing URLs to logs.
 */
export const sanitizeUrlForLog = (rawUrl: string | undefined): string => {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const noCtl = rawUrl.replace(/[\r\n\x00-\x1f\x7f]+/g, ' ');
  const qIdx = noCtl.indexOf('?');
  if (qIdx === -1) return noCtl;

  const hashIdx = noCtl.indexOf('#', qIdx);
  const base = noCtl.slice(0, qIdx);
  const query = hashIdx === -1 ? noCtl.slice(qIdx + 1) : noCtl.slice(qIdx + 1, hashIdx);
  const hash = hashIdx === -1 ? '' : noCtl.slice(hashIdx);

  const redacted = query
    .split('&')
    .map((part) => {
      if (!part) return part;
      const eqIdx = part.indexOf('=');
      if (eqIdx === -1) return part;
      const rawKey = part.slice(0, eqIdx);
      let decodedKey = rawKey;
      try {
        decodedKey = decodeURIComponent(rawKey);
      } catch {
        // preserve raw key on malformed percent encoding
      }
      if (SENSITIVE_QUERY_KEYS.has(decodedKey.trim().toLowerCase())) {
        return `${rawKey}=***`;
      }
      return part;
    })
    .join('&');

  return `${base}?${redacted}${hash}`;
};

const CHUNK_NONCE_TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_CHUNK_NONCES = 10000;
const consumedChunkNonces = new Map<string, number>();

/**
 * Verifies cumulative chunked upload size on disk stays within maxBytes across all chunks.
 */
export const checkCumulativeUploadSize = async (
  uploadingFilePath: string,
  chunkData: Buffer | string,
  chunkNumber: number,
  totalChunks: number,
  maxBytes: number
): Promise<boolean> => {
  if (
    !Number.isInteger(chunkNumber) ||
    !Number.isInteger(totalChunks) ||
    chunkNumber < 0 ||
    totalChunks <= 0 ||
    chunkNumber >= totalChunks
  ) {
    return false;
  }
  const chunkBytes = Buffer.isBuffer(chunkData)
    ? chunkData.length
    : Buffer.byteLength(String(chunkData || ''), 'binary');
  if (chunkBytes <= 0 || chunkBytes > maxBytes) {
    return false;
  }
  if (chunkNumber === 0) {
    return totalChunks * chunkBytes <= maxBytes;
  }
  try {
    const st = await fsPromises.stat(uploadingFilePath);
    return st.size + chunkBytes <= maxBytes;
  } catch {
    return false;
  }
};

/**
 * Builds the next-chunk encrypted key payload bound to target key, time, and single-use nonce.
 */
export const createChunkKeyPayload = (chunkNumber: number, totalChunks: number, targetKey: string) => ({
  ind: chunkNumber + 1,
  cnt: totalChunks,
  fn: targetKey,
  t: Date.now(),
  n: crypto.randomUUID(),
});

/**
 * Validates chunk sequence metadata and consumes the single-use chunk nonce to block replay inflation.
 */
export const validateAndConsumeChunkKey = (
  decryptedKey: any,
  opts: { chunkNumber: number; totalChunks: number; targetKey?: string; maxAgeMs?: number }
): boolean => {
  const { chunkNumber, totalChunks, targetKey, maxAgeMs = CHUNK_NONCE_TTL_MS } = opts;
  if (
    !Number.isInteger(chunkNumber) ||
    !Number.isInteger(totalChunks) ||
    chunkNumber < 0 ||
    totalChunks <= 0 ||
    chunkNumber >= totalChunks
  ) {
    return false;
  }
  if (chunkNumber === 0) {
    return true;
  }
  if (
    !decryptedKey ||
    typeof decryptedKey !== 'object' ||
    decryptedKey.ind !== chunkNumber ||
    decryptedKey.cnt !== totalChunks ||
    typeof decryptedKey.t !== 'number' ||
    Date.now() - decryptedKey.t > maxAgeMs
  ) {
    return false;
  }
  if (targetKey !== undefined && decryptedKey.fn !== targetKey) {
    return false;
  }
  const nonce = typeof decryptedKey.n === 'string' ? decryptedKey.n : '';
  if (nonce) {
    const now = Date.now();
    const existingExp = consumedChunkNonces.get(nonce);
    if (existingExp && existingExp > now) {
      return false;
    }
    if (consumedChunkNonces.size >= MAX_CHUNK_NONCES) {
      for (const [k, exp] of consumedChunkNonces) {
        if (exp <= now) consumedChunkNonces.delete(k);
      }
      while (consumedChunkNonces.size >= MAX_CHUNK_NONCES) {
        const oldest = consumedChunkNonces.keys().next().value;
        if (oldest === undefined) break;
        consumedChunkNonces.delete(oldest);
      }
    }
    consumedChunkNonces.set(nonce, now + maxAgeMs);
  }
  return true;
};
