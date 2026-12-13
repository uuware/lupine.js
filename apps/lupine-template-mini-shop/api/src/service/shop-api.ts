import { ServerResponse } from 'http';
import { ServerRequest } from 'lupine.api';
import { coupon as findCoupon, product, service, shop, spec, unitPrice } from '../../../app/src/shop.config';
import { body, fail, ok } from './answer';
import { changedRows, db, now, today } from './db';

// What the app sends: orders and bookings, and their status back. There are no accounts: the app makes an id for the
// device (customer, 24 letters and digits) and sends it with everything, so each device only reaches its own.
// The prices and the coupons are worked out here from shop.config.ts (the same file as the app's): whatever the app
// says, the shop gets what its menu says.

const ORDER_STATUS = ['new', 'accepted', 'ready', 'done', 'cancelled'];
const BOOKING_STATUS = ['booked', 'confirmed', 'done', 'cancelled'];
export const orderStatus = (s: unknown) => (typeof s === 'string' && ORDER_STATUS.includes(s) ? s : null);
export const bookingStatus = (s: unknown) => (typeof s === 'string' && BOOKING_STATUS.includes(s) ? s : null);

const isId = (v: unknown, min = 4): v is string => typeof v === 'string' && new RegExp(`^[a-z0-9]{${min},40}$`).test(v);
/** a text of at most max characters, trimmed */
const str = (v: unknown, max: number) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return Array.from(s).length <= max ? s : null;
};
const int = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null);

const badRequest = (req: ServerRequest, res: ServerResponse, what: string) => fail(req, res, 400, 'bad_request', `Wrong ${what}.`);

type Line = { product: string; choices: number[]; qty: number };

/** the lines of an order as the menu has them, or null (no such product, sold out, no such option) */
const linesOf = (items: unknown): Line[] | null => {
  if (!Array.isArray(items) || items.length < 1 || items.length > 50) return null;
  const lines: Line[] = [];
  for (const item of items) {
    const p = product(item?.product);
    const qty = int(item?.qty, 1, 99);
    if (!p || p.soldOut || !qty) return null;
    const specs = p.specs || [];
    const choices: unknown[] = Array.isArray(item.choices) ? item.choices : [];
    if (choices.length > specs.length) return null;
    const picked = specs.map((id, i) => (choices[i] === undefined ? (spec(id)?.initial ?? 0) : int(choices[i], 0, (spec(id)?.options.length || 1) - 1)));
    if (picked.some((c) => c === null)) return null;
    lines.push({ product: p.id, choices: picked as number[], qty });
  }
  return lines;
};

/** POST /api/shop/order: a new order; sent again (no answer the first time): the same answer */
export const placeOrder = async (req: ServerRequest, res: ServerResponse) => {
  const b = body(req);
  if (!b || !isId(b.customer, 16) || !isId(b.id)) return badRequest(req, res, 'ids');
  const d = await db();
  const [old] = await d.select('SELECT customer, code, total FROM $__shop_order WHERE id = ?', [b.id]);
  if (old) {
    if (old.customer !== b.customer) return fail(req, res, 409, 'taken', 'The id is taken.');
    return ok(req, res, 'ok', 'Already there.', { order: { code: old.code, total: Number(old.total) } });
  }

  const lines = linesOf(b.items);
  const name = str(b.name, 40);
  const phone = str(b.phone, 30);
  const note = str(b.note, 200);
  const kind = shop.orderKinds.length ? shop.orderKinds.find((k) => k.id === b.kind)?.id : '';
  if (!lines) return badRequest(req, res, 'items');
  if (!name || phone === null || note === null || kind === undefined) return badRequest(req, res, 'fields');

  const subtotal = lines.reduce((sum, l) => sum + unitPrice(product(l.product)!, l.choices) * l.qty, 0);
  // a coupon: the amount is enough, and this device hasn't used it in another order
  let discount = 0;
  let coupon = '';
  const c = typeof b.coupon === 'string' && b.coupon ? findCoupon(b.coupon) : undefined;
  if (c && subtotal >= c.min) {
    const [used] = await d.select("SELECT COUNT(*) AS n FROM $__shop_order WHERE customer = ? AND coupon = ? AND status <> 'cancelled'", [b.customer, c.id]);
    if (!Number(used?.n)) {
      discount = Math.min(c.off, subtotal);
      coupon = c.id;
    }
  }
  const total = subtotal - discount;

  // the pickup number: the orders of the day, A001, A002 … (another one is taken if two come at the same moment)
  const day = today();
  const time = now();
  for (let attempt = 0; attempt < 5; attempt++) {
    const [count] = await d.select('SELECT COUNT(*) AS n FROM $__shop_order WHERE day = ?', [day]);
    const code = `A${String(Number(count?.n || 0) + 1 + attempt).padStart(3, '0')}`;
    const [clash] = await d.select('SELECT id FROM $__shop_order WHERE day = ? AND code = ?', [day, code]);
    if (clash) continue;
    await d.execute(
      'INSERT INTO $__shop_order (id, customer, day, code, kind, name, phone, note, items, coupon, subtotal, discount, total, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [b.id, b.customer, day, code, kind, name, phone, note, JSON.stringify(lines), coupon, subtotal, discount, total, 'new', time, time]
    );
    return ok(req, res, 'ok', 'Order placed.', { order: { code, total } });
  }
  return fail(req, res, 503, 'busy', 'Try again.');
};

