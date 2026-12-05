/**
 * Reactive core (signals), modelled on SolidJS. Shared by lupine.web and lupine.native.*.
 *
 * Rules of this file: no imports, no DOM, no platform globals. It has to run unchanged in browsers,
 * Node (SSR) and bare Hermes.
 *
 * - A read inside a memo / effect / JSX function subscribes to the signal.
 * - A write is visible to reads immediately; effects run once, in the next microtask (or `flush()`).
 * - There is no compiler: put a function in JSX to make that place reactive: `{count}` or `{() => count() + 1}`.
 *   `{count()}` is read once and never updates.
 */

export type Accessor<T> = () => T;
export type Setter<T> = (value: T | ((prev: T) => T)) => T;
export interface SignalOptions<T> {
  /** Return true if the value should be treated as unchanged. `false` means every write notifies. Default: Object.is */
  equals?: false | ((prev: T, next: T) => boolean);
}

const CLEAN = 0;
const CHECK = 1; // a memo it depends on may have changed
const DIRTY = 2;
const DISPOSED = 3;

export interface Owner {
  parent: Owner | null;
  owned: Set<Owner> | null;
  cleanups: (() => void)[] | null;
  /** createEffect calls held back until `releaseEffects` (the owner's UI isn't mounted yet) */
  deferred: Computation[] | null;
  disposed: boolean;
}

interface Source {
  value: any;
  observers: Set<Computation>;
  equals: false | ((prev: any, next: any) => boolean);
  memo: Computation | null;
  empty?: boolean; // a memo that has no value yet: nothing to compare with, nobody to tell
}

export interface Computation extends Owner {
  id: number;
  fn: () => any;
  state: number;
  sources: Set<Source>;
  source: Source | null; // for a memo
  queue: Computation[] | null; // for an effect
}

let currentOwner: Owner | null = null;
let currentObserver: Computation | null = null;
let serverMode = false;
let nextId = 1;

const renderQueue: Computation[] = [];
const userQueue: Computation[] = [];
let scheduled = false;
let flushing = false;

/** SSR: signals are read once, nothing subscribes and createEffect doesn't run. Returns the previous mode. */
export const setServerMode = (on: boolean): boolean => {
  const prev = serverMode;
  serverMode = on;
  return prev;
};

const newOwner = (parent: Owner | null): Owner => {
  const owner: Owner = { parent, owned: null, cleanups: null, deferred: null, disposed: false };
  adopt(parent, owner);
  return owner;
};

const adopt = (parent: Owner | null, child: Owner) => {
  if (parent) (parent.owned || (parent.owned = new Set())).add(child);
};

const newSource = (value: any, equals: Source['equals'] | undefined): Source => ({
  value,
  observers: new Set(),
  equals: equals === undefined ? Object.is : equals,
  memo: null,
});

const newComputation = (fn: () => any, queue: Computation[] | null): Computation => {
  const node = newOwner(currentOwner) as Computation;
  node.id = nextId++;
  node.fn = fn;
  node.state = DIRTY;
  node.sources = new Set();
  node.source = null;
  node.queue = queue;
  return node;
};

const track = (source: Source) => {
  if (currentObserver && !serverMode && currentObserver.state !== DISPOSED) {
    currentObserver.sources.add(source);
    source.observers.add(currentObserver);
  }
};

const write = (source: Source, value: any) => {
  if (source.equals && source.equals(source.value, value)) return;
  source.value = value;
  source.observers.forEach((o) => mark(o, DIRTY));
};

const mark = (node: Computation, state: number) => {
  if (node.state >= state) return;
  const wasClean = node.state === CLEAN;
  node.state = state;
  if (!wasClean) return;
  if (node.queue) enqueue(node);
  else node.source!.observers.forEach((o) => mark(o, CHECK));
};

const enqueue = (node: Computation) => {
  node.queue!.push(node);
  if (!scheduled && !flushing) {
    scheduled = true;
    Promise.resolve().then(flush);
  }
};

const refresh = (node: Computation) => {
  if (node.state === CHECK) {
    // forEach can't stop early, so the body is skipped once the answer is known
    node.sources.forEach((s) => {
      if (s.memo && node.state === CHECK) refresh(s.memo);
    });
    if (node.state === CHECK) node.state = CLEAN;
  }
  if (node.state === DIRTY) run(node);
};

const run = (node: Computation) => {
  reset(node);
  node.state = CLEAN;
  const owner = currentOwner;
  const observer = currentObserver;
  currentOwner = currentObserver = node;
  let value;
  try {
    value = node.fn();
  } catch (e) {
    // a failed memo is computed again by the next read
    if (node.source && !node.disposed) node.state = DIRTY;
    throw e;
  } finally {
    currentOwner = owner;
    currentObserver = observer;
  }
  const { source } = node;
  if (!source) return;
  if (source.empty) {
    source.empty = false;
    source.value = value;
  } else {
    write(source, value);
  }
};

/** Dispose what the last run created and drop its subscriptions. */
const reset = (owner: Owner) => {
  const { owned, cleanups } = owner;
  const sources = (owner as Computation).sources;
  owner.owned = owner.cleanups = null;
  if (owned) owned.forEach(dispose);
  if (sources) {
    sources.forEach((s) => s.observers.delete(owner as Computation));
    sources.clear();
  }
  if (cleanups) {
    const observer = currentObserver;
    currentObserver = null;
    try {
      for (let i = cleanups.length - 1; i >= 0; i--) {
        try {
          cleanups[i]();
        } catch (e) {
          // one failing cleanup must not keep the others from running
          reportError(e);
        }
      }
    } finally {
      currentObserver = observer;
    }
  }
};

