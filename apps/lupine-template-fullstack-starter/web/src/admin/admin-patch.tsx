import { adminFrameHelper } from 'lupine.api/admin';
import { clearCookie } from 'lupine.web';
import { AdminCfgPage } from './pages/admin-cfg';
import { AdminItemListPage } from './pages/admin-item-list';
import { AdminUserPage } from './pages/admin-user';

export const patchAdminFrame = () => {
  // the pages of the site, for the admins of the app and the developer
  adminFrameHelper.insertMenuItem(
    [
      {
        id: 'site',
        text: 'Site',
        url: '',
        items: [
          { id: 'site-items', text: 'Items', icon: 'list', url: '', js: () => adminFrameHelper.addPanel('Items', <AdminItemListPage />) },
          { id: 'site-users', text: 'Users', icon: 'shield', url: '', js: () => adminFrameHelper.addPanel('Users', <AdminUserPage />) },
          { id: 'site-website', text: 'Website', icon: 'globe', url: '', js: () => adminFrameHelper.addPanel('Website', <AdminCfgPage />) },
        ],
      },
    ],
    'contents'
  );

  adminFrameHelper.setAppAdminHookCheckLogin(async (authResponse: any) => {
    if (authResponse && authResponse.user && authResponse.user.admin === '1') {
      return true;
    }
    return false;
  });
  adminFrameHelper.setAppAdminHookLogout(async () => {
    clearCookie('_token', '/');
  });
};
