// css order is important
import '../styles/global.css';

import { adminFrameHelper, devAdminPageRouter } from 'lupine.api/admin';
import { bindAppGlobalStyle, bindRenderPageFunctions, bindRouter, bindTheme, clearCookie, PageProps, PageRouter, Redirect, setDefaultPageTitle } from 'lupine.web';
import { themes } from '../styles/theme';
import { baseCss } from '../styles/base-css';
import { baseUrl, fetchData } from '../services/fetch-data';
import { addCmsAdmin, cmsDesignPage, loadCmsAdminMenu } from 'lupine.cms/designer';

// The admin (/admin, in the browser only): the editor of the site (ADMIN_USER / ADMIN_PASS of .env, or a member with the
// role admin: their email and password) and the developer (DEV_ADMIN_USER / DEV_ADMIN_PASS, also the tools of the
// server). The pages of the CMS are edited here; Manage has the pages of the site that are in the admin menu.

export const checkDevAndAppAuth = async (props: PageProps) => {
  adminFrameHelper.setIsDevAdmin(false);
  if (typeof document === 'undefined') {
    // no ssr for admin pages
    return <div></div>;
  }
  const data = await props.renderPageFunctions.fetchData('/api/admin/auth');
  if (data && data.json && data.json.devLogin) {
    adminFrameHelper.setIsDevAdmin(true);
    await loadCmsAdminMenu();
    return null;
  }
  if (data && data.json && data.json.appLogin && data.json.user && data.json.user.admin === '1') {
    await loadCmsAdminMenu();
    return null;
  }
  if (props.url !== '/admin/login') return Redirect({ url: '/admin/login' });
  return null;
};
bindTheme('light', themes);
bindAppGlobalStyle('comm-css', baseCss, false, true);
setDefaultPageTitle('Lupine CMS - admin');
bindRenderPageFunctions({ fetchData, baseUrl });

adminFrameHelper.setAppAdminHookCheckLogin(async (authResponse: any) => !!(authResponse && authResponse.user && authResponse.user.admin === '1'));
adminFrameHelper.setAppAdminHookLogout(async () => {
  clearCookie('_token', '/');
});

// "Site" in the menu: the pages; the designer at /admin/cms?id=… (a window of its own), signed in as for the admin
addCmsAdmin();
const designPage = cmsDesignPage();
const pageRouter = new PageRouter();
pageRouter.use('/admin/cms', async (props: PageProps) => (await checkDevAndAppAuth(props)) || designPage(props));
devAdminPageRouter.setFilter(checkDevAndAppAuth);
pageRouter.use('/admin', devAdminPageRouter);
bindRouter(pageRouter);
