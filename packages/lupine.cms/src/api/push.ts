// Push notifications to the site's apps: the app gives its device token (POST /api/cms/push/device, the member who
// is signed in is its owner), a flow step (push.send) or a notice (notify with push) sends to members' devices or to
// all. The senders (APNs, FCM, HarmonyOS Push Kit) come from lupine.cms/push (usePush: the keys of .env) or the app's
// code (definePushSender); a site without them sends none. A token that is no longer the app's is forgotten.
import { db, now } from './db';

export type PushPlatform = 'ios' | 'android' | 'harmony';
export type PushMessage = { title: string; body?: string; data?: Record<string, string | number | boolean>; badge?: number; collapse?: string };
export type PushResult = { ok: boolean; gone?: boolean; error?: string };
export interface CmsPushSender {
  platform: PushPlatform;
  send(token: string, m: PushMessage): Promise<PushResult>;
}

const senders = new Map<PushPlatform, CmsPushSender>();
export const definePushSender = (s: CmsPushSender) => void senders.set(s.platform, s);
export const pushPlatforms = () => [...senders.keys()];

const PLATFORMS = new Set(['ios', 'android', 'harmony']);
const TOKEN = /^[\w:.\-]{16,255}$/;

/** a device of the app (a token again: its owner and time change) */
export const registerDevice = async (d: { platform: unknown; token: unknown; member?: number | null; app?: unknown; lang?: unknown }) => {
  const platform = String(d.platform || '');
  const token = String(d.token || '');
  if (!PLATFORMS.has(platform)) throw new Error('platform: ios, android or harmony');
  if (!TOKEN.test(token)) throw new Error('Not a device token');
  const x = await db();
  const at = now();
  await x.execute('DELETE FROM $__cms_push_device WHERE token = ?', [token]);
  await x.execute('INSERT INTO $__cms_push_device (token, platform, member_id, app, lang, created_at, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    token, platform, d.member ?? null, d.app ? String(d.app).slice(0, 60) : null, d.lang ? String(d.lang).slice(0, 10) : null, at, at,
  ]);
};
export const removeDevice = async (token: string) => void (await (await db()).execute('DELETE FROM $__cms_push_device WHERE token = ?', [String(token)]));

/**
 * Sends to the devices of members (ids m12, or 'all': every device, also of visitors) of the platforms there are
 * senders for. lang: a title or body in each language ({ zh, en }) is given in the device's language.
 */
export const pushTo = async (to: string[] | 'all', m: { title: unknown; body?: unknown; data?: Record<string, string | number | boolean>; badge?: number; collapse?: string }) => {
  const out = { sent: 0, failed: 0, gone: 0, devices: 0 };
  if (!senders.size) return out;
  const x = await db();
  type Row = { token: string; platform: PushPlatform; lang: string | null };
  let rows: Row[];
  if (to === 'all') rows = await x.select<Row>('SELECT token, platform, lang FROM $__cms_push_device');
  else {
    const ids = to.map((id) => Number(String(id).replace(/^m/, ''))).filter((n) => Number.isInteger(n) && n > 0).slice(0, 1000);
    if (!ids.length) return out;
    rows = await x.select<Row>(`SELECT token, platform, lang FROM $__cms_push_device WHERE member_id IN (${ids.map(() => '?').join(', ')})`, ids);
  }
  const textIn = (v: unknown, lang: string | null) => {
    if (!v || typeof v !== 'object') return v === undefined || v === null ? '' : String(v);
    const o = v as Record<string, unknown>;
    return String(o[lang || ''] ?? o[(lang || '').split('-')[0]] ?? o.en ?? Object.values(o)[0] ?? '');
  };
  for (const r of rows) {
    const s = senders.get(r.platform);
    if (!s) continue;
    out.devices++;
    const res = await s.send(r.token, { title: textIn(m.title, r.lang).slice(0, 200), body: textIn(m.body, r.lang).slice(0, 1000) || undefined, data: m.data, badge: m.badge, collapse: m.collapse }).catch((e) => ({ ok: false, error: String(e?.message || e) }) as PushResult);
    if (res.ok) out.sent++;
    else {
      out.failed++;
      if (res.gone) {
        out.gone++;
        await removeDevice(r.token);
      } else console.error(`[lupine.cms] push to a ${r.platform} device: ${res.error}`);
    }
  }
  return out;
};
