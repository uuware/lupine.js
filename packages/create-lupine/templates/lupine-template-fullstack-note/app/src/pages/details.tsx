import { Platform, View } from 'lupine.native.core';
import { Card, col, EmptyView, Icon, router, Screen, T, t, tr } from 'lupine.native.components';
import { FEATURED, RECENT } from '../shell/data';
import * as icons from 'lupine.core/icons';

const back = () => void router.back();

export const Item = ({ id }: { id: string }) => {
  const found = [...FEATURED, ...RECENT].find((x) => x.id === id);
  return (
    <Screen title={tr('item.title', 'Item {id}', { id })} onBack={back} padded testID='page-item'>
      <View style={{ gap: 12 }}>
        <T kind='title' testID='item-title'>{found ? found.title : tr('item.title', 'Item {id}', { id })}</T>
        <Card><T>{tr('item.body', 'Detail pages are normal routes (/item/[id]): deep links and the browser back button work, and the web server can render them.')}</T></Card>
      </View>
    </Screen>
  );
};

const edition = Platform.select({ ios: 'iOS (UIKit)', android: 'Android', macos: 'macOS (AppKit)', windows: 'Windows (Win32)', harmony: 'HarmonyOS (ArkUI)', weapp: 'WeChat (Skyline)', douyin: 'Douyin', web: 'Web' });

export const About = () => (
  <Screen title={tr('nav.about', 'About')} onBack={back} testID='page-about'>
    <View style={{ alignItems: 'center', padding: 32, gap: 12 }}>
      <Icon name={icons.lupine} size={64} color={col('primary')} />
      <T kind='title'>{tr('app.name', 'Lupine Notes')}</T>
      <T kind='secondary' style={{ textAlign: 'center' }}>{tr('app.tagline', 'One code base for iOS, Android, web and desktop')}</T>
      <T style={{ textAlign: 'center', marginTop: 12 }}>{tr('about.text', 'Built with lupine.native. Edit src/pages to change the pages and src/shell for the frame.')}</T>
      <T kind='caption' testID='about-edition'>{edition}</T>
    </View>
  </Screen>
);

export const NotFound = () => (
  <Screen title='404' onBack={back}>
    <EmptyView icon={icons.search} title='Page not found' action={() => t('nav.home', 'Home')} onAction={() => router.navigate('/')} />
  </Screen>
);
