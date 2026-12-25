import type { Rules } from './play';

export interface SolveOptions<S, A> {
  /** states that are the same for the game have the same key (sort what is interchangeable: that saves most of the work); default JSON */
  key?: (state: S) => string;
  /**
   * An estimate of how many actions are missing. Without it, the shortest solution is found (breadth first). With an
   * estimate that is never too high it is still the shortest; with a rough one a solution is found much sooner.
   */
  estimate?: (state: S) => number;
  /** how much the estimate counts, default 1; 2 to 5: sooner, not the shortest */
  greed?: number;
  /** what is worth trying, best first; default: rules.actions */
  actions?: (state: S) => A[];
  /** gives up after so many states, default 200,000 */
  most?: number;
  /** gives up after so many ms (then the result depends on the computer: not for making levels) */
  ms?: number;
}
export interface Solution<A> {
  /** 'solved'; 'none': there is no solution; 'unknown': gave up */
  result: 'solved' | 'none' | 'unknown';
  actions: A[];
  /** states that were looked at: a measure of how hard it is to search */
  states: number;
}

/** From a state to one that is won: breadth first, or A* with an estimate. */
export const solve = <S, A>(rules: Rules<S, A>, start: S, o: SolveOptions<S, A> = {}): Solution<A> => {
  const key = o.key ?? ((s: S) => JSON.stringify(s));
  const actions = o.actions ?? rules.actions;
  const most = o.most ?? 200000;
  const until = o.ms ? Date.now() + o.ms : Infinity;
  interface Node {
    state: S;
    from: Node | null;
    action: A | null;
    depth: number;
  }
  const way = (n: Node): A[] => {
    const list: A[] = [];
    for (let at: Node | null = n; at?.from; at = at.from) list.push(at.action!);
    return list.reverse();
  };
  const first: Node = { state: start, from: null, action: null, depth: 0 };
  if (rules.status(start) === 'won') return { result: 'solved', actions: [], states: 1 };
  const best = new Map([[key(start), 0]]);
  // the cheapest first, of these the newest (it is the deepest); without an estimate simply one after the other
  const open = o.estimate ? createHeap<Node>((n) => Math.round((n.depth + o.estimate!(n.state) * (o.greed ?? 1)) * 1024)) : createQueue<Node>();
  open.add(first);
  let states = 0;
  for (let n = open.next(); n; n = open.next()) {
    if (o.estimate) {
      if (rules.status(n.state) === 'won') return { result: 'solved', actions: way(n), states };
      if (n.depth > best.get(key(n.state))!) continue;
    }
    if (++states > most || (states % 256 === 0 && Date.now() > until)) return { result: 'unknown', actions: [], states };
    for (const action of actions(n.state)) {
      const state = rules.apply(n.state, action);
      if (state === null) continue;
      const next: Node = { state, from: n, action, depth: n.depth + 1 };
      const status = rules.status(state);
      if (status === 'lost') continue;
      if (status === 'won' && !o.estimate) return { result: 'solved', actions: way(next), states };
      const k = key(state);
      const known = best.get(k);
      if (known !== undefined && known <= next.depth) continue;
      best.set(k, next.depth);
      open.add(next);
    }
  }
  return { result: 'none', actions: [], states };
};

const createQueue = <T>() => {
  const list: T[] = [];
  let at = 0;
  return { add: (item: T) => void list.push(item), next: (): T | undefined => list[at++] };
};
/** The smallest cost first; of equal ones the last that was added. */
export const createHeap = <T>(cost: (item: T) => number) => {
  const items: { item: T; cost: number; order: number }[] = [];
  let order = 0;
  const before = (a: number, b: number) => items[a].cost < items[b].cost || (items[a].cost === items[b].cost && items[a].order > items[b].order);
  const swap = (a: number, b: number) => ([items[a], items[b]] = [items[b], items[a]]);
  return {
    size: () => items.length,
    add: (item: T) => {
      items.push({ item, cost: cost(item), order: order++ });
      for (let i = items.length - 1; i > 0; ) {
        const up = (i - 1) >> 1;
        if (!before(i, up)) break;
        swap(i, up);
        i = up;
      }
    },
    next: (): T | undefined => {
      if (!items.length) return undefined;
      swap(0, items.length - 1);
      const { item } = items.pop()!;
      for (let i = 0; ; ) {
        let least = i;
        for (const down of [2 * i + 1, 2 * i + 2]) if (down < items.length && before(down, least)) least = down;
        if (least === i) break;
        swap(i, least);
        i = least;
      }
      return item;
    },
  };
};

/**
 * Depth first with memory of dead ends: for games with long solutions where any solution will do (sorting, sending away,
 * filling). actions: best first makes it fast.
 */
export const solveDeep = <S, A>(rules: Rules<S, A>, start: S, o: SolveOptions<S, A> = {}): Solution<A> => {
  const key = o.key ?? ((s: S) => JSON.stringify(s));
  const actions = o.actions ?? rules.actions;
  const most = o.most ?? 200000;
  const until = o.ms ? Date.now() + o.ms : Infinity;
  if (rules.status(start) === 'won') return { result: 'solved', actions: [], states: 1 };
  const seen = new Set([key(start)]);
  const stack: { state: S; list: A[]; i: number }[] = [{ state: start, list: actions(start), i: 0 }];
  const way: A[] = [];
  let states = 1;
  while (stack.length) {
    const top = stack[stack.length - 1];
    if (top.i >= top.list.length) {
      stack.pop();
      way.pop();
      continue;
    }
    const action = top.list[top.i++];
    const state = rules.apply(top.state, action);
    if (state === null) continue;
    const status = rules.status(state);
    if (status === 'won') return { result: 'solved', actions: [...way, action], states };
    if (status === 'lost') continue;
    const k = key(state);
    if (seen.has(k)) continue;
    seen.add(k);
    if (++states > most || (states % 256 === 0 && Date.now() > until)) return { result: 'unknown', actions: [], states };
    way.push(action);
    stack.push({ state, list: actions(state), i: 0 });
  }
  return { result: 'none', actions: [], states };
};

/** How many solutions a puzzle has, up to `most` (2 is enough to know whether there is only one). next: the ways to go on; [] is a dead end. */
export const countSolutions = <S>(start: S, solved: (state: S) => boolean, next: (state: S) => S[], most = 2, work = 1000000): number => {
  let found = 0;
  let left = work;
  const stack = [start];
  while (stack.length && found < most) {
    if (left-- <= 0) return -1;
    const state = stack.pop()!;
    if (solved(state)) found++;
    else stack.push(...next(state));
  }
  return found;
};
