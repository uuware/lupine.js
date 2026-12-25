/** @jsxImportSource lupine.web */
// The designer in the admin of lupine.api (lupine.cms/designer). In the app's admin (web/src/admin/index.tsx):
//
//   import { addCmsAdmin, cmsDesignPage } from 'lupine.cms/designer';
//   addCmsAdmin();                                            // "Site" in the menu of the admin: the pages
//   pageRouter.use('/admin/cms', cmsDesignPage());            // before pageRouter.use('/admin', devAdminPageRouter)
//
// and a page of the site for the canvas (lupine.cms/canvas: startCanvas), at /cms-canvas by default.

import type { PageProps } from 'lupine.web';
import { adminFrameHelper } from 'lupine.api/admin';
import { DesignerOptions, DesignerPage } from './page';
import { CmsPagesPanel } from './pages';
import { CmsCollectionsPanel } from './collections';
import { CmsFlowsPanel } from './flows';
import { CmsMenusPanel } from './menus';
import { CmsBundlePanel } from './bundle';
import { CmsMembersPanel } from './members';
import { CmsStepsPanel } from './steps';
import { CmsCodeModulesPanel } from './code-modules';
import { CmsPackagesPanel } from './packages';
import { CmsAppPacksPanel } from './app-packs';
import { designerLang, setDesignerLang, T } from './ui';
import { labelOf } from '../blocks/registry';

export { DesignerPage, CmsPagesPanel, CmsCollectionsPanel, CmsFlowsPanel, CmsMenusPanel, CmsBundlePanel, CmsMembersPanel, CmsStepsPanel, CmsPackagesPanel, CmsAppPacksPanel, setDesignerLang };
export { zhDesigner } from '../i18n/zh-designer';
export type { DesignerOptions };

/** the designer's page: /admin/cms?id=home (no id: the list of the pages, alone) */
export const cmsDesignPage = (o: DesignerOptions = {}) => async (props: PageProps) => {
  if (typeof document === 'undefined') return <div></div>;
  const query = new URLSearchParams(location.search);
  const id = props.query?.id || query.get('id') || '';
  if (query.get('bundle') === '1') return <CmsBundlePanel />;
  if (query.get('packages') === '1') return <CmsPackagesPanel />;
  if (query.get('apppacks') === '1') return <CmsAppPacksPanel />;
  if (query.get('members') === '1') return <CmsMembersPanel />;
  if (query.get('flows') === '1') return <CmsFlowsPanel initial={query.get('f') || undefined} />;
  if (query.get('menus') === '1') return <CmsMenusPanel initial={query.get('m') || undefined} />;
  if (query.get('steps') === '1') return <CmsStepsPanel initial={query.get('s') || undefined} />;
  if (query.get('collections') === '1') return <CmsCollectionsPanel initial={query.get('c') || undefined} designUrl={o.designUrl || props.url.split('?')[0]} />;
  if (!id) return <CmsPagesPanel designUrl={o.designUrl || props.url.split('?')[0]} />;
  return <DesignerPage id={id} designUrl={o.designUrl || props.url.split('?')[0]} canvasUrl={o.canvasUrl} backUrl={o.backUrl} />;
};

