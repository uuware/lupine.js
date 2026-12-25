import { createSignal, onCleanup, onMount } from 'lupine.core';
import {
  bindGlobalStyle,
  clearCookie,
  CssProps,
  getCurrentTheme,
  getRenderPageProps,
  refreshPage,
  updateTheme,
  updateThemeEventName,
} from 'lupine.web';
import { ActionSheet } from 'lupine.native.components';
import { adminCss } from './admin-css';
import { adminFrameHelper, AdminNestMenuItem } from './admin-frame-helper';
import { adminIcons } from './ui/admin-icons';
import { adminText } from './ui/admin-lang';
import { AdminTabs } from './ui/admin-tabs';
import { adminCall, Button, Icon } from './ui/admin-ui';
import { bindAdminUiCss } from './ui/admin-ui-css';

type MaintenanceState = { enabled: boolean; message?: string; by?: string; since?: number; until?: number; expect?: number };
const noteTime = (ms?: number) => (ms ? new Date(ms).toLocaleString() : '');
/**
 * While the site is closed to visitors (the maintenance mode, a backup), a note in the bottom right corner: what the
 * visitors see, who closed it and until when. Looked at every 30 seconds.
 */
const MaintenanceNote = () => {
  const [mode, setMode] = createSignal<MaintenanceState>({ enabled: false });
  const look = () =>
    adminCall('/maintenance-status')
      .then((r) => setMode(r.mode || { enabled: false }))
      .catch(() => undefined);
  onMount(() => {
    void look();
    const timer = setInterval(look, 30000);
    onCleanup(() => clearInterval(timer));
  });
  const rows = () =>
    [
      mode().by ? `${adminText('By')}: ${mode().by}` : '',
      mode().since ? `${adminText('Since')}: ${noteTime(mode().since)}` : '',
      mode().expect ? `${adminText('Expected to end')}: ${noteTime(mode().expect)}` : '',
      mode().until ? `${adminText('Ends by itself')}: ${noteTime(mode().until)}` : '',
    ].filter(Boolean);
  return (
    <details
      class='adm-maintenance-note'
      style={() => ({
        display: mode().enabled ? 'block' : 'none',
        position: 'fixed',
        right: '12px',
        bottom: '12px',
        zIndex: '1000',
        maxWidth: '320px',
        font: '13px/1.5 system-ui, sans-serif',
        background: '#7a1f1f',
        color: '#fff',
        borderRadius: '8px',
        padding: '8px 12px',
        boxShadow: '0 2px 12px #0005',
      })}
    >
      <summary style={{ cursor: 'pointer', fontWeight: '600' }}>{() => adminText("Maintenance mode: visitors can't see the site")}</summary>
      <p style={{ margin: '6px 0', whiteSpace: 'pre-line' }}>{() => mode().message || ''}</p>
      <p style={{ margin: '6px 0 0', opacity: '.85', whiteSpace: 'pre-line' }}>{() => rows().join('\n')}</p>
    </details>
  );
};

/** the themes of the site (lupine.web): more than two, a list to pick from */
const pickTheme = async () => {
  const { themeName, themes } = getCurrentTheme();
  const names = Object.keys(themes);
  const index = await ActionSheet.select({
    title: adminText('Theme'),
    options: names.map((n) => (n === themeName ? '✓ ' + n : n)),
  });
  if (index >= 0) updateTheme(names[index]);
};

/** light and dark (the two themes of a site): the sun or the moon, pressed, switches to the other one at once */
const ThemeSwitch = () => {
  const [name, setName] = createSignal(getCurrentTheme().themeName);
  onMount(() => {
    const changed = (e: Event) => setName((e as CustomEvent).detail);
    window.addEventListener(updateThemeEventName, changed);
    onCleanup(() => window.removeEventListener(updateThemeEventName, changed));
  });
  const names = () => Object.keys(getCurrentTheme().themes);
  const isDark = () => /dark/i.test(name());
  const toggle = () => {
    const all = names();
    if (all.length !== 2) return void pickTheme();
    updateTheme(all.find((n) => n !== name()) || all[0]);
  };
  return (
    <Button kind='ghost' small title={adminText('Theme')} onClick={toggle}>
      {() => <Icon name={names().length !== 2 ? 'theme' : isDark() ? 'moon' : 'sun'} size={16} />}
    </Button>
  );
};

export type AdminFrameProps = {
  title?: string;
  css?: CssProps;
};

const CLOSED_GROUPS_KEY = 'admin-closed-groups';
const readClosed = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(CLOSED_GROUPS_KEY) || '[]');
  } catch {
    return [];
  }
};

type MenuProps = {
  items: AdminNestMenuItem[];
  /** "/" + the ids of the groups */
  path: string;
  active: () => string;
  open: (item: AdminNestMenuItem, path: string) => void;
};
const FrameMenuIcon = ({ item }: { item: AdminNestMenuItem }) =>
  typeof item.icon === 'object' ? item.icon : <Icon name={item.icon && adminIcons[item.icon] ? item.icon : 'file'} />;

