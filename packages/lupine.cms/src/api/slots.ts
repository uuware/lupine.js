// The times that may be booked on a day (a data source { from: 'slots' }): the hours of work, cut into starts every
// `step` minutes, each as long as `duration`, without those that meet what is booked already (records of a
// collection whose times may not overlap, read as the server by its own settings: only their times) and those too soon. Times are the server's (its time
// zone), sent as ISO times (2026-12-18T01:30:00.000Z) with their local 'HH:MM'.

import { DataSource, isObject } from '../shared/model';
import { bindFilter, Filter } from '../shared/collections';
import { getCollection, listRecords, Who } from './collections';

const SERVER: Who = { user: null, editor: true };

export interface SlotsQuery {
  /** the day, 'YYYY-MM-DD' (default: today) */
  day?: unknown;
  /**
   * the hours of work: '09:00-12:00, 13:00-18:00' (every day), or by the day of the week and by dates:
   * { mon: '09:00-18:00', sat: '10:00-14:00', '2026-12-25': '' } (a date first; a day without hours: none)
   */
  hours: unknown;
  /** minutes */
  duration: unknown;
  /** minutes between two starts (default 15) */
  step?: unknown;
  /** not before now + these minutes (default 0) */
  lead?: unknown;
  /** the booked ones too (free: false), for a timetable (default: only the free ones) */
  all?: boolean;
}

export interface Slot {
  start: string;
  end: string;
  /** 'HH:MM' */
  time: string;
  free: boolean;
}

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const two = (n: number) => String(n).padStart(2, '0');
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

/** 'YYYY-MM-DD' of a value, else today (the server's) */
export const dayOf = (v: unknown): string => {
  const s = typeof v === 'string' ? v.trim().slice(0, 10) : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00`).getTime())) return s;
  const d = new Date();
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

/** the hours of a day: [from, to] in minutes after 0:00 */
export const hoursOn = (hours: unknown, day: string): [number, number][] => {
  let text: unknown = hours;
  if (typeof hours === 'string' && hours.trim().startsWith('{')) {
    try {
      text = JSON.parse(hours);
    } catch {
      return [];
    }
  }
  if (isObject(text)) {
    const o = text as { [k: string]: unknown };
    const dow = DAYS[new Date(`${day}T12:00:00`).getDay()];
    text = day in o ? o[day] : dow in o ? o[dow] : o['*'] ?? '';
  }
  if (typeof text !== 'string') return [];
  const out: [number, number][] = [];
  for (const part of text.split(/[,;]/)) {
    const m = /^\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*$/.exec(part);
    if (!m) continue;
    const a = +m[1] * 60 + +m[2];
    const b = +m[3] * 60 + +m[4];
    if (b > a && b <= 24 * 60) out.push([a, b]);
    if (out.length >= 20) break;
  }
  return out;
};

/** the slots of a day; taken: the times booked already ([start, end] ISO or Date texts) */
export const slotsOf = (q: SlotsQuery, taken: [string, string][], now = Date.now()): { day: string; items: Slot[]; free: number } => {
  const day = dayOf(q.day);
  const duration = Math.max(1, Math.min(24 * 60, Math.round(num(q.duration, 30))));
  const step = Math.max(5, Math.min(24 * 60, Math.round(num(q.step, 15))));
  const earliest = now + Math.max(0, num(q.lead, 0)) * 60000;
  const [y, mo, d] = day.split('-').map(Number);
  const busy = taken.map(([a, b]) => [Date.parse(a), Date.parse(b)] as [number, number]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
  const items: Slot[] = [];
  for (const [from, to] of hoursOn(q.hours, day)) {
    for (let m = from; m + duration <= to && items.length < 500; m += step) {
      const start = new Date(y, mo - 1, d, 0, m).getTime();
      const end = start + duration * 60000;
      const free = start >= earliest && !busy.some(([a, b]) => a < end && b > start);
      if (free || q.all) items.push({ start: new Date(start).toISOString(), end: new Date(end).toISOString(), time: `${two(Math.floor(m / 60))}:${two(m % 60)}`, free });
    }
  }
  return { day, items, free: items.filter((s) => s.free).length };
};

/** the filter of the records that may meet a day: they start before its end and end after its start */
export const dayRange = (day: string): [string, string] => {
  const [y, m, d] = day.split('-').map(Number);
  return [new Date(y, m - 1, d).toISOString(), new Date(y, m - 1, d + 1).toISOString()];
};

/** the slots of a day (see slots.ts): the times booked are read as the server, only the start and the end */
export const slotsData = async (s: Omit<Extract<DataSource, { from: 'slots' }>, 'from'>, value: (v: unknown) => unknown = (v) => v, scope: unknown = {}) => {
  const q = { day: value(s.day), hours: value(s.hours), duration: value(s.duration), step: value(s.step), lead: value(s.lead), all: !!s.all };
  const day = dayOf(q.day);
  let taken: [string, string][] = [];
  const t = s.taken;
  const def = t?.collection ? await getCollection(t.collection) : null;
  // only a collection whose times may not overlap, by its own settings: its times are read as the server, nothing else
  const o = def?.noOverlap;
  if (def && o) {
    const [from, to] = dayRange(day);
    const parts: Filter[] = [{ [o.start]: { _lt: to }, [o.end]: { _gt: from } } as Filter];
    // the same resource (the staff asked for): only its fields of the same, by plain values. One that the page asks for but
    // the visitor has not chosen yet: no times (those of all of them together would be wrong)
    const need: string[] = [];
    const bound = t!.filter && isObject(t!.filter) ? (bindFilter(t!.filter, scope) as { [k: string]: unknown }) : {};
    const same: { [k: string]: unknown } = {};
    for (const k of o.same || []) {
      const v = bound[k];
      if ((typeof v === 'string' && v !== '') || typeof v === 'number' || typeof v === 'boolean') same[k] = v;
      else if (k in bound) need.push(k);
    }
    if (need.length) return { day, items: [], free: 0, need };
    if (Object.keys(same).length) parts.push(same as Filter);
    if (o.unless && isObject(o.unless) && Object.keys(o.unless).length) parts.push({ _not: o.unless } as Filter);
    const rows = await listRecords(def, { filter: { _and: parts } as Filter, sort: [o.start], limit: 2000, many: true, fields: [o.start, o.end] }, SERVER);
    taken = rows.items.map((r: any) => [String(r[o.start] ?? ''), String(r[o.end] ?? '')]);
  }
  return slotsOf({ ...q, day }, taken);
};