/** "Site" in the menu of the admin, before the menus of the developer: the pages, frames and global blocks */
export const addCmsAdmin = (o: { designUrl?: string; zh?: boolean; lang?: string } = {}) => {
  // the language of the designer: lang ('ja', with its texts added: addCmsTexts), or zh: true / false
  if (o.lang) setDesignerLang(o.lang);
  else if (o.zh !== undefined) setDesignerLang(o.zh ? 'zh' : 'en');
  adminFrameHelper.insertMenuItem(
    [
      {
        id: 'cms',
        text: T('designer.site', 'Site'),
        url: '',
        items: [
          {
            id: 'cms-pages',
            text: T('designer.pages', 'Pages'),
            icon: 'file',
            url: '',
            js: () => adminFrameHelper.addPanel(T('designer.pages', 'Pages'), <CmsPagesPanel designUrl={o.designUrl} />),
          },
          {
            id: 'cms-data',
            text: T('designer.data', 'Data'),
            icon: 'database',
            url: '',
            js: () => adminFrameHelper.addPanel(T('designer.data', 'Data'), <CmsCollectionsPanel designUrl={o.designUrl || '/admin/cms'} />),
          },
          {
            id: 'cms-menus',
            text: T('designer.menus', 'Menus'),
            icon: 'menu',
            url: '',
            js: () => adminFrameHelper.addPanel(T('designer.menus', 'Menus'), <CmsMenusPanel />),
          },
          {
            id: 'cms-flows',
            text: T('designer.flows', 'Flows'),
            icon: 'workflow',
            url: '',
            js: () => adminFrameHelper.addPanel(T('designer.flows', 'Flows'), <CmsFlowsPanel />),
          },
          {
            id: 'cms-steps',
            text: T('designer.steps', 'Steps'),
            icon: 'code',
            url: '',
            devAdmin: true,
            js: () => adminFrameHelper.addPanel(T('designer.steps', 'Steps'), <CmsStepsPanel />),
          },
          {
            id: 'cms-code-modules',
            text: T('designer.codeModules', 'Code modules'),
            icon: 'code',
            url: '',
            js: () => adminFrameHelper.addPanel(T('designer.codeModules', 'Code modules'), <CmsCodeModulesPanel />),
          },
          {
            id: 'cms-members',
            text: T('designer.members', 'Members'),
            icon: 'key',
            url: '',
            js: () => adminFrameHelper.addPanel(T('designer.members', 'Members'), <CmsMembersPanel />),
          },
          {
            id: 'cms-packages',
            text: T('designer.packages', 'Packages'),
            icon: 'box',
            url: '',
            js: () => adminFrameHelper.addPanel(T('designer.packages', 'Packages'), <CmsPackagesPanel />),
          },
          {
            id: 'cms-app-packs',
            text: T('designer.appPacks', 'App packs'),
            icon: 'grid',
            url: '',
            js: () => adminFrameHelper.addPanel(T('designer.appPacks', 'App packs'), <CmsAppPacksPanel />),
          },
          {
            id: 'cms-bundle',
            text: T('designer.exportImport', 'Export / import'),
            icon: 'download',
            url: '',
            js: () => adminFrameHelper.addPanel(T('designer.exportImport', 'Export / import'), <CmsBundlePanel />),
          },
        ],
      },
    ],
    'console',
  );
};

/** a page of the site in the admin (Manage › Blog …): the page itself, signed in as the admin */
const AdminPageFrame = (p: { path: string }) => (
  <div style='height:100%;min-height:calc(100vh - 110px);display:flex'>
    <iframe src={p.path} class='cms-admin-page' style='flex:1;width:100%;border:0;background:transparent' />
  </div>
);

let menuLoad: Promise<void> | null = null;
/**
 * The pages of the site that are in the admin's menu (a page's setting "In the admin menu"): Manage › Blog, News …
 * Call it where the admin checks the sign-in, before the admin is shown (the menu is drawn once):
 *
 *   devAdminPageRouter.setFilter(async (props) => (await checkAuth(props)) || (await loadCmsAdminMenu(), null));
 */
export const loadCmsAdminMenu = () =>
  (menuLoad ??= (async () => {
    if (typeof fetch === 'undefined') return;
    const r = await fetch('/api/cms/admin/menu', { credentials: 'include' }).then((x) => x.json()).catch(() => null);
    const items: { id: string; path: string; label: any; icon?: string }[] = r?.status === 'ok' ? r.items : [];
    const site = await fetch('/api/cms/site', { credentials: 'include' }).then((x) => x.json()).catch(() => null);
    const langs: string[] = site?.site?.langs || [];
    // the page in the language of the admin, when the site has it (the default language has no prefix)
    const lang = langs.find((l) => l.toLowerCase() === designerLang().toLowerCase());
    const prefix = lang && lang !== langs[0] ? `/${lang}` : '';
    const group = {
      id: 'cms-manage',
      text: T('designer.manage', 'Manage'),
      url: '',
      items: items.map((x) => {
        const text = labelOf(x.label, designerLang()) || x.id;
        return { id: `cms-page-${x.id}`, text, icon: x.icon || 'file', url: '', js: () => adminFrameHelper.addPanel(text, <AdminPageFrame path={prefix + (x.path === '/' ? '' : x.path) || '/'} />) };
      }),
    };
    const menu = adminFrameHelper.adminTopMenu;
    const at = menu.findIndex((m) => m.id === 'cms-manage');
    if (at >= 0) menu.splice(at, 1);
    if (!group.items.length) return;
    const site_ = menu.findIndex((m) => m.id === 'cms');
    menu.splice(site_ >= 0 ? site_ : 0, 0, group);
  })().catch(() => {
    menuLoad = null;
  }));
