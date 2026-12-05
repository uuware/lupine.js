import { createSignal, View } from 'lupine.native.core';
import { Button, createForm, PasswordField, router, rules, Screen, t, TextField, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { api } from '../shell/api';
import { back, CodeButton, report } from '../shell/parts';

/** A new password with a code of the e-mail. */
export const ResetPassword = (p: { email?: string }) => {
  const [busy, setBusy] = createSignal(false);
  let password = () => '';
  const form = createForm(
    { email: p.email || '', code: '', password: '', password2: '' },
    {
      email: rules.required(),
      code: rules.required(),
      password: [rules.required(), rules.min(6)],
      password2: (v) => v !== password() && t('auth.mismatch', 'The two passwords differ'),
    }
  );
  password = () => form.value('password');
  const submit = async () => {
    if (busy() || !form.validate()) return;
    setBusy(true);
    const v = form.values();
    const answer = await api.resetPassword(v.email.trim(), v.password, v.code.trim());
    setBusy(false);
    if (report(answer)) router.replace('/login', { email: v.email.trim() });
  };
  return (
    <Screen title={tr('auth.reset', 'A new password')} onBack={back} testID='page-reset'>
      <View style={{ padding: 20, gap: 14, width: '100%', maxWidth: 420, alignSelf: 'center' }}>
        <TextField label={tr('auth.user', 'E-mail or user name')} icon={icons.user} keyboardType='email' {...form.text('email')} testID='reset-email' />
        <CodeButton email={() => form.value('email').trim()} ready={() => !!form.value('email').trim()} onInvalid={() => form.set('email', form.value('email'))} testID='reset-send-code' />
        <TextField label={tr('auth.code', 'Code of the e-mail')} keyboardType='number' {...form.text('code')} testID='reset-code' />
        <PasswordField label={tr('auth.newPassword', 'New password')} hint={tr('auth.passwordHint', '6 characters or more')} {...form.text('password')} testID='reset-password' />
        <PasswordField label={tr('auth.password2', 'The password again')} {...form.text('password2')} onSubmit={submit} testID='reset-password2' />
        <Button title={tr('auth.setPassword', 'Set the password')} kind='primary' block loading={busy} onPress={submit} testID='reset-submit' />
      </View>
    </Screen>
  );
};
