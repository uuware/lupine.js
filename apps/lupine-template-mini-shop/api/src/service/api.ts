import { ServerResponse } from 'http';
import { AdminApi, ApiRouter, IApiBase, ServerRequest } from 'lupine.api';
import { fail, ok, route } from './answer';
import { useShopAdminLogin } from './admin-login';
import { adminBookings, adminBookingStatus, adminOrders, adminOrderStatus } from './shop-admin';
import { book, cancelBooking, cancelOrder, mine, placeOrder, taken } from './shop-api';

// The routes under /api. What writes is a POST; the admin routes need the shop's session.
export class Api implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    useShopAdminLogin();
    // CSRF: a POST from a page of another site is refused. Browsers send Origin with every POST; the apps (iOS, Android,
    // macOS, Windows) send none, and they pass. The session cookie is SameSite=lax as well.
    this.router.setFilter(async (req: ServerRequest, res: ServerResponse) => {
      const method = (req.method || 'GET').toUpperCase();
      const origin = req.headers.origin;
      if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || !origin) return false;
      try {
        const originHost = new URL(origin).host.toLowerCase();
        const originHostname = originHost.split(':')[0];
        const requestHost = (req.headers.host || '').toLowerCase();
        // the host names of the app (DOMAINS:<app>= of .env)
        const trustedHosts: string[] = (req.locals?.hostPath?.hosts || []).map((h: string) => h.toLowerCase());
        if (originHost === requestHost || trustedHosts.some((h) => originHostname === h || originHost === h || originHostname.endsWith('.' + h))) return false;
      } catch {
        // not a URL (Origin: null)
      }
      return fail(req, res, 403, 'forbidden_origin', 'Forbidden: invalid request origin.');
    });

    this.router.get('/health', route(async (req, res) => ok(req, res, 'ok', 'OK.')));

    // the lupine.api admin (/admin): the shop signs in there (admin-login.ts) and sees its pages
    this.router.use('/admin', new AdminApi().getRouter());

    // the app (a path matches the longer ones too: those first)
    this.router.post('/shop/order/cancel', route(cancelOrder));
    this.router.post('/shop/order', route(placeOrder));
    this.router.post('/shop/booking/cancel', route(cancelBooking));
    this.router.post('/shop/booking', route(book));
    this.router.get('/shop/mine', route(mine));
    this.router.get('/shop/taken', route(taken));

    // the admin pages of the shop
    this.router.get('/shop/admin/orders', route(adminOrders));
    this.router.get('/shop/admin/bookings', route(adminBookings));
    this.router.post('/shop/admin/order-status', route(adminOrderStatus));
    this.router.post('/shop/admin/booking-status', route(adminBookingStatus));

    // anything else under /api
    this.router.use('*', route(async (req, res) => fail(req, res, 404, 'not_found', 'No such route.')));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }
}
