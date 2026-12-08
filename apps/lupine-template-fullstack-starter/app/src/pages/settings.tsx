import { Platform } from 'lupine.native.core';
import { ActionSheet, lang, languages, router, Row, Screen, Section, setLang, setThemePref, t, themePref, themes, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { serverAddress } from '../shell/api';
import { back } from '../shell/parts';

/** Theme and language: kept on the device (on the web in cookies, so that the server renders the page with them). */
export const Settings = () => {
  const label = (n: string) =>
    n === 'system' ? t('settings.system', 'As the system') : n === 'light' ? t('settings.light', 'Light') : n === 'dark' ? t('settings.dark', 'Dark') : n === 'ocean' ? t('settings.ocean', 'Ocean') : n === 'sand' ? t('settings.sand', 'Sand') : n;
  const pickTheme = async () => {
    const v = await ActionSheet.select({ title: t('settings.theme', 'Theme'), selected: themePref(), options: ['system', ...Object.keys(themes)].map((n) => ({ label: label(n), value: n })) });
    if (v) setThemePref(v);
  };
  const pickLang = async () => {
    const v = await ActionSheet.select({ title: t('settings.language', 'Language'), selected: lang(), options: languages.map((l) => ({ label: l.name, value: l.code })) });
    if (v) setLang(v);
  };
  return (
    <Screen title={tr('nav.settings', 'Settings')} onBack={back} grouped testID='page-settings'>
      <Section title={tr('settings.appearance', 'Appearance')}>
        <Row label={tr('settings.theme', 'Theme')} icon={icons.palette} iconColor='#5e5ce6' value={() => label(themePref())} onPress={pickTheme} testID='settings-theme' />
        <Row label={tr('settings.language', 'Language')} icon={icons.languages} iconColor='#34c759' value={() => languages.find((l) => l.code === lang())?.name || lang()} onPress={pickLang} testID='settings-language' />
      </Section>
      <Section title={tr('settings.app', 'App')}>
        {/* WEB.API_BASE_URL of the env file of the build; the web version uses its own site */}
        {Platform.OS !== 'web' && <Row label={tr('settings.server', 'Server')} value={serverAddress()} testID='settings-server' />}
        <Row label={tr('settings.version', 'Version')} value={APP_VERSION} />
        <Row label={tr('nav.about', 'About')} icon={icons.info} iconColor='#30b0c7' onPress={() => router.push('/about')} testID='settings-about' />
      </Section>
    </Screen>
  );
};