const dispose = (owner: Owner) => {
  if (owner.disposed) return;
  owner.disposed = true;
  owner.deferred = null;
  if ((owner as Computation).sources) (owner as Computation).state = DISPOSED;
  reset(owner);
};

const reportError = (e: any) => {
  Promise.resolve().then(() => {
    throw e;
  });
};

/** Apply all pending updates now. */
export const flush = () => {
  if (flushing) return;
  flushing = true;
  let error: any;
  let failed = false;
  let rounds = 0;
  try {
    while (renderQueue.length || userQueue.length) {
      if (++rounds > 1000) {
        renderQueue.length = userQueue.length = 0;
        throw new Error('Lupine: effects keep triggering each other (infinite loop)');
      }
      // all UI updates first, then user effects. A parent has a lower id than what it created, so it runs first
      // and can dispose its children before they run.
      const batch = (renderQueue.length ? renderQueue : userQueue).splice(0);
      batch.sort((a, b) => a.id - b.id);
      for (let i = 0; i < batch.length; i++) {
        try {
          refresh(batch[i]);
        } catch (e) {
          if (!failed) error = e;
          failed = true;
        }
      }
    }
  } finally {
    flushing = false;
    scheduled = false;
  }
  if (failed) throw error;
};

/**
 * const [count, setCount] = createSignal(0);
 * count(); setCount(1); setCount((c) => c + 1);
 *
 * It can be called anywhere, and the component function runs only once:
 *   <p>{count}</p>  <p class={() => (count() > 9 ? 'big' : '')}>{() => `total: ${count()}`}</p>
 */
export const createSignal = <T>(value: T, options?: SignalOptions<T>): [Accessor<T>, Setter<T>] => {
  const source = newSource(value, options && options.equals);
  return [
    () => {
      track(source);
      return source.value;
    },
    (next: any) => {
      const v = typeof next === 'function' ? next(source.value) : next;
      write(source, v);
      return v;
    },
  ];
};

/** A cached derived value. It is computed on the first read, and again only after something it read has changed. */
export const createMemo = <T>(fn: () => T, options?: SignalOptions<T>): Accessor<T> => {
  if (serverMode) return () => untrack(fn);
  const source = newSource(undefined, options && options.equals);
  const node = newComputation(fn, null);
  source.empty = true;
  node.source = source;
  source.memo = node;
  return () => {
    refresh(node);
    track(source);
    return source.value;
  };
};

/** Run `fn` after the UI is updated, and again whenever a signal it read has changed. Doesn't run in SSR. */
export const createEffect = (fn: () => void) => {
  if (serverMode) return;
  const node = newComputation(fn, userQueue);
  for (let o: Owner | null = currentOwner; o; o = o.parent) {
    if (o.deferred) {
      o.deferred.push(node);
      return;
    }
  }
  enqueue(node);
};

/** Run `fn` once, when the component is in the page. Doesn't run in SSR. */
export const onMount = (fn: () => void) => createEffect(() => untrack(fn));

/** For renderers: like createEffect, but the first run is now, and later runs come before user effects. */
export const createRenderEffect = (fn: () => void) => {
  if (serverMode) {
    untrack(fn);
    return;
  }
  run(newComputation(fn, renderQueue));
};

/** Read signals without subscribing. */
export const untrack = <T>(fn: () => T): T => {
  const observer = currentObserver;
  currentObserver = null;
  try {
    return fn();
  } finally {
    currentObserver = observer;
  }
};

/** Run `fn` when the current effect / memo re-runs, or the current component is removed. */
export const onCleanup = (fn: () => void) => {
  if (currentOwner) (currentOwner.cleanups || (currentOwner.cleanups = [])).push(fn);
};

/** Create a scope that lives until `dispose` is called (or until its parent scope is disposed). */
export const createRoot = <T>(fn: (dispose: () => void) => T, parent: Owner | null = currentOwner): T => {
  const owner = newOwner(parent);
  return runWithOwner(owner, () => fn(() => disposeOwner(owner)));
};

export const getOwner = () => currentOwner;

export const runWithOwner = <T>(owner: Owner | null, fn: () => T): T => {
  const prev = currentOwner;
  currentOwner = owner;
  try {
    return untrack(fn);
  } finally {
    currentOwner = prev;
  }
};

/** For renderers: a detached scope whose createEffect calls wait for `releaseEffects`. */
export const createDeferredOwner = (): Owner => {
  const owner = newOwner(null);
  owner.deferred = [];
  return owner;
};

export const releaseEffects = (owner: Owner) => {
  const { deferred } = owner;
  owner.deferred = null;
  if (deferred) deferred.forEach((node) => node.state !== DISPOSED && enqueue(node));
};

export const disposeOwner = (owner: Owner) => {
  if (owner.parent && owner.parent.owned) owner.parent.owned.delete(owner);
  dispose(owner);
};

/** True if something in this scope needs a later disposal. */
export const ownerInUse = (owner: Owner) => !!(owner.owned || owner.cleanups);
