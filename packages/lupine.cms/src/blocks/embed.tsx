// Blocks for things outside the CMS: the code modules of devadmin (an ad, the widget of another site), and the links to a site's app
// (open it, or get it from its store).

import { createSignal, Html, onCleanup, onMount, openURL, Platform, serverRequest, Text, View } from 'lupine.native.core';
import { Icon } from 'lupine.native.components';
import { QRCode } from 'lupine.native.components/qrcode';
import * as icons from 'lupine.core/icons';
import type { BlockArgs } from '../render/args';
import { defineBlock } from './registry';
import { slotOrDrop } from './common';
import { colorValue } from '../render/style';
import { cmsText, L } from '../shared/i18n';
import { fillModule, moduleKey, moduleProps, ModuleProps, refOf } from '../shared/code-modules';
import { resolveNamed } from '../shared/values';
import { formOf } from './data';
import { scopeOf } from '../render/context';

/** the scripts of a module ask for what it was given: const { props, set } = lupineModule(); */
const mounted = new Map<string, { props: ModuleProps; set: (v: unknown) => void }>();
let nextMount = 1;
const MOUNT = 'data-lupine-module';
const giveModules = () => {
  const g = globalThis as any;
  // (document.currentScript: the script that runs now, inside its module)
  g.lupineModule ??= (el?: any) => mounted.get((el || g.document?.currentScript)?.closest?.(`[${MOUNT}]`)?.getAttribute(MOUNT) || '') || { props: {}, set: () => undefined };
};

defineBlock({
  type: 'CodeModule',
  label: L('blocks.codeModule', 'Code module'),
  category: 'media',
  icon: (icons as any).code ?? icons.fileText,
  fields: [
    { name: 'module', type: 'codeModule', label: L('blocks.module', 'Module'), bindable: false, hint: L('blocks.moduleHint', 'Code of the web site that devadmin wrote (an ad, a map, a widget): Site › Code modules') },
    { name: 'field', type: 'formField', label: L('blocks.moduleField', 'Its answer goes to the field'), default: '', hint: L('blocks.moduleFieldHint', 'In a form: a module that gives a value (a captcha, a signature)') },
  ],
  slots: [{ name: 'app', label: L('blocks.moduleInApps', 'In the apps instead') }],
  render: (b) => {
    // its own module and values, never those of a page or a card around it (overrides)
    const ref = refOf(b.node.props?.module);
    if (b.ctx.editing)
      return (
        <View testID={b.testID} style={{ gap: 8, ...b.view }}>
          <View style={{ minHeight: 48, borderWidth: 1, borderColor: '#94a3b8', backgroundColor: 'rgba(148,163,184,0.08)', borderRadius: 8, alignItems: 'center', justifyContent: 'center', padding: 8 }}>
            <Text style={{ color: '#64748b', fontSize: 13 }}>{ref ? `</> ${ref.id} v${ref.v}` : cmsText('blocks.chooseModule', 'Choose a code module', b.ctx.lang)}</Text>
          </View>
          {slotOrDrop(b, 'app', cmsText('blocks.moduleInApps', 'In the apps instead', b.ctx.lang))}
        </View>
      );
    // the apps have no html: what stands in for it
    if (Platform.OS !== 'web') return b.hasSlot('app') ? <View testID={b.testID} style={b.view}>{b.slot('app')}</View> : null;
    const m = ref && b.ctx.modules?.()?.[moduleKey(ref)];
    if (!ref || !m) return null;
    const form = formOf(b.ctx);
    const field = String(b.node.props?.field || '');
    if (form && field) form.register(field, (b.ctx.up?.shownWhen as (() => boolean)[]) || []);
    const id = String(nextMount++);
    onCleanup(() => mounted.delete(id));
    const html = () => {
      try {
        const props = moduleProps(m.fields, resolveNamed(ref.values, scopeOf(b.ctx)));
        const text = fillModule(m, props);
        if (!serverRequest()) {
          giveModules();
          mounted.set(id, {
            props: Object.freeze({ ...props }),
            set: (v) => {
              const plain = v === null || typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && v.length <= 1_000_000);
              if (form && field && plain) form.set(field, v);
            },
          });
        }
        return `<div ${MOUNT}="${id}">${text}</div>`;
      } catch (e: any) {
        // a value that a parameter doesn't take, one that is missing: nothing is shown rather than something else
        console.warn(`[lupine.cms] code module ${moduleKey(ref)}: ${e?.message || e}`);
        return '';
      }
    };
    return <Html testID={b.testID} html={html as any} style={{ minHeight: m.minHeight, ...b.view }} />;
  },
});

