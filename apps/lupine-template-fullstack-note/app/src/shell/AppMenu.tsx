import { createSignal, media, Text, View } from 'lupine.native.core';
import { col, Icon, IconButton, router, Row, Section, setThemePref, SideMenu, t, theme, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

/** The menu button of the header (phones only) and the drawer it opens. */
export const createAppMenu = () => {
  const [open, setOpen] = createSignal(false);
  const go = (path: string) => {
    setOpen(false);
    setTimeout(() => router.push(path), 120);
  };
  // phones only (css on the web)
  const button = (
    <View style={{ display: media<'flex' | 'none'>({ base: 'flex', mobileAbove: 'none' }) }}>
      <IconButton name={icons.menu} onPress={() => setOpen(true)} testID='menu-button' />
    </View>
  );
  const menu = (
    <SideMenu visible={open} onClose={() => setOpen(false)} testID='side-menu'>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 18 }}>
        <Icon name={icons.lupine} size={28} color={col('primary')} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 17, fontWeight: '700', color: col('text') }}>{tr('app.name', 'Lupine Notes')}</Text>
          <Text numberOfLines={2} style={{ fontSize: 12, color: col('textSecondary') }}>{tr('app.tagline', 'One code base for iOS, Android, web and desktop')}</Text>
        </View>
      </View>
      <Section>
        <Row label={tr('nav.settings', 'Settings')} icon={icons.settings} iconColor='#8e8e93' onPress={() => go('/settings')} testID='menu-settings' />
        <Row label={tr('nav.about', 'About')} icon={icons.info} iconColor='#1677ff' onPress={() => go('/about')} />
      </Section>
      <Section title={tr('settings.theme', 'Theme')}>
        <Row
          label={() => (theme().mode === 'dark' ? t('ln.themeLight', 'Light') : t('ln.themeDark', 'Dark'))}
          icon={() => (theme().mode === 'dark' ? icons.sun : icons.moon)}
          iconColor='#5e5ce6'
          onPress={() => setThemePref(theme().mode === 'dark' ? 'light' : 'dark')}
          chevron={false}
          testID='menu-theme'
        />
      </Section>
    </SideMenu>
  );
  return { button, menu };
};
