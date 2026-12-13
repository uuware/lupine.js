import { createSignal, storage } from 'lupine.native.core';
import { coupon, pointsOf, product, service, shop, unitPrice } from '../shop.config';
import { call, hasServer } from './api';
import { CartLine } from './cart';

// What the customer has on the device: who they are (a random id, a name and a phone number for the shop), their orders
// and bookings, their points and the coupons they used. With a server (shell/api.ts) orders and bookings are sent to it
// and their status is read back; without one they stay here.

export type OrderStatus = 'new' | 'accepted' | 'ready' | 'done' | 'cancelled';
export type BookingStatus = 'booked' | 'confirmed' | 'done' | 'cancelled';

export interface Order {
  id: string;
  /** the number the shop calls out */
  code: string;
  items: CartLine[];
  kind: string;
  name: string;
  phone: string;
  note: string;
  coupon: string;
  subtotal: number;
  discount: number;
  total: number;
  status: OrderStatus;
  createdAt: string;
  /** the server has it */
  sent: boolean;
}

export interface Booking {
  id: string;
  service: string;
  /** 'YYYY-MM-DD' */
  date: string;
  /** 'HH:MM' */
  time: string;
  people: number;
  name: string;
  phone: string;
  note: string;
  status: BookingStatus;
  createdAt: string;
  sent: boolean;
}

