import type { Rules } from './play';
import { Random, seededRandom } from './random';

/** What a player does in a state; null: gives up. */
export type Bot<S, A> = (state: S, actions: A[], random: Random) => A | null;

export const randomBot = <S, A>(): Bot<S, A> => (_, actions, random) => (actions.length ? random.pick(actions) : null);

/** Takes the action with the best score (of the state after it), sometimes another one: a player who sees one move ahead. */
export const greedyBot = <S, A>(rules: Rules<S, A>, score: (state: S, action: A) => number, slip = 0.1): Bot<S, A> => (state, actions, random) => {
  if (!actions.length) return null;
  if (random.chance(slip)) return random.pick(actions);
  let [best, most] = [actions[0], -Infinity];
  for (const action of random.shuffle(actions)) {
    const next = rules.apply(state, action);
    if (next === null) continue;
    const status = rules.status(next);
    const s = status === 'won' ? Infinity : status === 'lost' ? -Infinity : score(next, action);
    if (s > most) [best, most] = [action, s];
  }
  return best;
};

export interface Playout<S> {
  status: 'won' | 'lost' | 'stuck' | 'endless';
  moves: number;
  state: S;
}
/** A bot plays one game. stuck: nothing can be done any more; endless: more than `most` moves. */
export const playout = <S, A>(rules: Rules<S, A>, start: S, bot: Bot<S, A>, random: Random, most = 1000): Playout<S> => {
  let state = start;
  for (let moves = 0; moves < most; moves++) {
    const status = rules.status(state);
    if (status !== 'playing') return { status, moves, state };
    const action = bot(state, rules.actions(state), random);
    const next = action === null ? null : rules.apply(state, action);
    if (next === null) return { status: 'stuck', moves, state };
    state = next;
  }
  return { status: 'endless', moves: most, state };
};

/** How often a bot wins, 0 to 1: with randomBot a measure of how forgiving a level is. The same numbers each time. */
export const winRate = <S, A>(rules: Rules<S, A>, start: S, bot: Bot<S, A>, o: { games?: number; seed?: number; most?: number } = {}): number => {
  const games = o.games ?? 200;
  const random = seededRandom(o.seed ?? 1);
  let won = 0;
  for (let i = 0; i < games; i++) if (playout(rules, start, bot, random, o.most).status === 'won') won++;
  return won / games;
};
