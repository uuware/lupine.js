# Mini Shop

A shop as a WeChat or Douyin mini program, and as an app for iOS, Android, macOS, Windows and the web: a menu with options and a cart, orders with a pickup number, bookings, a member card with points and coupons. One file makes it another shop (`app/src/shop.config.ts`): a café, a bakery, a hair salon, a gym, a clinic …

> A sample to learn from, not for a real shop as it is: the customer is only a random id that the phone makes, orders and bookings have no limits, two bookings at the same moment can take one place, and a coupon can be used again with another id. For a real one take the CMS Starter: its members, bookings (`noOverlap`), stock and payments have all of that.

It works without a server: everything is kept on the phone, and the customer shows the pickup number at the counter. With the server of this template (`api/`) the orders and bookings go to the shop, which sees them in its admin pages (`/admin`) and changes their status; the app shows the new status.

| Part | |
| --- | --- |
| `app/src/shop.config.ts` | the shop: name, color, address, phone, opening hours, the categories, the products (prices in cents, an emoji or a picture, options with their extra price), what can be booked and when, member levels, coupons. Texts are one string or `{ en, zh }` |
| `app/` | the app: home, the menu and the cart (`/order`), checkout, orders (`/orders`, `/order/:id`), booking (`/booking`, `/bookings`), the member card (`/mine`), the shop (`/store`). What is kept on the phone: `app/src/shell/store.ts`; the client of the server: `app/src/shell/api.ts`; the Chinese texts: `app/src/shell/locales` |
| `web/` | the site: the web version of the app (`web/src/index.tsx`), and the admin pages of the shop (`web/src/admin`: Shop → Orders, Bookings) |
| `api/` | the server: routes in `api/src/service/api.ts`; orders and bookings in `shop-api.ts`, the admin routes in `shop-admin.ts`, the shop's sign-in in `admin-login.ts`, the tables in `db.ts` |
| `api/resources/` | the tables as SQL, for a database made by hand |

## The mini programs

```bash
npm run native -- weapp  --app=lupine-template-mini-shop --appid=<AppID> --open   # WeChat DevTools
npm run native -- douyin --app=lupine-template-mini-shop --appid=<AppID> --open   # Douyin DevTools
npm run native -- test weapp  --app=lupine-template-mini-shop                     # app/src/index.test.tsx in the simulator
npm run native -- weapp  --app=lupine-template-mini-shop --appid=<AppID> --release # for the upload
```

The project is in `dist/native/lupine-template-mini-shop-app/weapp` (`douyin`). Pass the AppID on the command line, so it stays out of the repository.

In a mini program the phone of the shop opens WeChat's (Douyin's) call dialog, and the address opens its map. WeChat wants the coordinates of `shop.store` in GCJ-02 (what Chinese maps show).

## The apps

```bash
npm run native -- macos   --app=lupine-template-mini-shop --run
npm run native -- ios     --app=lupine-template-mini-shop --run
npm run native -- android --app=lupine-template-mini-shop --run
npm run native -- web     --app=lupine-template-mini-shop --watch   # the app alone, as a static page
npm run native -- test macos --app=lupine-template-mini-shop        # the tests need no server
```

## The server

1. In `.env`: `CRYPTO_KEY` (the key of the sessions), `ADMIN_USER` and `ADMIN_PASS` (the shop's sign-in; `ADMIN_PASS` is a `scrypt2$…` hash, `.env-sample` shows how to make one), and `DEV_ADMIN_USER`, `DEV_ADMIN_PASS`, `DEV_CRYPTO_KEY` (the developer; the sign-in page of `/admin` needs them).
2. `npm run dev` with `lupine-template-mini-shop` in `APPS`, then open the site and `/admin` → Shop → Orders.
3. The tables are made when they are first needed, in the database of the app (sqlite by default). For another database: `api/resources/install.*.sql`.

A mini program and the native apps need the address of the server: `WEB.API_BASE_URL` of the env file they are built with (`--env=.env.mobile` for a release). Without it the app keeps everything on the phone. A mini program also needs the address (https) in the request domains of its admin page (WeChat: 开发管理 → 服务器域名; Douyin: 开发设置 → 服务器域名).

| Route | |
| --- | --- |
| `POST /api/shop/order` | `{ customer, id, items: [{ product, choices, qty }], kind, name, phone, note, coupon }` → `{ order: { code, total } }`. The prices and the coupon are worked out from `shop.config.ts`, whatever the app sends; each coupon once per device; the pickup number counts the orders of the day (A001, A002 …) |
| `POST /api/shop/order/cancel` | `{ customer, id }`: only while it is new |
| `POST /api/shop/booking` | `{ customer, id, service, date, time, people, name, phone, note }`: a day of the next `booking.days`, one of `booking.times`, while fewer than `booking.perTime` are booked then (`full`) |
| `POST /api/shop/booking/cancel` | `{ customer, id }` |
| `GET /api/shop/mine?customer=` | the status of the orders and bookings of the device |
| `GET /api/shop/taken?date=` | how many bookings there are at each time of a day |
| `GET /api/shop/admin/orders?day=` | the shop: the orders of a day |
| `GET /api/shop/admin/bookings?from=` | the shop: the bookings from a day on |
| `POST /api/shop/admin/order-status` | `{ id, status }`: new, accepted, ready, done, cancelled |
| `POST /api/shop/admin/booking-status` | `{ id, status }`: booked, confirmed, done, cancelled |

There are no accounts: the app makes an id for the device (`customer`, 24 random letters and digits) and sends it with everything, so a device reaches only its own orders. Payment is at the counter (`payInShop`); a mini program that takes payments needs the payment API of WeChat or Douyin and a merchant account.

See [Mini programs and mini games](https://uuware.github.io/lupine.js/en/native/mini-programs).
