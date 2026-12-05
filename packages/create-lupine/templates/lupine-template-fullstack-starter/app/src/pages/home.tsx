import { createMemo, createSignal, For, media, Show, View } from 'lupine.native.core';
import { Button, Chips, EmptyView, Header, IconButton, router, Screen, SearchInput, T, t, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { categories, searchStories } from '../shell/stories';
import { categoryName, StoryCard } from '../shell/parts';

const PAGE = 20;

/** The stories: search, categories, a grid; more at the end, pull to refresh. */
export const Home = () => {
  const [text, setText] = createSignal('');
  const [category, setCategory] = createSignal('all');
  const [shown, setShown] = createSignal(PAGE);
  const [refreshing, setRefreshing] = createSignal(false);
  const found = createMemo(() => searchStories(text(), category()));
  const visible = createMemo(() => found().slice(0, shown()));
  // 2, 3 or 4 in a row; by css on the web, so the page of the server is right at once
  const width = media<`${number}%`>({ base: '50%', mobileAbove: '33.33%', tabletAbove: '25%' });
  const refresh = () => {
    setRefreshing(true);
    // a real app loads the list again here
    setTimeout(() => {
      setShown(PAGE);
      setRefreshing(false);
    }, 600);
  };
  return (
    <Screen
      header={<Header title={tr('app.name', 'Lupine Full-stack')} right={<IconButton name={icons.settings} onPress={() => router.push('/settings')} testID='home-settings' />} />}
      refreshing={refreshing} onRefresh={refresh} testID='page-home'
    >
      <View style={{ padding: 16, gap: 12 }}>
        <SearchInput
          value={text} placeholder={tr('home.search', 'Search titles and authors')} testID='home-search'
          onChangeText={(v) => {
            setText(v);
            setShown(PAGE);
          }}
        />
        <Chips
          options={categories.map((c) => ({ label: () => categoryName(c), value: c }))} value={category} testID='home-cat'
          onChange={(c) => {
            setCategory(c);
            setShown(PAGE);
          }}
        />
        <T kind='caption' testID='home-count'>{() => t('home.count', '{n} stories', { n: found().length })}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 }}>
          <For each={visible} fallback={<View style={{ width: '100%' }}><EmptyView icon={icons.search} title={tr('home.none', 'No stories found')} /></View>}>
            {(story) => (
              <View style={{ width, padding: 6 }}>
                <StoryCard story={story} />
              </View>
            )}
          </For>
        </View>
        <Show when={() => found().length > shown()}>
          <Button title={tr('home.more', 'Show more')} onPress={() => setShown(shown() + PAGE)} testID='home-more' />
        </Show>
      </View>
    </Screen>
  );
};
