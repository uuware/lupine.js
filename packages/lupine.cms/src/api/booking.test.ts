// Bookings (S15): the times that may be booked on a day (hours of work, duration, step, what is booked, too soon),
// and records whose times may not overlap (the same staff; cancelled ones don't count; two at once: one of them).
import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import { checkCollection } from '../shared/collections';
import { createRecord, DataError, saveCollection, updateRecord, Who } from './collections';
import { hoursOn, slotsOf } from './slots';
import { slotsData } from './slots';
import { evaluate } from '../shared/expr';

const ed: Who = { user: { id: 'ed' }, editor: true };
const errorOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof DataError) return { code: e.code, fields: Object.keys((e as any).errors || {}) };
    throw e;
  }
  return { code: 'done', fields: [] };
};
/** a local time of a day as ISO */
const at = (day: string, hm: string) => new Date(`${day}T${hm}:00`).toISOString();

test('slots: hours, duration, step, booked, too soon', () => {
  assert.deepStrictEqual(hoursOn('09:00-12:00, 13:00-18:00', '2027-01-04'), [[540, 720], [780, 1080]]);
  const week = { mon: '09:00-10:00', sat: '10:00-11:00', '2027-01-04': '' };
  assert.deepStrictEqual(hoursOn(week, '2027-01-04'), [], 'a date of its own: closed');
  assert.deepStrictEqual(hoursOn(week, '2027-01-11'), [[540, 600]], 'a Monday');
  assert.deepStrictEqual(hoursOn(JSON.stringify(week), '2027-01-09'), [[600, 660]], 'JSON text, a Saturday');
  assert.deepStrictEqual(hoursOn(week, '2027-01-10'), [], 'Sunday: none');

  const day = '2027-01-05';
  const past = new Date('2027-01-01T00:00:00').getTime();
  const all = slotsOf({ day, hours: '09:00-11:00', duration: 30, step: 30 }, [], past);
  assert.deepStrictEqual(all.items.map((s) => s.time), ['09:00', '09:30', '10:00', '10:30']);
  assert.strictEqual(all.items[0].start, at(day, '09:00'));
  assert.strictEqual(all.items[0].end, at(day, '09:30'));
  // 60 minutes, starts every 15: the last starts at 10:00
  assert.deepStrictEqual(slotsOf({ day, hours: '09:00-11:00', duration: 60 }, [], past).items.map((s) => s.time), ['09:00', '09:15', '09:30', '09:45', '10:00']);
  // 09:30–10:00 booked: what meets it goes
  const taken: [string, string][] = [[at(day, '09:30'), at(day, '10:00')]];
  assert.deepStrictEqual(slotsOf({ day, hours: '09:00-11:00', duration: 30, step: 15 }, taken, past).items.map((s) => s.time), ['09:00', '10:00', '10:15', '10:30']);
  const timetable = slotsOf({ day, hours: '09:00-11:00', duration: 30, step: 30, all: true }, taken, past);
  assert.deepStrictEqual(timetable.items.map((s) => [s.time, s.free]), [['09:00', true], ['09:30', false], ['10:00', true], ['10:30', true]]);
  assert.strictEqual(timetable.free, 3);
  // now 09:40, not sooner than 30 minutes: from 10:15
  const now = new Date(`${day}T09:40:00`).getTime();
  assert.deepStrictEqual(slotsOf({ day, hours: '09:00-11:00', duration: 15, step: 15, lead: 30 }, [], now).items.map((s) => s.time), ['10:15', '10:30', '10:45']);
  // the functions of times
  assert.strictEqual(evaluate('addMinutes(t, 45)', { t: at(day, '09:30') }), at(day, '10:15'));
  assert.strictEqual(evaluate('minutes(a, b)', { a: at(day, '09:30'), b: at(day, '11:00') }), 90);
});

