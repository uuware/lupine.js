import './shell/texts';
import './shell/theme';
import { createEffect, onBack, onMount, untrack, View } from 'lupine.native.core';
import { col, NavBar, OverlayHost, Pages, Route, router, syncAppearance, t, Toast } from 'lupine.native.components';
import { shop } from './shop.config';
import { navItems } from './shell/nav';
import { sync } from './shell/store';
import { Booking, BookingDetail, Bookings } from './pages/booking';
import { Checkout } from './pages/checkout';
import { Home } from './pages/home';
import { Menu } from './pages/menu';
import { Mine } from './pages/mine';
import { NotFound } from './pages/not-found';
import { OrderDetail, Orders } from './pages/orders';
import { Store } from './pages/store';

const tabs = [
  { path: '/', page: Home },
  { path: '/order', page: Menu },
  ...(shop.services.length ? [{ path: '/booking', page: Booking }] : []),
  { path: '/mine', page: Mine },
];
const routes: Route[] = [
  { path: '/checkout', page: () => <Checkout /> },
  { path: '/orders', page: () => <Orders /> },
  { path: '/order/:id', page: ({ id }) => <OrderDetail id={id} /> },
  { path: '/bookings', page: () => <Bookings /> },
  { path: '/booking/:id', page: ({ id }) => <BookingDetail id={id} /> },
  { path: '/store', page: () => <Store /> },
];

export const App = () => {
  untrack(syncAppearance); // before the first control is created
  createEffect(syncAppearance);
  // the status of the orders and bookings that were sent (when there is a server)
  onMount(() => void sync());
  let last = 0;
  onBack(() => {
    if (Date.now() - last < 2000) return false;
    last = Date.now();
    Toast.info(t('ln.pressAgainToExit', 'Press back again to exit'));
  });
  return (
    <View style={{ flex: 1, backgroundColor: col('bgSecondary') }}>
      <Pages tabs={tabs} routes={routes} notFound={() => <NotFound />}>
        <NavBar items={navItems} active={router.tab} onPress={router.navigate} />
      </Pages>
      <OverlayHost />
    </View>
  );
};
