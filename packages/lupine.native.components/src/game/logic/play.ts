import type { Random } from './random';

/**
 * The rules of a game, apart from everything that is seen: a state, what may be done in it, and the state after that.
 * States are plain data (JSON) and never changed in place, so undo, hints, saved games, shares, bots and tests all work
 * with the same few functions. What is left to chance comes from a seed in the state (seededRandom(state.seed)).
 */
export interface Rules<S, A> {
  /** the state after an action; null: it is not allowed */
  apply: (state: S, action: A) => S | null;
  /** what can be done; for bots, solvers and hints */
  actions: (state: S) => A[];
  status: (state: S) => 'playing' | 'won' | 'lost';
}

/** A game that was played: enough to play it again. */
export interface Replay<S, A> {
  start: S;
  actions: A[];
}

/** One game that is being played, without signals: createHistory of game/view shows one on a page. */
export const createPlay = <S, A>(rules: Rules<S, A>, start: S, past: A[] = []) => {
  let states = [start];
  let done: A[] = [];
  let ahead: A[] = [];
  const play = {
    state: () => states[states.length - 1],
    status: () => rules.status(play.state()),
    moves: () => done.length,
    /** false: not allowed, nothing has changed */
    do: (action: A): boolean => {
      const next = rules.apply(play.state(), action);
      if (next === null) return false;
      states.push(next);
      done.push(action);
      ahead = [];
      return true;
    },
    undo: (): boolean => {
      if (!done.length) return false;
      states.pop();
      ahead.push(done.pop()!);
      return true;
    },
    redo: (): boolean => {
      const action = ahead[ahead.length - 1];
      if (action === undefined) return false;
      const rest = ahead.slice(0, -1);
      play.do(action);
      ahead = rest;
      return true;
    },
    restart: () => {
      states = [start];
      done = [];
      ahead = [];
    },
    replay: (): Replay<S, A> => ({ start, actions: done.slice() }),
  };
  for (const action of past) if (!play.do(action)) throw new Error(`replay: action ${done.length + 1} is not allowed`);
  return play;
};
export type Play<S, A> = ReturnType<typeof createPlay<S, A>>;

/** Plays actions again from the start: the last state, or null when one of them is not allowed (a level or rules that have changed). */
export const replay = <S, A>(rules: Rules<S, A>, r: Replay<S, A>): S | null => {
  let state: S | null = r.start;
  for (const action of r.actions) if ((state = rules.apply(state, action)) === null) return null;
  return state;
};

/** The first of `make(1), make(2) …` that passes; for levels: made at random, kept when they are good. */
export const firstGood = <T>(random: Random, make: (random: Random) => T | null, good: (made: T) => boolean = () => true, tries = 1000): T | null => {
  for (let i = 0; i < tries; i++) {
    const made = make(random);
    if (made !== null && good(made)) return made;
  }
  return null;
};
