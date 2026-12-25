// How often one address may ask: so many a minute, counted in the memory of each process of the server.
//
// Only two counts are kept: those of this minute and those of the one before (it counts for the part that is still less
// than a minute ago). When a minute is over the older one is dropped as a whole: an address that stays away is forgotten
// after two minutes at most, without a timer and without looking through the others. At most MOST_KEYS addresses a minute
// are remembered (some MB); what comes after them isn't counted (a flood from that many is for the proxy or the CDN).

const WINDOW_MS = 60000;
const MOST_KEYS = 50000;

export class RateLimit {
  private from = 0;
  private now = new Map<string, number>();
  private before = new Map<string, number>();

  constructor(readonly most: number) {}

  /** one more from this key: true when it is too many (then it isn't counted) */
  over(key: string, at = Date.now()): boolean {
    const passed = at - this.from;
    if (passed >= WINDOW_MS || passed < 0) {
      this.before = passed >= 0 && passed < 2 * WINDOW_MS ? this.now : new Map();
      this.now = new Map();
      this.from = at - (at % WINDOW_MS);
    }
    const n = this.now.get(key) || 0;
    const rest = 1 - (at - this.from) / WINDOW_MS;
    if (n + (this.before.get(key) || 0) * rest >= this.most) return true;
    if (n || this.now.size < MOST_KEYS) this.now.set(key, n + 1);
    return false;
  }

  /** how many keys it remembers */
  get size() {
    return this.now.size + this.before.size;
  }
}
