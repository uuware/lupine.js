import { ServerResponse } from 'http';
import { adminApiHelper, ServerRequest } from 'lupine.api';
import { body, fail, ok } from './answer';
import { changedRows, db, now, today } from './db';
import { bookingStatus, orderStatus } from './shop-api';

// The pages of the shop in /admin: the orders of a day and the bookings from a day on, and their status. Only for the
// shop (ADMIN_USER, admin-login.ts) and the developer.

const signedIn = async (req: ServerRequest, res: ServerResponse) => {
  if ((await adminApiHelper.getLoginLevel(req, res)).isLogin) return true;
  fail(req, res, 401, 'not_signed_in', 'Sign in first.');
  return false;
};
const dayOf = (v: unknown, fallback: string) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fallback);

/** GET /api/shop/admin/orders?day=YYYY-MM-DD (today) */
export const adminOrders = async (req: ServerRequest, res: ServerResponse) => {
  if (!(await signedIn(req, res))) return true;
  const day = dayOf(req.locals.query.get('day'), today());
  const rows = await (await db()).select('SELECT * FROM $__shop_order WHERE day = ? ORDER BY created_at DESC', [day]);
  const orders = rows.map((o: any) => ({ ...o, items: JSON.parse(String(o.items || '[]')), subtotal: Number(o.subtotal), discount: Number(o.discount), total: Number(o.total) }));
  return ok(req, res, 'ok', 'Orders.', { day, orders });
};

/** GET /api/shop/admin/bookings?from=YYYY-MM-DD (today): that day and later */
export const adminBookings = async (req: ServerRequest, res: ServerResponse) => {
  if (!(await signedIn(req, res))) return true;
  const from = dayOf(req.locals.query.get('from'), today());
  const rows = await (await db()).select('SELECT * FROM $__shop_booking WHERE date >= ? ORDER BY date, time, created_at LIMIT 500', [from]);
  return ok(req, res, 'ok', 'Bookings.', { from, bookings: rows.map((b: any) => ({ ...b, people: Number(b.people) })) });
};

/** POST /api/shop/admin/order-status { id, status } */
export const adminOrderStatus = async (req: ServerRequest, res: ServerResponse) => {
  if (!(await signedIn(req, res))) return true;
  const b = body(req);
  const status = orderStatus(b?.status);
  if (!b || typeof b.id !== 'string' || !status) return fail(req, res, 400, 'bad_request', 'Wrong id or status.');
  const result = await (await db()).execute('UPDATE $__shop_order SET status = ?, updated_at = ? WHERE id = ?', [status, now(), b.id]);
  return changedRows(result) ? ok(req, res, 'ok', 'Saved.') : fail(req, res, 404, 'not_found', 'No such order.');
};

/** POST /api/shop/admin/booking-status { id, status } */
export const adminBookingStatus = async (req: ServerRequest, res: ServerResponse) => {
  if (!(await signedIn(req, res))) return true;
  const b = body(req);
  const status = bookingStatus(b?.status);
  if (!b || typeof b.id !== 'string' || !status) return fail(req, res, 400, 'bad_request', 'Wrong id or status.');
  const result = await (await db()).execute('UPDATE $__shop_booking SET status = ?, updated_at = ? WHERE id = ?', [status, now(), b.id]);
  return changedRows(result) ? ok(req, res, 'ok', 'Saved.') : fail(req, res, 404, 'not_found', 'No such booking.');
};
