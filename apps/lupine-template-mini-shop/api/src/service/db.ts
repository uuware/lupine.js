import { apiCache, Db } from 'lupine.api';

// The tables of the shop, made when they are first needed: in the database of the app (sqlite by default:
// <app>_data/sqlite3.db; DB_TYPE of .env). The same tables, for a database made by hand: api/resources/install.*.sql.
// $__ is the prefix of the tables (DB_TABLE_PREFIX, tbl_ by default).
// id: made by the app (it keeps the order on the device first); customer: the id that the app made for the device.

const SQLITE = [
  `CREATE TABLE IF NOT EXISTS $__shop_order (
    id VARCHAR(40) NOT NULL PRIMARY KEY,
    customer VARCHAR(40) NOT NULL,
    day VARCHAR(10) NOT NULL,
    code VARCHAR(10) NOT NULL,
    kind VARCHAR(20) NOT NULL,
    name VARCHAR(40) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    note VARCHAR(200) NOT NULL,
    items TEXT NOT NULL,
    coupon VARCHAR(40) NOT NULL,
    subtotal INTEGER NOT NULL,
    discount INTEGER NOT NULL,
    total INTEGER NOT NULL,
    status VARCHAR(12) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS $__shop_order_customer ON $__shop_order (customer)',
  'CREATE INDEX IF NOT EXISTS $__shop_order_day ON $__shop_order (day)',
  `CREATE TABLE IF NOT EXISTS $__shop_booking (
    id VARCHAR(40) NOT NULL PRIMARY KEY,
    customer VARCHAR(40) NOT NULL,
    service VARCHAR(40) NOT NULL,
    date VARCHAR(10) NOT NULL,
    time VARCHAR(5) NOT NULL,
    people INTEGER NOT NULL,
    name VARCHAR(40) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    note VARCHAR(200) NOT NULL,
    status VARCHAR(12) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS $__shop_booking_customer ON $__shop_booking (customer)',
  'CREATE INDEX IF NOT EXISTS $__shop_booking_date ON $__shop_booking (date, time)',
];

const MYSQL = [
  `CREATE TABLE IF NOT EXISTS $__shop_order (
    id VARCHAR(40) NOT NULL,
    customer VARCHAR(40) NOT NULL,
    day VARCHAR(10) NOT NULL,
    code VARCHAR(10) NOT NULL,
    kind VARCHAR(20) NOT NULL,
    name VARCHAR(40) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    note VARCHAR(200) NOT NULL,
    items TEXT NOT NULL,
    coupon VARCHAR(40) NOT NULL,
    subtotal INTEGER NOT NULL,
    discount INTEGER NOT NULL,
    total INTEGER NOT NULL,
    status VARCHAR(12) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    PRIMARY KEY (id),
    KEY $__shop_order_customer (customer),
    KEY $__shop_order_day (day)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__shop_booking (
    id VARCHAR(40) NOT NULL,
    customer VARCHAR(40) NOT NULL,
    service VARCHAR(40) NOT NULL,
    date VARCHAR(10) NOT NULL,
    time VARCHAR(5) NOT NULL,
    people INTEGER NOT NULL,
    name VARCHAR(40) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    note VARCHAR(200) NOT NULL,
    status VARCHAR(12) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    PRIMARY KEY (id),
    KEY $__shop_booking_customer (customer),
    KEY $__shop_booking_date (date, time)
  ) DEFAULT CHARSET=utf8mb4`,
];

let ready: Promise<void> | undefined;

/** The database, with the tables. Other databases (sqlserver, oracle): make the tables yourself. */
export const db = async (): Promise<Db> => {
  const d = apiCache.getDb();
  if (!ready) {
    const list = d.type === 'sqlite' ? SQLITE : d.type === 'mysql' || d.type === 'mariadb' ? MYSQL : [];
    ready = (async () => {
      for (const sql of list) await d.execute(sql);
    })();
    // try again with the next request (the database wasn't there yet ...)
    ready.catch(() => (ready = undefined));
  }
  await ready;
  return d;
};

/** how many rows an UPDATE or DELETE changed */
export const changedRows = (result: any): number => Number((Array.isArray(result) ? result[0] : result)?.affectedRows) || 0;

/** what is kept as the time: ISO, UTC */
export const now = () => new Date().toISOString();

/** 'YYYY-MM-DD' in the time zone of the server (the shop's): the day of the pickup numbers and of the bookings */
export const today = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