const read = <T>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(storage.get(key) || 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
};
const random = (n: number) => Array.from({ length: n }, () => '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 36)]).join('');

/** who this is for the server: made once, kept on the device */
export const customerId = () => {
  let id = storage.get('customer');
  if (!id) storage.set('customer', (id = random(24)));
  return id;
};

const [profile, setProfile] = createSignal<{ name: string; phone: string }>(read('profile', { name: '', phone: '' }));
export const me = {
  profile,
  save: (name: string, phone: string) => {
    setProfile({ name, phone });
    storage.set('profile', JSON.stringify({ name, phone }));
  },
};

const [orderList, setOrderList] = createSignal<Order[]>(read('orders', []));
const keepOrders = (next: Order[]) => {
  setOrderList(next);
  storage.set('orders', JSON.stringify(next.slice(0, 100)));
};
const [bookingList, setBookingList] = createSignal<Booking[]>(read('bookings', []));
const keepBookings = (next: Booking[]) => {
  setBookingList(next);
  storage.set('bookings', JSON.stringify(next.slice(0, 100)));
};

// ---- member: points of the orders that weren't cancelled; coupons of those orders are used

export const member = {
  points: () => orderList().reduce((sum, o) => (o.status === 'cancelled' ? sum : sum + pointsOf(o.total)), 0),
  level: () => {
    const points = member.points();
    return shop.member.levels.reduce((level, l) => (points >= l.points ? l : level), shop.member.levels[0]);
  },
  /** the next level and the points still needed */
  next: () => {
    const points = member.points();
    const next = shop.member.levels.find((l) => l.points > points);
    return next ? { level: next, need: next.points - points } : null;
  },
  usedCoupons: () => orderList().filter((o) => o.coupon && o.status !== 'cancelled').map((o) => o.coupon),
  /** the coupons that can be used for an amount */
  couponsFor: (subtotal: number) => shop.coupons.filter((c) => subtotal >= c.min && !member.usedCoupons().includes(c.id)),
};

// ---- orders

export const priceOf = (items: CartLine[], couponId: string) => {
  const subtotal = items.reduce((sum, l) => sum + unitPrice(product(l.product)!, l.choices) * l.qty, 0);
  const c = coupon(couponId);
  const discount = c && subtotal >= c.min ? Math.min(c.off, subtotal) : 0;
  return { subtotal, discount, total: subtotal - discount };
};

/** send what the server doesn't have yet, read the status of the rest */
export const sync = async () => {
  if (!hasServer()) return;
  for (const o of orderList().filter((o) => !o.sent)) await sendOrder(o);
  for (const b of bookingList().filter((b) => !b.sent)) await sendBooking(b);
  const answer = await call(`/api/shop/mine?customer=${customerId()}`);
  if (answer.status !== 'ok') return;
  const orders: { id: string; status: OrderStatus; code: string }[] = answer.orders || [];
  const bookings: { id: string; status: BookingStatus }[] = answer.bookings || [];
  keepOrders(orderList().map((o) => {
    const s = orders.find((x) => x.id === o.id);
    return s && (s.status !== o.status || s.code !== o.code) ? { ...o, status: s.status, code: s.code } : o;
  }));
  keepBookings(bookingList().map((b) => {
    const s = bookings.find((x) => x.id === b.id);
    return s && s.status !== b.status ? { ...b, status: s.status } : b;
  }));
};

const sendOrder = async (o: Order) => {
  const answer = await call('/api/shop/order', { customer: customerId(), id: o.id, items: o.items, kind: o.kind, name: o.name, phone: o.phone, note: o.note, coupon: o.coupon });
  if (answer.status === 'ok') keepOrders(orderList().map((x) => (x.id === o.id ? { ...x, sent: true, code: answer.order?.code || x.code, total: answer.order?.total ?? x.total } : x)));
  return answer;
};
const sendBooking = async (b: Booking) => {
  const answer = await call('/api/shop/booking', { customer: customerId(), id: b.id, service: b.service, date: b.date, time: b.time, people: b.people, name: b.name, phone: b.phone, note: b.note });
  if (answer.status === 'ok') keepBookings(bookingList().map((x) => (x.id === b.id ? { ...x, sent: true } : x)));
  return answer;
};

export const orders = {
  list: orderList,
  get: (id: string) => orderList().find((o) => o.id === id),
  /** a new order of the cart; sent to the server when there is one (otherwise later, by sync) */
  place: async (p: { items: CartLine[]; kind: string; name: string; phone: string; note: string; coupon: string }) => {
    const price = priceOf(p.items, p.coupon);
    const today = orderList().filter((o) => o.createdAt.slice(0, 10) === new Date().toISOString().slice(0, 10)).length;
    const order: Order = {
      id: `${Date.now().toString(36)}${random(4)}`,
      code: `A${String(today + 1).padStart(3, '0')}`,
      ...p,
      coupon: price.discount ? p.coupon : '',
      ...price,
      status: 'new',
      createdAt: new Date().toISOString(),
      sent: false,
    };
    keepOrders([order, ...orderList()]);
    if (hasServer()) await sendOrder(order);
    return order.id;
  },
  /** only a new one */
  cancel: async (id: string) => {
    if (hasServer() && orders.get(id)?.sent) {
      const answer = await call('/api/shop/order/cancel', { customer: customerId(), id });
      if (answer.status !== 'ok') return answer;
    }
    keepOrders(orderList().map((o) => (o.id === id ? { ...o, status: 'cancelled' } : o)));
    return { status: 'ok' };
  },
};

// ---- bookings

/** how many bookings there are at each time of a day: those of this device, and of everyone when there is a server */
export const takenOn = async (date: string): Promise<{ [time: string]: number }> => {
  const mine: { [time: string]: number } = {};
  for (const b of bookingList()) if (b.date === date && b.status !== 'cancelled' && !b.sent) mine[b.time] = (mine[b.time] || 0) + 1;
  if (!hasServer()) {
    for (const b of bookingList()) if (b.date === date && b.status !== 'cancelled' && b.sent) mine[b.time] = (mine[b.time] || 0) + 1;
    return mine;
  }
  const answer = await call(`/api/shop/taken?date=${date}`);
  const all: { [time: string]: number } = answer.status === 'ok' ? answer.taken || {} : {};
  for (const time in mine) all[time] = (all[time] || 0) + mine[time];
  return all;
};

export const bookings = {
  list: bookingList,
  get: (id: string) => bookingList().find((b) => b.id === id),
  book: async (p: { service: string; date: string; time: string; people: number; name: string; phone: string; note: string }) => {
    if (!service(p.service)) return { status: 'error', message: 'no such service' };
    const booking: Booking = { id: `${Date.now().toString(36)}${random(4)}`, ...p, status: 'booked', createdAt: new Date().toISOString(), sent: false };
    if (hasServer()) {
      // the server says whether the time is still free
      const answer = await call('/api/shop/booking', { customer: customerId(), ...booking });
      if (answer.status !== 'ok' && !answer.offline) return answer;
      booking.sent = answer.status === 'ok';
    }
    keepBookings([booking, ...bookingList()]);
    return { status: 'ok', id: booking.id };
  },
  cancel: async (id: string) => {
    if (hasServer() && bookings.get(id)?.sent) {
      const answer = await call('/api/shop/booking/cancel', { customer: customerId(), id });
      if (answer.status !== 'ok') return answer;
    }
    keepBookings(bookingList().map((b) => (b.id === id ? { ...b, status: 'cancelled' } : b)));
    return { status: 'ok' };
  },
};

/** everything of this device (Settings) */
export const clearAll = () => {
  keepOrders([]);
  keepBookings([]);
  me.save('', '');
};
