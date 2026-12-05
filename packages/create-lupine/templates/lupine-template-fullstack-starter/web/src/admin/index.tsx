// css order is important
import '../styles/global.css';

import { adminFrameHelper, devAdminPageRouter } from 'lupine.api/admin';
import { bindAppGlobalStyle, bindRenderPageFunctions, bindRouter, bindTheme, PageProps, PageRouter, setDefaultPageTitle, Redirect } from 'lupine.web';
import { DemoPage } from 'lupine.web.components/demo';
import { themes } from '../styles/theme';
import { baseCss } from '../styles/base-css';
import { baseUrl, fetchData } from '../services/fetch-data';
import { patchAdminFrame } from './admin-patch';

// The admin pages (/admin, in the browser only), an entry of its own (lupine.json). One page for both: an admin of the
// app (signed in in the app, or here) sees the pages of the site (Site: items, users, the website); the developer
// (DEV_ADMIN_USER / DEV_ADMIN_PASS of .env) sees the tools too: the database, logs, files, the server, releases,
// settings. /admin/demo: the examples of all the components.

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
setDefaultPageTitle('Lupine Full-stack Starter - admin');

bindRenderPageFunctions({ fetchData, baseUrl });

patchAdminFrame();
const pageRouter = new PageRouter();
devAdminPageRouter.setFilter(checkDevAndAppAuth);
pageRouter.use('/admin/demo', DemoPage);
pageRouter.use('/admin', devAdminPageRouter);
bindRouter(pageRouter);