/** POST /api/shop/order/cancel: only while the shop hasn't started on it */
export const cancelOrder = async (req: ServerRequest, res: ServerResponse) => {
  const b = body(req);
  if (!b || !isId(b.customer, 16) || !isId(b.id)) return badRequest(req, res, 'ids');
  const result = await (await db()).execute("UPDATE $__shop_order SET status = 'cancelled', updated_at = ? WHERE id = ? AND customer = ? AND status = 'new'", [now(), b.id, b.customer]);
  return changedRows(result) ? ok(req, res, 'ok', 'Cancelled.') : fail(req, res, 409, 'not_cancellable', 'The order is not new any more.');
};

/** the bookings at each time of a day (not the cancelled ones) */
const takenOn = async (date: string) => {
  const rows = await (await db()).select("SELECT time, COUNT(*) AS n FROM $__shop_booking WHERE date = ? AND status <> 'cancelled' GROUP BY time", [date]);
  const taken: { [time: string]: number } = {};
  for (const r of rows) taken[String(r.time)] = Number(r.n);
  return taken;
};

/** GET /api/shop/taken?date=YYYY-MM-DD */
export const taken = async (req: ServerRequest, res: ServerResponse) => {
  const date = String(req.locals.query.get('date') || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return badRequest(req, res, 'date');
  return ok(req, res, 'ok', 'Taken.', { taken: await takenOn(date) });
};

/** POST /api/shop/booking: a service, a day of the next shop.booking.days, one of the times, while it isn't full */
export const book = async (req: ServerRequest, res: ServerResponse) => {
  const b = body(req);
  if (!b || !isId(b.customer, 16) || !isId(b.id)) return badRequest(req, res, 'ids');
  const d = await db();
  const [old] = await d.select('SELECT customer FROM $__shop_booking WHERE id = ?', [b.id]);
  if (old) return old.customer === b.customer ? ok(req, res, 'ok', 'Already there.') : fail(req, res, 409, 'taken', 'The id is taken.');

  const s = service(String(b.service));
  const days = Array.from({ length: shop.booking.days }, (_, i) => today(i));
  const date = typeof b.date === 'string' && days.includes(b.date) ? b.date : null;
  const time = typeof b.time === 'string' && shop.booking.times.includes(b.time) ? b.time : null;
  const people = int(b.people, 1, 20);
  const name = str(b.name, 40);
  const phone = str(b.phone, 30);
  const note = str(b.note, 200);
  if (!s || !date || !time || !people) return badRequest(req, res, 'service or time');
  if (!name || phone === null || note === null) return badRequest(req, res, 'fields');
  if (((await takenOn(date))[time] || 0) >= shop.booking.perTime) return fail(req, res, 409, 'full', 'The time is full.');

  const at = now();
  await d.execute(
    'INSERT INTO $__shop_booking (id, customer, service, date, time, people, name, phone, note, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [b.id, b.customer, s.id, date, time, people, name, phone, note, 'booked', at, at]
  );
  return ok(req, res, 'ok', 'Booked.');
};

/** POST /api/shop/booking/cancel */
export const cancelBooking = async (req: ServerRequest, res: ServerResponse) => {
  const b = body(req);
  if (!b || !isId(b.customer, 16) || !isId(b.id)) return badRequest(req, res, 'ids');
  const result = await (await db()).execute("UPDATE $__shop_booking SET status = 'cancelled', updated_at = ? WHERE id = ? AND customer = ? AND status IN ('booked', 'confirmed')", [now(), b.id, b.customer]);
  return changedRows(result) ? ok(req, res, 'ok', 'Cancelled.') : fail(req, res, 409, 'not_cancellable', 'The booking can not be cancelled.');
};

/** GET /api/shop/mine?customer=: the status of the orders and bookings of the device */
export const mine = async (req: ServerRequest, res: ServerResponse) => {
  const customer = req.locals.query.get('customer');
  if (!isId(customer, 16)) return badRequest(req, res, 'customer');
  const d = await db();
  const orders = await d.select('SELECT id, code, total, status FROM $__shop_order WHERE customer = ? ORDER BY created_at DESC LIMIT 100', [customer]);
  const bookings = await d.select('SELECT id, status FROM $__shop_booking WHERE customer = ? ORDER BY created_at DESC LIMIT 100', [customer]);
  return ok(req, res, 'ok', 'Mine.', {
    orders: orders.map((o: any) => ({ id: String(o.id), code: String(o.code), total: Number(o.total), status: String(o.status) })),
    bookings: bookings.map((b: any) => ({ id: String(b.id), status: String(b.status) })),
  });
};
