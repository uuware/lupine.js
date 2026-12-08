/** @jsxImportSource lupine.native.core */
// lupine.press/native: a markdown site of lupine.press as a lupine.native app, one code base for iOS, Android, macOS,
// Windows and the web (the page of a site of lupine.api, rendered on the server, or a static page such as GitHub Pages).
// The data is what lupine-build makes of the markdown files ("markdownEntryPoints" of lupine.json):
// web/src/markdown-built/markdown-config.ts, the same as for PressPage of lupine.press.
//
//   import { PressApp } from 'lupine.press/native';
//   import { markdownConfig } from '../../web/src/markdown-built/markdown-config';
//   export const App = () => <PressApp data={markdownConfig} />;
//
// The front matter that it reads: lang (the languages, in the index.md of the root), and in <lang>/index.md: title,
// nav, sidebar, github-link, github-title, layout: home with hero and features.
import { addTexts, createEffect, createSignal, lang, setLang, setLanguages, untrack } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { Child, insets, media, openURL, ScrollView, serverRequest, setTitle, Text, View } from 'lupine.native.core';
import { ActionSheet, Button, col, DrawerLayout, IconButton, isWide, OverlayHost, Pages, router, setThemePref, syncAppearance, t, theme } from 'lupine.native.components';
import { Html } from 'lupine.native.components/markdown';

export type PressData = Record<string, { html: string; data: any; headings: any[] }>;
interface Lang {
  title: string;
  id: string;
}
interface SideItem {
  type?: 'group' | 'link';
  text: string;
  link?: string;
  level?: number;
}

addTexts('zh', { press: { menu: '目录', language: '语言', theme: '主题', notFound: '找不到这一页', home: '首页' } });
addTexts('ja', { press: { menu: '目次', language: '言語', theme: 'テーマ', notFound: 'ページが見つかりません', home: 'ホーム' } });

/** The address of a link of the html: javascript:lpPressLoad('/en/guide') is a page of the site. */
export const pressLink = (href: string): { page?: string; url?: string } => {
  const page = /^javascript:lpPressLoad\('([^']*)'\)/.exec(href);
  if (page) return { page: page[1] };
  if (/^(https?:|mailto:|tel:)/.test(href)) return { url: href };
  if (href.startsWith('/')) return { page: href };
  return {};
};

