// Files to and from a server of lupine.api in parts (the endpoints of the admin: files, backup, images ...), for
// lupine.web and lupine.native alike: fetch with the cookies of the site. An app with its own fetch (a token in a
// header, the address of the server in a native app) passes it.
//
//   upload: POST <url>?chunkNumber=0&totalChunks=3[&key=...], the body is the part; the answer { status: 'ok', key }
//   download: GET <url>?start=0&length=204800, the headers file-size and part-size

export interface TransferOptions {
  /** bytes of a part, default 200 KB (setTransferChunkSize) */
  chunkSize?: number;
  /** tries of a part, default 3 */
  retries?: number;
  /** a part failed and is tried again (try: 1, 2 ...) */
  onRetry?: (attempt: number) => void;
  /** 0 to 1 */
  onProgress?: (fraction: number, chunk: number, totalChunks: number) => void;
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
}

let chunkSize = 1024 * 200;
export const setTransferChunkSize = (bytes: number) => {
  chunkSize = bytes;
};
export const getTransferChunkSize = () => chunkSize;

const withQuery = (url: string, params: { [name: string]: string | number | undefined }) => {
  const query = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  if (!query) return url;
  return url + (url.includes('?') ? (/[?&]$/.test(url) ? '' : '&') : '?') + query;
};
const request = (o: TransferOptions) => o.fetch || ((url: string, init?: RequestInit) => fetch(url, { credentials: 'include', ...init }));

import type { BlobLike } from './blob';

type Body = BlobLike | string | Uint8Array;

/** one part; the answer of the server ({ status, key }), or undefined after the tries */
export const uploadFileChunk = async (chunk: Body, chunkNumber: number, totalChunks: number, url: string, key: string, o: TransferOptions = {}) => {
  const target = withQuery(url, { chunkNumber, totalChunks, key: key || undefined });
  const tries = o.retries ?? 3;
  for (let attempt = 0; attempt < tries; attempt++) {
    if (attempt) o.onRetry?.(attempt);
    try {
      const response = await request(o)(target, { method: 'POST', body: chunk as any });
      const json = await response.json().catch(() => undefined);
      if (json && json.status) return json; // ok, or an error of the server (not tried again)
    } catch (e) {
      console.log(`uploadFileChunk, try ${attempt + 1}:`, e);
    }
  }
  return undefined;
};

/** a file (or a text, or bytes) in parts: true, or the answer of the server that wasn't ok (undefined: no answer) */
export const uploadFile = async (file: Body, url: string, o: TransferOptions = {}): Promise<true | { status: string; message?: string } | undefined> => {
  const size = o.chunkSize || chunkSize;
  const length = typeof file === 'string' ? file.length : file instanceof Uint8Array ? file.length : file.size;
  const totalChunks = Math.max(1, Math.ceil(length / size));
  let key = '';
  for (let i = 0; i < totalChunks; i++) {
    const chunk = totalChunks === 1 ? file : file instanceof Uint8Array ? file.subarray(i * size, (i + 1) * size) : file.slice(i * size, (i + 1) * size);
    const result = await uploadFileChunk(chunk, i, totalChunks, url, key, o);
    if (!result || result.status !== 'ok') return result;
    key = result.key || key;
    o.onProgress?.(Math.round(((i + 1) / totalChunks) * 100) / 100, i, totalChunks);
  }
  return true;
};

export interface DownloadPart {
  fileSize: number;
  partSize: number;
  arrayBuffer: ArrayBuffer;
}

/** one part from start; null after the tries */
export const downloadFileChunk = async (url: string, start: number, length: number, o: TransferOptions = {}): Promise<DownloadPart | null> => {
  const target = withQuery(url, { start, length });
  const tries = o.retries ?? 3;
  for (let attempt = 0; attempt < tries; attempt++) {
    if (attempt) o.onRetry?.(attempt);
    try {
      const response = await request(o)(target);
      const fileSize = response.headers.get('file-size');
      const partSize = response.headers.get('part-size');
      if (!fileSize || !partSize) return null; // not a file of the server
      return { fileSize: parseInt(fileSize, 10), partSize: parseInt(partSize, 10), arrayBuffer: await response.arrayBuffer() };
    } catch (e) {
      console.log(`downloadFileChunk, try ${attempt + 1}:`, e);
    }
  }
  return null;
};

/**
 * A file in parts: onPart gets each (true: done, false: failed, undefined: go on). true when the whole file came,
 * false when a part didn't.
 */
export const downloadFile = async (url: string, onPart: (part: DownloadPart) => boolean | undefined, o: TransferOptions = {}): Promise<boolean> => {
  const size = o.chunkSize || chunkSize;
  let done = 0;
  let total: number | null = null;
  for (let i = 0; ; i++) {
    const part = await downloadFileChunk(url, done, size, o);
    if (!part) return false;
    total ??= part.fileSize;
    done += part.partSize;
    o.onProgress?.(total ? Math.round((done / total) * 100) / 100 : 1, i, total ? Math.ceil(total / size) : 1);
    const result = onPart(part);
    if (result !== undefined) return result;
    if (done >= total || part.partSize <= 0) return true;
  }
};
