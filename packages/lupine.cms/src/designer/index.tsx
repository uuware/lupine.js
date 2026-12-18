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
import { CmsBundlePanel } from './bundle';
import { CmsMembersPanel } from './members';
import { setDesignerLang, T } from './ui';

export { DesignerPage, CmsPagesPanel, CmsCollectionsPanel, CmsFlowsPanel, CmsBundlePanel, CmsMembersPanel, setDesignerLang };
export { zhDesigner } from '../i18n/zh-designer';
export type { DesignerOptions };

/** the designer's page: /admin/cms?id=home (no id: the list of the pages, alone) */
export const cmsDesignPage = (o: DesignerOptions = {}) => async (props: PageProps) => {
  if (typeof document === 'undefined') return <div></div>;
  const query = new URLSearchParams(location.search);
  const id = props.query?.id || query.get('id') || '';
  if (query.get('bundle') === '1') return <CmsBundlePanel />;
  if (query.get('members') === '1') return <CmsMembersPanel />;
  if (query.get('flows') === '1') return <CmsFlowsPanel initial={query.get('f') || undefined} />;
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
            id: 'cms-flows',
            text: T('designer.flows', 'Flows'),
            icon: 'refresh',
            url: '',
            js: () => adminFrameHelper.addPanel(T('designer.flows', 'Flows'), <CmsFlowsPanel />),
          },
          {
            id: 'cms-members',
            text: T('designer.members', 'Members'),
            icon: 'key',
            url: '',
            js: () => adminFrameHelper.addPanel(T('designer.members', 'Members'), <CmsMembersPanel />),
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