// ---- the app of a site: open it, or get it

export type Phone = 'android' | 'ios' | 'other';
/** the phone of a browser (its User-Agent): an iPad that says it is a Mac is an iPad when it can be touched */
export const phoneOf = (ua: string, touch = false): Phone => {
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (touch && /macintosh/i.test(ua))) return 'ios';
  return 'other';
};
/** the browser inside another app (WeChat, QQ, Weibo, Facebook, Instagram, LINE …): it doesn't open other apps */
export const inAppBrowser = (ua: string) => /micromessenger|qq\/|weibo|fban|fbav|instagram|line\/|twitter|douyin|bytedance|tiktok|alipay|dingtalk/i.test(ua);

const userAgent = () => serverRequest()?.userAgent ?? ((globalThis as any).navigator?.userAgent || '');
const touchable = () => Number((globalThis as any).navigator?.maxTouchPoints || 0) > 1;

const STORES = {
  android: { top: { key: 'site.getItOn', text: 'GET IT ON' }, name: 'Google Play', icon: icons.play },
  ios: { top: { key: 'site.downloadOnThe', text: 'Download on the' }, name: 'App Store', icon: icons.smartphone },
} as const;

const badge = (b: BlockArgs, store: 'android' | 'ios', url: string, dark: boolean) => {
  const s = STORES[store];
  const fg = dark ? '#ffffff' : '#111111';
  return (
    <View
      testID={`${b.testID}-${store}`} href={url} onPress={() => void openURL(url)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingHorizontal: 16, borderRadius: 12, backgroundColor: dark ? '#111111' : '#ffffff', borderWidth: 1, borderColor: dark ? '#111111' : '#d4d4d8' } as any}
    >
      <Icon name={s.icon} size={24} color={fg} />
      <View>
        <Text style={{ color: fg, fontSize: 10, letterSpacing: 0.4, opacity: 0.85 }}>{cmsText(s.top.key, s.top.text, b.ctx.lang)}</Text>
        <Text style={{ color: fg, fontSize: 17, fontWeight: '600' }}>{s.name}</Text>
      </View>
    </View>
  );
};

