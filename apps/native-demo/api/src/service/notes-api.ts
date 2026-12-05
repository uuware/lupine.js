import { ServerResponse } from 'http';
import { apiCache, ApiHelper, ServerRequest } from 'lupine.api';

// Notes in the database of the app (sqlite by default: <app>_data/sqlite3.db). The table is made when it is first
// needed; for another database see api/resources/install.sqlite.sql. Anyone may write: it is a demo.
const MAX_TEXT = 2000;
const MAX_NOTES = 500;

let ready: Promise<void> | undefined;
const db = async () => {
  const db = apiCache.getDb();
  ready ??= db.execute('CREATE TABLE IF NOT EXISTS $__note (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, created_at VARCHAR(20) NOT NULL)').then(
    () => undefined,
    (e: Error) => {
      ready = undefined;
      throw e;
    }
  );
  await ready;
  return db;
};

const fail = (req: ServerRequest, res: ServerResponse, message: string, code = 400) => {
  ApiHelper.sendJson(req, res, { status: 'error', message }, code);
  return true;
};

export const listNotes = async (req: ServerRequest, res: ServerResponse) => {
  const notes = await (await db()).select('SELECT id, text, created_at FROM $__note ORDER BY id DESC LIMIT 100');
  ApiHelper.sendJson(req, res, { status: 'ok', notes });
  return true;
};

export const getNote = async (req: ServerRequest, res: ServerResponse) => {
  const id = Number(req.locals.urlParameters.get('id', ''));
  if (!Number.isInteger(id)) return fail(req, res, 'wrong id');
  const [note] = await (await db()).select('SELECT id, text, created_at FROM $__note WHERE id = ?', [id]);
  if (!note) return fail(req, res, 'no such note', 404);
  ApiHelper.sendJson(req, res, { status: 'ok', note });
  return true;
};

export const addNote = async (req: ServerRequest, res: ServerResponse) => {
  const text = String((req.locals.json() as { text?: unknown } | undefined)?.text ?? '').trim();
  if (!text || text.length > MAX_TEXT) return fail(req, res, `a text of 1 to ${MAX_TEXT} letters`);
  const d = await db();
  const [{ count }] = await d.select('SELECT COUNT(*) AS count FROM $__note');
  if (count >= MAX_NOTES) return fail(req, res, `at most ${MAX_NOTES} notes: delete some first`);
  const created_at = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const result = await d.execute('INSERT INTO $__note (text, created_at) VALUES (?, ?)', [text, created_at]);
  const id = Number((Array.isArray(result) ? result[0] : result)?.insertId);
  ApiHelper.sendJson(req, res, { status: 'ok', note: { id, text, created_at } });
  return true;
};

export const deleteNote = async (req: ServerRequest, res: ServerResponse) => {
  const id = Number((req.locals.json() as { id?: unknown } | undefined)?.id);
  if (!Number.isInteger(id)) return fail(req, res, 'wrong id');
  await (await db()).execute('DELETE FROM $__note WHERE id = ?', [id]);
  ApiHelper.sendJson(req, res, { status: 'ok' });
  return true;
};
