import { appState, storage } from 'lupine.native.core';
import { createEffect, createSignal, onCleanup, untrack } from 'lupine.core';

/** Settings and saved games under names with a prefix. Reading them in an effect or in JSX follows their changes. */
export const createStore = (prefix: string) => {
  const signals: { [name: string]: ReturnType<typeof createSignal<string | null>> } = {};
  const signal = (name: string) => signals[name] || (signals[name] = createSignal(storage.get(prefix + name)));
  const get = (name: string) => signal(name)[0]();
  const set = (name: string, value: string | null) => {
    storage.set(prefix + name, value);
    signal(name)[1](value);
  };
  return {
    get, set,
    getJson: <T>(name: string, fallback: T): T => {
      try {
        return JSON.parse(get(name) ?? 'null') ?? fallback;
      } catch {
        return fallback;
      }
    },
    setJson: (name: string, value: unknown) => set(name, value === null || value === undefined ? null : JSON.stringify(value)),
    /** a switch: [on, setOn] */
    flag: (name: string, initial = true) => [() => (get(name) ?? String(initial)) === 'true', (on: boolean) => set(name, String(on))] as const,
  };
};
export type Store = ReturnType<typeof createStore>;

export interface Result {
  /** less is better */
  time?: number;
  moves?: number;
  /** more is better */
  score?: number;
  stars?: number;
}

/** The best of two results, each value on its own. */
export const bestResult = (a: Result | undefined, b: Result): Result => {
  const out: Result = { ...a };
  for (const k of ['time', 'moves'] as const) if (b[k] !== undefined) out[k] = Math.min(b[k]!, a?.[k] ?? Infinity);
  for (const k of ['score', 'stars'] as const) if (b[k] !== undefined) out[k] = Math.max(b[k]!, a?.[k] ?? -Infinity);
  return out;
};

/** What has been solved: packs of levels from 1. A level is open when the one before it is solved. */
export const createProgress = (store: Store, name = '-progress') => {
  const all = () => store.getJson<{ [id: string]: Result }>(name, {});
  const id = (pack: string, level: number) => `${pack}_${level}`;
  const solved = (pack: string, levels: number) => Array.from({ length: levels }, (_, i) => i + 1).filter((l) => all()[id(pack, l)]);
  return {
    best: (pack: string, level: number): Result | undefined => all()[id(pack, level)],
    /** returns whether it is better than before */
    save: (pack: string, level: number, result: Result): boolean => {
      const before = untrack(all)[id(pack, level)];
      const best = bestResult(before, result);
      store.setJson(name, { ...untrack(all), [id(pack, level)]: best });
      return !before || JSON.stringify(best) !== JSON.stringify(before);
    },
    count: (pack: string, levels: number) => solved(pack, levels).length,
    stars: () => Object.values(all()).reduce((sum, r) => sum + (r.stars ?? 1), 0),
    /** also after a gap: up to the last solved one + 1 */
    isOpen: (pack: string, level: number, levels = 1000) => level <= Math.max(0, ...solved(pack, levels)) + 1,
    next: (pack: string, levels: number) => Array.from({ length: levels }, (_, i) => i + 1).find((l) => !all()[id(pack, l)]) ?? null,
    clear: () => store.set(name, null),
  };
};
export type Progress = ReturnType<typeof createProgress>;

/**
 * The game that goes on next time: saved when the app goes to the back, when the page is left and every few seconds.
 * snapshot returns null when there is nothing to save (then what is there is removed).
 */
export const autosave = <T>(store: Store, snapshot: () => T | null, o: { name?: string; seconds?: number } = {}) => {
  const name = o.name ?? '-autosave';
  const save = () => untrack(() => store.setJson(name, snapshot()));
  createEffect(() => {
    if (appState() !== 'active') save();
  });
  const timer = setInterval(save, (o.seconds ?? 5) * 1000);
  onCleanup(() => {
    clearInterval(timer);
    save();
  });
  return save;
};
export const loadAutosave = <T>(store: Store, name = '-autosave'): T | null => store.getJson<T | null>(name, null);

/** Points with the highest so far. */
export const createScore = (store: Store, name = '-best') => {
  const [score, setScore] = createSignal(0);
  const best = () => Math.max(Number(store.get(name) ?? 0), score());
  return {
    score, best,
    set: (value: number) => {
      setScore(value);
      if (value > untrack(() => Number(store.get(name) ?? 0))) store.set(name, String(value));
    },
    add(points: number) {
      this.set(untrack(score) + points);
    },
  };
};
