// Comments on records (S10): a collection with `comments` lets members comment on its records (and reply, one level;
// a rating with a comment when it says so). Whoever may get the record sees its comments; a comment that waits for a
// moderator (moderate) or was hidden is seen by its author and the moderators only. A new comment tells the members of
// the record's notify fields (created_by, assignee …), the author of the comment it answers and those it names (@Ann:
// members already in this conversation), by a notice (notices.ts). Every change adds one to comment:<collection>
// (live.ts): the block Comments follows it.
import { cmsText } from '../shared/i18n';
import type { CollectionDef, CommentsConfig } from '../shared/collections';
import { DataError, getRecord, Who } from './collections';
import { db, now } from './db';
import { touchLater } from './live';
import { membersOf, notify } from './notices';

export interface CommentItem {
  id: number;
  parent_id: number | null;
  member_id: string;
  name: string;
  body: string;
  rating: number | null;
  status: 'shown' | 'pending' | 'hidden';
  created_at: string;
  updated_at: string;
  mine: boolean;
  replies?: CommentItem[];
}

const BODY_MAX = 4000;
const A_MINUTE = 10;
const recent = new Map<string, number[]>();
/** a member writes at most 10 comments a minute */
const tooMany = (member: string) => {
  const t = Date.now();
  const list = (recent.get(member) || []).filter((x) => t - x < 60000);
  if (recent.size > 5000) recent.clear();
  list.push(t);
  recent.set(member, list);
  return list.length > A_MINUTE;
};

const configOf = (def: CollectionDef): CommentsConfig => {
  if (!def.comments) throw new DataError(404, 'no_comments', 'This collection has no comments.');
  return def.comments;
};
const rolesOf = (who: Who) => ['public', ...(who.user ? ['login', ...(who.user.roles || [])] : [])];
export const mayModerate = (def: CollectionDef, who: Who) => !!who.editor || (!!who.user && (configOf(def).moderators || ['admin']).some((r) => rolesOf(who).includes(r)));
export const mayComment = (def: CollectionDef, who: Who) => !!who.user && (configOf(def).roles || ['login']).some((r) => rolesOf(who).includes(r));

/** the record, if they may see it (else 404: no word on whether it is there) */
const recordFor = async (def: CollectionDef, id: number, who: Who) => {
  configOf(def);
  const r = await getRecord(def, id, who);
  if (!r) throw new DataError(404, 'no_record', 'No such record.');
  return r as { [k: string]: unknown };
};

const itemOf = (r: any, who: Who): CommentItem => ({
  id: Number(r.id), parent_id: r.parent_id === null || r.parent_id === undefined ? null : Number(r.parent_id), member_id: r.member_id, name: r.name, body: r.body,
  rating: r.rating === null || r.rating === undefined ? null : Number(r.rating), status: r.status, created_at: r.created_at, updated_at: r.updated_at, mine: !!who.user && r.member_id === who.user.id,
});

/** the comments of a record: the newest first (before: older than this id), each with its replies (oldest first) */
export const listComments = async (def: CollectionDef, recordId: number, who: Who, o: { limit?: number; before?: number } = {}) => {
  await recordFor(def, recordId, who);
  const mod = mayModerate(def, who);
  const d = await db();
  const me = who.user?.id ?? '';
  const seen = mod ? '' : ` AND (status = 'shown' OR member_id = ?)`;
  const seenArgs = mod ? [] : [me];
  const limit = Math.max(1, Math.min(100, Number(o.limit) || 30));
  const before = Number(o.before) || 0;
  const top = await d.select<any>(
    `SELECT * FROM $__cms_comment WHERE collection = ? AND record_id = ? AND parent_id IS NULL${seen}${before ? ' AND id < ?' : ''} ORDER BY id DESC LIMIT ${limit + 1}`,
    [def.name, recordId, ...seenArgs, ...(before ? [before] : [])],
  );
  const more = top.length > limit;
  const items = top.slice(0, limit).map((r) => itemOf(r, who));
  if (items.length) {
    const ids = items.map((x) => x.id);
    const replies = await d.select<any>(`SELECT * FROM $__cms_comment WHERE collection = ? AND record_id = ? AND parent_id IN (${ids.map(() => '?').join(', ')})${seen} ORDER BY id`, [def.name, recordId, ...ids, ...seenArgs]);
    for (const x of items) x.replies = replies.filter((r) => Number(r.parent_id) === x.id).map((r) => itemOf(r, who));
  }
  const counts = (await d.select<any>(`SELECT COUNT(*) AS n, AVG(rating) AS avg, COUNT(rating) AS rated FROM $__cms_comment WHERE collection = ? AND record_id = ? AND status = 'shown'`, [def.name, recordId]))[0] || {};
  return {
    items, more, total: Number(counts.n || 0),
    rating: Number(counts.rated || 0) ? { avg: Math.round(Number(counts.avg) * 10) / 10, n: Number(counts.rated) } : null,
    may: { comment: def.comments ? mayComment(def, who) : false, moderate: mod, rating: !!def.comments?.rating },
  };
};

