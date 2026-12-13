#-- The tables of the shop. api/src/service/db.ts makes them itself when they are first needed, so this file is only
#-- for a database made by hand. $__ is the prefix of the tables (DB_TABLE_PREFIX of .env, tbl_ by default).
#-- id: made by the app; customer: the id the app made for the device; prices in cents; items: JSON; times ISO (UTC).

CREATE TABLE IF NOT EXISTS $__shop_order (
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
);

CREATE INDEX IF NOT EXISTS $__shop_order_customer ON $__shop_order (customer);

CREATE INDEX IF NOT EXISTS $__shop_order_day ON $__shop_order (day);

CREATE TABLE IF NOT EXISTS $__shop_booking (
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
);

CREATE INDEX IF NOT EXISTS $__shop_booking_customer ON $__shop_booking (customer);

CREATE INDEX IF NOT EXISTS $__shop_booking_date ON $__shop_booking (date, time);