defineBlock({
  type: 'AppLinks',
  label: L('blocks.appLinks', 'App links'),
  category: 'app',
  icon: icons.smartphone,
  fields: [
    { name: 'googlePlay', type: 'text', label: 'Google Play', default: '', hint: 'https://play.google.com/store/apps/details?id=…' },
    { name: 'appStore', type: 'text', label: 'App Store', default: '', hint: 'https://apps.apple.com/app/id…' },
    { name: 'deepLink', type: 'text', label: L('blocks.deepLink', 'Address that opens the app'), default: '', hint: L('blocks.deepLinkHint', 'myapp://share/{{params.id}} (iPhone, and Android without the next one)') },
    { name: 'androidIntent', type: 'text', label: L('blocks.androidIntent', 'Android intent'), default: '', hint: 'intent://share/…#Intent;scheme=myapp;package=com.example.app;end' },
    { name: 'openText', type: 'text', label: L('blocks.openText', 'Text of the button that opens the app'), default: L('site.openInTheApp', 'Open in the app') },
    { name: 'autoOpen', type: 'switch', label: L('blocks.autoOpen', 'Open the app at once on a phone'), default: false },
    { name: 'qr', type: 'switch', label: L('blocks.qrOnComputers', 'QR code on computers'), default: true },
    { name: 'qrValue', type: 'text', label: L('blocks.qrValue2', 'Address of the QR code'), default: '', hint: L('blocks.qrValue2Hint', 'Empty: this page') },
    { name: 'soonText', type: 'text', label: L('blocks.soonText', 'Text without a store'), default: L('site.comingSoon', 'Coming soon') },
    { name: 'dark', type: 'switch', label: L('blocks.darkBadges', 'Dark badges'), default: true },
  ],
  render: (b) => {
    const [phone, setPhone] = createSignal<Phone>(Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : phoneOf(userAgent()));
    const [embedded, setEmbedded] = createSignal(Platform.OS === 'web' && inAppBrowser(userAgent()));
    const str = (name: string) => String(b.get(name) || '').trim();
    const launch = () => (phone() === 'android' ? b.link('androidIntent') || b.link('deepLink') : b.link('deepLink'));
    const open = () => {
      const url = launch();
      if (url && !embedded() && !b.ctx.editing) void openURL(url);
    };
    onMount(() => {
      if (Platform.OS !== 'web') return;
      const ua = userAgent();
      setPhone(phoneOf(ua, touchable()));
      setEmbedded(inAppBrowser(ua));
      // once in a visit of the browser: back from the app (or from the store), the page stays
      if (b.get('autoOpen') === true && phone() !== 'other' && storeOf(phone()) && launch()) {
        const seen = (globalThis as any).sessionStorage;
        const key = `cms-open:${launch()}`;
        if (seen?.getItem(key) === '1') return;
        seen?.setItem(key, '1');
        setTimeout(open, 250);
      }
    });
    const storeOf = (p: Phone) => (p === 'android' ? str('googlePlay') : p === 'ios' ? str('appStore') : '');
    const dark = () => b.get('dark') !== false;
    const muted = () => colorValue('$textSecondary', b.ctx.site) as any;
    return (
      <View testID={b.testID} style={{ alignItems: 'center', gap: 14, ...b.view }}>
        {() => {
          const p = b.ctx.editing ? 'other' : phone();
          const stores = (['android', 'ios'] as const).filter((s) => storeOf(s) && (p === 'other' || p === s));
          const own = p !== 'other' && !!storeOf(p);
          const parts = [];
          if (own && launch())
            parts.push(
              <View testID={`${b.testID}-open`} onPress={open} style={{ height: 50, paddingHorizontal: 26, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: colorValue('$primary', b.ctx.site) as any } as any}>
                <Text style={{ color: colorValue('$onPrimary', b.ctx.site) as any, fontSize: 17, fontWeight: '600' }}>{b.text('openText')}</Text>
              </View>,
            );
          if (own && launch() && embedded())
            parts.push(<Text style={{ color: muted(), fontSize: 13, textAlign: 'center' }}>{cmsText('site.openInBrowser', 'To open the app, open this page in your browser (⋯ at the top).', b.ctx.lang)}</Text>);
          if (stores.length) parts.push(<View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 }}>{stores.map((s) => badge(b, s, storeOf(s), dark()))}</View>);
          else parts.push(<Text style={{ color: muted(), fontSize: 15 }}>{b.text('soonText')}</Text>);
          if (p === 'other' && stores.length && b.get('qr') !== false && Platform.OS === 'web') {
            // the page in the browser (the server renders no QR code of its own address: the browser draws it)
            const value = str('qrValue') || (globalThis as any).location?.href || '';
            if (value) parts.push(<QRCode value={value} size={132} background='#ffffff' color='#111111' margin={2} />);
          }
          return parts;
        }}
      </View>
    );
  },
});
