// How often something was done: a count for each key, from its first time on for so many seconds; then it starts again.
// The primary process keeps one of these for all workers (sharedLimit).

type Count = { n: number; until: number };

export class LimitStore {
  private counts = new Map<string, Count>();
  private swept = 0;
  constructor(private maxKeys = 100000) {}

  /** counts n more: 0; or, when that would be more than `most`, the ms until the count starts again (nothing counted) */
  take(key: string, most: number, ms: number, n = 1, now = Date.now()): number {
    let c = this.counts.get(key);
    if (c && c.until <= now) {
      this.counts.delete(key);
      c = undefined;
    }
    if ((c?.n || 0) + n > most) return c ? c.until - now : ms;
    if (c) c.n += n;
    else {
      this.makeRoom(now);
      this.counts.set(key, { n, until: now + ms });
    }
    return 0;
  }

  /** takes n back (what was counted before it was known, and didn't happen) */
  give(key: string, n = 1) {
    const c = this.counts.get(key);
    if (c && (c.n -= n) <= 0) this.counts.delete(key);
  }

  clear(key: string) {
    this.counts.delete(key);
  }

  get size() {
    return this.counts.size;
  }

  // full: the ones that are over go (looked through at most every 10 s), then the oldest
  private makeRoom(now: number) {
    if (this.counts.size < this.maxKeys) return;
    if (now - this.swept > 10000 || now < this.swept) {
      this.swept = now;
      for (const [key, c] of this.counts) if (c.until <= now) this.counts.delete(key);
    }
    while (this.counts.size >= this.maxKeys) this.counts.delete(this.counts.keys().next().value!);
  }
}
