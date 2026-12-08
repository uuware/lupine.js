import { openURL, Text, View } from 'lupine.native.core';
import { Avatar, Button, Card, col, Header, Icon, router, Row, Screen, Section, Statistic, T, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { MenuButton } from '../shell/menu';
import { notes, searchHistory } from '../shell/store';

const banner = 'linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)';

/** The user, what is kept on the device, and the way to the settings. */
export const Mine = () => (
  <Screen header={<Header title={tr('nav.mine', 'Mine')} left={<MenuButton />} />} grouped testID='page-mine'>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 20 }}>
      <Avatar name='Demo User' size={64} />
      <View style={{ flex: 1, gap: 4 }}>
        <T kind='title' testID='mine-name'>{tr('mine.user', 'Demo User')}</T>
        <T kind='secondary'>{tr('mine.tagline', 'Local workspace, offline')}</T>
      </View>
    </View>
    <View style={{ paddingHorizontal: 16, gap: 12 }}>
      <T kind='subtitle'>{tr('mine.overview', 'Data overview')}</T>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card style={{ flex: 1 }}>
          <Statistic title={tr('nav.notes', 'Notes')} value={() => notes.list().length} icon={icons.file} color={col('primary')} testID='mine-notes' />
        </Card>
        <Card style={{ flex: 1 }}>
          <Statistic title={tr('mine.searches', 'Searches')} value={() => searchHistory.list().length} icon={icons.search} testID='mine-searches' />
        </Card>
      </View>
      <View style={{ borderRadius: 16, padding: 20, gap: 12, backgroundImage: banner }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name={icons.star} size={20} fill color='#f2a600' />
          <Text style={{ fontSize: 18, fontWeight: '700', color: '#333333' }}>{tr('mine.premium', 'Upgrade to Premium')}</Text>
        </View>
        <Text style={{ fontSize: 14, lineHeight: 20, color: '#444444' }}>{tr('mine.premiumText', 'Unlock cloud sync, custom themes and unlimited storage.')}</Text>
        <Button title={tr('mine.plans', 'View plans')} size='small' style={{ alignSelf: 'flex-start', backgroundColor: '#ffffff', borderColor: '#ffffff' }} onPress={() => router.push('/premium')} testID='mine-premium' />
      </View>
    </View>
    <Section>
      <Row label={tr('nav.settings', 'Settings')} icon={icons.settings} iconColor='#8e8e93' onPress={() => router.push('/settings')} testID='mine-settings' />
      <Row label={tr('nav.about', 'About')} icon={icons.info} iconColor='#1677ff' onPress={() => router.navigate('/about')} testID='mine-about' />
    </Section>
  </Screen>
);

/** A page to sell more: here a link to ask for features. */
export const Premium = () => (
  <Screen title={tr('premium.title', 'Premium')} onBack={() => void router.back()} padded testID='page-premium'>
    <View style={{ alignItems: 'center', gap: 12, paddingTop: 24, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
      <View style={{ width: 80, height: 80, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundImage: banner }}>
        <Icon name={icons.star} size={44} fill color='#f2a600' />
      </View>
      <T kind='title' style={{ fontSize: 24 }}>{tr('premium.heading', 'Premium features')}</T>
      <T kind='secondary'>{tr('premium.sub', 'Unlock the full potential')}</T>
      <T style={{ textAlign: 'center', lineHeight: 24, marginVertical: 16 }}>
        {tr('premium.text', 'This is a demo application of Lupine.js. If you need special functions or premium features, open an issue on GitHub.')}
      </T>
      <Button title={tr('premium.request', 'Request custom features')} kind='outline' icon={icons.externalLink} onPress={() => openURL('https://github.com/uuware/lupine.js/issues/new')} testID='premium-request' />
    </View>
  </Screen>
);
