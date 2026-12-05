import { openURL, Show, View } from 'lupine.native.core';
import { Avatar, Button, Header, MessageBox, router, Row, Screen, Section, T, t, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { api, serverAddress } from '../shell/api';

/** The user's page: who is signed in, the profile, the favorites, the contact form, settings; the admin pages for admins. */
export const Mine = () => {
  const name = () => api.user()?.nickname || api.user()?.username || t('mine.guest', 'Guest');
  const signOut = async () => {
    if (!(await MessageBox.confirm({ message: t('auth.signOutAsk', 'Sign out on this device?'), okText: t('auth.signOut', 'Sign out'), destructive: true }))) return;
    await api.logout();
    Toast.info(t('auth.signedOut', 'Signed out'));
  };
  const signedIn = (path: string) => () => router.push(api.user() ? path : '/login');
  return (
    <Screen header={<Header title={tr('nav.mine', 'Mine')} />} grouped testID='page-mine'>
      <View style={{ alignItems: 'center', gap: 6, paddingTop: 24 }}>
        <Avatar name={name} size={72} />
        <T kind='subtitle' testID='mine-name'>{name}</T>
        <Show when={api.user}>
          <T kind='caption'>{() => api.user()?.email || ''}</T>
        </Show>
        <Show when={api.user} fallback={<Button title={tr('auth.signIn', 'Sign in')} kind='primary' size='small' onPress={() => router.push('/login')} testID='mine-signin' />}>
          <Button title={tr('auth.signOut', 'Sign out')} size='small' onPress={signOut} testID='mine-signout' />
        </Show>
      </View>
      <Section>
        <Row label={tr('mine.profile', 'Profile')} icon={icons.user} iconColor='#1677ff' onPress={signedIn('/profile')} testID='mine-profile' />
        <Row label={tr('nav.favorite', 'Favorites')} icon={icons.heart} iconColor='#ff375f' onPress={() => router.navigate('/favorite')} testID='mine-favorite' />
        <Row label={tr('mine.contact', 'Contact us')} icon={icons.mail} iconColor='#34c759' onPress={() => router.push('/contact')} testID='mine-contact' />
      </Section>
      <Show when={() => api.user()?.usertype === 'admin'}>
        {/* a page of the web site: in the browser this page, in an app the browser of the system */}
        <Section>
          <Row label={tr('mine.admin', 'Admin pages')} icon={icons.shield} iconColor='#5e5ce6' onPress={() => void openURL(`${serverAddress()}/admin`)} testID='mine-admin' />
        </Section>
      </Show>
      <Section>
        <Row label={tr('nav.settings', 'Settings')} icon={icons.settings} iconColor='#8e8e93' onPress={() => router.push('/settings')} testID='mine-settings' />
        <Row label={tr('nav.about', 'About')} icon={icons.info} iconColor='#30b0c7' onPress={() => router.push('/about')} testID='mine-about' />
      </Section>
    </Screen>
  );
};
