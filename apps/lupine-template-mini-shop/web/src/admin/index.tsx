// css order is important
import '../styles/global.css';

import { adminFrameHelper, devAdminPageRouter } from 'lupine.api/admin';
import { bindAppGlobalStyle, bindRenderPageFunctions, bindRouter, bindTheme, PageProps, PageRouter, setDefaultPageTitle, Redirect } from 'lupine.web';
import { themes } from '../styles/theme';
import { baseCss } from '../styles/base-css';
import { baseUrl, fetchData } from '../services/fetch-data';
import { patchAdminFrame } from './admin-patch';

// The admin pages (/admin, in the browser only), an entry of its own (lupine.json). The shop (ADMIN_USER / ADMIN_PASS
// of .env) sees its orders and bookings; the developer (DEV_ADMIN_USER / DEV_ADMIN_PASS) sees the tools of the server
// too: the database, logs, files, releases, settings.

export const checkDevAndAppAuth = async (props: PageProps) => {
  adminFrameHelper.setIsDevAdmin(false);
  if (typeof document === 'undefined') {
    // no ssr for admin pages
    return <div></div>;
  }

  const data = await props.renderPageFunctions.fetchData('/api/admin/auth');
  if (data && data.json && data.json.devLogin) {
    adminFrameHelper.setIsDevAdmin(true);
    return null;
  }
  // an admin of the app (the API checks it again for each request)
  if (data && data.json && data.json.appLogin && data.json.user && data.json.user.admin === '1') {
    return null;
  }
  if (props.url !== '/admin/login') {
    return Redirect({ url: '/admin/login' });
  }
  return null;
};
bindTheme('light', themes);
bindAppGlobalStyle('comm-css', baseCss, false, true);
setDefaultPageTitle('Lupine Mini Shop - admin');

bindRenderPageFunctions({ fetchData, baseUrl });

patchAdminFrame();
const pageRouter = new PageRouter();
devAdminPageRouter.setFilter(checkDevAndAppAuth);
pageRouter.use('/admin', devAdminPageRouter);
bindRouter(pageRouter);
