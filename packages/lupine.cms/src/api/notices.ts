// Notices of members (S11): a line for a member (a title, a text, where it goes), read or not. The step `notify` of
// flows and the comments add them; the blocks NoticeBell (the number not read) and NoticeList show them
// (/api/cms/notices); a notice may also go by mail (CMS_MAIL). Every new notice of a member adds one to
// notice:<member> (live.ts): the bell follows it.
import { pushTo } from './push';
import { db, now } from './db';
import { touchLater } from './live';
import { MailError, siteMail } from './mail';

export interface NoticeInput {
  /** members: their ids ('m12'), one or a list */
  to: unknown;
  /** a text, or one in each language ({ zh, en }: shown in the language of who reads it) */
  title: string | { [lang: string]: string };
  body?: string | { [lang: string]: string };
  /** where a press goes: a path of the site (/tasks/12) or an address */
  link?: string;
  kind?: string;
  /** also by mail (when the site sends mail) */
  mail?: boolean;
  /** not to this member (who did it) */
  except?: string | null;
  /** the language of a mail of a text in each language (default en) */
  lang?: string;
  /** also as a push notification to the members' apps (push.ts) */
  push?: boolean;
}

export interface Notice {
  id: number;
  kind: string | null;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  created_at: string;
}

/** a text to keep: a string, or the texts of the languages as JSON */
const keep = (v: unknown, max: number): string => {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o: { [k: string]: string } = {};
    for (const [k, x] of Object.entries(v)) if (/^[a-z]{2}(-[a-z0-9]+)?$/i.test(k) && typeof x === 'string' && x.trim()) o[k] = x.trim().slice(0, max);
    const keys = Object.keys(o);
    return !keys.length ? '' : keys.length === 1 ? o[keys[0]] : JSON.stringify(o);
  }
  return v === undefined || v === null ? '' : String(v).trim().slice(0, max);
};
/** a kept text in a language (one kept in each language: that one, its base language, English, the first) */
const textIn = (v: string | null, lang: string): string | null => {
  if (!v || v[0] !== '{') return v;
  try {
    const o = JSON.parse(v);
    if (!o || typeof o !== 'object') return v;
    const l = lang.toLowerCase();
    const key = Object.keys(o).find((k) => k.toLowerCase() === l) ?? Object.keys(o).find((k) => k.toLowerCase() === l.split('-')[0]);
    return String(o[key ?? ''] ?? o.en ?? Object.values(o)[0] ?? '');
  } catch {
    return v;
  }
};

const MEMBER = /^m\d{1,12}$/;
/** the members of a value: 'm1', ['m1', 'm2'], 'm1, m2', records with created_by … (others left out) */
export const membersOf = (v: unknown): string[] => {
  const out = new Set<string>();
  const add = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(add);
    else if (typeof x === 'string') x.split(/[,\s]+/).forEach((y) => MEMBER.test(y) && out.add(y));
    else if (x && typeof x === 'object' && typeof (x as any).id === 'string') add((x as any).id);
  };
  add(v);
  return [...out];
};

// the mails of a notice: so many side by side, for so long at most; a mail server that says no so many times one after
// the other isn't asked again
const MAILS_AT_ONCE = 5;
const MAILS_MS = 60000;
const MAILS_NO = 3;
export interface MailsSent {
  sent: number;
  failed: number;
  /** what the mail server said last */
  error?: string;
}
const sendAll = async (send: NonNullable<ReturnType<typeof siteMail>>, to: string[], message: { subject: string; text: string }): Promise<MailsSent> => {
  const out: MailsSent = { sent: 0, failed: 0 };
  const until = Date.now() + MAILS_MS;
  let next = 0;
  let no = 0;
  const one = async () => {
    while (next < to.length) {
      const address = to[next++];
      if (no >= MAILS_NO || Date.now() > until) {
        out.failed++;
        if (no < MAILS_NO) out.error = 'it took too long';
        continue;
      }
      try {
        await send({ to: [address], ...message });
        out.sent++;
        no = 0;
      } catch (e: any) {
        out.failed++;
        no++;
        out.error = e instanceof MailError ? e.detail : String(e?.message || e);
      }
    }
  };
  await Promise.all(Array.from({ length: MAILS_AT_ONCE }, one));
  if (out.failed) console.error(`[lupine.cms] notice mail: ${out.failed} of ${to.length} not sent: ${out.error}`);
  return out;
};

