// The media of the site: pictures (and a few other files) that editors upload. They are kept in the store of the site
// (media-store.ts: by default the app's data folder, cms-media/2026-12/name-x7k2pq.jpg, which a rebuild of the web folder
// doesn't touch) and served at /api/cms/media/....
// A name gets 20 random letters, so a file never changes under its name (browsers may keep it for long), and nobody can
// guess it: who has the address may load the file, also one of a record that only its member reads.

import { randomBytes } from 'crypto';
import path from 'path';
import { ServerResponse } from 'http';
import { looksLikeFile, sanitizeSvgContent, ServerRequest } from 'lupine.api';
import { contentTypeOf, mediaStore, sendStored } from './media-store';
import { savePrivate } from './private-files';
import { FILE_EXTENSIONS, IMAGE_EXTENSIONS } from '../shared/collections';

export interface MediaFile {
  /** 2026-12/hero-x7k2pq.jpg */
  name: string;
  size: number;
  /** ISO time */
  at: string;
  kind: 'image' | 'video' | 'file';
}

/** what may be uploaded; the first bytes must be of that kind (looksLikeFile): a picture that is really an html page is refused */
const TYPES: { [ext: string]: MediaFile['kind'] } = Object.fromEntries([
  ...['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.ico', '.svg'].map((e) => [e, 'image']),
  ...['.mp4', '.webm'].map((e) => [e, 'video']),
  // attachments (a member's upload)
  ...['.pdf', '.zip', '.docx', '.xlsx', '.pptx', '.odt', '.ods', '.doc', '.xls', '.txt', '.csv', '.md', '.mp3', '.m4a', '.wav'].map((e) => [e, 'file']),
]);
export { FILE_EXTENSIONS, IMAGE_EXTENSIONS };
export const MEDIA_EXTENSIONS = Object.keys(TYPES);

const NAME = /^\d{4}-\d{2}\/[a-z0-9][a-z0-9_-]*\.[a-z0-9]+$/;

/** a name of ours (2026-12/hero-x7k2pq.jpg; not ../, other folders) */
export const isMediaName = (name: string) => NAME.test(name);
const keyOf = (name: string) => `media/${name}`;

const kindOf = (name: string): MediaFile['kind'] => TYPES[path.extname(name).toLowerCase()] || 'file';

/** all files, the newest first */
export const listMedia = async (): Promise<MediaFile[]> => {
  const out: MediaFile[] = [];
  for (const f of await mediaStore().list('media/')) {
    const name = f.key.slice(6);
    if (NAME.test(name)) out.push({ name, size: f.size, at: f.at, kind: kindOf(name) });
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
};

/** size and time of a file, or null */
export const mediaStat = async (name: string) => (NAME.test(name) ? mediaStore().stat(keyOf(name)) : null);

/** a name for a file: its own name in plain letters, 20 random letters, its extension */
export const mediaName = (filename: string, now = new Date()) => {
  const ext = path.extname(filename).toLowerCase();
  const base =
    path
      .basename(filename, path.extname(filename))
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^[-_]+|[-_]+$/g, '')
      .slice(0, 40) || 'file';
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const random = randomBytes(10).toString('hex');
  return `${month}/${base}-${random}${ext === '.jpeg' ? '.jpg' : ext}`;
};

export type SaveResult = { file: MediaFile } | { error: string; message: string };
/** what may be kept of a file: its type by its first bytes, svg cleaned (no scripts) */
const contentOf = (filename: string, data: Buffer): { content: Buffer; kind: MediaFile['kind'] } | { error: string; message: string } => {
  const ext = path.extname(filename).toLowerCase();
  const kind = TYPES[ext];
  if (!kind) return { error: 'bad_type', message: `Files of this kind can't be uploaded (${MEDIA_EXTENSIONS.join(' ')}).` };
  if (!data?.length) return { error: 'empty', message: 'The file is empty.' };
  if (!looksLikeFile(ext, data)) return { error: 'bad_content', message: `The file is not a ${ext.slice(1)} file.` };
  if (ext !== '.svg') return { content: data, kind };
  const clean = sanitizeSvgContent(data.toString('utf8'));
  if (!clean) return { error: 'bad_content', message: 'The svg file could not be read.' };
  return { content: Buffer.from(clean, 'utf8'), kind };
};

const write = (name: string, content: Buffer) => mediaStore().put(keyOf(name), content, { contentType: contentTypeOf(name), onlyNew: true, immutable: true });

/** a file of a private field (private-files.ts): the same checks, its address signed */
export const savePrivateMedia = async (filename: string, data: Buffer): Promise<{ url: string; name: string; size: number } | { error: string; message: string }> => {
  const c = contentOf(filename, data);
  if ('error' in c) return c;
  const name = mediaName(filename);
  if (!NAME.test(name)) return { error: 'bad_name', message: 'The name of the file is not valid.' };
  return { url: await savePrivate(name, c.content, contentTypeOf(name)), name, size: c.content.length };
};

/** keeps an uploaded file under a new name */
export const saveMedia = async (filename: string, data: Buffer): Promise<SaveResult> => {
  const c = contentOf(filename, data);
  if ('error' in c) return c;
  const name = mediaName(filename);
  if (!NAME.test(name)) return { error: 'bad_name', message: 'The name of the file is not valid.' };
  if (!(await write(name, c.content))) return { error: 'exists', message: 'Try again.' };
  return { file: { name, size: c.content.length, at: new Date().toISOString(), kind: c.kind } };
};

/** keeps a file under its own name (an import: the pages point to it); a file that is there already stays (exists) */
export const putMedia = async (name: string, data: Buffer): Promise<SaveResult | { exists: true }> => {
  if (!NAME.test(name)) return { error: 'bad_name', message: 'The name of the file is not valid.' };
  const c = contentOf(name, data);
  if ('error' in c) return c;
  if (!(await write(name, c.content))) return { exists: true };
  return { file: { name, size: c.content.length, at: new Date().toISOString(), kind: c.kind } };
};

/** the bytes of a file, or null */
export const readMedia = async (name: string): Promise<Buffer | null> => (NAME.test(name) ? (await mediaStore().get(keyOf(name)))?.data ?? null : null);

export const deleteMedia = async (name: string): Promise<boolean> => {
  if (!NAME.test(name) || !(await mediaStore().stat(keyOf(name)))) return false;
  await mediaStore().delete(keyOf(name));
  return true;
};
export const deletePrivateMedia = async (name: string) => void (NAME.test(name) && (await mediaStore().delete(`private/${name}`)));

/** sends a file to the browser (ranges, ETag; a year in caches); false: not there */
export const sendMedia = (req: ServerRequest, res: ServerResponse, name: string) => (NAME.test(name) ? sendStored(req, res, keyOf(name), { immutable: true }) : Promise.resolve(false));
