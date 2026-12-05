import { ServerResponse } from 'http';
import { ServerRequest } from 'lupine.api';
import { body, fail, ok } from './answer';
import { changedRows, db, insertedId, now } from './db';
import { needSession } from './user-api';

// The notes of the signed-in user: every query has the user's id in its WHERE, so nobody reaches the notes of another
// user, not even with the id of one.
const MAX_TEXT = 2000; // characters (an emoji is one)
const MAX_NOTES = 500; // of a user
const PAGE = 100; // notes of one answer, newest first

type Note = { id: number; text: string; created_at: string; updated_at: string };
const FIELDS = 'id, text, created_at, updated_at';
const plain = (n: any): Note => ({ id: Number(n.id), text: String(n.text), created_at: String(n.created_at), updated_at: String(n.updated_at) });

/** the text of a note: 1 to MAX_TEXT characters, or null */
const noteText = (value: unknown) => {
  const text = typeof value === 'string' ? value.trim() : '';
  const length = Array.from(text).length;
  return length >= 1 && length <= MAX_TEXT ? text : null;
};
const noteId = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null);
const badText = (req: ServerRequest, res: ServerResponse) => fail(req, res, 400, 'bad_note', `A note has 1 to ${MAX_TEXT} characters.`);
const notFound = (req: ServerRequest, res: ServerResponse) => fail(req, res, 404, 'note_not_found', 'No such note.');

/** GET /api/notes?before=<id>: the newest notes (before that id: the next page); more: there are older ones */
export const listNotes = async (req: ServerRequest, res: ServerResponse) => {
  const user = await needSession(req, res);
  if (!user) return true;
  const before = Number(req.locals.query.get('before') || 0);
  const params: number[] = [user.id];
  let sql = `SELECT ${FIELDS} FROM $__user_note WHERE account_id = ?`;
  if (Number.isInteger(before) && before > 0) {
    sql += ' AND id < ?';
    params.push(before);
  }
  // one more than a page: are there more?
  const rows = await (await db()).select(`${sql} ORDER BY id DESC LIMIT ${PAGE + 1}`, params);
  return ok(req, res, 'ok', 'Notes.', { notes: rows.slice(0, PAGE).map(plain), more: rows.length > PAGE });
};

/** POST /api/notes/add { text } */
export const addNote = async (req: ServerRequest, res: ServerResponse) => {
  const user = await needSession(req, res);
  if (!user) return true;
  const data = body(req);
  if (!data) return fail(req, res, 400, 'bad_request', 'Wrong data.');
  const text = noteText(data.text);
  if (text === null) return badText(req, res);
  const d = await db();
  const [{ count }] = await d.select('SELECT COUNT(*) AS count FROM $__user_note WHERE account_id = ?', [user.id]);
  if (Number(count) >= MAX_NOTES) return fail(req, res, 400, 'too_many_notes', `At most ${MAX_NOTES} notes: delete some first.`, { max: MAX_NOTES });
  const at = now();
  const id = insertedId(await d.execute('INSERT INTO $__user_note (account_id, text, created_at, updated_at) VALUES (?, ?, ?, ?)', [user.id, text, at, at]));
  return ok(req, res, 'note_added', 'Note added.', { note: { id, text, created_at: at, updated_at: at } });
};

/** POST /api/notes/update { id, text } */
export const updateNote = async (req: ServerRequest, res: ServerResponse) => {
  const user = await needSession(req, res);
  if (!user) return true;
  const data = body(req);
  if (!data) return fail(req, res, 400, 'bad_request', 'Wrong data.');
  const id = noteId(data.id);
  if (id === null) return fail(req, res, 400, 'bad_request', 'Wrong id.');
  const text = noteText(data.text);
  if (text === null) return badText(req, res);
  const d = await db();
  const result = await d.execute('UPDATE $__user_note SET text = ?, updated_at = ? WHERE id = ? AND account_id = ?', [text, now(), id, user.id]);
  if (!changedRows(result)) return notFound(req, res);
  const [note] = await d.select(`SELECT ${FIELDS} FROM $__user_note WHERE id = ? AND account_id = ?`, [id, user.id]);
  return note ? ok(req, res, 'note_updated', 'Note updated.', { note: plain(note) }) : notFound(req, res);
};

/** POST /api/notes/delete { id } */
export const deleteNote = async (req: ServerRequest, res: ServerResponse) => {
  const user = await needSession(req, res);
  if (!user) return true;
  const data = body(req);
  if (!data) return fail(req, res, 400, 'bad_request', 'Wrong data.');
  const id = noteId(data.id);
  if (id === null) return fail(req, res, 400, 'bad_request', 'Wrong id.');
  const result = await (await db()).execute('DELETE FROM $__user_note WHERE id = ? AND account_id = ?', [id, user.id]);
  return changedRows(result) ? ok(req, res, 'note_deleted', 'Note deleted.', { id }) : notFound(req, res);
};
