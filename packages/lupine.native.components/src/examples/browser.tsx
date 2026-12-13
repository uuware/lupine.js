import { createEffect, createSignal, Handle, insets, ScrollView, Show, Text, untrack, View } from 'lupine.native.core';
import {
  Card, col, Header, IconButton, isWide, KeyboardScrollView, languages, NavItem, OverlayHost, Pages, pickLanguage, pickTheme, router, Row, Screen, SearchInput, Section, SegmentedControl, Sidebar, Str, syncAppearance, T,
  tr, val,
} from '../index';
import { settingsRoutes } from '../game';
import { game } from './game/setup';
import { exampleGroups } from './groups';
import { codeOf } from './code';
import { setScroller } from './tester';
import type { Example, ExampleGroup } from './types';
import './texts';
import * as icons from 'lupine.core/icons';

const Settings = () => (
  <>
    <IconButton name={icons.palette} color={col('headerText')} onPress={() => void pickTheme()} testID='pick-theme' />
    {languages.length > 1 && <IconButton name={icons.languages} color={col('headerText')} onPress={() => void pickLanguage()} testID='pick-language' />}
  </>
);

const groupName = (g: ExampleGroup) => tr(`examples.${g.id}`, g.name);
const [query, setQuery] = createSignal('');
/** the example to show at the top once its page is open (a result of the search) */
let pending = '';
/** the width of the examples on a wide screen: as on a phone, a tablet, or all */
const [width, setWidth] = createSignal<'phone' | 'tablet' | 'wide'>('wide');
const widths = { phone: 390, tablet: 768, wide: 960 };

const Code = (p: { text: string }) => (
  <ScrollView horizontal style={{ backgroundColor: col('bgSecondary'), borderRadius: 8 }}>
    <Text selectable style={{ fontFamily: 'monospace', fontSize: 12, lineHeight: 17, color: col('text'), padding: 10 }}>{p.text}</Text>
  </ScrollView>
);

const ExampleCard = (p: { group: ExampleGroup; example: Example }) => {
  const [open, setOpen] = createSignal(false);
  const code = p.example.code ?? codeOf(p.example.id);
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T kind='subtitle' style={{ flex: 1 }}>{p.example.title}</T>
        {code && <IconButton name={icons.code} size={18} color={() => col(open() ? 'primary' : 'textTertiary')()} onPress={() => setOpen(!open())} testID={`code-${p.example.id}`} />}
      </View>
      <p.example.render />
      {code && (
        <Show when={open}>
          <Code text={code} />
        </Show>
      )}
    </Card>
  );
};

/**
 * Examples of components in groups, with a search, the source of each, the theme and the language; on a wide screen a
 * sidebar and the width of a phone or a tablet. groups: the examples of lupine.native.components by default; an app adds
 * its own (`[...exampleGroups, mine]`). The same in the apps on every platform and in a page of a site.
 */
export const ExampleBrowser = (p: { groups?: ExampleGroup[]; title?: Str; overlays?: boolean } = {}) => {
  const groups = p.groups || exampleGroups;
  const open = (group: ExampleGroup, example?: Example) => {
    pending = example?.id || '';
    router.replace(`/group/${group.id}`);
  };
  const found = () => {
    const q = query().trim().toLowerCase();
    if (!q) return [];
    // the names of the components, or of the group (in English and in the language shown)
    const has = (s: string) => s.toLowerCase().includes(q);
    return groups.flatMap((g) => {
      const all = has(g.name) || has(val(groupName(g)));
      return g.examples.filter((e) => all || has(e.title) || has(e.id)).map((e) => ({ g, e }));
    });
  };

  const Home = () => (
    <Screen title={p.title || tr('examples.title', 'Components')} right={<Settings />} grouped testID='page-home'>
      <SearchInput value={query} onChangeText={setQuery} testID='examples-search' containerStyle={{ marginHorizontal: 16, marginTop: 8 }} />
      <Show when={() => query().trim() !== ''}>
        <Section>
          {() => found().map(({ g, e }) => <Row label={e.title} value={val(groupName(g))} icon={g.icon} iconColor={g.color} onPress={() => open(g, e)} testID={`found-${e.id}`} />)}
        </Section>
        <Show when={() => found().length === 0}>
          <T kind='secondary' style={{ textAlign: 'center', padding: 16 }}>{tr('examples.none', 'Nothing found')}</T>
        </Show>
      </Show>
      <Show when={() => query().trim() === ''}>
        <Section>
          {groups.map((g) => (
            <Row label={groupName(g)} value={String(g.examples.length)} icon={g.icon} iconColor={g.color} onPress={() => open(g)} testID={`group-${g.id}`} />
          ))}
        </Section>
      </Show>
    </Screen>
  );

  const GroupPage = (q: { group: ExampleGroup }) => {
    let scroller: Handle | undefined;
    // the positions of the cards in the page: a result of the search at the top
    const ys: { [id: string]: number } = {};
    const toPending = () => {
      const id = pending;
      pending = '';
      if (id) setTimeout(() => scroller?.scrollTo({ y: Math.max(0, (ys[id] ?? 0) - 10), animated: false }), 50);
    };
    return (
      <View testID={`page-${q.group.id}`} style={{ flex: 1, backgroundColor: col('bgSecondary') }}>
        <Header
          title={groupName(q.group)} onBack={() => void router.back()}
          right={
            <>
              <Show when={isWide}>
                <SegmentedControl options={[{ label: tr('examples.phone', 'Phone'), value: 'phone' }, { label: tr('examples.tablet', 'Tablet'), value: 'tablet' }, { label: tr('examples.wide', 'Wide'), value: 'wide' }]} value={width} onChange={setWidth} testID='examples-width' />
              </Show>
              <Settings />
            </>
          }
        />
        {q.group.header && (
          <View testID={`header-${q.group.id}`} style={{ width: '100%', maxWidth: () => (isWide() ? widths[width()] : 640), alignSelf: 'center', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 }}>
            {q.group.header()}
          </View>
        )}
        <KeyboardScrollView ref={(h) => setScroller((scroller = h))} style={{ flex: 1 }}>
          <View style={{ width: '100%', maxWidth: () => (isWide() ? widths[width()] : 640), alignSelf: 'center', padding: 14, gap: 14, paddingBottom: () => insets().bottom + 14 }}>
            {q.group.examples.map((example) => (
              <View
                testID={`demo-${example.id}`}
                onLayout={(e) => {
                  ys[example.id] = e.y;
                  if (pending === example.id) toPending();
                }}
              >
                <ExampleCard group={q.group} example={example} />
              </View>
            ))}
          </View>
        </KeyboardScrollView>
      </View>
    );
  };

  untrack(syncAppearance); // before the first control is created
  createEffect(syncAppearance);
  const items: NavItem[] = groups.map((g) => ({ key: `/group/${g.id}`, label: groupName(g), icon: g.icon, testID: g.id }));
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: col('bg') }}>
      <Show when={isWide}>
        <Sidebar items={[{ key: '/', label: p.title || tr('examples.title', 'Components'), icon: icons.home, testID: 'home' }, ...items]} active={router.path} onPress={(key) => (key === '/' ? router.navigate('/') : router.replace(key))} />
      </Show>
      <Pages
        tabs={[{ path: '/', page: Home }]}
        routes={[{ path: '/group/:id', page: ({ id }) => <GroupPage group={groups.find((g) => g.id === id) || groups[0]} /> }, ...settingsRoutes(game)]}
        notFound={() => <Home />}
      />
      {p.overlays !== false && <OverlayHost />}
    </View>
  );
};

