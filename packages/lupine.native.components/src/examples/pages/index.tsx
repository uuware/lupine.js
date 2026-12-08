// Whole pages made of the components: what an app needs first (sign in, settings, a profile).
import { Child, createSignal, ScrollView, Switch, Text, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import {
  Alert, Avatar, Button, Checkbox, col, createForm, Icon, IconButton, IconName, LanguageRow, MessageBox, PasswordField, Row, rules, Section, T, Tag, TextField, ThemeRow, Toast,
} from '../../index';
import type { Example } from '../types';

/** a phone's screen in the page: a bar with a title (and back), and what scrolls under it */
const Frame = (p: { title: string; onBack?: () => void; right?: Child; grouped?: boolean; testID?: string; children: Child }) => (
  <View testID={p.testID} style={{ height: 620, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: col('separator'), backgroundColor: col(p.grouped ? 'bgSecondary' : 'bg') }}>
    <View style={{ height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, backgroundColor: col('header'), borderBottomWidth: 1, borderBottomColor: col('separator') }}>
      <View style={{ width: 70 }}>{p.onBack && <IconButton testID={p.testID && `${p.testID}-back`} name={icons.chevronLeft} size={24} onPress={p.onBack} />}</View>
      <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: col('headerText') }}>{p.title}</Text>
      <View style={{ width: 70, flexDirection: 'row', justifyContent: 'flex-end' }}>{p.right}</View>
    </View>
    <ScrollView style={{ flex: 1 }}>{p.children}</ScrollView>
  </View>
);
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const link = (title: string, onPress: () => void, testID: string) => (
  <T testID={testID} onPress={onPress} style={{ fontSize: 15, fontWeight: '600', color: col('primary') }}>{title}</T>
);

// ---- sign in, a new account, a forgotten password

type Step = 'login' | 'forgot' | 'register';

const Login = (p: { go: (s: Step) => void; done: (who: string) => void }) => {
  const form = createForm(
    { mail: '', password: '', remember: true },
    { mail: [rules.required(), rules.email()], password: rules.required() },
    {
      onSubmit: async (v) => {
        await wait(500);
        if (v.password !== 'secret12') return { password: 'Wrong password (it is secret12)' };
        p.done(v.mail);
      },
    },
  );
  return (
    <Frame title='Sign in' testID='login'>
      <View style={{ padding: 24, gap: 16 }}>
        <View style={{ alignItems: 'center', gap: 8, paddingVertical: 12 }}>
          <Icon name={icons.lupine} size={52} color={col('primary')} />
          <T kind='title'>Welcome back</T>
          <T kind='secondary'>Sign in to go on</T>
        </View>
        <TextField testID='login-mail' label='Email' icon={icons.mail} keyboardType='email' placeholder='you@example.com' {...form.text('mail')} />
        <PasswordField testID='login-password' label='Password' {...form.text('password')} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Checkbox testID='login-remember' label='Remember me' {...form.field('remember')} />
          {link('Forgot password?', () => p.go('forgot'), 'login-forgot')}
        </View>
        <Button testID='login-send' kind='primary' size='large' block title='Sign in' loading={form.submitting} onPress={() => void form.submit()} />
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
          <T kind='secondary'>No account yet?</T>
          {link('Create one', () => p.go('register'), 'login-register')}
        </View>
      </View>
    </Frame>
  );
};

const Forgot = (p: { go: (s: Step) => void }) => {
  const [sent, setSent] = createSignal('');
  const form = createForm({ mail: '' }, { mail: [rules.required(), rules.email()] }, { onSubmit: async (v) => void (await wait(400), setSent(v.mail)) });
  return (
    <Frame title='Password' onBack={() => p.go('login')} testID='forgot'>
      <View style={{ padding: 24, gap: 16 }}>
        <T kind='title'>Forgot your password?</T>
        <T kind='secondary'>Type the email of your account: we send you a link to choose a new password.</T>
        <TextField testID='forgot-mail' label='Email' icon={icons.mail} keyboardType='email' {...form.text('mail')} />
        <Button testID='forgot-send' kind='primary' block title='Send the link' loading={form.submitting} onPress={() => void form.submit()} />
        {() => (sent() ? <Alert testID='forgot-sent' kind='success' title='Sent' text={`Look for the mail in ${sent()}.`} /> : null)}
        <View style={{ alignItems: 'center' }}>{link('Back to sign in', () => p.go('login'), 'forgot-login')}</View>
      </View>
    </Frame>
  );
};

const Register = (p: { go: (s: Step) => void; done: (who: string) => void }) => {
  const form = createForm(
    { name: '', mail: '', password: '', again: '', terms: false },
    { name: rules.required(), mail: [rules.required(), rules.email()], password: [rules.required(), rules.min(8)], again: [rules.required(), rules.sameAs('password')], terms: rules.required('Please agree') },
    { onSubmit: async (v) => (await wait(500), p.done(v.mail)) },
  );
  return (
    <Frame title='New account' onBack={() => p.go('login')} testID='register'>
      <View style={{ padding: 24, gap: 14 }}>
        <TextField testID='register-name' label='Name' icon={icons.user} {...form.text('name')} />
        <TextField testID='register-mail' label='Email' icon={icons.mail} keyboardType='email' {...form.text('mail')} />
        <PasswordField testID='register-password' label='Password' hint='At least 8 characters' {...form.text('password')} />
        <PasswordField testID='register-again' label='Password again' {...form.text('again')} />
        <Checkbox testID='register-terms' label='I agree to the terms' {...form.field('terms')} />
        <T kind='caption' style={{ color: col('error') }}>{() => form.error('terms')}</T>
        <Button testID='register-send' kind='primary' size='large' block title='Create the account' loading={form.submitting} onPress={() => void form.submit()} />
      </View>
    </Frame>
  );
};