/** a new comment (or a reply: parent), and the notices it makes */
export const addComment = async (def: CollectionDef, recordId: number, input: { body?: unknown; rating?: unknown; parent?: unknown }, who: Who, o: { lang?: string } = {}) => {
  const c = configOf(def);
  const record = await recordFor(def, recordId, who);
  if (!who.user) throw new DataError(401, 'sign_in', 'Sign in first.');
  if (!mayComment(def, who)) throw new DataError(403, 'forbidden', 'Not allowed.');
  const body = String(input.body ?? '').trim();
  if (!body) throw new DataError(400, 'invalid', 'Some values are not valid.', { body: { error: 'required' } });
  if (body.length > BODY_MAX) throw new DataError(400, 'invalid', 'Some values are not valid.', { body: { error: 'max', params: { max: BODY_MAX } } });
  if (tooMany(who.user.id)) throw new DataError(429, 'too_many', 'Too many at once. Try again in a minute.');
  const d = await db();
  let parent: any = null;
  if (input.parent !== undefined && input.parent !== null && input.parent !== '') {
    parent = (await d.select<any>('SELECT * FROM $__cms_comment WHERE id = ? AND collection = ? AND record_id = ?', [Number(input.parent), def.name, recordId]))[0];
    // (one that waits or is hidden isn't there for others)
    if (!parent || (parent.status !== 'shown' && parent.member_id !== who.user.id && !mayModerate(def, who))) throw new DataError(404, 'no_comment', 'No such comment.');
    // one level: a reply to a reply answers the same comment
    if (parent.parent_id) parent = (await d.select<any>('SELECT * FROM $__cms_comment WHERE id = ?', [parent.parent_id]))[0] || parent;
  }
  let rating: number | null = null;
  if (input.rating !== undefined && input.rating !== null && input.rating !== '' && input.rating !== 0) {
    rating = Math.round(Number(input.rating));
    if (!c.rating || parent || !(rating >= 1 && rating <= 5)) throw new DataError(400, 'invalid', 'Some values are not valid.', { rating: { error: 'type' } });
  }
  const status = c.moderate && !mayModerate(def, who) ? 'pending' : 'shown';
  const at = now();
  // one rating of a record from a member: the new one is in the place of the old (its text stays)
  if (rating !== null) await d.execute('UPDATE $__cms_comment SET rating = NULL WHERE collection = ? AND record_id = ? AND member_id = ?', [def.name, recordId, who.user.id]);
  const result = await d.execute(
    'INSERT INTO $__cms_comment (collection, record_id, parent_id, member_id, name, body, rating, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [def.name, recordId, parent ? Number(parent.id) : null, who.user.id, String(who.user.name || 'Member').slice(0, 100), body, rating, status, at, at],
  );
  const id = Number(result?.[0]?.insertId ?? result?.insertId);
  touchLater(`comment:${def.name}`);
  if (status === 'shown') await tell(def, record, recordId, body, parent, who, o.lang).catch((e) => console.error(`[lupine.cms] comment notices: ${e?.message || e}`));
  const row = (await d.select<any>('SELECT * FROM $__cms_comment WHERE id = ?', [id]))[0];
  return itemOf(row, who);
};

