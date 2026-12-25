// What one can have: materials, food, weapons, clothes, helpers. All of it is data; this file counts it.

export interface Item {
  id: string;
  kind: 'stuff' | 'food' | 'weapon' | 'wear' | 'help';
  /** 1: from the first zone */
  tier: number;
  /** weapon: its class (WeaponClass) */
  cls?: string;
  power?: number;
  /** what only it can do: name, how much */
  perk?: readonly [string, number];
  /** clothes: where they are worn, how much they hold off */
  slot?: string;
  guard?: number;
  /** a set: enough parts of one give its perk */
  set?: string;
  resist?: { [kind: string]: number };
  /** food: what it does and for how many steps; heal: at once */
  eat?: { heal?: number; steps?: number; hp?: number; wind?: number; power?: number; guard?: number; speed?: number; luck?: number; resist?: { [kind: string]: number } };
  /** helper: used up when used */
  help?: { steps?: number; power?: number; guard?: number; speed?: number; resist?: { [kind: string]: number }; up?: boolean };
}
export type Bag = { [id: string]: number };
export interface Recipe {
  id: string;
  n?: number;
  needs: Bag;
  /** a building of the camp and its level */
  at: string;
  level: number;
}
export interface Wear {
  [slot: string]: string;
}
export const count = (bag: Bag): number => {
  let n = 0;
  for (const k in bag) n += bag[k];
  return n;
};
export const put = (bag: Bag, id: string, n = 1): void => {
  const v = (bag[id] ?? 0) + n;
  if (v > 0) bag[id] = v;
  else delete bag[id];
};
export const has = (needs: Bag, ...bags: readonly Bag[]): boolean => {
  for (const id in needs) {
    let n = 0;
    for (const b of bags) n += b[id] ?? 0;
    if (n < needs[id]) return false;
  }
  return true;
};
/** what is still wanted for it */
export const missing = (needs: Bag, ...bags: readonly Bag[]): Bag => {
  const out: Bag = {};
  for (const id in needs) {
    let n = needs[id];
    for (const b of bags) n -= b[id] ?? 0;
    if (n > 0) out[id] = n;
  }
  return out;
};
/** out of the first bag that has it */
export const take = (needs: Bag, ...bags: readonly Bag[]): void => {
  for (const id in needs) {
    let n = needs[id];
    for (const b of bags) {
      const m = Math.min(n, b[id] ?? 0);
      if (m > 0) put(b, id, -m);
      n -= m;
    }
  }
};
/** What a thing that has been made better costs once more: the largest part of its recipe. level: the one it gets (2, 3 …) */
export const betterNeeds = (recipe: Recipe, level: number): Bag => {
  const out: Bag = {};
  for (const id in recipe.needs) out[id] = Math.max(1, Math.round(recipe.needs[id] * (level === 2 ? 0.5 : 0.75)));
  return out;
};