const FrameMenu = (props: MenuProps) => {
  const [closed, setClosed] = createSignal(readClosed());
  const toggle = (path: string) => {
    const all = readClosed();
    const next = all.includes(path) ? all.filter((p) => p !== path) : [...all, path];
    setClosed(next);
    localStorage.setItem(CLOSED_GROUPS_KEY, JSON.stringify(next));
  };
  return (
    <>
      {props.items.map((item) => {
        const path = props.path + '/' + item.id;
        return item.items ? (
          <div class={() => 'nav-group' + (closed().includes(path) ? ' closed' : '')}>
            <div class='nav-group-title' onClick={() => toggle(path)}>
              {() => adminText(item.text)}
            </div>
            <div class='nav-group-items'>
              <FrameMenu {...props} items={item.items} path={path} />
            </div>
          </div>
        ) : item.js ? (
          <a
            class={() => 'nav' + (props.active() === path ? ' active' : '')}
            href={'#' + path.slice(1)}
            title={item.alt || ''}
            onClick={(e: Event) => {
              e.preventDefault();
              e.stopPropagation();
              props.open(item, path);
            }}
          >
            <FrameMenuIcon item={item} />
            <span>{() => adminText(item.text)}</span>
          </a>
        ) : (
          <a class='nav' href={item.url} target='_blank' title={item.alt || ''}>
            <Icon name='external' />
            <span>{() => adminText(item.text)}</span>
          </a>
        );
      })}
    </>
  );
};

/** what this admin may see: no hidden items, no items of the dev admin for others, no empty groups */
const visibleItems = (items: AdminNestMenuItem[], isDevAdmin: boolean): AdminNestMenuItem[] =>
  items
    .filter((i) => i.hide !== true && (isDevAdmin || !i.devAdmin))
    .map((i) => (i.items ? { ...i, items: visibleItems(i.items, isDevAdmin) } : i))
    .filter((i) => !i.items || i.items.length > 0);

const findItem = (items: AdminNestMenuItem[], path: string, parent = ''): AdminNestMenuItem | undefined => {
  for (const i of items) {
    const p = parent + '/' + i.id;
    if (p === path && i.js) return i;
    const found = i.items && findItem(i.items, path, p);
    if (found) return found;
  }
};

