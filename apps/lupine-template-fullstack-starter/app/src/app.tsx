import './shell/texts';
import { createEffect, onBack, onMount, Text, untrack, View } from 'lupine.native.core';
import { col, Icon, NavBar, NavItem, OverlayHost, Pages, router, syncAppearance, t, Toast, tr, val } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { api } from './shell/api';
import { About, NotFound } from './pages/about';
import { Contact } from './pages/contact';
import { Favorite } from './pages/favorite';
import { Home } from './pages/home';
import { Login } from './pages/login';
import { Mine } from './pages/mine';
import { Profile } from './pages/profile';
import { Register } from './pages/register';
import { ResetPassword } from './pages/reset-password';
import { Settings } from './pages/settings';
import { StoryPage } from './pages/story';

const items: NavItem[] = [
  { key: '/', label: tr('nav.home', 'Stories'), icon: icons.home, testID: 'tab-home' },
  { key: '/favorite', label: tr('nav.favorite', 'Favorites'), icon: icons.heart, testID: 'tab-favorite' },
  { key: '/mine', label: tr('nav.mine', 'Mine'), icon: icons.user, testID: 'tab-mine' },
];

// the title of the browser's tab (the window on desktops) while a tab is shown; pages over the tabs: the name of the app
const appName = () => t('app.name', 'Lupine Full-stack');
const tabTitle = (key: string) => () => (key === '/' ? appName() : `${val(items.find((i) => i.key === key)?.label ?? '')} | ${appName()}`);

/** Phones: a tab bar at the bottom, pushed pages cover it. Wide windows: the menu stays on the left. */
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
          { path: '/favorite', page: Favorite, title: tabTitle('/favorite') },
          { path: '/mine', page: Mine, title: tabTitle('/mine') },
        ]}
        routes={[
          { path: '/story/:id', page: ({ id }) => <StoryPage id={id} /> },
          { path: '/login', page: ({ email, mode }) => <Login email={email} mode={mode} /> },
          { path: '/register', page: () => <Register /> },
          { path: '/reset-password', page: ({ email }) => <ResetPassword email={email} /> },
          { path: '/profile', page: () => <Profile /> },
          { path: '/contact', page: () => <Contact /> },
          { path: '/settings', page: () => <Settings /> },
          { path: '/about', page: () => <About /> },
        ]}
        notFound={() => <NotFound />}
      >
        {/* one menu: a tab bar at the bottom on phones, a column on the left on wide windows (css, also on the server) */}
        <NavBar
          items={items} active={router.tab} onPress={router.navigate} width={240}
          header={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 18 }}>
              <Icon name={icons.lupine} size={26} color={col('primary')} />
              <Text style={{ fontSize: 17, fontWeight: '700', color: col('text') }}>{tr('app.name', 'Lupine Full-stack')}</Text>
            </View>
          }
        />
      </Pages>
      <OverlayHost />
    </View>
  );
};
