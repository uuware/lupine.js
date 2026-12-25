import { VNode } from 'lupine.web';
import type { IconDef } from 'lupine.core';
import { Toast } from 'lupine.native.components';
/** an item of the menu of the admin */
export type AdminMenuItem = {
  /** one of lupine.core/icons, a picture (svg markup, data: url), the css classes of an icon font, or a node */
  icon?: IconDef | string | VNode<any>;
  id: string;
  /** "-": a line */
  text: string;
  url: string;
  js?: () => void;
  alt?: string;
  hide?: boolean;
  devAdmin?: boolean;
  indent?: number;
};
export type AdminNestMenuItem = AdminMenuItem & { items?: AdminNestMenuItem[] };

import { setAdminChinese } from './ui/admin-lang';
import { AdminTabsHook } from './ui/admin-tabs';
import { CreateTablesPage, RunSqlPage } from './admin-db';
import { TableListPage } from './admin-table-list';
import { TestThemesPage } from './admin-test-themes';
import { AdminPerformancePage } from './admin-performance';
import { AdminReleasePage } from './admin-release';
import { AdminTokensPage } from './admin-tokens';
import { AdminTwoStepPage } from './admin-two-step';
import { AdminComponentsPage } from './admin-components';
import { AdminConfigPage } from './admin-config';
import { AdminAboutPage } from './admin-about';
import { AdminShellPage } from './admin-shell';
import { AdminImagesPage } from './admin-images';
import { AdminImagesAssetPage } from './admin-images-asset';
import { AdminWebSettingPage } from './admin-setting-web';
import { AdminApiSettingPage } from './admin-setting-api';
import { AdminAuditPage } from './admin-audit';
import { AdminBackupPage } from './admin-backup';
import { AdminDashboardPage } from './admin-dashboard';
import { AdminFilesPage } from './admin-files';
import { AdminLogsPage } from './admin-logs';
import { AdminMaintenancePage } from './admin-maintenance';
import { AdminJobsPage } from './admin-jobs';
import { AdminCloudStoragePage } from './admin-cloud-storage';
import { AdminServerPage } from './admin-server';
import { TestCssComponent } from './admin-test-css';

export type AppAdminHookCheckLoginProps = (authResponse: object) => Promise<boolean>;
export type AppAdminHookLogoutProps = () => Promise<void>;
export class AdminFrameHelper {
  consoleTitle = 'Welcome to Admin Panel';
  getConsoleTitle() {
    return this.consoleTitle;
  }
  setConsoleTitle(title: string) {
    this.consoleTitle = title;
  }

  // the folder of the admin pages in the address (/admin): the outdir of their entry in lupine.json. By default the first
  // part of the address the page was opened at.
  base = '';
  setBase(base: string) {
    this.base = base.replace(/\/+$/, '');
  }
  getBase() {
    if (this.base) return this.base;
    const first = typeof location === 'undefined' ? '' : location.pathname.split('/')[1];
    return first ? `/${first}` : '/admin';
  }

  // Scripts of the admin come only from its own site: html with a script that got into a page of it (an attribute, a
  // <script>) doesn't run. Pages of yours that load a script from elsewhere name it (setScriptSources), false: no rule
  scriptSources: string[] | false = [];
  setScriptSources(sources: string[] | false) {
    this.scriptSources = sources;
  }
  /** (AdminFrame does it, before its pages are made) a rule once in a page can't be taken back */
  applyScriptRule() {
    if (this.scriptSources === false || typeof document === 'undefined' || document.querySelector('meta[data-admin-csp]')) return;
    const meta = document.createElement('meta');
    meta.httpEquiv = 'Content-Security-Policy';
    meta.content = `script-src 'self' ${this.scriptSources.join(' ')}; object-src 'none'; base-uri 'self'`;
    meta.setAttribute('data-admin-csp', '');
    document.head.appendChild(meta);
  }

  isDevAdmin = false;
  getIsDevAdmin() {
    return this.isDevAdmin;
  }
  setIsDevAdmin(isDevAdmin: boolean) {
    this.isDevAdmin = isDevAdmin;
  }

  maxWidthMobileMenu = '700px';
  setMaxWidthMobileMenu(maxWidthMobileMenu: string) {
    this.maxWidthMobileMenu = maxWidthMobileMenu;
  }
  getMaxWidthMobileMenu() {
    return this.maxWidthMobileMenu;
  }

  maxTabsCount = 20;
  setMaxTabsCount(count: number) {
    this.maxTabsCount = count;
  }
  getMaxTabsCount() {
    return this.maxTabsCount;
  }

  tabsHook: AdminTabsHook = {};
  setTabsHook(hook: AdminTabsHook) {
    this.tabsHook = hook;
  }
  getTabsHook() {
    return this.tabsHook;
  }

