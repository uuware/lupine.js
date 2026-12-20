import { Button, Child, createSignal, insets, ScrollView, Text, View } from 'lupine.native.core';
import { AdMob, BannerAd, testUnits } from 'lupine.native.plugins/admob';
import { Alipay } from 'lupine.native.plugins/alipay';
import { GoogleSignIn } from 'lupine.native.plugins/google-signin';
import { Purchases } from 'lupine.native.plugins/purchases';
import { Push } from 'lupine.native.plugins/push';
import { Wechat } from 'lupine.native.plugins/wechat';

// The SDK plugins: what works without an account of your own works, the rest shows the answer of the SDK.

export const APP_ID = 'wx0000000000000000';
export const LINK = 'https://example.com/app/'; // iOS: the universal link of the app
export const [banner, setBanner] = createSignal('');
const [log, setLog] = createSignal('');

const run = (name: string, fn: () => Promise<unknown>) => async () => {
  setLog(`${name} …`);
  try {
    setLog(`${name}: ${JSON.stringify(await fn()) ?? 'ok'}`);
  } catch (e: any) {
    setLog(`${name}: error: ${e.message || e}`);
  }
};

const Section = (p: { title: string; available: boolean; children?: Child }) => (
  <View style={{ gap: 8, padding: 12, borderRadius: 12, backgroundColor: '#ffffff' }}>
    <Text style={{ fontSize: 16, fontWeight: '700', color: '#222222' }}>{p.title}</Text>
    {p.available ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{p.children}</View> : <Text style={{ color: '#888888' }}>not on this platform</Text>}
  </View>
);

export const App = () => (
  <View style={{ flex: 1, backgroundColor: '#f0f0f3', paddingTop: () => insets().top }}>
    <ScrollView style={{ flex: 1 }}><View style={{ padding: 12, gap: 12 }}>
      <Text testID='log' selectable style={{ fontSize: 13, color: '#333333', minHeight: 40 }}>{log}</Text>
      <Section title='WeChat' available={Wechat.available()}>
        <Button testID='wx-register' title='register' onPress={run('register', () => Wechat.register(APP_ID, LINK))} />
        <Button title='installed?' onPress={run('isInstalled', Wechat.isInstalled)} />
        <Button title='login' onPress={run('login', () => Wechat.login('state'))} />
        <Button title='share' onPress={run('share', () => Wechat.shareWebpage({ url: 'https://example.com', title: 'Lupine' }))} />
      </Section>
      <Section title='Alipay' available={Alipay.available()}>
        <Button title='pay (invalid order)' onPress={run('pay', () => Alipay.pay('invalid', 'lupinedemoalipay'))} />
      </Section>
      <Section title='Google sign-in' available={GoogleSignIn.available()}>
        <Button title='sign in' onPress={run('signIn', () => GoogleSignIn.signIn({ webClientId: 'example-web.apps.googleusercontent.com', iosClientId: 'example-ios.apps.googleusercontent.com' }))} />
      </Section>
      <Section title='Purchases' available={Purchases.available()}>
        <Button title='customer' onPress={run('customerInfo', Purchases.customerInfo)} />
      </Section>
      <Section title='Push' available={Push.available()}>
        <Button title='token' onPress={run('token', Push.token)} />
      </Section>
      <Section title='AdMob (test ads)' available={AdMob.available}>
        <Button title='consent' onPress={run('consent', AdMob.requestConsent)} />
        <Button title='interstitial' onPress={run('interstitial', () => AdMob.showInterstitial(testUnits.interstitial))} />
        <Button title='rewarded' onPress={run('rewarded', () => AdMob.showRewarded(testUnits.rewarded))} />
      </Section>
    </View></ScrollView>
    <BannerAd testID='banner' unitId={testUnits.banner} onLoad={(s) => setBanner(`${s.width}x${s.height}`)} onError={(e) => setBanner(`error: ${e}`)} />
    <View style={{ height: () => insets().bottom }} />
  </View>
);
