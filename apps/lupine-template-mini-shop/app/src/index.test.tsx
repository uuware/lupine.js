/// <reference path="../../../../node_modules/lupine.native.core/src/native-globals.d.ts" />
// Walks through the app inside a native shell built with --test: presses the real views, types into the real fields.
// The app is started twice (TEST RESTART): the second start checks what the first one kept on the device.
// first: it installs the storage of the device, which the controls and the app read when they start
import { runApp } from 'lupine.native.core/native';
import { Platform, storage, windowInfo } from 'lupine.native.core';
import { setLang, setThemePref } from 'lupine.native.components';
import { App } from './app';
import { cart } from './shell/cart';
import { bookings, clearAll, orders } from './shell/store';
import { day } from './shell/texts';

// the shell built with --test drives its views: __lupine.test(testID, action, argument)
const act = (id: string, action: string, arg?: unknown) => __lupine.test!(id, action, arg);
const text = (id: string) => act(id, 'text');
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const exists = (id: string) => act(id, 'x') !== '<missing>';
const until = async (ok: () => boolean, ms = 3000) => {
  for (let i = 0; i < ms / 50 && !ok(); i++) await sleep(50);
  return ok();
};

let passed = 0;
let failed = 0;
const check = (name: string, actual: unknown, expected: unknown) => {
  const ok = actual === expected;
  if (ok) passed++;
  else failed++;
  console.log(`TEST ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`}`);
};
/** The script that runs the test takes a picture; desktops do it themselves. */
const shot = async (name: string) => {
  await sleep(250);
  if (Platform.OS === 'macos' || Platform.OS === 'windows') act('', 'screenshot', `shot-${name}.png`);
  console.log(`SHOT ${name}`);
  await sleep(Platform.OS === 'macos' || Platform.OS === 'windows' ? 50 : 2500);
};
const press = async (id: string, wait = 600) => {
  check(`press ${id}`, exists(id) && act(id, 'click'), true);
  await sleep(wait);
};
const type = async (id: string, value: string, atEnd = false) => {
  act(id, 'focus');
  await sleep(250);
  if (atEnd) act(id, 'caret', String(text(id)).length);
  act(id, 'type', value);
  await sleep(150);
};
const shown = (id: string) => exists(id) && act(id, 'width') > 0;
/** a page that was just opened: a mini program measures it a moment later */
const opened = (id: string) => until(() => shown(id), 6000);
const second = storage.get('test-phase') === 'restart';
const before = second ? Number(storage.get('test-passed')) || 0 : 0;
storage.set('test-phase', null);
storage.set('test-passed', null);
if (!second) {
  // a known start
  setThemePref('light');
  setLang('en');
  clearAll();
  cart.clear();
}

const started = Date.now();
runApp(App);
console.log(`TEST ${second ? 'second start' : 'mounted'} in ${Date.now() - started} ms, window ${JSON.stringify(windowInfo())}`);

const tomorrow = day(new Date(Date.now() + 86400000));

const first = async () => {
  await until(() => shown('page-home'), 10000);
  await sleep(500);
  check('home', text('home-name'), 'Lupine Coffee');
  check('tabs', `${exists('tab-home')} ${exists('tab-order')} ${exists('tab-booking')} ${exists('tab-mine')}`, 'true true true true');
  await shot('1-home');

  // a latte: large, oat milk, two of them
  await press('tab-order', 800);
  check('menu', await opened('page-order'), true);
  await press('product-latte', 800);
  check('sheet', text('sheet-name'), 'Latte');
  await press('spec-size-1', 200);
  await press('spec-milk-1', 200);
  check('price with the options', text('sheet-price'), '¥35.00');
  await press('sheet-qty-plus', 200);
  await shot('2-options');
  await press('sheet-add', 800);
  check('in the cart', text('cart-total'), '¥70.00');
  check('count on the product', text('product-latte-count'), '×2');
  // a croissant, from the bakery
  await press('cat-bakery', 400);
  await press('product-croissant', 800);
  await press('sheet-add', 800);
  check('two lines', `${cart.lines().length} ${cart.count()}`, '2 3');
  check('total', text('cart-total'), '¥86.00');
  // sold out: no sheet
  await press('cat-tea', 400);
  await press('product-lemon', 500);
  check('sold out', exists('sheet-add'), false);
  await shot('3-menu');

  // the order: a name is needed; the best coupon (60 off 12) is taken
  await press('cart-checkout', 900);
  check('checkout', await opened('page-checkout'), true);
  check('with the coupon', text('checkout-total'), '¥74.00');
  await press('checkout-send', 500);
  check('needs a name', exists('page-checkout'), true);
  await type('checkout-name', 'Alex');
  await shot('4-checkout');
  await press('checkout-send', 1200);
  check('order page', await opened('page-order-detail'), true);
  check('pickup number', text('order-code'), 'A001');
  check('status', text('order-status'), 'Sent');
  check('cart emptied', cart.count(), 0);
  await shot('5-order');

  // the member card: points of the order, the coupon used
  await press('tab-mine', 900);
  check('points', text('member-points'), '74');
  check('next level', text('member-next'), '126 points to Silver');
  // a mini program on a phone: the canvas of the code comes a moment later
  await sleep(1500);
  await shot('6-mine');
  // cancel it: the points go
  await press('mine-orders', 900);
  await press('order-0', 900);
  await press('order-cancel', 600);
  await press('dialog-ok', 900);
  check('cancelled', orders.list()[0]?.status, 'cancelled');
  check('status cancelled', text('order-status'), 'Cancelled');
  await press('header-back', 800);
  await press('header-back', 800);
  check('no points', text('member-points'), '0');

  // book: latte art tomorrow at 10:00 for two; the second booking at 10:00 fills it
  await press('tab-booking', 900);
  check('booking', await opened('page-booking'), true);
  await press('service-latteart', 200);
  await press(`booking-day-${tomorrow}`, 400);
  await press('booking-time-1000', 200);
  await press('booking-people-plus', 200);
  check('name kept', text('booking-name'), 'Alex');
  await shot('7-booking');
  await press('booking-send', 1200);
  check('booked', await opened('page-booking-detail'), true);
  check('when', text('booking-when'), `${tomorrow} 10:00`);
  await shot('8-booked');
  await press('header-back', 800);
  await press(`booking-day-${tomorrow}`, 400);
  await press('booking-time-1000', 200);
  await press('booking-send', 1200);
  await press('header-back', 800);
  await press(`booking-day-${tomorrow}`, 600);
  check('full', String(text('booking-time-1000-text')).includes('full'), true);
  check('two bookings', bookings.list().length, 2);

  // the shop
  await press('tab-home', 800);
  await press('home-store', 900);
  check('store', await opened('page-store'), true);
  await shot('9-store');
  await press('header-back', 800);
};

const restart = async () => {
  await until(() => shown('page-home'), 10000);
  await sleep(500);
  check('orders kept', `${orders.list().length} ${orders.list()[0]?.status}`, '1 cancelled');
  check('bookings kept', bookings.list().length, 2);
  check('cart kept empty', cart.count(), 0);
  await press('tab-mine', 900);
  await press('mine-bookings', 900);
  check('bookings page', exists('booking-1'), true);
  await press('header-back', 800);
};

void (async () => {
  try {
    await (second ? restart() : first());
  } catch (e) {
    failed++;
    console.log(`TEST FAIL ${String(e)}`);
  }
  if (!second && !failed) {
    storage.set('test-phase', 'restart');
    storage.set('test-passed', String(passed));
    console.log('TEST RESTART');
    return;
  }
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${before + passed} ok, ${failed} failed`);
})();