/** The html of lupine-build without what only a browser uses: the # links of the headings. */
const clean = (html: string) => html.replace(/<a class="header-anchor"[^>]*>#<\/a>/g, '');

/** /en, /en/, /en/guide/ -> the key of the data: /en/index, /en/guide/index */
export const pressPath = (data: PressData, path: string, home: string): string => {
  let p = path.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (p === '/') return home;
  if (data[p]) return p;
  if (data[`${p}/index`]) return `${p}/index`;
  return p;
};

export const PressApp = (p: { data: PressData; testID?: string }) => {
  const data = p.data;
  const langs: Lang[] = (Array.isArray(data['/']?.data?.lang) && data['/'].data.lang) || [{ title: 'English', id: 'en' }];
  const ids = langs.map((l) => l.id);
  // the system bars and native controls follow the theme
  untrack(syncAppearance);
  createEffect(syncAppearance);
  setLanguages(langs.map((l) => ({ code: l.id, name: l.title })));

  const langOf = (path: string) => (ids.includes(path.split('/')[1]) ? path.split('/')[1] : undefined);
  /** the language of the page, else the one the user chose (or of the system) */
  const current = () => langOf(router.path()) ?? (ids.includes(lang()) ? lang() : ids[0]);
  const site = () => data[`/${current()}/index`]?.data || {};
  const sidebar = (): SideItem[] => site().sidebar || [];
  const page = (path: string) => pressPath(data, path, `/${current()}/index`);
  const isHome = () => data[page(router.path())]?.data?.layout === 'home';
  const hasSide = () => sidebar().length > 0 && !isHome();
  const permanent = () => isWide() && hasSide();

  // the language follows the pages: the texts of the controls, too (not while the server renders a page)
  if (!serverRequest())
    createEffect(() => {
      const l = langOf(router.path());
      if (l && l !== untrack(lang)) setLang(l);
    });

  const [open, setOpen] = createSignal(false);
  const go = (to: string) => {
    setOpen(false);
    const key = page(to);
    if (key === `/${current()}/index`) return router.navigate('/');
    if (router.path() !== key) router.push(key);
  };
  const onLink = (href: string) => {
    const l = pressLink(href);
    if (l.page) go(l.page);
    else if (l.url) openURL(l.url).catch(() => {});
  };
  const chooseLang = async () => {
    const id = await ActionSheet.select({ title: t('press.language', 'Language'), selected: current(), options: langs.map((l) => ({ label: l.title, value: l.id })) });
    if (!id || id === current()) return;
    const from = current();
    setLang(id);
    const now = page(router.path());
    const there = now.replace(new RegExp(`^/${from}/`), `/${id}/`);
    if (!langOf(router.path())) return;
    if (data[there]) router.replace(there);
    else router.navigate('/');
  };

  const SideMenu = () => (
    <ScrollView style={{ flex: 1 }}>
      <View style={{ paddingVertical: 12, paddingBottom: () => insets().bottom + 12 }}>
        {() =>
          !isWide() &&
          (site().nav || []).map((n: { text: string; link: string }) => (
            <Text onPress={() => onLink(n.link)} style={{ paddingHorizontal: 20, paddingVertical: 10, fontSize: 16, fontWeight: '600', color: col('text') }}>{n.text}</Text>
          ))
        }
        {() =>
          sidebar().map((item, i) =>
            item.type === 'group' || !item.link ? (
              <Text style={{ paddingLeft: 20 + (item.level || 0) * 14, paddingRight: 16, paddingTop: i ? 18 : 8, paddingBottom: 6, fontSize: item.level ? 15 : 17, fontWeight: '700', color: col('text') }}>{item.text}</Text>
            ) : (
              <Text
                testID={`press-side-${item.link}`}
                onPress={() => go(item.link!)}
                style={{
                  paddingLeft: 20 + (item.level || 0) * 14, paddingRight: 16, paddingVertical: 7, fontSize: 15,
                  color: () => (page(router.path()) === page(item.link!) ? col('primary')() : col('textSecondary')()),
                  fontWeight: () => (page(router.path()) === page(item.link!) ? '700' : 'normal'),
                }}
              >
                {item.text}
              </Text>
            ),
          )
        }
      </View>
    </ScrollView>
  );

  const TopBar = () => (
    <View style={{ backgroundColor: col('header'), paddingTop: () => insets().top, borderBottomWidth: 1, borderBottomColor: col('separator') }}>
      <View style={{ height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 4 }}>
        {() => hasSide() && !permanent() && <IconButton name={icons.menu} color={col('headerText')} onPress={() => setOpen(!open())} testID='press-menu' />}
        <Text testID='press-title' numberOfLines={1} onPress={() => go('/')} style={{ flexShrink: 1, paddingHorizontal: 8, fontSize: 18, fontWeight: '700', color: col('headerText') }}>
          {() => site().title || ''}
        </Text>
        <View style={{ flex: 1 }} />
        {() =>
          isWide() &&
          (site().nav || []).map((n: { text: string; link: string }) => (
            <Text onPress={() => onLink(n.link)} style={{ paddingHorizontal: 10, fontSize: 15, color: col('headerText') }}>{n.text}</Text>
          ))
        }
        {langs.length > 1 && <IconButton name={icons.languages} color={col('headerText')} onPress={chooseLang} testID='press-lang' />}
        <IconButton name={() => (theme().mode === 'dark' ? icons.sun : icons.moon)} color={col('headerText')} onPress={() => setThemePref(theme().mode === 'dark' ? 'light' : 'dark')} testID='press-theme' />
        {() => site()['github-link'] && <IconButton name={icons.externalLink} color={col('headerText')} onPress={() => openURL(site()['github-link']).catch(() => {})} testID='press-github' />}
      </View>
    </View>
  );

  return (
    <View testID={p.testID} style={{ flex: 1, backgroundColor: col('bg') }}>
      <TopBar />
      <DrawerLayout open={open} onChange={setOpen} permanent={permanent} width={Number.parseInt(site()['sidemenu-width'] || '') || 270} drawer={<SideMenu />} testID='press-drawer'>
        <Pages
          tabs={[{ path: '/', page: () => <PressContent data={data} path={() => `/${current()}/index`} onLink={onLink} siteTitle={() => site().title || ''} /> }]}
          routes={[{ path: '*', page: ({ path }) => <PressContent data={data} path={() => page(path)} onLink={onLink} siteTitle={() => site().title || ''} /> }]}
          notFound={() => null}
        />
      </DrawerLayout>
      <OverlayHost />
    </View>
  );
};

/** A page: the home (hero, features) or a text. */
const PressContent = (p: { data: PressData; path: () => string; onLink: (href: string) => void; siteTitle: () => string }) => {
  const entry = () => p.data[p.path()];
  const title = () => entry()?.data?.title || entry()?.headings?.[0]?.text || '';
  const show = () => setTitle(title() && title() !== p.siteTitle() ? `${title()} | ${p.siteTitle()}` : p.siteTitle());
  if (serverRequest()) show();
  else createEffect(() => router.path() && show());
  return (
    <ScrollView style={{ flex: 1 }} testID='press-content'>
      <View style={{ width: '100%', maxWidth: 900, alignSelf: 'center', paddingHorizontal: media({ base: 18, mobileAbove: 36 }), paddingVertical: 24, paddingBottom: () => insets().bottom + 40 }}>
        {() => {
          const e = entry();
          if (!e) return <Text style={{ fontSize: 18, color: col('textSecondary'), paddingVertical: 40, textAlign: 'center' }}>{t('press.notFound', 'Page not found')}</Text>;
          const content = e.html ? <Html html={clean(e.html)} onLink={p.onLink} testID='press-text' /> : null;
          return e.data?.layout === 'home' ? [<Home data={e.data} onLink={p.onLink} />, content] : content;
        }}
      </View>
    </ScrollView>
  );
};

const Home = (p: { data: any; onLink: (href: string) => void }): Child => {
  const hero = p.data.hero || {};
  const features: { title: string; details: string }[] = p.data.features || [];
  return (
    <View style={{ gap: 28, paddingVertical: 24 }}>
      <View style={{ alignItems: 'center', gap: 10 }}>
        {hero.name && <Text testID='press-hero-name' style={{ fontSize: media({ base: 38, mobileAbove: 54 }), fontWeight: '800', color: col('primary'), textAlign: 'center' }}>{hero.name}</Text>}
        {hero.text && <Text style={{ fontSize: media({ base: 26, mobileAbove: 36 }), fontWeight: '700', color: col('text'), textAlign: 'center' }}>{hero.text}</Text>}
        {hero.tagline && <Text style={{ fontSize: 18, lineHeight: 28, color: col('textSecondary'), textAlign: 'center', maxWidth: 580 }}>{hero.tagline}</Text>}
        {hero.actions?.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 14 }}>
            {hero.actions.map((a: { theme?: string; text: string; link: string }, i: number) => (
              <Button testID={`press-action-${i}`} title={a.text} kind={a.theme === 'brand' ? 'primary' : 'secondary'} onPress={() => p.onLink(a.link)} style={{ borderRadius: 22, paddingHorizontal: 22 }} />
            ))}
          </View>
        )}
      </View>
      {features.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          {features.map((f) => (
            <View style={{ flexGrow: 1, flexBasis: 240, padding: 20, borderRadius: 12, borderWidth: 1, borderColor: col('separator'), backgroundColor: col('bgElevated'), gap: 8 }}>
              <Text style={{ fontSize: 18, fontWeight: '700', color: col('text') }}>{f.title}</Text>
              <Text style={{ fontSize: 14, lineHeight: 22, color: col('textSecondary') }}>{f.details}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};
