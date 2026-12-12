import { createSignal, Show, View } from 'lupine.native.core';
import { Button, createForm, PasswordField, router, rules, Screen, T, t, TextField, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { api, messageOf, serverAddress } from '../shell/api';

type Mode = 'login' | 'register';
// the rules of the API (api/src/service/user-api.ts); it checks them again
const NAME_RE = /^[A-Za-z0-9_.@-]{3,50}$/;

/** Sign in, or create an account (signed in at once). The account and the notes are on the server. */
export const Login = () => {
  const [mode, setMode] = createSignal<Mode>('login');
  const [busy, setBusy] = createSignal(false);
  const registering = () => mode() === 'register';
  const required = rules.required();
  let password = () => '';
  const form = createForm(
    { username: '', password: '', password2: '' },
    {
      username: [required, (v) => registering() && !NAME_RE.test(v.trim()) && t('auth.usernameRule', '3 to 50 characters: letters, digits, _ . @ -')],
      password: [required, (v, all) => registering() && (rules.min(6)(v, all) || rules.max(256)(v, all))],
      password2: (v, all) => registering() && (required(v, all) || (v !== password() && t('auth.passwordsDiffer', 'The two passwords differ'))),
    }
  );
  password = () => form.value('password');
  const submit = async () => {
    if (busy() || !form.validate()) return;
    setBusy(true);
    const { username, password } = form.values();
    const answer = registering() ? await api.register(username.trim(), password) : await api.login(username.trim(), password);
    setBusy(false);
    if (answer.status !== 'ok') return Toast.error(messageOf(answer));
    const name = api.user()?.username || username.trim();
    Toast.success(registering() ? t('auth.registered', 'Welcome, {name}: your account is ready', { name }) : t('auth.welcome', 'Signed in as {name}', { name }));
    router.back();
  };
  return (
    <Screen title={() => (registering() ? t('auth.register', 'Create account') : t('auth.signIn', 'Sign in'))} onBack={() => void router.back()} testID='page-login'>
      <View style={{ padding: 20, gap: 14, width: '100%', maxWidth: 420, alignSelf: 'center' }}>
        <TextField label={tr('auth.username', 'User name')} icon={icons.user} {...form.text('username')} testID='login-username' />
        <PasswordField label={tr('auth.password', 'Password')} {...form.text('password')} onSubmit={() => void (registering() || submit())} testID='login-password' />
        <Show when={registering}>
          <PasswordField label={tr('auth.password2', 'Password again')} {...form.text('password2')} onSubmit={submit} testID='login-password2' />
        </Show>
        <Button title={() => (registering() ? t('auth.register', 'Create account') : t('auth.signIn', 'Sign in'))} kind='primary' block loading={busy} onPress={submit} testID='login-submit' />
        <Button
          title={() => (registering() ? t('auth.haveAccount', 'I already have an account') : t('auth.noAccount', 'Create a new account'))} kind='ghost' block
          onPress={() => setMode(registering() ? 'login' : 'register')} testID='login-switch'
        />
        <T kind='caption' style={{ textAlign: 'center' }} testID='login-server'>{() => `${t('auth.server', 'Server')}: ${serverAddress() || t('auth.thisSite', 'this site')}`}</T>
      </View>
    </Screen>
  );
};
