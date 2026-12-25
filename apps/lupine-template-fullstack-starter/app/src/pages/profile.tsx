import { createSignal, Show, View } from 'lupine.native.core';
import { Button, createForm, PasswordField, router, Row, rules, Screen, Section, t, TextField, Toast, tr } from 'lupine.native.components';
import { api, User } from '../shell/api';
import { back, report, SignInFirst } from '../shell/parts';

const Form = (p: { user: User }) => {
  const [busy, setBusy] = createSignal(false);
  let password = () => '';
  const required = rules.required();
  // signed in with a code only: the first password needs no old one
  const hasPassword = p.user.hasPassword !== false;
  const form = createForm(
    { nickname: p.user.nickname || '', old: '', password: '', password2: '' },
    {
      nickname: rules.required(),
      old: (v, all) => hasPassword && !!password() && required(v, all),
      password: rules.min(6),
      password2: (v) => v !== password() && t('auth.mismatch', 'The two passwords differ'),
    }
  );
  password = () => form.value('password');
  const save = async () => {
    if (busy() || !form.validate()) return;
    setBusy(true);
    const v = form.values();
    const answer = await api.updateProfile(v.nickname.trim(), v.password, v.old);
    if (!report(answer)) return setBusy(false);
    // a new password ends the session (the token holds a hash of it)
    await api.refresh();
    setBusy(false);
    if (!api.user()) {
      Toast.info(t('profile.again', 'Sign in again with the new password'));
      router.replace('/login', { email: p.user.username });
    }
  };
  return (
    <>
      <Section>
        <Row label={tr('auth.email', 'E-mail')} value={p.user.email || p.user.username} testID='profile-email' />
        <Row label={tr('profile.type', 'Account')} value={p.user.usertype} />
      </Section>
      <View style={{ padding: 16, gap: 14 }}>
        <TextField label={tr('auth.name', 'Name to show')} {...form.text('nickname')} testID='profile-nickname' />
        {hasPassword ? (
          <PasswordField label={tr('profile.old', 'Password now')} hint={tr('profile.oldHint', 'Only for a new password')} {...form.text('old')} testID='profile-old' />
        ) : null}
        <PasswordField label={tr('auth.newPassword', 'New password')} hint={tr('profile.keep', 'Empty: the password stays')} {...form.text('password')} testID='profile-password' />
        <PasswordField label={tr('auth.password2', 'The password again')} {...form.text('password2')} testID='profile-password2' />
        <Button title={tr('profile.save', 'Save')} kind='primary' block loading={busy} onPress={save} testID='profile-save' />
      </View>
    </>
  );
};

export const Profile = () => (
  <Screen title={tr('mine.profile', 'Profile')} onBack={back} grouped testID='page-profile'>
    <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center' }}>
      {/* the form again for another user */}
      {() => {
        const user = api.user();
        return user ? <Form user={user} /> : <SignInFirst title={tr('profile.signIn', 'Sign in to change your profile')} testID='profile-signin' />;
      }}
    </View>
  </Screen>
);