/** the notices of a new comment */
const tell = async (def: CollectionDef, record: { [k: string]: unknown }, recordId: number, body: string, parent: any, who: Who, lang?: string) => {
  const c = def.comments || {};
  const watchers = membersOf((c.notify || ['created_by']).map((f) => record[f]));
  const d = await db();
  const others = await d.select<{ member_id: string; name: string }>("SELECT DISTINCT member_id, name FROM $__cms_comment WHERE collection = ? AND record_id = ? AND status = 'shown'", [def.name, recordId]);
  // @Ann: a member of this conversation (watchers' names are not known here: those who wrote)
  const named = others.filter((o) => new RegExp(`(^|\\s)@${o.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s,.!?:;，。！？])`, 'u').test(body)).map((o) => o.member_id);
  const to = new Set([...watchers, ...(parent ? [parent.member_id] : []), ...named]);
  const titleField = def.titleField && record[def.titleField];
  const title = typeof titleField === 'string' ? titleField : titleField && typeof titleField === 'object' ? String((titleField as any)[lang || ''] ?? Object.values(titleField)[0] ?? '') : `#${recordId}`;
  const link = c.link ? c.link.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => encodeURIComponent(String(record[k] ?? ''))) : undefined;
  await notify({
    to: [...to], except: who.user?.id, kind: 'comment', link,
    title: cmsText(parent ? 'comments.replied' : 'comments.commented', parent ? '{name} answered on "{title}"' : '{name} commented on "{title}"', lang || 'en').replace('{name}', String(who.user?.name || '')).replace('{title}', title.slice(0, 120)),
    body: body.slice(0, 300),
  });
};

const own = async (id: number, def: CollectionDef) => {
  const d = await db();
  const row = (await d.select<any>('SELECT * FROM $__cms_comment WHERE id = ? AND collection = ?', [id, def.name]))[0];
  if (!row) throw new DataError(404, 'no_comment', 'No such comment.');
  return row;
};

/** its author changes its text (a comment that was approved waits again, where they are moderated) */
export const editComment = async (def: CollectionDef, id: number, body: unknown, who: Who) => {
  const row = await own(id, def);
  if (!who.user || row.member_id !== who.user.id) throw new DataError(403, 'forbidden', 'Not allowed.');
  const text = String(body ?? '').trim();
  if (!text || text.length > BODY_MAX) throw new DataError(400, 'invalid', 'Some values are not valid.', { body: { error: text ? 'max' : 'required', params: { max: BODY_MAX } } });
  const d = await db();
  const status = row.status === 'shown' && text !== row.body && configOf(def).moderate && !mayModerate(def, who) ? 'pending' : row.status;
  await d.execute('UPDATE $__cms_comment SET body = ?, status = ?, updated_at = ? WHERE id = ?', [text, status, now(), id]);
  touchLater(`comment:${def.name}`);
  return itemOf({ ...row, body: text, status }, who);
};

/** its author or a moderator deletes it (with its replies) */
export const deleteComment = async (def: CollectionDef, id: number, who: Who) => {
  const row = await own(id, def);
  if (!mayModerate(def, who) && (!who.user || row.member_id !== who.user.id)) throw new DataError(403, 'forbidden', 'Not allowed.');
  const d = await db();
  await d.execute('DELETE FROM $__cms_comment WHERE id = ? OR parent_id = ?', [id, id]);
  touchLater(`comment:${def.name}`);
  return true;
};

/** a moderator shows or hides it (a comment that waited, shown: its notices go) */
export const setCommentStatus = async (def: CollectionDef, id: number, status: unknown, who: Who, o: { lang?: string } = {}) => {
  if (!mayModerate(def, who)) throw new DataError(403, 'forbidden', 'Not allowed.');
  if (status !== 'shown' && status !== 'hidden') throw new DataError(400, 'invalid', 'shown or hidden.');
  const row = await own(id, def);
  const d = await db();
  await d.execute('UPDATE $__cms_comment SET status = ?, updated_at = ? WHERE id = ?', [status, now(), id]);
  touchLater(`comment:${def.name}`);
  if (row.status === 'pending' && status === 'shown') {
    const record = (await getRecord(def, Number(row.record_id), { user: null, editor: true })) as { [k: string]: unknown } | null;
    const parent = row.parent_id ? (await d.select<any>('SELECT * FROM $__cms_comment WHERE id = ?', [row.parent_id]))[0] : null;
    if (record) await tell(def, record, Number(row.record_id), row.body, parent, { user: { id: row.member_id, name: row.name } }, o.lang).catch(() => undefined);
  }
  return true;
};

/** a record went: its comments too */
export const dropComments = async (collection: string, recordId: number) => {
  const d = await db();
  await d.execute('DELETE FROM $__cms_comment WHERE collection = ? AND record_id = ?', [collection, recordId]);
};