test('bookings may not overlap; the slots of a page leave out what is booked', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'bk_' });
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(() => apiCache.set(apiCache.KEYS.DB, undefined));

  const booking: CollectionDef = {
    name: 'booking',
    fields: [
      { name: 'staff', type: 'int', required: true },
      { name: 'start', type: 'datetime', required: true },
      { name: 'end', type: 'datetime', required: true },
      { name: 'status', type: 'select', options: [{ value: 'booked' }, { value: 'cancelled' }], default: 'booked' },
    ],
    noOverlap: { start: 'start', end: 'end', same: ['staff'], unless: { status: 'cancelled' } },
  };
  assert.deepStrictEqual(checkCollection(booking), []);
  assert.ok(checkCollection({ ...booking, noOverlap: { start: 'staff', end: 'end' } }).some((p) => p.code === 'bad_no_overlap'));
  assert.ok(checkCollection({ ...booking, noOverlap: { start: 'start', end: 'end', same: ['nope'] } }).some((p) => p.code === 'bad_no_overlap'));
  assert.strictEqual(await saveCollection(booking, 0, 'ed'), 1);

  const day = '2027-01-05';
  const b = (staff: number, a: string, z: string, status = 'booked') => createRecord(booking, { staff, start: at(day, a), end: at(day, z), status }, ed);
  await b(1, '09:00', '09:30');
  assert.deepStrictEqual(await errorOf(b(1, '09:15', '09:45')), { code: 'invalid', fields: ['start'] }, 'meets it');
  assert.deepStrictEqual(await errorOf(b(1, '08:30', '10:00')), { code: 'invalid', fields: ['start'] }, 'around it');
  assert.strictEqual((await errorOf(b(1, '09:30', '10:00'))).code, 'done', 'right after it');
  assert.strictEqual((await errorOf(b(2, '09:00', '09:30'))).code, 'done', 'another staff');
  assert.deepStrictEqual(await errorOf(b(1, '10:00', '09:00')), { code: 'invalid', fields: ['end'] }, 'ends before it starts');
  // a cancelled one doesn't count, and a cancelled one may be added
  const c = (await b(1, '11:00', '11:30')) as any;
  await updateRecord(booking, c.id, { status: 'cancelled' }, ed);
  assert.strictEqual((await errorOf(b(1, '11:00', '11:30'))).code, 'done');
  assert.strictEqual((await errorOf(b(1, '11:00', '11:30', 'cancelled'))).code, 'done');
  // moved onto another: refused; moved to a free time: yes
  const d = (await b(1, '12:00', '12:30')) as any;
  assert.deepStrictEqual(await errorOf(updateRecord(booking, d.id, { start: at(day, '09:00'), end: at(day, '09:30') }, ed)), { code: 'invalid', fields: ['start'] });
  assert.strictEqual((await errorOf(updateRecord(booking, d.id, { start: at(day, '12:15'), end: at(day, '12:45') }, ed))).code, 'done', 'over itself');
  // the cancelled one back: it meets the new 11:00
  assert.deepStrictEqual(await errorOf(updateRecord(booking, c.id, { status: 'booked' }, ed)), { code: 'invalid', fields: ['start'] });
  // ten at once for the same time: one of them
  const many = await Promise.all(Array.from({ length: 10 }, () => errorOf(b(3, '14:00', '14:30'))));
  assert.strictEqual(many.filter((r) => r.code === 'done').length, 1);

  // the slots of the day for staff 1 (the times of its bookings, read by the collection's noOverlap: the cancelled
  // ones don't count): 09:00–10:00, 11:00, 12:15 are booked
  const slots = await slotsData(
    { from: 'slots', day, hours: '09:00-13:00', duration: 30, step: 30, taken: { collection: 'booking', filter: { staff: { $bind: 'staff' } } } },
    (v) => (v && typeof v === 'object' && (v as any).$bind === 'staff' ? 1 : v),
  );
  assert.deepStrictEqual(slots.items.map((s) => s.time), ['10:00', '10:30', '11:30']);
  // a filter by other fields is not used (only the same resource); a collection without noOverlap: nothing booked
  const wide = await slotsData({ from: 'slots', day, hours: '09:00-13:00', duration: 30, step: 30, taken: { collection: 'booking', filter: { status: 'nope' } } });
  assert.strictEqual(wide.items.length, 3, 'every staff: the filter by status was left out');
  await saveCollection({ name: 'plain', fields: [{ name: 'start', type: 'datetime' }, { name: 'end', type: 'datetime' }] }, 0, 'ed');
  const plain = await slotsData({ from: 'slots', day, hours: '09:00-10:00', duration: 30, step: 30, taken: { collection: 'plain' } });
  assert.strictEqual(plain.items.length, 2);
});
