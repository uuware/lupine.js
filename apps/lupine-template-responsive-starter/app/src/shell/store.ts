import { createSignal, storage } from 'lupine.native.core';

// What the app keeps on the device (on the web: in the browser). storage is for small values; a big app would keep its
// notes in files (lupine.native.core: writeFile) or on a server (fetch).

export interface Note {
  id: number;
  title: string;
  content: string;
  /** '' or '#e53935' */
  color: string;
  updatedAt: number;
}

const read = <T>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(storage.get(key) || 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
};

const [list, setList] = createSignal<Note[]>(read<Note[]>('notes', []));
const keep = (next: Note[]) => {
  setList(next);
  storage.set('notes', JSON.stringify(next));
};

/** The notes, the newest (or the one dragged up) first. Changed notes are new objects, the others stay: lists keep their rows. */
export const notes = {
  list,
  get: (id: number) => list().find((n) => n.id === id),
  /** a new one without id; returns its id */
  save: (note: { id?: number; title: string; content: string; color: string }): number => {
    const now = Date.now();
    if (note.id) {
      keep(list().map((n) => (n.id === note.id ? { ...n, ...note, id: n.id, updatedAt: now } : n)));
      return note.id;
    }
    const id = list().reduce((max, n) => Math.max(max, n.id + 1), now);
    keep([{ id, title: note.title, content: note.content, color: note.color, updatedAt: now }, ...list()]);
    return id;
  },
  remove: (id: number) => keep(list().filter((n) => n.id !== id)),
  /** after dragging */
  reorder: (next: Note[]) => keep(next),
  search: (query: string) => {
    const q = query.trim().toLowerCase();
    return q ? list().filter((n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)) : [];
  },
};

const [history, setHistory] = createSignal<string[]>(read<string[]>('search-history', []));
const keepHistory = (next: string[]) => {
  setHistory(next);
  storage.set('search-history', next.length ? JSON.stringify(next) : null);
};

/** What was searched for, the last one first. */
export const searchHistory = {
  list: history,
  add: (query: string) => {
    const q = query.trim();
    if (q) keepHistory([q, ...history().filter((h) => h !== q)].slice(0, 10));
  },
  clear: () => keepHistory([]),
};

export const clearAllData = () => {
  keep([]);
  keepHistory([]);
};
