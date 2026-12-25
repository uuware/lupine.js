import type { Beast, BeastKind } from './types';

// What an animal does next: every wish gets a number out of its needs and its nature, the largest one is followed. There
// are no scripts, so things happen that nobody has planned.

export interface Senses {
  /** 0 noon to 1 midnight */
  dark: number;
  /** distance to the nearest player that it notices, and to the nearest other danger; none: large */
  player: number;
  danger: number;
  /** distance to what it could hunt */
  prey: number;
  /** to the middle of its herd, to water, to the place where it lives */
  herd: number;
  water: number;
  home: number;
  /** part of its health */
  health: number;
  /** somebody small of its own kind is near */
  young: boolean;
  /** a random number, 0 to 1 */
  mood: number;
}
export type Wish = 'wander' | 'eat' | 'drink' | 'sleep' | 'flock' | 'flee' | 'watch' | 'fight' | 'hunt' | 'home';
export const WISHES: readonly Wish[] = ['wander', 'eat', 'drink', 'sleep', 'flock', 'flee', 'watch', 'fight', 'hunt', 'home'];

/** its needs grow, its feelings cool down; steps: since the last time */
export const live = (b: Beast, k: BeastKind, steps: number, dark: number): void => {
  const t = steps / 30;
  b.hunger = Math.min(1, b.hunger + t * (k.mind.hunts ? 0.0035 : 0.006));
  b.thirst = Math.min(1, b.thirst + t * 0.004);
  const awake = k.mind.night ? 1 - dark : dark;
  b.tired = Math.max(0, Math.min(1, b.tired + t * (awake > 0.55 ? 0.02 : -0.004)));
  b.fear = Math.max(0, b.fear - t * 0.09);
  b.anger = Math.max(0, b.anger - t * 0.035);
};
/** How much it wishes for each thing. */
export const wishes = (b: Beast, k: BeastKind, s: Senses): { [w in Wish]: number } => {
  const m = k.mind;
  const close = s.player < m.shy ? 1 - s.player / m.shy : 0;
  const threat = s.danger < m.shy * 1.3 ? 1 - s.danger / (m.shy * 1.3) : 0;
  const weak = s.health < 0.35 ? (0.35 - s.health) * 2.4 : 0;
  const bold = m.brave + (s.young ? 0.35 : 0) + b.nature * 0.12;
  return {
    wander: 0.16 + s.mood * 0.12,
    eat: b.hunger * (m.hunts ? 0.3 : 0.82) - 0.12,
    drink: s.water < 1e6 ? b.thirst * 0.95 - 0.25 : 0,
    sleep: b.tired * 0.95 - 0.2,
    flock: m.social * Math.min(1, Math.max(0, s.herd - 130) / 320) * 0.85,
    flee: b.fear * (1.35 - bold) + Math.max(close, threat) * (0.95 - bold) * 1.1 + weak * (1.1 - bold * 0.6),
    watch: Math.max(close, threat) > 0 ? 0.36 : 0,
    fight: b.anger * (0.5 + bold * 0.9) + close * (bold - 0.45) * 1.5 - weak * 0.5,
    hunt: m.hunts ? (s.prey < m.sight ? 0.3 + b.hunger * 0.75 * (1 - (s.prey / m.sight) * 0.5) : 0) - weak : 0,
    home: Math.min(1, Math.max(0, s.home - m.range) / 500),
  };
};
/** the wish that wins; the present one has an advantage, or it would change its mind all the time */
export const decide = (all: { [w in Wish]: number }, now: Wish): Wish => {
  let best: Wish = 'wander';
  let most = -1;
  for (const w of WISHES) {
    const v = all[w] + (w === now ? 0.08 : 0);
    if (v > most) (most = v), (best = w);
  }
  return best;
};
