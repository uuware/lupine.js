import './shell/texts';
import { createEffect, onBack, onMount, Text, untrack, View } from 'lupine.native.core';
import { col, Icon, NavBar, NavItem, OverlayHost, Pages, router, syncAppearance, t, Toast, tr, val } from 'lupine.native.components';
import { Components } from './pages/components';
import { About, Item, NotFound } from './pages/details';
import { Discover } from './pages/discover';
import { Home } from './pages/home';
import { Inbox, unread } from './pages/inbox';
import { Login } from './pages/login';
import { Me } from './pages/me';
import { Notes } from './pages/notes';
import { Settings } from './pages/settings';
import * as icons from 'lupine.core/icons';
import { api } from './shell/api';

const items: NavItem[] = [
  { key: '/', label: tr('nav.home', 'Home'), icon: icons.home, testID: 'tab-home' },
  { key: '/components', label: tr('nav.components', 'Components'), icon: icons.grid, testID: 'tab-components' },
  { key: '/discover', label: tr('nav.discover', 'Create'), icon: icons.plus, raised: true, testID: 'tab-discover' },
  { key: '/inbox', label: tr('nav.inbox', 'Inbox'), icon: icons.bell, badge: unread, testID: 'tab-inbox' },
  { key: '/me', label: tr('nav.me', 'Me'), icon: icons.user, testID: 'tab-me' },
];

// the title of the browser's tab (the window on desktops) while a tab is shown; pages over the tabs: the name of the app
const appName = () => t('app.name', 'Lupine Notes');
const tabTitle = (key: string) => () => (key === '/' ? appName() : `${val(items.find((i) => i.key === key)?.label ?? '')} | ${appName()}`);

/** Wide windows: the menu stays on the left. Phones: a tab bar at the bottom, pushed pages cover it. */
export const App = () => {
  untrack(syncAppearance); // before the first control is created
  createEffect(syncAppearance);
  // who is signed in; not while a server renders the page
  onMount(() => void api.refresh());
  let last = 0;
  onBack(() => {
    if (Date.now() - last < 2000) return false;
    last = Date.now();
    Toast.info(t('ln.pressAgainToExit', 'Press back again to exit'));
  });
  return (
    <View style={{ flex: 1, backgroundColor: col('bg') }}>
      <Pages
        side={240}
        title={appName}
        tabs={[
          { path: '/', page: Home, title: tabTitle('/') },
          { path: '/components', page: Components, title: tabTitle('/components') },
          { path: '/discover', page: Discover, title: tabTitle('/discover') },
          { path: '/inbox', page: Inbox, title: tabTitle('/inbox') },
          { path: '/me', page: Me, title: tabTitle('/me') },
        ]}
        routes={[
          { path: '/item/:id', page: ({ id }) => <Item id={id} /> },
          { path: '/about', page: () => <About /> },
          { path: '/settings', page: () => <Settings /> },
          { path: '/notes', page: () => <Notes /> },
          { path: '/login', page: () => <Login /> },
        ]}
        notFound={() => <NotFound />}
      >
        {/* one menu: a tab bar at the bottom on phones, a column on the left on wide windows (css, also on the server) */}
        <NavBar
          items={items} active={router.tab} onPress={router.navigate} width={240}
          header={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 18 }}>
              <Icon name={icons.lupine} size={26} color={col('primary')} />
              <Text style={{ fontSize: 17, fontWeight: '700', color: col('text') }}>{tr('app.name', 'Lupine Notes')}</Text>
            </View>
          }
        />
      </Pages>
      <OverlayHost />
    </View>
  );
};
