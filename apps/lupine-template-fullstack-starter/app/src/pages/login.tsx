import { createSignal, Show, View } from 'lupine.native.core';
import { Button, createForm, PasswordField, router, rules, Screen, SegmentedControl, T, t, TextField, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { api } from '../shell/api';
import { back, CodeButton } from '../shell/parts';

type Mode = 'password' | 'code';

/** Sign in with the password, or with a code that the API sends by e-mail (which also activates a new account). */
export const Login = (p: { email?: string; mode?: string }) => {
  const [mode, setMode] = createSignal<Mode>(p.mode === 'code' ? 'code' : 'password');
  const [busy, setBusy] = createSignal(false);
  const required = rules.required();
  const form = createForm(
    { u: p.email || '', p: '', c: '' },
    {
      u: required,
      p: (v, all) => mode() === 'password' && required(v, all),
      c: (v, all) => mode() === 'code' && (required(v, all) || (!/^\d{6,}$/.test(v.trim()) && t('auth.codeInvalid', 'The code of the e-mail: digits only'))),
    }
  );
  const submit = async () => {
    if (busy() || !form.validate()) return;
    setBusy(true);
    const v = form.values();
    const answer = mode() === 'password' ? await api.login(v.u.trim(), v.p) : await api.loginWithCode(v.u.trim(), v.c.trim(), v.p);
    setBusy(false);
    if (answer.status === 'ok') {
      // the account was made with another password (by someone else, perhaps): it is gone, this is a time for a new one
      if (answer.passwordVoid) {
        Toast.info(t('auth.setOwnPassword', 'Signed in. Set a password of your own'));
        return router.replace('/profile');
      }
      Toast.success(t('auth.welcome', 'Welcome, {name}', { name: api.user()?.nickname || v.u }));
      return back();
    }
    // a new account: the code of the e-mail activates it
    if (answer.action === 'activate') {
      setMode('code');
      return Toast.info(t('auth.activate', 'Activate your account: send a code to your e-mail and sign in with it'));
    }
    Toast.error(answer.message || t('api.failed', 'Something went wrong'));
  };
  return (
    <Screen title={tr('auth.signIn', 'Sign in')} onBack={back} testID='page-login'>
      <View style={{ padding: 20, gap: 14, width: '100%', maxWidth: 420, alignSelf: 'center' }}>
        <SegmentedControl
          options={[{ label: tr('auth.withPassword', 'Password'), value: 'password' as Mode }, { label: tr('auth.withCode', 'Code by e-mail'), value: 'code' as Mode }]}
          value={mode} onChange={setMode} testID='login-mode'
        />
        <TextField label={tr('auth.user', 'E-mail or user name')} icon={icons.user} keyboardType='email' {...form.text('u')} testID='login-user' />
        <Show when={() => mode() === 'password'}>
          <PasswordField label={tr('auth.password', 'Password')} {...form.text('p')} onSubmit={submit} testID='login-password' />
        </Show>
        <Show when={() => mode() === 'code'}>
          <CodeButton email={() => form.value('u').trim()} ready={() => !!form.value('u').trim()} onInvalid={() => form.set('u', form.value('u'))} testID='login-send-code' />
          <TextField label={tr('auth.code', 'Code of the e-mail')} keyboardType='number' {...form.text('c')} onSubmit={submit} testID='login-code' />
        </Show>
        <Button title={tr('auth.signIn', 'Sign in')} kind='primary' block loading={busy} onPress={submit} testID='login-submit' />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <Button title={tr('auth.forgot', 'Forgot the password?')} kind='ghost' size='small' onPress={() => router.push('/reset-password', { email: form.value('u').trim() })} testID='login-forgot' />
          <Button title={tr('auth.noAccount', 'Create an account')} kind='ghost' size='small' onPress={() => router.push('/register')} testID='login-register' />
        </View>
        <T kind='caption' style={{ textAlign: 'center' }}>{tr('auth.adminHint', 'The admin of .env (ADMIN_USER) signs in here, too; the admin pages are on the web site (/admin).')}</T>
      </View>
    </Screen>
  );
};