export const AdminFrame = (props: AdminFrameProps) => {
  bindAdminUiCss();
  adminFrameHelper.applyScriptRule();
  const css: CssProps = {
    ...adminCss,
    display: 'flex',
    width: '100%',
    height: '100%',
    minHeight: '100%',
    backgroundColor: 'var(--adm-back)',
    '.&-side': {
      width: '220px',
      flexShrink: '0',
      boxSizing: 'border-box',
      overflowY: 'auto',
      padding: '0 8px 16px',
      scrollbarWidth: 'thin',
      color: 'var(--sidebar-color)',
      backgroundColor: 'var(--sidebar-bg-color)',
      borderRight: '1px solid var(--adm-line)',
    },
    '.&-brand': {
      display: 'flex',
      gap: '10px',
      alignItems: 'center',
      fontWeight: '700',
      fontSize: '15px',
      padding: '14px 8px 10px',
    },
    '.&-brand .adm-btn': { display: 'none', marginLeft: 'auto' },
    '.nav-group': { marginBottom: '6px' },
    '.nav-group .nav-group': { paddingLeft: '8px' },
    '.nav-group-title': {
      display: 'flex',
      justifyContent: 'space-between',
      padding: '8px 10px 4px',
      fontSize: '12px',
      fontWeight: '600',
      cursor: 'pointer',
      userSelect: 'none',
      color: 'var(--adm-muted)',
      '&::after': { content: '"›"', transform: 'rotate(90deg)', transition: 'transform 0.2s' },
    },
    '.nav-group.closed > .nav-group-title::after': { transform: 'none' },
    '.nav-group.closed > .nav-group-items': { display: 'none' },
    '.nav': {
      display: 'flex',
      gap: '10px',
      alignItems: 'center',
      padding: '7px 10px',
      margin: '1px 0',
      borderRadius: '8px',
      color: 'var(--sidebar-color)',
      textDecoration: 'none',
      overflowWrap: 'anywhere',
      lineHeight: '1.3',
    },
    '.nav:hover': { backgroundColor: 'var(--adm-hover)' },
    '.nav.active': { backgroundColor: 'var(--adm-selected)', color: 'var(--adm-link)', fontWeight: '600' },
    '.&-mask': { display: 'none' },
    '&.no-menu .&-side': { display: 'none' },
    '.&-main': { flex: '1', minWidth: '0', display: 'flex', flexDirection: 'column' },
    '.&-top': {
      display: 'flex',
      gap: '8px',
      alignItems: 'center',
      flexShrink: '0',
      height: '48px',
      padding: '0 12px',
      backgroundColor: 'var(--primary-bg-color)',
      borderBottom: '1px solid var(--adm-line)',
    },
    '.&-title': {
      flex: '1',
      minWidth: '0',
      fontWeight: '600',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    },
    '.&-body': { flex: '1', minHeight: '0' },
    '.&-top .theme-switch': { alignSelf: 'center' },
    ['@media only screen and (max-width: ' + adminFrameHelper.getMobileMenuMaxWidth() + ')']: {
      '.&-side, &.no-menu .&-side': {
        display: 'block',
        position: 'fixed',
        zIndex: 'var(--layer-sidebar)',
        top: '0',
        bottom: '0',
        left: '-240px',
        transition: 'left 0.2s',
        paddingTop: 'env(safe-area-inset-top)',
      },
      '&.show-menu .&-side': { left: '0', boxShadow: '0 0 40px rgba(0, 0, 0, 0.3)' },
      '&.show-menu .&-mask': {
        display: 'block',
        position: 'fixed',
        inset: '0',
        zIndex: 'calc(var(--layer-sidebar) - 1)',
        backgroundColor: 'var(--cover-mask-bg-color)',
      },
      '.&-brand .adm-btn': { display: 'inline-flex' },
      '.&-top .adm-btn > span:not(.adm-icon)': { display: 'none' },
      '.&-top': { gap: '4px', padding: '0 6px' },
      '.adm-tabs-pages > .page': { padding: '8px' },
      '.adm-card': { padding: '12px' },
      '.adm-kv th': { width: '110px', whiteSpace: 'normal' },
    },
    ...props.css,
  };
  const onLogoutClick = async () => {
    clearCookie('_token_dev', '/');
    await adminFrameHelper.getAppAdminHookLogout()?.();
    await getRenderPageProps().renderPageFunctions.fetchData('/api/admin/logout', {});
    await refreshPage(adminFrameHelper.getBase());
  };

  const hook = adminFrameHelper.getTabsHook();
  const items = visibleItems(adminFrameHelper.getAdminTopMenu(), adminFrameHelper.getIsDevAdmin());
  const [active, setActive] = createSignal('');
  // a phone shows the menu over the page, a wide screen beside it
  const [showMenu, setShowMenu] = createSignal(false);
  const [noMenu, setNoMenu] = createSignal(false);
  let side: HTMLElement | undefined;
  const isPhone = () => window.matchMedia(`(max-width: ${adminFrameHelper.getMobileMenuMaxWidth()})`).matches;

  const open = (item: AdminNestMenuItem, path: string) => {
    setShowMenu(false);
    hook.openingMenuId = path;
    item.js!();
    hook.openingMenuId = '';
  };
  // the address keeps the page, for a reload
  const onActive = (path: string) => {
    setActive(path);
    history.replaceState(history.state, '', location.pathname + location.search + (path ? '#' + path.slice(1) : ''));
  };
  onMount(() => {
    const path = '/' + decodeURIComponent(location.hash.slice(1));
    const first = findItem(items, path) ? path : '/console/dashboard';
    const item = findItem(items, first);
    if (item) open(item, first);
    // the menu is longer than the screen
    setTimeout(() => side?.querySelector('.nav.active')?.scrollIntoView({ block: 'nearest' }), 100);
  });

  const title = () => props.title || adminFrameHelper.getConsoleTitle();
  return (
    <div
      css={css}
      class={() => ['adm admin-frame-box', showMenu() ? 'show-menu' : '', noMenu() ? 'no-menu' : ''].join(' ')}
    >
      <div class='&-mask' onClick={() => setShowMenu(false)}></div>
      <aside ref={(el: any) => (side = el)} class='&-side body-menu'>
        <div class='&-brand'>
          <Icon name='server' size={22} />
          <span>Lupine.Dev</span>
          <Button kind='ghost' small icon='back' title='Close' onClick={() => setShowMenu(false)} />
        </div>
        <nav>
          <FrameMenu items={items} path='' active={active} open={open} />
        </nav>
      </aside>
      <div class='&-main'>
        <header class='&-top'>
          <Button
            kind='ghost'
            small
            icon='menu'
            title={adminText('Menu')}
            onClick={() => (isPhone() ? setShowMenu(true) : setNoMenu(!noMenu()))}
          />
          <span class='&-title'>{title()}</span>
          <ThemeSwitch />
          <Button kind='ghost' icon='home' title={adminText('Home')} onClick={() => window.open('/')}>
            <span>{() => adminText('Home')}</span>
          </Button>
          <Button kind='ghost' icon='logout' title={adminText('Logout')} onClick={onLogoutClick}>
            <span>{() => adminText('Logout')}</span>
          </Button>
        </header>
        <div class='&-body'>
          <AdminTabs
            hook={hook}
            onActive={onActive}
            fallback={
              <div class='adm-card'>
                <h2 class='adm-card-title'>{title()}</h2>
                <p class='adm-hint'>{adminText('Please choose a page in the menu.')}</p>
              </div>
            }
          />
        </div>
      </div>
      <MaintenanceNote />
    </div>
  );
};