  AppAdminHookCheckLogin?: AppAdminHookCheckLoginProps;
  setAppAdminHookCheckLogin(hook: AppAdminHookCheckLoginProps) {
    this.AppAdminHookCheckLogin = hook;
  }
  getAppAdminHookCheckLogin() {
    return this.AppAdminHookCheckLogin;
  }

  AppAdminHookLogout?: AppAdminHookLogoutProps;
  setAppAdminHookLogout(hook: AppAdminHookLogoutProps) {
    this.AppAdminHookLogout = hook;
  }
  getAppAdminHookLogout() {
    return this.AppAdminHookLogout;
  }

  adminTopMenu: AdminNestMenuItem[] = [
    {
      id: 'console',
      text: 'Console',
      url: '',
      devAdmin: true,
      items: [
        {
          id: 'dashboard',
          text: 'Dashboard',
          icon: 'chart',
          url: '',
          js: () => this.addPanel('Dashboard', <AdminDashboardPage />),
        },
      ],
    },
    {
      id: 'contents',
      text: 'Contents',
      url: '',
      devAdmin: true,
      items: [
        // pages, menus and flows of a site: lupine.cms (its Site menu, addCmsAdmin)
        {
          id: 'virtual-albums',
          text: 'Virtual Albums',
          icon: 'image',
          url: '',
          js: () => this.addPanel('Virtual Albums', <AdminImagesPage isEdit={true} />),
        },
        {
          id: 'public-assets',
          text: 'Public Assets',
          icon: 'folder',
          url: '',
          js: () => this.addPanel('Public Assets', <AdminImagesAssetPage isEdit={true} />),
        },
      ],
    },
    {
      id: 'db',
      text: 'DB',
      url: '',
      devAdmin: true,
      items: [
        {
          id: 'table-list',
          text: 'Table List',
          icon: 'database',
          url: '',
          js: () => this.addPanel('Table List', <TableListPage />),
        },
        {
          id: 'create-tables',
          text: 'Create Tables',
          icon: 'plus',
          url: '',
          js: () => this.addPanel('Create Tables', <CreateTablesPage />),
        },
        {
          id: 'run-sql',
          text: 'Run SQL',
          icon: 'terminal',
          url: '',
          js: () => this.addPanel('Run SQL', <RunSqlPage />),
        },
        {
          id: 'backups',
          text: 'Backups',
          icon: 'download',
          url: '',
          js: () => this.addPanel('Backups', <AdminBackupPage />),
        },
      ],
    },
    {
      id: 'test',
      text: 'Test',
      url: '',
      devAdmin: true,
      items: [
        {
          id: 'test-themes',
          text: 'Test Themes',
          icon: 'grid',
          url: '',
          js: () =>
            this.addPanel(
              'Test Themes',
              <div class='adm-card'>
                <TestThemesPage />
              </div>
            ),
        },
        {
          id: 'test-css',
          text: 'Test CSS',
          icon: 'grid',
          url: '',
          js: () => this.addPanel('Test CSS', <TestCssComponent />),
        },
        {
          id: 'test-component',
          text: 'Components',
          icon: 'grid',
          url: '',
          js: () => this.addPanel('Components', <AdminComponentsPage />),
        },
      ],
    },
    {
      id: 'access',
      text: 'Access',
      url: '',
      devAdmin: true,
      items: [
        {
          id: 'release',
          text: 'Release',
          icon: 'upload',
          url: '',
          js: () => this.addPanel('Release', <AdminReleasePage />),
        },
        {
          id: 'tokens',
          text: 'Tokens',
          icon: 'key',
          url: '',
          js: () => this.addPanel('Tokens', <AdminTokensPage />),
        },
      ],
    },
    {
      id: 'server-info',
      text: 'Server Info',
      url: '',
      devAdmin: true,
      items: [
        {
          id: 'performance',
          text: 'Status',
          icon: 'chart',
          url: '',
          js: () => this.addPanel('Status', <AdminPerformancePage />),
        },
        {
          id: 'server',
          text: 'Server',
          icon: 'server',
          url: '',
          js: () => this.addPanel('Server', <AdminServerPage />),
        },
        {
          id: 'logs',
          text: 'Logs',
          icon: 'terminal',
          url: '',
          js: () => this.addPanel('Logs', <AdminLogsPage />),
        },
        {
          id: 'audit',
          text: 'Audit Log',
          icon: 'shield',
          url: '',
          js: () => this.addPanel('Audit Log', <AdminAuditPage />),
        },
        {
          id: 'resources',
          text: 'Files',
          icon: 'folder',
          url: '',
          js: () => this.addPanel('Files', <AdminFilesPage />),
        },
        {
          id: 'admin-config',
          text: 'Settings',
          icon: 'settings',
          url: '',
          js: () => this.addPanel('admin-config', <AdminConfigPage />),
        },
        {
          id: 'admin-web-setting',
          text: 'Web Settings',
          icon: 'globe',
          url: '',
          js: () => this.addPanel('Web Settings', <AdminWebSettingPage />),
        },
        {
          id: 'admin-api-setting',
          text: 'API Settings',
          icon: 'lock',
          url: '',
          js: () => this.addPanel('API Settings', <AdminApiSettingPage />),
        },
        {
          id: 'shell',
          text: 'Shell',
          icon: 'terminal',
          url: '',
          js: () => this.addPanel('Shell', <AdminShellPage />),
        },
        {
          id: 'cloud-storage',
          text: 'Cloud Storage',
          icon: 'upload',
          url: '',
          js: () => this.addPanel('Cloud Storage', <AdminCloudStoragePage />),
        },
        {
          id: 'maintenance',
          text: 'Maintenance',
          icon: 'shield',
          url: '',
          js: () => this.addPanel('Maintenance', <AdminMaintenancePage />),
        },
        {
          id: 'jobs',
          text: 'Jobs',
          icon: 'clock',
          url: '',
          js: () => this.addPanel('Jobs', <AdminJobsPage />),
        },
      ],
    },
    {
      // each admin's own (the dev admin, an app admin whose app keeps it)
      id: 'account',
      text: 'Account',
      url: '',
      items: [
        {
          id: 'two-step',
          text: 'Two-step sign-in',
          icon: 'key',
          url: '',
          js: () => this.addPanel('Two-step sign-in', <AdminTwoStepPage />),
        },
      ],
    },
    {
      id: 'help',
      text: 'Help',
      url: '',
      items: [
        {
          id: 'demo',
          text: 'Demo',
          icon: 'grid',
          url: '',
          js: () => window.open(`${this.getBase()}/demo`, '_blank'),
        },
        {
          id: 'about',
          text: 'About',
          icon: 'help',
          url: '',
          js: () => this.addPanel('About', <AdminAboutPage />),
        },
      ],
    },
  ];

