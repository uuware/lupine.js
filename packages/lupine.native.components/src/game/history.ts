import { Accessor, createSignal } from 'lupine.core';

export interface History<T> {
  (): T;
  /** a move */
  set(state: T): void;
  /** without a step to undo, such as while something is dragged */
  replace(state: T): void;
  undo(): boolean;
  redo(): boolean;
  canUndo: Accessor<boolean>;
  canRedo: Accessor<boolean>;
  /** moves so far */
  moves: Accessor<number>;
  /** a new game */
  reset(state: T): void;
  /** for a saved game */
  save(): { state: T; past: T[]; future: T[] };
  load(saved: { state: T; past: T[]; future?: T[] }): void;
}

/** A state with undo and redo. States must not be changed in place. */
export const createHistory = <T>(initial: T, limit = 500): History<T> => {
  const [h, set] = createSignal({ past: [] as T[], state: initial, future: [] as T[] });
  return Object.assign(() => h().state, {
    set: (state: T) => void set({ past: [...h().past.slice(-limit + 1), h().state], state, future: [] }),
    replace: (state: T) => void set({ ...h(), state }),
    undo: () => {
      const { past, state, future } = h();
      if (!past.length) return false;
      set({ past: past.slice(0, -1), state: past[past.length - 1], future: [state, ...future] });
      return true;
    },
    redo: () => {
      const { past, state, future } = h();
      if (!future.length) return false;
      set({ past: [...past, state], state: future[0], future: future.slice(1) });
      return true;
    },
    canUndo: () => h().past.length > 0,
    canRedo: () => h().future.length > 0,
    moves: () => h().past.length,
    reset: (state: T) => void set({ past: [], state, future: [] }),
    save: () => h(),
    load: ({ state, past, future = [] }: { state: T; past: T[]; future?: T[] }) => void set({ past, state, future }),
  });
};
