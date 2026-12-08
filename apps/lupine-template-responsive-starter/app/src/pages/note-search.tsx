import { createMemo, createSignal, For, insets, Show, Text, View } from 'lupine.native.core';
import { Button, Card, col, EmptyView, formatDate, IconButton, Line, router, Row, Screen, SearchInput, T, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { Note, notes, searchHistory } from '../shell/store';

/** Search the titles and texts of the notes; what was searched for is kept. */
export const NoteSearch = () => {
  const [query, setQuery] = createSignal('');
  const results = createMemo(() => notes.search(query()));
  const open = (n: Note) => {
    searchHistory.add(query());
    router.push(`/note/${n.id}`);
  };
  const header = (
    <View style={{ backgroundColor: col('header'), paddingTop: () => insets().top }}>
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 8, paddingRight: 12 }}>
        <IconButton name={icons.chevronLeft} size={24} color={col('headerText')} onPress={() => void router.back()} testID='header-back' />
        <SearchInput
          containerStyle={{ flex: 1 }} value={query} onChangeText={setQuery} onSubmit={(q) => searchHistory.add(q)} autoFocus
          placeholder={tr('search.placeholder', 'Search titles and notes…')} testID='search-input'
        />
      </View>
      <Line />
    </View>
  );
  return (
    <Screen header={header} grouped testID='page-search'>
      <Show
        when={() => !query().trim()}
        fallback={
          <View style={{ padding: 16, gap: 10, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
            <For each={results} fallback={<View testID='search-empty'><EmptyView icon={icons.search} title={tr('search.none', 'No notes found')} /></View>}>
              {(n) => (
                <Card onPress={() => open(n)} style={{ gap: 4, overflow: 'hidden', borderLeftWidth: n.color ? 6 : 0, borderLeftColor: n.color }} testID={`search-result-${n.id}`}>
                  <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '600', color: col('text') }}>{n.title}</Text>
                  <Text numberOfLines={2} style={{ fontSize: 14, color: col('textSecondary') }}>{n.content}</Text>
                  <Text style={{ fontSize: 12, color: col('textTertiary') }}>{() => formatDate(new Date(n.updatedAt), 'datetime')}</Text>
                </Card>
              )}
            </For>
          </View>
        }
      >
        <Show when={() => searchHistory.list().length > 0} fallback={<T kind='secondary' style={{ padding: 24, textAlign: 'center' }}>{tr('search.hint', 'Search the titles and the texts of your notes')}</T>}>
          <T kind='secondary' style={{ marginTop: 18, marginLeft: 32, marginBottom: 6, fontSize: 13 }}>{tr('search.history', 'Recent searches')}</T>
          <View style={{ marginHorizontal: 16, borderRadius: 12, overflow: 'hidden', backgroundColor: col('bgElevated') }}>
            {/* a few: made again when they change */}
            {() =>
              searchHistory.list().map((item, i) => [
                i > 0 && <Line style={{ marginLeft: 16 }} />,
                <Row label={item} icon={icons.clock} iconColor='#8e8e93' onPress={() => setQuery(item)} testID={`search-history-${i}`} />,
              ])
            }
          </View>
          <View style={{ alignItems: 'center', padding: 12 }}>
            <Button title={tr('search.clearHistory', 'Clear history')} kind='ghost' size='small' onPress={searchHistory.clear} testID='search-clear-history' />
          </View>
        </Show>
      </Show>
    </Screen>
  );
};
