// The media of the site: pictures (and a few other files) that editors upload. They are kept in the store of the site
// (media-store.ts: by default the app's data folder, cms-media/2026-12/name-x7k2pq.jpg, which a rebuild of the web folder
// doesn't touch) and served at /api/cms/media/....
// A name gets 20 random letters, so a file never changes under its name (browsers may keep it for long), and nobody can
// guess it: who has the address may load the file, also one of a record that only its member reads.

import { randomBytes } from 'crypto';
import path from 'path';
import { ServerResponse } from 'http';
import { sanitizeSvgContent, ServerRequest } from 'lupine.api';
import { contentTypeOf, mediaStore, sendStored } from './media-store';
import { FILE_EXTENSIONS, IMAGE_EXTENSIONS } from '../shared/collections';

export interface MediaFile {
  /** 2026-12/hero-x7k2pq.jpg */
  name: string;
  size: number;
  /** ISO time */
  at: string;
  kind: 'image' | 'video' | 'file';
}

const starts = (b: Buffer, at: number, s: string) => b.length >= at + s.length && b.toString('latin1', at, at + s.length) === s;
/** what a file must start with: a picture that is really an html page is refused */
const TYPES: { [ext: string]: { kind: MediaFile['kind']; check: (b: Buffer) => boolean } } = {
  '.jpg': { kind: 'image', check: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  '.jpeg': { kind: 'image', check: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  '.png': { kind: 'image', check: (b) => starts(b, 0, '\x89PNG') },
  '.gif': { kind: 'image', check: (b) => starts(b, 0, 'GIF8') },
  '.webp': { kind: 'image', check: (b) => starts(b, 0, 'RIFF') && starts(b, 8, 'WEBP') },
  '.avif': { kind: 'image', check: (b) => starts(b, 4, 'ftyp') && (starts(b, 8, 'avif') || starts(b, 8, 'avis')) },
  '.ico': { kind: 'image', check: (b) => b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0 },
  '.svg': { kind: 'image', check: (b) => /<svg[\s>]/i.test(b.toString('utf8', 0, Math.min(b.length, 4096))) },
  '.mp4': { kind: 'video', check: (b) => starts(b, 4, 'ftyp') },
  '.webm': { kind: 'video', check: (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 },
  '.pdf': { kind: 'file', check: (b) => starts(b, 0, '%PDF') },
  // attachments (a member's upload, S9): office files are zip or ole2 inside; texts have no zero bytes
  '.zip': { kind: 'file', check: (b) => starts(b, 0, 'PK\x03\x04') || starts(b, 0, 'PK\x05\x06') },
  '.docx': { kind: 'file', check: (b) => starts(b, 0, 'PK\x03\x04') },
  '.xlsx': { kind: 'file', check: (b) => starts(b, 0, 'PK\x03\x04') },
  '.pptx': { kind: 'file', check: (b) => starts(b, 0, 'PK\x03\x04') },
  '.odt': { kind: 'file', check: (b) => starts(b, 0, 'PK\x03\x04') },
  '.ods': { kind: 'file', check: (b) => starts(b, 0, 'PK\x03\x04') },
  '.doc': { kind: 'file', check: (b) => starts(b, 0, '\xd0\xcf\x11\xe0') },
  '.xls': { kind: 'file', check: (b) => starts(b, 0, '\xd0\xcf\x11\xe0') },
  '.txt': { kind: 'file', check: (b) => plainText(b) },
  '.csv': { kind: 'file', check: (b) => plainText(b) },
  '.md': { kind: 'file', check: (b) => plainText(b) },
  '.mp3': { kind: 'file', check: (b) => starts(b, 0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) },
  '.m4a': { kind: 'file', check: (b) => starts(b, 4, 'ftyp') },
  '.wav': { kind: 'file', check: (b) => starts(b, 0, 'RIFF') && starts(b, 8, 'WAVE') },
};
/** a text: no zero bytes and no markup at its start (a page in disguise) */
function plainText(b: Buffer) {
  const head = b.subarray(0, 8192);
  return !head.includes(0) && !/^\s*<(!doctype|html|script|svg)/i.test(head.toString('utf8', 0, 200));
}
export { FILE_EXTENSIONS, IMAGE_EXTENSIONS };
export const MEDIA_EXTENSIONS = Object.keys(TYPES);

const NAME = /^\d{4}-\d{2}\/[a-z0-9][a-z0-9_-]*\.[a-z0-9]+$/;

/** a name of ours (2026-12/hero-x7k2pq.jpg; not ../, other folders) */
export const isMediaName = (name: string) => NAME.test(name);
const keyOf = (name: string) => `media/${name}`;

/** the file of a name on this computer (the local store), or null: not a name of ours, or another store */
export const mediaPath = (name: string): string | null => (NAME.test(name) ? mediaStore().localPath?.(keyOf(name)) || null : null);

const kindOf = (name: string): MediaFile['kind'] => TYPES[path.extname(name).toLowerCase()]?.kind || 'file';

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
  const type = TYPES[ext];
  if (!type) return { error: 'bad_type', message: `Files of this kind can't be uploaded (${MEDIA_EXTENSIONS.join(' ')}).` };
  if (!data?.length) return { error: 'empty', message: 'The file is empty.' };
  if (!type.check(data)) return { error: 'bad_content', message: `The file is not a ${ext.slice(1)} file.` };
  if (ext !== '.svg') return { content: data, kind: type.kind };
  const clean = sanitizeSvgContent(data.toString('utf8'));
  if (!clean) return { error: 'bad_content', message: 'The svg file could not be read.' };
  return { content: Buffer.from(clean, 'utf8'), kind: type.kind };
};

const write = (name: string, content: Buffer) => mediaStore().put(keyOf(name), content, { contentType: contentTypeOf(name), onlyNew: true, immutable: true });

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

/** sends a file to the browser (ranges, ETag; a year in caches); false: not there */
export const sendMedia = (req: ServerRequest, res: ServerResponse, name: string) => (NAME.test(name) ? sendStored(req, res, keyOf(name), { immutable: true }) : Promise.resolve(false));
