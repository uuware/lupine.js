import { createSignal, media, Text, View } from 'lupine.native.core';
import { Button, Card, col, Header, Icon, Pager, router, Screen, SlidePanel, T, tr } from 'lupine.native.components';
import { createAppMenu } from '../shell/AppMenu';
import { FEATURED, RECENT } from '../shell/data';
import * as icons from 'lupine.core/icons';

export const Home = () => {
  const menu = createAppMenu();
  const [panel, setPanel] = createSignal(false);
  // 2, 3 or 4 in a row, by css on the web: the page of the server is right at once
  const width = media<`${number}%`>({ base: '48%', mobileAbove: '31%', tabletAbove: '23%' });
  const shortcuts = [
    { id: 'notes', icon: icons.pencil, label: tr('notes.title', 'My notes'), onPress: () => router.push('/notes') },
    { id: 'settings', icon: icons.settings, label: tr('nav.settings', 'Settings'), onPress: () => router.push('/settings') },
    { id: 'layers', icon: icons.layers, label: tr('home.openPanel', 'Open slide window'), onPress: () => setPanel(true) },
    { id: 'info', icon: icons.info, label: tr('nav.about', 'About'), onPress: () => router.push('/about') },
  ];
  return (
    <Screen header={<Header title={tr('nav.home', 'Home')} left={menu.button} />} testID='page-home'>
      <View style={{ padding: 16, gap: 18 }}>
        <View>
          <T kind='secondary'>{tr('home.welcome', 'Welcome back')}</T>
          <T kind='title' style={{ fontSize: 26 }} testID='app-name'>{tr('app.name', 'Lupine Notes')}</T>
        </View>

        <View style={{ gap: 8 }}>
          <T kind='subtitle'>{tr('home.featured', 'Featured')}</T>
          <Pager
            height={150} testID='pager'
            pages={FEATURED.map((f) => (
              <View onPress={() => router.push(`/item/${f.id}`)} style={{ flex: 1, marginHorizontal: 2, borderRadius: 16, backgroundColor: f.color, padding: 18, justifyContent: 'flex-end' }}>
                <Text style={{ color: '#ffffff', fontSize: 22, fontWeight: '700' }}>{f.title}</Text>
                <Text style={{ color: '#ffffff', fontSize: 14 }}>{f.subtitle}</Text>
              </View>
            ))}
          />
        </View>

        <View style={{ gap: 8 }}>
          <T kind='subtitle'>{tr('home.shortcuts', 'Shortcuts')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {shortcuts.map((s) => (
              <Card onPress={s.onPress} style={{ width, flexGrow: 1, alignItems: 'center', gap: 8, paddingVertical: 18 }} testID={`shortcut-${s.id}`}>
                <View style={{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: col('primaryBg') }}>
                  <Icon name={s.icon} color={col('primary')} />
                </View>
                <T style={{ textAlign: 'center' }} numberOfLines={2}>{s.label}</T>
              </Card>
            ))}
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <T kind='subtitle'>{tr('home.recent', 'Recent items')}</T>
          {RECENT.map((r) => (
            <Card onPress={() => router.push(`/item/${r.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} testID={`recent-${r.id}`}>
              <Icon name={r.icon} color={col('textSecondary')} />
              <View style={{ flex: 1 }}>
                <T>{r.title}</T>
                <T kind='caption'>{r.when}</T>
              </View>
              <Icon name={icons.chevronRight} size={16} color={col('textTertiary')} />
            </Card>
          ))}
        </View>
      </View>
      {menu.menu}
      <SlidePanel visible={panel} onClose={() => setPanel(false)} title={tr('home.openPanel', 'Open slide window')} testID='home-panel'>
        <View style={{ padding: 20, gap: 16 }}>
          <T>{tr('home.panelText', 'This window slides in over the current page — use it for details and forms that do not need their own URL.')}</T>
          <Button title={tr('ln.close', 'Close')} kind='primary' onPress={() => setPanel(false)} testID='panel-close' />
        </View>
      </SlidePanel>
    </Screen>
  );
};
