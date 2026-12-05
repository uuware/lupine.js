import './shell/texts';
import { createEffect, insets, media, onBack, untrack, View } from 'lupine.native.core';
import { col, NavBar, OverlayHost, Pages, Route, router, syncAppearance, t, Toast } from 'lupine.native.components';
import { AppMenu, Brand, MenuContent } from './shell/menu';
import { layout, setDefaultLayout } from './shell/layout';
import { navItems } from './shell/nav';
import { About } from './pages/about';
import { Finance } from './pages/finance';
import { Mine, Premium } from './pages/mine';
import { NotFound } from './pages/not-found';
import { NoteDetail } from './pages/note-detail';
import { NoteEdit } from './pages/note-edit';
import { Notes } from './pages/notes';
import { NoteSearch } from './pages/note-search';
import { Settings } from './pages/settings';
import { CalendarTool, ColorsTool, Stopwatch, Tools } from './pages/tools';

// 'tabs' | 'sidemenu' (npx create-lupine sets it); Settings can change it on the device
const DEFAULT_LAYOUT = 'tabs';
setDefaultLayout(DEFAULT_LAYOUT);

/** the width of the menu column on wide windows */
const SIDE = 240;

const tabs = [
  { path: '/', page: Notes },
  { path: '/finance', page: Finance },
  { path: '/about', page: About },
  { path: '/tools', page: Tools },
  { path: '/mine', page: Mine },
];
const routes: Route[] = [
  { path: '/note/:id', page: ({ id }) => <NoteDetail id={id} /> },
  { path: '/edit', page: ({ id }) => <NoteEdit id={id} /> },
  { path: '/search', page: () => <NoteSearch /> },
  { path: '/settings', page: () => <Settings /> },
  { path: '/premium', page: () => <Premium /> },
  { path: '/tools/stopwatch', page: () => <Stopwatch /> },
  { path: '/tools/calendar', page: () => <CalendarTool /> },
  { path: '/tools/colors', page: () => <ColorsTool /> },
];

/** tabs: one NavBar, a tab bar at the bottom on phones and a column on the left on wide windows (css, also on the server). */
const TabsFrame = () => (
  <Pages side={SIDE} tabs={tabs} routes={routes} notFound={() => <NotFound />}>
    <NavBar items={navItems} active={router.tab} onPress={router.navigate} width={SIDE} header={<Brand />} />
  </Pages>
);

/** sidemenu: the menu is a column on wide windows; on phones the menu button of the headers opens it as a drawer (AppMenu). */
const SideMenuFrame = () => (
  <Pages side={SIDE} tabs={tabs} routes={routes} notFound={() => <NotFound />}>
    <View testID='frame-side' style={{ display: media<'none' | 'flex'>({ base: 'none', mobileAbove: 'flex' }), width: SIDE, flexDirection: 'row', backgroundColor: col('sidebar') }}>
      <View style={{ flex: 1, paddingTop: () => insets().top }}>
        <MenuContent prefix='side' nav={() => true} />
      </View>
      <View style={{ width: 1, backgroundColor: col('separator') }} />
    </View>
  </Pages>
);

export const App = () => {
  untrack(syncAppearance); // before the first control is created
  createEffect(syncAppearance);
  let last = 0;
  onBack(() => {
    if (Date.now() - last < 2000) return false;
    last = Date.now();
    Toast.info(t('ln.pressAgainToExit', 'Press back again to exit'));
  });
  return (
    // the background of the tab pages: it shows in the space above the tab bar, where the raised tab is
    <View style={{ flex: 1, backgroundColor: col('bgSecondary') }}>
      {/* the pages stay where they are when the layout changes */}
      {() => (layout() === 'sidemenu' ? <SideMenuFrame /> : <TabsFrame />)}
      <AppMenu />
      <OverlayHost />
    </View>
  );
};
