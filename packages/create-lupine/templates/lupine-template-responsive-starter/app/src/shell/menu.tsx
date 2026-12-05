import { createSignal, insets, MaybeSignal, media, ScrollView, Show, Text, View } from 'lupine.native.core';
import { col, Icon, IconButton, IconName, Line, router, setThemePref, SideMenu, Str, t, theme, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { layout } from './layout';
import { navItems } from './nav';

const [open, setOpen] = createSignal(false);

/** The menu button in the headers of the tabs: phones only (by css on the web, so the page of the server is right). */
export const MenuButton = () => (
  <View style={{ display: media<'flex' | 'none'>({ base: 'flex', mobileAbove: 'none' }) }}>
    <IconButton name={icons.menu} color={col('headerText')} onPress={() => setOpen(true)} testID='menu-button' />
  </View>
);

/** The name of the app at the top of the menus. */
export const Brand = () => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16 }}>
    <View style={{ width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: col('primary') }}>
      <Icon name={icons.file} size={18} color={col('onPrimary')} />
    </View>
    <Text numberOfLines={1} style={{ flex: 1, fontSize: 17, fontWeight: '700', color: col('text') }}>{tr('app.name', 'My Note App')}</Text>
  </View>
);

const Item = (p: { label: Str; icon: MaybeSignal<IconName>; active?: () => boolean; onPress: () => void; testID: string }) => {
  const on = () => !!p.active?.();
  const color = () => theme().c[on() ? 'primary' : 'sidebarText'];
  return (
    <View
      testID={p.testID} onPress={p.onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, height: 42, marginHorizontal: 8, paddingHorizontal: 10, borderRadius: 8, backgroundColor: () => (on() ? theme().c.selected : 'transparent') }}
    >
      <Icon name={p.icon} size={20} color={color} />
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color }}>{p.label}</Text>
    </View>
  );
};

/**
 * The side menu: in the drawer of phones (prefix menu) and, with the layout sidemenu, the column of wide windows
 * (prefix side). nav: with the tabs. onGo: the drawer closes first.
 */
export const MenuContent = (p: { prefix: string; nav: () => boolean; onGo?: () => void }) => {
  const go = (path: string, push = false) => {
    const open = () => (push ? router.push(path) : router.navigate(path));
    if (!p.onGo) return open();
    p.onGo();
    setTimeout(open, 120);
  };
  const dark = () => theme().mode === 'dark';
  return (
    <View style={{ flex: 1 }}>
      <Brand />
      <Line />
      <ScrollView style={{ flex: 1 }}>
        <View style={{ paddingVertical: 8, gap: 2 }}>
          <Show when={p.nav}>
            {navItems.map((item) => (
              <Item label={item.label} icon={item.icon} active={() => router.tab() === item.key} onPress={() => go(item.key)} testID={`${p.prefix}-${item.testID.slice(4)}`} />
            ))}
            <Line style={{ marginVertical: 8, marginHorizontal: 16 }} />
          </Show>
          <Item
            label={() => (dark() ? t('menu.light', 'Light mode') : t('menu.dark', 'Dark mode'))} icon={() => (dark() ? icons.sun : icons.moon)}
            onPress={() => setThemePref(dark() ? 'light' : 'dark')} testID={`${p.prefix}-theme`}
          />
          <Item label={tr('nav.settings', 'Settings')} icon={icons.settings} onPress={() => go('/settings', true)} testID={`${p.prefix}-settings`} />
        </View>
      </ScrollView>
      <Text style={{ textAlign: 'center', fontSize: 12, color: col('textTertiary'), paddingTop: 12, paddingBottom: () => 12 + insets().bottom }}>{tr('menu.footer', 'Powered by Lupine.js')}</Text>
    </View>
  );
};

/** The drawer of phones; with the layout sidemenu it has the tabs, too. */
export const AppMenu = () => (
  <SideMenu visible={open} onClose={() => setOpen(false)} testID='side-menu'>
    <MenuContent prefix='menu' nav={() => layout() === 'sidemenu'} onGo={() => setOpen(false)} />
  </SideMenu>
);
