// Failed logins per key (the address of the client, see ipLimitKey): LOGIN_MAX_FAILURES (5) failures, each less than
// LOGIN_LOCK_MINUTES (10) after the one before, lock the key for LOGIN_LOCK_MINUTES. Only that key: other clients can
// still log in, and there is no lock per user name (anyone could lock the admin out with it).

const envNumber = (name: string, fallback: number) => {
  const value = parseInt(process.env[name] || '', 10);
  return value > 0 ? value : fallback;
};

type LoginGuardRecord = { count: number; lockedUntil: number; lastAttempt: number };

export class LoginGuardStore {
  private records = new Map<string, LoginGuardRecord>();
  readonly maxFailures: number;
  readonly lockMs: number;

  constructor(options?: { maxFailures?: number; lockMinutes?: number; maxEntries?: number }) {
    this.maxFailures = options?.maxFailures || envNumber('LOGIN_MAX_FAILURES', 5);
    this.lockMs = (options?.lockMinutes || envNumber('LOGIN_LOCK_MINUTES', 10)) * 60 * 1000;
    this.maxEntries = options?.maxEntries || 10000;
  }
  private maxEntries: number;

  private expired(record: LoginGuardRecord, now: number) {
    return record.lockedUntil > 0 ? record.lockedUntil <= now : now - record.lastAttempt > this.lockMs;
  }

  lockedFor(key: string, now = Date.now()): number {
    const record = this.records.get(key);
    if (!record) return 0;
    if (this.expired(record, now)) {
      this.records.delete(key);
      return 0;
    }
    return record.lockedUntil > now ? record.lockedUntil - now : 0;
  }

  fail(key: string, now = Date.now()): number {
    let record = this.records.get(key);
    if (!record || this.expired(record, now)) {
      record = { count: 0, lockedUntil: 0, lastAttempt: now };
      this.records.delete(key);
      this.makeRoom(now);
    }
    if (record.lockedUntil > now) return 0;
    record.count++;
    record.lastAttempt = now;
    this.records.set(key, record);
    if (record.count >= this.maxFailures) {
      record.lockedUntil = now + this.lockMs;
      return this.lockMs;
    }
    return 0;
  }

  /** one failure less; the lock that it caused goes too */
  undo(key: string) {
    const record = this.records.get(key);
    if (!record) return;
    if (--record.count <= 0) this.records.delete(key);
    else if (record.count < this.maxFailures) record.lockedUntil = 0;
  }

  clear(key: string) {
    this.records.delete(key);
  }

  get size() {
    return this.records.size;
  }

  // a full map: the expired ones go first, then the oldest that are not locked; the locked ones only when all are locked
  private makeRoom(now: number) {
    if (this.records.size < this.maxEntries) return;
    for (const [key, record] of this.records) if (this.expired(record, now)) this.records.delete(key);
    if (this.records.size < this.maxEntries) return;
    for (const [key, record] of this.records) {
      if (record.lockedUntil === 0) this.records.delete(key);
      if (this.records.size < this.maxEntries) return;
    }
    const oldest = this.records.keys().next().value;
    if (oldest !== undefined) this.records.delete(oldest);
  }
}
