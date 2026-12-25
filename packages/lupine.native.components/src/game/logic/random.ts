// The same numbers for the same seed on every platform (mulberry32).

export interface Random {
  /** 0 to 1, without 1 */
  (): number;
  /** 0 to n - 1, or from to to */
  int(n: number): number;
  between(from: number, to: number): number;
  pick<T>(list: readonly T[]): T;
  /** a new list */
  shuffle<T>(list: readonly T[]): T[];
  chance(p: number): boolean;
  /** to go on later with seededRandom(state()) */
  state(): number;
}

/** a number for a text, such as a level's name or the day */
export const hashText = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

export const seededRandom = (seed: number | string = Math.floor(Math.random() * 4294967296)): Random => {
  let s = typeof seed === 'string' ? hashText(seed) : seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  return Object.assign(next, {
    int,
    between: (from: number, to: number) => from + int(to - from + 1),
    pick: <T>(list: readonly T[]) => list[int(list.length)],
    shuffle: <T>(list: readonly T[]) => {
      const out = list.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    chance: (p: number) => next() < p,
    state: () => s,
  });
};
