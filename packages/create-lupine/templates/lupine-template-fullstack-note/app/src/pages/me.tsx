import { Show, View } from 'lupine.native.core';
import { Avatar, Button, Header, router, Row, Screen, Section, T, t, Toast, tr } from 'lupine.native.components';
import { api } from '../shell/api';
import * as icons from 'lupine.core/icons';

export const Me = () => {
  const name = () => api.user()?.username || t('me.guest', 'Guest');
  return (
    <Screen header={<Header title={tr('nav.me', 'Me')} />} grouped testID='page-me'>
      <View style={{ alignItems: 'center', gap: 8, paddingTop: 24 }}>
        <Avatar name={name} size={72} />
        <T kind='subtitle' testID='me-name'>{name}</T>
        <Show
          when={api.user}
          fallback={<Button title={tr('me.signIn', 'Sign in')} kind='primary' size='small' onPress={() => router.push('/login')} testID='me-signin' />}
        >
          <Button title={tr('auth.signOut', 'Sign out')} size='small' onPress={() => void api.logout()} testID='me-signout' />
        </Show>
      </View>
      <Section>
        <Row label={tr('notes.title', 'My notes')} icon={icons.pencil} iconColor='#34c759' onPress={() => router.push('/notes')} testID='me-notes' />
        <Row label={tr('me.profile', 'Profile')} icon={icons.user} iconColor='#1677ff' onPress={() => Toast.info(t('me.profile', 'Profile'))} />
        <Row label={tr('me.favourites', 'Favourites')} icon={icons.heart} iconColor='#ff375f' onPress={() => Toast.info(t('me.favourites', 'Favourites'))} />
        <Row label={tr('me.history', 'History')} icon={icons.clock} iconColor='#ff9f0a' onPress={() => Toast.info(t('me.history', 'History'))} />
      </Section>
      <Section>
        <Row label={tr('nav.settings', 'Settings')} icon={icons.settings} iconColor='#8e8e93' onPress={() => router.push('/settings')} testID='me-settings' />
        <Row label={tr('me.help', 'Help & feedback')} icon={icons.circleHelp} iconColor='#30b0c7' onPress={() => router.push('/about')} />
      </Section>
    </Screen>
  );
};
