import { createSignal, Slider, Switch } from 'lupine.native.core';
import { ActionSheet, lang, languages, MessageBox, router, Row, Screen, Section, setLang, setThemePref, t, themePref, themes, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { serverAddress } from '../shell/api';

export const Settings = () => {
  const [push, setPush] = createSignal(true);
  const [sound, setSound] = createSignal(false);
  const [size, setSize] = createSignal(1);
  const label = (n: string) => (n === 'system' ? t('ln.themeSystem', 'System') : n === 'light' ? t('ln.themeLight', 'Light') : n === 'dark' ? t('ln.themeDark', 'Dark') : n);
  const pickTheme = async () => {
    const v = await ActionSheet.select({ title: t('settings.theme', 'Theme'), selected: themePref(), options: ['system', ...Object.keys(themes)].map((n) => ({ label: label(n), value: n })) });
    if (v) setThemePref(v);
  };
  const pickLang = async () => {
    const v = await ActionSheet.select({ title: t('settings.language', 'Language'), selected: lang(), options: languages.map((l) => ({ label: l.name, value: l.code })) });
    if (v) setLang(v);
  };
  const clear = async () => {
    if (await MessageBox.confirm({ message: t('settings.clearCache', 'Clear cache') + '?', okText: t('ln.delete', 'Delete'), destructive: true })) Toast.success(t('settings.cacheCleared', 'Cache cleared'));
  };
  return (
    <Screen title={tr('nav.settings', 'Settings')} onBack={() => void router.back()} grouped testID='page-settings'>
      <Section title={tr('settings.appearance', 'Appearance')}>
        <Row label={tr('settings.theme', 'Theme')} icon={icons.palette} iconColor='#5e5ce6' value={() => label(themePref())} onPress={pickTheme} testID='settings-theme' />
        <Row label={tr('settings.language', 'Language')} icon={icons.languages} iconColor='#34c759' value={() => languages.find((l) => l.code === lang())!.name} onPress={pickLang} testID='settings-language' />
        <Row label={tr('settings.textSize', 'Text size')} icon={icons.pencil} iconColor='#ff9f0a' value={() => `${Math.round(size() * 100)}%`} testID='settings-size'>
          <Slider value={size} min={0.8} max={1.4} step={0.1} onValueChange={setSize} testID='size-slider' />
        </Row>
      </Section>
      <Section title={tr('settings.notifications', 'Notifications')}>
        <Row label={tr('settings.pushEnabled', 'Push notifications')} icon={icons.bell} iconColor='#ff3b30' right={<Switch value={push} onValueChange={setPush} testID='settings-push' />} />
        <Row label={tr('settings.sound', 'Sound')} icon={icons.volume2} iconColor='#ff2d55' right={<Switch value={sound} onValueChange={setSound} />} />
      </Section>
      <Section title={tr('settings.storage', 'Storage')}>
        <Row label={tr('settings.clearCache', 'Clear cache')} destructive onPress={clear} testID='settings-clear' />
      </Section>
      <Section title={tr('settings.app', 'App')}>
        {/* the API: WEB.API_BASE_URL of the env file of the build; the web version uses the site it comes from */}
        <Row label={tr('settings.server', 'Server')} value={() => serverAddress() || t('settings.thisSite', 'This site')} testID='settings-server' />
        <Row label={tr('settings.version', 'Version')} value='0.1.0' />
      </Section>
    </Screen>
  );
};
