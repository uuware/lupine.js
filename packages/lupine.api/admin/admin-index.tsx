import { PageProps, PageRouter, refreshPage } from 'lupine.web';
import { adminFrameHelper } from './admin-frame-helper';
import { AdminLoginPage } from './admin-login';
import { AdminMenuSinglePage } from './admin-menu-list';
import { CmsDesignPage } from './cms/cms-design';
import { AdminFrame } from './admin-frame';

const fetchAuth = async (props: PageProps) => {
  const data = await props.renderPageFunctions.fetchData('/api/admin/auth');
  return data.json;
};

export const checkAuth = async (props: PageProps) => {
  if (typeof document === 'undefined') {
    // no ssr for admin pages
    return <div></div>;
  }

  const json = await fetchAuth(props);
  const login = `${adminFrameHelper.getBase()}/login`;
  if ((typeof json === 'undefined' || !json.result) && props.url !== login) {
    setTimeout(() => refreshPage(login), 0);
    return <div>redirect...</div>;
  }
  adminFrameHelper.setIsDevAdmin(Boolean(json?.devLogin));
  return null;
};

export const AdminIndexPage = async (props: PageProps) => {
  return <AdminFrame />;
};

const devAdminPageRouter = new PageRouter();
// need to be override for app and dev admins
devAdminPageRouter.setFilter(checkAuth);

devAdminPageRouter.use('/menu', AdminMenuSinglePage);
devAdminPageRouter.use('/cms', CmsDesignPage);
devAdminPageRouter.use('/login', AdminLoginPage);
devAdminPageRouter.use('/*', AdminIndexPage);

export { devAdminPageRouter };
