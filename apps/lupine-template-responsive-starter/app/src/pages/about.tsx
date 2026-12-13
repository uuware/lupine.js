import { openURL, Platform, View } from 'lupine.native.core';
import { Button, col, Header, Icon, Screen, T, t, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { MenuButton } from '../shell/menu';

const edition = Platform.select({ ios: 'iOS', android: 'Android', macos: 'macOS', windows: 'Windows', harmony: 'HarmonyOS', weapp: 'WeChat', douyin: 'Douyin', web: 'Web' });

/** The raised tab in the middle. */
export const About = () => (
  <Screen header={<Header title={tr('nav.about', 'About')} left={<MenuButton />} />} padded grouped testID='page-about'>
    <View style={{ alignItems: 'center', gap: 12, paddingTop: 24, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
      <View style={{ width: 80, height: 80, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: col('primary') }}>
        <Icon name={icons.file} size={44} color={col('onPrimary')} />
      </View>
      <T kind='title' style={{ fontSize: 24 }} testID='about-title'>{tr('app.name', 'My Note App')}</T>
      <T kind='secondary' testID='about-version'>{() => `${t('about.version', 'Version')} ${APP_VERSION} · ${edition}`}</T>
      <T style={{ textAlign: 'center', lineHeight: 24, marginVertical: 16 }}>
        {tr('about.text', 'A demo application of the full-stack framework Lupine.js: one code base for iOS, Android, macOS, Windows and the web. With this template and AI you can build and release apps for all of them quickly.')}
      </T>
      <Button title={tr('about.more', 'Learn more')} kind='outline' icon={icons.externalLink} onPress={() => openURL('https://github.com/uuware/lupine.js')} testID='about-more' />
    </View>
  </Screen>
);
