// The files of an app in a browser: in IndexedDB, by path (/files/documents/..., /files/cache/...).

let db: Promise<IDBDatabase> | null = null;
const open = () =>
  (db = db ||
    new Promise((done, fail) => {
      const r = indexedDB.open('lupine-files', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => done(r.result);
      r.onerror = () => fail(r.error);
    }));
export const store = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const s = (await open()).transaction('files', mode).objectStore('files');
  return new Promise((done, fail) => {
    const r = fn(s);
    r.onsuccess = () => done(r.result);
    r.onerror = () => fail(r.error);
  });
};
export type StoredFile = { data: ArrayBuffer; modified: number };
export const bytes = (data: string | ArrayBuffer): ArrayBuffer => (typeof data === 'string' ? (new TextEncoder().encode(data).buffer as ArrayBuffer) : data);
export const read = async (path: string): Promise<ArrayBuffer> => {
  if (/^(https?:|blob:|data:)/.test(path) || !path.startsWith('file:')) {
    // a bundled file
    if (!path.startsWith('/files/')) return (await fetch(path)).arrayBuffer();
  }
  const f = (await store('readonly', (s) => s.get(path))) as StoredFile | undefined;
  if (!f) throw new Error(`cannot read ${path}`);
  return f.data;
};
export const write = (path: string, data: ArrayBuffer) => store('readwrite', (s) => s.put({ data, modified: Date.now() } as StoredFile, path));
export const keys = async (prefix: string) => ((await store('readonly', (s) => s.getAllKeys())) as string[]).filter((k) => k.startsWith(prefix));
