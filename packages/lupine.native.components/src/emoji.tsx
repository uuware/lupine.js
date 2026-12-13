// Emoji to choose: EmojiPicker (the categories as tabs, a search by name, the ones used lately, skin tones, emoji of the
// app's own as pictures) and pickEmoji (the same in a sheet, answers with the emoji).
import { For, Image, ScrollView, storage, Style, Text, View, ViewStyle } from 'lupine.native.core';
import { createMemo, createSignal } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { Emoji, emojiCategories, skinTones, withTone } from './emoji-data';
import { tr } from './i18n';
import { Icon } from './icons';
import { SearchInput } from './inputs';
import { openSheet } from './sheet';
import { col, theme } from './theme';
import { Str, val } from './ui';

export { emojiCategories, skinTones, withTone } from './emoji-data';
export type { Emoji, EmojiCategory } from './emoji-data';

/** an emoji of the app: a picture with a name (:party-parrot:) */
export interface CustomEmoji {
  name: string;
  uri: string;
}
export interface EmojiChoice {
  /** the emoji (with its skin tone), or :name: of a custom one */
  emoji: string;
  name: string;
  /** the address of a custom one */
  uri?: string;
}

const recentKey = 'ln-emoji-recent';
const toneKey = 'ln-emoji-tone';
const [recent, setRecent] = createSignal<string[] | null>(null);
const recentList = () => {
  if (recent() === null) {
    let list: string[] = [];
    try {
      list = JSON.parse(storage.get(recentKey) || '[]');
    } catch {}
    setRecent(Array.isArray(list) ? list : []);
  }
  return recent()!;
};
/** the emoji used lately, newest first (EmojiPicker keeps them; an app may add its own with addRecentEmoji) */
export const recentEmoji = () => recentList();
export const addRecentEmoji = (emoji: string, max = 24) => {
  const list = [emoji, ...recentList().filter((e) => e !== emoji)].slice(0, max);
  setRecent(list);
  storage.set(recentKey, JSON.stringify(list));
};
export const clearRecentEmoji = () => {
  setRecent([]);
  storage.set(recentKey, null);
};

/** all emoji by their name and words: those with all the words of the query, at most max */
export const searchEmoji = (query: string, max = 120): Emoji[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const seen = new Set<string>();
  const found: Emoji[] = [];
  for (const c of emojiCategories)
    for (const e of c.emoji) {
      if (seen.has(e.char) || !words.every((w) => e.name.includes(w))) continue;
      seen.add(e.char);
      found.push(e);
      if (found.length >= max) return found;
    }
  return found;
};

export interface EmojiPickerProps {
  onSelect: (choice: EmojiChoice) => void;
  /** the row of the ones used lately (default true) */
  recent?: boolean;
  /** the button of the skin tones (default true) */
  skinTones?: boolean;
  /** the search field (default true) */
  search?: boolean;
  /** only these categories (smileys, people, nature, food, activity, travel, objects, symbols, flags) */
  categories?: readonly string[];
  /** emoji of the app, a category of their own */
  custom?: readonly CustomEmoji[];
  customTitle?: Str;
  /** the side of an emoji (default 40) */
  size?: number;
  /** the height of the grid (default 260) */
  height?: number;
  style?: Style<ViewStyle>;
  testID?: string;
}

/**
 * Emoji in a grid, a category at a time (its tabs below), a search above: <EmojiPicker onSelect={(e) => insert(e.emoji)} />
 * testIDs: <testID>-search, -tone (the button), -tone-<0..5>, -tab-<category>, -e-<index> (the emoji shown), -title.
 */