/** adds the notices (and the mails: told, how they went); returns the members it went to */
export const notify = async (n: NoticeInput, told?: (mails: MailsSent) => void): Promise<string[]> => {
  const to = membersOf(n.to).filter((m) => m !== n.except).slice(0, 500);
  const title = keep(n.title, 300);
  const body = keep(n.body, 4000);
  if (!to.length || !title) return [];
  const d = await db();
  const at = now();
  for (const m of to) {
    await d.execute('INSERT INTO $__cms_notice (member_id, kind, title, body, link, read_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)', [
      m, n.kind ? String(n.kind).slice(0, 30) : null, title, body || null, n.link ? String(n.link).slice(0, 500) : null, at,
    ]);
    touchLater(`notice:${m}`);
  }
  const send = n.mail ? siteMail() : undefined;
  if (send) {
    const ids = to.map((m) => Number(m.slice(1)));
    const rows = await d.select<{ email: string }>(`SELECT email FROM $__cms_member WHERE status <> 'disabled' AND id IN (${ids.map(() => '?').join(', ')})`, ids);
    const link = n.link && /^https?:\/\//.test(n.link) ? `\n\n${n.link}` : '';
    const lang = String(n.lang || 'en');
    // (a member without an email: phone:…, wechat:… in its place)
    const addresses = rows.map((r) => r.email).filter((x) => x.includes('@') && !/^[a-z]+:/.test(x));
    const mails = await sendAll(send, addresses, { subject: textIn(title, lang)!, text: `${textIn(body, lang) || textIn(title, lang)}${link}` });
    told?.(mails);
  }
  if (n.push) await pushTo(to, { title, body, data: n.link ? { link: String(n.link).slice(0, 500) } : undefined }).catch((e) => console.error(`[lupine.cms] notice push: ${e?.message || e}`));
  return to;
};

/** a member's notices, the newest first (before: older than this id), and how many are not read */
export const listNotices = async (member: string, o: { limit?: number; before?: number; lang?: string } = {}) => {
  const lang = o.lang || 'en';
  const d = await db();
  const limit = Math.max(0, Math.min(100, Number(o.limit ?? 30) || 0));
  const before = Number(o.before) || 0;
  const rows = limit
    ? await d.select<any>(`SELECT id, kind, title, body, link, read_at, created_at FROM $__cms_notice WHERE member_id = ?${before ? ' AND id < ?' : ''} ORDER BY id DESC LIMIT ${limit}`, before ? [member, before] : [member])
    : [];
  const unread = Number((await d.select<{ n: number }>('SELECT COUNT(*) AS n FROM $__cms_notice WHERE member_id = ? AND read_at IS NULL', [member]))[0]?.n || 0);
  const items: Notice[] = rows.map((r: any) => ({ id: Number(r.id), kind: r.kind, title: textIn(r.title, lang) || '', body: textIn(r.body, lang), link: r.link, read: !!r.read_at, created_at: r.created_at }));
  return { items, unread };
};

/** read: these notices (none: all of them) */
export const readNotices = async (member: string, ids?: number[]) => {
  const d = await db();
  const list = (ids || []).map(Number).filter((x) => x > 0).slice(0, 200);
  if (ids && !list.length) return 0;
  await d.execute(`UPDATE $__cms_notice SET read_at = ? WHERE member_id = ? AND read_at IS NULL${list.length ? ` AND id IN (${list.map(() => '?').join(', ')})` : ''}`, [now(), member, ...list]);
  touchLater(`notice:${member}`);
  return list.length || -1;
};

/** notices older than days go (read or not) */
export const pruneNotices = async (days = 120) => {
  const d = await db();
  await d.execute('DELETE FROM $__cms_notice WHERE created_at < ?', [new Date(Date.now() - days * 86400000).toISOString()]);
};
