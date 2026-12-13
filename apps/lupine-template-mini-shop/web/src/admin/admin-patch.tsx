import { adminFrameHelper } from 'lupine.api/admin';
import { clearCookie } from 'lupine.web';
import { AdminBookingsPage } from './pages/admin-bookings';
import { AdminOrdersPage } from './pages/admin-orders';

export const patchAdminFrame = () => {
  // the pages of the shop, for the shop (ADMIN_USER) and the developer
  adminFrameHelper.insertMenuItem(
    [
      {
        id: 'shop',
        text: 'Shop',
        url: '',
        items: [
          { id: 'shop-orders', text: 'Orders', icon: 'list', url: '', js: () => adminFrameHelper.addPanel('Orders', <AdminOrdersPage />) },
          { id: 'shop-bookings', text: 'Bookings', icon: 'calendar', url: '', js: () => adminFrameHelper.addPanel('Bookings', <AdminBookingsPage />) },
        ],
      },
    ],
    'contents'
  );

  adminFrameHelper.setAppAdminHookCheckLogin(async (authResponse: any) => !!(authResponse && authResponse.user && authResponse.user.admin === '1'));
  adminFrameHelper.setAppAdminHookLogout(async () => {
    clearCookie('_token', '/');
  });
};