const LoginPages = () => {
  const [step, setStep] = createSignal<Step>('login');
  const [who, setWho] = createSignal('');
  return (
    <>
      {() => {
        const s = step();
        return s === 'forgot' ? <Forgot go={setStep} /> : s === 'register' ? <Register go={setStep} done={setWho} /> : <Login go={setStep} done={setWho} />;
      }}
      <T kind='caption' testID='login-who'>{() => (who() ? `Signed in: ${who()}` : ' ')}</T>
    </>
  );
};

// ---- settings

const SettingsPage = () => {
  const [notify, setNotify] = createSignal(true);
  const [sounds, setSounds] = createSignal(false);
  const [signedOut, setSignedOut] = createSignal(false);
  const switchRow = (label: string, icon: IconName, color: string, value: () => boolean, set: (v: boolean) => void, testID: string) => (
    <Row label={label} icon={icon} iconColor={color} right={<Switch testID={testID} value={value} onValueChange={set} />} />
  );
  return (
    <Frame title='Settings' grouped testID='settings'>
      <View style={{ paddingBottom: 24 }}>
        <Section>
          <Row label='Ada Lovelace' value='Pro' onPress={() => Toast.info('Account')} testID='settings-account'>
            <T kind='caption'>ada@example.com</T>
          </Row>
        </Section>
        <Section title='Looks'>
          <ThemeRow testID='settings-theme' />
          <LanguageRow testID='settings-language' />
        </Section>
        <Section title='Notifications'>
          {switchRow('Notifications', icons.bell, '#ff3b30', notify, setNotify, 'settings-notify')}
          {switchRow('Sounds', icons.volume2, '#ff9500', sounds, setSounds, 'settings-sounds')}
        </Section>
        <Section title='About'>
          <Row label='Version' value='1.4.2' />
          <Row label='Help' icon={icons.circleHelp} iconColor='#34c759' onPress={() => Toast.info('Help')} />
        </Section>
        <Section title='Danger zone'>
          <Row
            label={() => (signedOut() ? 'Signed out' : 'Sign out')} destructive testID='settings-signout'
            onPress={() => void MessageBox.confirm({ title: 'Sign out?', message: 'You can sign in again at any time.', okText: 'Sign out', destructive: true }).then((ok) => ok && setSignedOut(true))}
          />
          <Row label='Delete the account' destructive testID='settings-delete' onPress={() => void MessageBox.confirm({ title: 'Delete the account?', message: 'All your data goes, and it cannot be undone.', okText: 'Delete', destructive: true })} />
        </Section>
        <T kind='caption' testID='settings-value' style={{ margin: 16 }}>{() => `${notify() ? 'notify' : 'quiet'} ${sounds() ? 'sounds' : 'silent'}${signedOut() ? ' out' : ''}`}</T>
      </View>
    </Frame>
  );
};

// ---- a profile

const ProfilePage = () => {
  const [name, setName] = createSignal('Ada Lovelace');
  const stat = (value: string, label: string) => (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text style={{ fontSize: 18, fontWeight: '700', color: col('text') }}>{value}</Text>
      <Text style={{ fontSize: 12, color: col('textSecondary') }}>{label}</Text>
    </View>
  );
  const edit = async () => {
    const v = await MessageBox.prompt({ title: 'Name', value: name(), required: true });
    if (v) setName(v);
  };
  return (
    <Frame title='Profile' grouped testID='profile' right={<IconButton testID='profile-more' name={icons.settings} size={20} onPress={() => Toast.info('Settings')} />}>
      <View style={{ paddingBottom: 24 }}>
        <View style={{ alignItems: 'center', gap: 6, paddingTop: 24, paddingBottom: 18, backgroundColor: col('bgElevated') }}>
          <Avatar name={name} size='xl' color='auto' status='online' testID='profile-avatar' />
          <Text testID='profile-name' style={{ fontSize: 20, fontWeight: '700', color: col('text'), marginTop: 6 }}>{name}</Text>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <T kind='secondary'>Cellist · London</T>
            <Tag size='small' tone='primary' label='Pro' />
          </View>
          <Button testID='profile-edit' size='small' icon={icons.pencil} title='Edit the profile' onPress={() => void edit()} style={{ marginTop: 8 }} />
          <View style={{ flexDirection: 'row', alignSelf: 'stretch', marginTop: 16 }}>
            {stat('128', 'Posts')}
            {stat('2.4k', 'Followers')}
            {stat('312', 'Following')}
          </View>
        </View>
        <Section title='Mine'>
          <Row label='Orders' icon={icons.shoppingBag} iconColor='#007aff' value='3' onPress={() => Toast.info('Orders')} testID='profile-orders' />
          <Row label='Saved' icon={icons.bookmark} iconColor='#ff9500' onPress={() => Toast.info('Saved')} />
          <Row label='Addresses' icon={icons.mapPin} iconColor='#34c759' onPress={() => Toast.info('Addresses')} />
          <Row label='Payment' icon={icons.creditCard} iconColor='#5856d6' onPress={() => Toast.info('Payment')} />
        </Section>
        <Section title='Recent'>
          {[['Practised for 45 minutes', '2 h'], ['Joined “Strings of London”', 'yesterday'], ['Posted a recording', 'Mon']].map(([what, when]) => (
            <Row label={what} value={when} />
          ))}
        </Section>
      </View>
    </Frame>
  );
};

export const pages: Example[] = [
  { id: 'page-login', title: 'A page: sign in, a new account, a forgotten password', render: LoginPages },
  { id: 'page-settings', title: 'A page: settings', render: SettingsPage },
  { id: 'page-profile', title: 'A page: a profile', render: ProfilePage },
];