  hookBeforeShowMenu?: (adminTopMenu: AdminNestMenuItem[]) => AdminNestMenuItem[];
  // Set a hook to modify the admin top menu dynamically before it is shown
  setHookBeforeShowMenu(hook: (adminTopMenu: AdminNestMenuItem[]) => AdminNestMenuItem[]) {
    this.hookBeforeShowMenu = hook;
  }
  getAdminTopMenu() {
    if (this.hookBeforeShowMenu) {
      return this.hookBeforeShowMenu(this.adminTopMenu);
    }
    return this.adminTopMenu;
  }
  setAdminTopMenu(adminTopMenu: AdminNestMenuItem[]) {
    this.adminTopMenu = adminTopMenu;
  }
  setChineseAdminTopMenu() {
    setAdminChinese();
  }

  mobileMenuMaxWidth = '700px';
  setMobileMenuMaxWidth(maxWidth: string) {
    this.mobileMenuMaxWidth = maxWidth;
  }
  getMobileMenuMaxWidth() {
    return this.mobileMenuMaxWidth;
  }

  insertMenuItem(item: AdminNestMenuItem[], beforeMenuId?: string) {
    let index = -1;
    if (beforeMenuId) {
      index = this.adminTopMenu.findIndex((m) => m.id === beforeMenuId);
    }
    if (index !== -1) {
      this.adminTopMenu.splice(index, 0, ...item);
    } else {
      this.adminTopMenu.push(...item);
    }
  }
  insertSubMenuItem(item: AdminMenuItem[], beforeMenuId: string, beforeSubMenuId?: string) {
    const index = this.adminTopMenu.findIndex((m) => m.id === beforeMenuId);
    if (index !== -1) {
      const subMenu = this.adminTopMenu[index].items || [];
      const subIndex = subMenu.findIndex((s) => s.id === beforeSubMenuId);
      if (subIndex !== -1) {
        subMenu.splice(subIndex, 0, ...item);
      } else {
        subMenu.push(...item);
      }
      // this.adminTopMenu[index].items = subMenu;
    }
  }
  getMenuItem(menuId: string): AdminNestMenuItem | null {
    const index = this.adminTopMenu.findIndex((m) => m.id === menuId);
    if (index !== -1) {
      return this.adminTopMenu[index];
    }
    return null;
  }
  getSubMenuItem(menuId: string, subMenuId: string): AdminMenuItem | null {
    const index = this.adminTopMenu.findIndex((m) => m.id === menuId);
    if (index !== -1) {
      const subMenu = this.adminTopMenu[index].items || [];
      const subIndex = subMenu.findIndex((s) => s.id === subMenuId);
      if (subIndex !== -1) {
        return subMenu[subIndex];
      }
    }
    return null;
  }

  async addPanel(title: string, page: VNode) {
    const hook = this.getTabsHook();
    // a page without the frame
    if (!hook.newPage) return;
    if (hook.getCount!() > this.getMaxTabsCount()) {
      Toast.warning('You are opening too many pages');
      return;
    }
    if (hook.findAndActivate!(title)) {
      return;
    }
    await hook.newPage(title, page);
  }
}
export const adminFrameHelper = /* @__PURE__ */ new AdminFrameHelper();
