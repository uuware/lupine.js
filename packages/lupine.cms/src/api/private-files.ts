// Private files (an image or file field with private: true): only who may read the record gets them. They are kept apart
// from the media (private/… in the store, cms-private/… in the data folder), and a record names them as
// /api/cms/file/2026-12/passport-x7k2pq.pdf; who reads the field by the rules of the collection gets that address signed
// for an hour or two (?e=<until>&s=<signature with the secret of the server>). An address and not the cookie, because the
// pictures of an app and of a mini program are asked for without the token of the member.
//
// A signed address passed on works until it ends; the record read after the right was taken away gives no new one.

import crypto from 'crypto';
import { ServerResponse } from 'http';
import type { ServerRequest } from 'lupine.api';
import type { CollectionDef, RecordErrors } from '../shared/collections';
import { mediaStore, sendStored } from './media-store';

const PATH = '/api/cms/file/';
const NAME = /^\d{4}-\d{2}\/[a-z0-9][a-z0-9_-]*\.[a-z0-9]+$/;
const HOUR = 3600000;

// (without a secret: one of this process; the addresses end with it)
const own = crypto.randomBytes(32).toString('hex');
const sign = (name: string, until: number) =>
  crypto.createHmac('sha256', process.env['CRYPTO_KEY'] || own).update(`cms file|${name}|${until}`).digest('base64url').slice(0, 32);

/** the address of a private file for who may read it now (the same within the hour, so that a browser can keep the file) */
export const signedFile = (stored: unknown, now = Date.now()): unknown => {
  if (typeof stored !== 'string' || !stored.startsWith(PATH)) return stored;
  const name = stored.slice(PATH.length).split('?')[0];
  const until = Math.ceil(now / HOUR) * HOUR + HOUR;
  return `${PATH}${name}?e=${until}&s=${sign(name, until)}`;
};
const isSigned = (name: string, query: URLSearchParams, now = Date.now()) => {
  const until = Number(query.get('e'));
  const given = Buffer.from(query.get('s') || '');
  const right = Buffer.from(sign(name, until));
  return until > now && given.length === right.length && crypto.timingSafeEqual(given, right);
};

const fieldsOf = (def: CollectionDef) => def.fields.filter((f) => f.private && (f.type === 'image' || f.type === 'file'));

/** the values of the private fields of a record for who reads it */
export const signRecord = (def: CollectionDef, item: { [k: string]: unknown }) => {
  for (const f of fieldsOf(def)) if (item[f.name]) item[f.name] = signedFile(item[f.name]);
};

/**
 * What is written into private fields, without its signature. Somebody who isn't an editor writes only an address that is
 * signed now (their upload, a file they may read) or the one that is there: else a name they once knew would become an
 * address again. old: the record now, asked for when it matters.
 */
export const takePrivate = async (def: CollectionDef, values: { [k: string]: unknown }, trusted: boolean, old: () => Promise<{ [k: string]: unknown } | null>): Promise<RecordErrors> => {
  const errors: RecordErrors = {};
  for (const f of fieldsOf(def)) {
    const v = values[f.name];
    if (typeof v !== 'string' || !v.includes(PATH)) continue;
    const at = v.indexOf(PATH);
    const [name, query = ''] = v.slice(at + PATH.length).split('?');
    const stored = PATH + name;
    if (!NAME.test(name) || (!trusted && !isSigned(name, new URLSearchParams(query)) && (await old())?.[f.name] !== stored)) errors[f.name] = { error: 'type' };
    else values[f.name] = stored;
  }
  return errors;
};

/** an uploaded file of a private field: kept, and its address signed */
export const savePrivate = async (name: string, content: Buffer, contentType: string) => {
  await mediaStore().put(`private/${name}`, content, { contentType, onlyNew: true });
  return signedFile(PATH + name) as string;
};

/** GET /file/<name>?e=&s= */
export const sendPrivate = async (req: ServerRequest, res: ServerResponse, name: string): Promise<boolean> =>
  NAME.test(name) && isSigned(name, req.locals.query) && (await sendStored(req, res, `private/${name}`, { private: true }));
