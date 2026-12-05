import { createSignal, View } from 'lupine.native.core';
import { Button, createForm, Field, PasswordField, RadioGroup, router, rules, Screen, T, t, TextField, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { api } from '../shell/api';
import { back, report } from '../shell/parts';

/** A new account. The e-mail address is the user name; the first sign-in is with a code of the e-mail, which activates it. */
export const Register = () => {
  const [busy, setBusy] = createSignal(false);
  let password = () => '';
  const form = createForm(
    { email: '', password: '', password2: '', name: '', sex: '' },
    {
      email: [rules.required(), rules.email(t('auth.emailInvalid', 'Enter a valid e-mail address'))],
      password: [rules.required(), rules.min(6)],
      password2: (v) => v !== password() && t('auth.mismatch', 'The two passwords differ'),
      name: rules.required(),
      sex: rules.required(t('auth.chooseOne', 'Choose one')),
    }
  );
  password = () => form.value('password');
  const submit = async () => {
    if (busy() || !form.validate()) return;
    setBusy(true);
    const v = form.values();
    const answer = await api.register({ u: v.email.trim(), p: v.password, preferredName: v.name.trim(), sex: v.sex });
    setBusy(false);
    if (report(answer)) router.replace('/login', { email: v.email.trim() });
  };
  return (
    <Screen title={tr('auth.register', 'Create an account')} onBack={back} testID='page-register'>
      <View style={{ padding: 20, gap: 14, width: '100%', maxWidth: 420, alignSelf: 'center' }}>
        <TextField label={tr('auth.email', 'E-mail')} icon={icons.mail} keyboardType='email' hint={tr('auth.emailHint', 'Codes for signing in and new passwords are sent to it')} {...form.text('email')} testID='register-email' />
        <PasswordField label={tr('auth.password', 'Password')} hint={tr('auth.passwordHint', '6 characters or more')} {...form.text('password')} testID='register-password' />
        <PasswordField label={tr('auth.password2', 'The password again')} {...form.text('password2')} testID='register-password2' />
        <TextField label={tr('auth.name', 'Name to show')} icon={icons.user} {...form.text('name')} testID='register-name' />
        <Field label={tr('auth.gender', 'Gender')} error={() => form.error('sex')} testID='register-sex'>
          <RadioGroup
            horizontal options={[{ label: tr('auth.male', 'Male'), value: 'male' }, { label: tr('auth.female', 'Female'), value: 'female' }]}
            value={() => form.value('sex') || null} onChange={(v) => form.set('sex', v)} testID='register-sex'
          />
        </Field>
        <Button title={tr('auth.register', 'Create an account')} kind='primary' block loading={busy} onPress={submit} testID='register-submit' />
        <T kind='caption' style={{ textAlign: 'center' }}>{tr('auth.registerHint', 'Then sign in with a code of the e-mail: it activates the account.')}</T>
      </View>
    </Screen>
  );
};