export const EmojiPicker = (p: EmojiPickerProps) => {
  const id = p.testID ?? 'emoji';
  const size = p.size ?? 40;
  const showRecent = p.recent !== false;
  const cats = emojiCategories.filter((c) => !p.categories || p.categories.includes(c.id));
  type Tab = { id: string; name: Str; icon: string | null };
  const tabs: Tab[] = [
    ...(showRecent ? [{ id: 'recent', name: tr('ln.recentEmoji', 'Recently used'), icon: null }] : []),
    ...cats.map((c) => ({ id: c.id, name: c.name, icon: c.icon })),
    ...(p.custom?.length ? [{ id: 'custom', name: p.customTitle ?? tr('ln.customEmoji', 'Custom'), icon: null }] : []),
  ];
  const [tab, setTab] = createSignal(showRecent && recentList().length ? 'recent' : cats[0]?.id ?? 'recent');
  const [query, setQuery] = createSignal('');
  const [tone, setTone] = createSignal(Math.max(0, Math.min(5, Number(storage.get(toneKey)) || 0)));
  const [tones, setTones] = createSignal(false);
  const chooseTone = (i: number) => {
    setTone(i);
    storage.set(toneKey, String(i));
    setTones(false);
  };
  // what the grid shows: { char, name, uri? }
  type Cell = { char: string; name: string; uri?: string };
  const cells = createMemo<Cell[]>(() => {
    const q = query().trim();
    if (q) {
      const own = (p.custom ?? []).filter((c) => c.name.toLowerCase().includes(q.toLowerCase())).map((c) => ({ char: `:${c.name}:`, name: c.name, uri: c.uri }));
      return [...own, ...searchEmoji(q).map((e) => ({ char: withTone(e, tone()), name: e.name }))];
    }
    if (tab() === 'recent') return recentList().map((char) => {
      const own = p.custom?.find((c) => `:${c.name}:` === char);
      return own ? { char, name: own.name, uri: own.uri } : { char, name: '' };
    });
    if (tab() === 'custom') return (p.custom ?? []).map((c) => ({ char: `:${c.name}:`, name: c.name, uri: c.uri }));
    return (cats.find((c) => c.id === tab())?.emoji ?? []).map((e) => ({ char: withTone(e, tone()), name: e.name }));
  });
  const title = () => val(query().trim() ? tr('ln.searchResults', 'Search results') : tabs.find((t) => t.id === tab())?.name ?? '');
  const pick = (c: Cell) => {
    addRecentEmoji(c.char);
    p.onSelect({ emoji: c.char, name: c.name, uri: c.uri });
  };
  const hand = { char: '👋', name: 'hand', tone: true };
  return (
    <View testID={p.testID} style={{ gap: 8, ...p.style }}>
      {(p.search !== false || p.skinTones !== false) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {p.search !== false && <View style={{ flex: 1 }}><SearchInput testID={`${id}-search`} value={query} onChangeText={setQuery} /></View>}
          {p.skinTones !== false && (
            <View testID={`${id}-tone`} onPress={() => setTones(!tones())} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: () => (tones() ? theme().c.selected : 'transparent') }}>
              <Text style={{ fontSize: 22 }}>{() => withTone(hand, tone())}</Text>
            </View>
          )}
        </View>
      )}
      {() =>
        tones() ? (
          <View style={{ flexDirection: 'row', gap: 4, justifyContent: 'flex-end' }}>
            {skinTones.map((_, i) => (
              <View testID={`${id}-tone-${i}`} onPress={() => chooseTone(i)} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderWidth: 2, borderColor: () => (tone() === i ? theme().c.primary : 'transparent') }}>
                <Text style={{ fontSize: 20 }}>{withTone(hand, i)}</Text>
              </View>
            ))}
          </View>
        ) : null
      }
      <Text testID={`${id}-title`} style={{ fontSize: 12, fontWeight: '600', color: col('textSecondary') }}>{title}</Text>
      <ScrollView style={{ height: p.height ?? 260 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <For each={cells} fallback={<Text style={{ padding: 16, color: col('textTertiary') }}>{() => (tab() === 'recent' && !query().trim() ? tr('ln.noRecentEmoji', 'No emoji used yet') : tr('ln.empty', 'Nothing here'))}</Text>}>
            {(c, i) => (
              <View testID={`${id}-e-${i()}`} onPress={() => pick(c)} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', borderRadius: 8 }}>
                {c.uri ? <Image src={c.uri} resizeMode='contain' style={{ width: size * 0.65, height: size * 0.65 }} /> : <Text style={{ fontSize: Math.round(size * 0.6) }}>{c.char}</Text>}
              </View>
            )}
          </For>
        </View>
      </ScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: col('separator'), paddingTop: 4 }}>
        {tabs.map((t) => (
          <View
            testID={`${id}-tab-${t.id}`} onPress={() => (setQuery(''), setTab(t.id))}
            style={{ flex: 1, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: () => (tab() === t.id && !query().trim() ? theme().c.selected : 'transparent') }}
          >
            {t.icon ? <Text style={{ fontSize: 18 }}>{t.icon}</Text> : <Icon name={t.id === 'recent' ? icons.clock : icons.star} size={18} color={() => (tab() === t.id ? theme().c.primary : theme().c.textSecondary)} />}
          </View>
        ))}
      </View>
    </View>
  );
};

/** EmojiPicker in a sheet: answers with what was chosen, or null. */
export const pickEmoji = (o: Omit<EmojiPickerProps, 'onSelect'> & { title?: Str } = {}) =>
  openSheet<EmojiChoice>({
    title: o.title ?? tr('ln.emoji', 'Emoji'),
    testID: `${o.testID ?? 'emoji'}-sheet`,
    render: (close) => <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}><EmojiPicker {...o} onSelect={(c) => close(c)} /></View>,
  });
