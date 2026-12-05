// css order is important
import '../styles/global.css';

import { adminFrameHelper, baseUrl, devAdminPageRouter, fetchData } from 'lupine.api/admin';
import { bindRenderPageFunctions, bindRouter, bindTheme, PageProps, PageRouter, setDefaultPageTitle, Redirect } from 'lupine.web';
import { DemoPage } from 'lupine.web.components/demo';
import { themes } from '../styles/theme';

// The tools of the developer, in the browser only: the database (the notes are in the table note), logs, files, the
// server, releases, settings; and /admin/demo, the examples of all the components. Sign in with
// DEV_ADMIN_USER / DEV_ADMIN_PASS of .env.

const checkDevAdmin = async (props: PageProps) => {
  adminFrameHelper.setIsDevAdmin(false);
  if (typeof document === 'undefined') {
    // not rendered on the server
    return <div></div>;
  }
  const data = await props.renderPageFunctions.fetchData('/api/admin/auth');
  if (data?.json?.devLogin) {
    adminFrameHelper.setIsDevAdmin(true);
    return null;
  }
  return props.url === '/admin/login' ? null : Redirect({ url: '/admin/login' });
};

bindTheme('light', themes);
setDefaultPageTitle('Lupine Demo - admin');
bindRenderPageFunctions({ fetchData, baseUrl });

const pageRouter = new PageRouter();
devAdminPageRouter.setFilter(checkDevAdmin);
pageRouter.use('/admin/demo', DemoPage);
pageRouter.use('/admin', devAdminPageRouter);
bindRouter(pageRouter);
