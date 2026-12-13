import { Platform, View } from 'lupine.native.core';
import { Button, col, EmptyView, Icon, router, Screen, T, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { back } from '../shell/parts';

const edition = Platform.select({ ios: 'iOS', android: 'Android', macos: 'macOS', windows: 'Windows', harmony: 'HarmonyOS', weapp: 'WeChat', douyin: 'Douyin', web: 'Web' });

export const About = () => (
  <Screen title={tr('nav.about', 'About')} onBack={back} testID='page-about'>
    <View style={{ alignItems: 'center', padding: 32, gap: 12 }}>
      <Icon name={icons.lupine} size={64} color={col('primary')} />
      <T kind='title'>{tr('app.name', 'Lupine Full-stack')}</T>
      <T kind='secondary' style={{ textAlign: 'center' }}>{tr('about.tagline', 'The app on every platform, the admin pages on the web, one API')}</T>
      <T style={{ textAlign: 'center', marginTop: 12 }}>{tr('about.text', 'Built with lupine.native (the app), lupine.web (the admin pages) and lupine.api (the server).')}</T>
      <T kind='caption' testID='about-edition'>{`${edition} · ${APP_VERSION}`}</T>
    </View>
  </Screen>
);

export const NotFound = () => (
  <Screen title='404' onBack={back} testID='page-not-found'>
    <EmptyView icon={icons.search} title={tr('app.notFound', 'Page not found')} />
    <View style={{ alignItems: 'center' }}>
      <Button title={tr('nav.home', 'Stories')} kind='primary' onPress={() => router.navigate('/')} />
    </View>
  </Screen>
);
