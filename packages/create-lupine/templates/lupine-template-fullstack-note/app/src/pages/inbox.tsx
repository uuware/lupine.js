import { createMemo, createSignal, For, insets, ScrollView, Show, Text, View } from 'lupine.native.core';
import { Avatar, col, EmptyView, Header, IconButton, Line, t, Toast, tr } from 'lupine.native.components';
import { MESSAGES } from '../shell/data';
import * as icons from 'lupine.core/icons';

const [items, setItems] = createSignal(MESSAGES);
export const unread = createMemo(() => items().filter((m) => m.unread).length);

export const Inbox = () => {
  const [refreshing, setRefreshing] = createSignal(false);
  const refresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 800);
  };
  const markRead = () => {
    setItems((l) => l.map((m) => (m.unread ? { ...m, unread: false } : m)));
    Toast.success(t('inbox.markRead', 'Mark all as read'));
  };
  return (
    <View testID='page-inbox' style={{ flex: 1, backgroundColor: col('bg') }}>
      <Header title={tr('nav.inbox', 'Inbox')} right={<IconButton name={icons.check} onPress={markRead} testID='mark-read' />} />
      <Show when={() => unread() > 0}>
        <Text testID='unread' style={{ paddingHorizontal: 16, paddingTop: 10, color: col('textSecondary') }}>{() => t('inbox.unread', '{n} unread', { n: unread() })}</Text>
      </Show>
      <ScrollView style={{ flex: 1 }} refreshing={refreshing} onRefresh={refresh}>
        <View style={{ paddingBottom: () => insets().bottom }}>
          <For each={items} fallback={<EmptyView title={tr('inbox.empty', 'You are all caught up')} />}>
            {(m) => (
              <View>
                <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
                  <Avatar name={m.from} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: 16, fontWeight: m.unread ? '700' : 'normal', color: col('text') }}>{m.from}</Text>
                      <Text style={{ fontSize: 12, color: col('textTertiary') }}>{m.when}</Text>
                    </View>
                    <Text numberOfLines={2} style={{ fontSize: 14, color: col('textSecondary') }}>{m.text}</Text>
                  </View>
                  {m.unread && <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 8, backgroundColor: col('primary') }} />}
                </View>
                <Line />
              </View>
            )}
          </For>
        </View>
      </ScrollView>
    </View>
  );
};
