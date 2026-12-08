import { Show, Text, View } from 'lupine.native.core';
import { col, EmptyView, formatDate, IconButton, router, Screen, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { notes } from '../shell/store';
import { confirmDelete } from './notes';

/** A note to read (/note/1), with buttons to edit and delete it. */
export const NoteDetail = (p: { id: string }) => {
  const note = () => notes.get(Number(p.id));
  const remove = async () => {
    const n = note();
    if (n && (await confirmDelete(n))) router.back();
  };
  return (
    <Screen
      title={tr('detail.title', 'Details')} onBack={() => void router.back()} padded testID='page-detail'
      right={
        <Show when={note}>
          <View style={{ flexDirection: 'row' }}>
            <IconButton name={icons.pencil} color={col('headerText')} onPress={() => router.push('/edit', { id: p.id })} testID='detail-edit' />
            <IconButton name={icons.trash} color={col('error')} onPress={remove} testID='detail-delete' />
          </View>
        </Show>
      }
    >
      <Show when={note} fallback={<EmptyView icon={icons.search} title={tr('detail.missing', 'This note is not there')} />}>
        {() => {
          const n = note()!;
          return (
            <View style={{ gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
              <Text testID='detail-title' selectable style={{ fontSize: 24, fontWeight: '700', color: col('text') }}>{n.title}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: col('separator') }}>
                {n.color && <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: n.color }} />}
                <Text style={{ fontSize: 13, color: col('textSecondary') }}>{() => formatDate(new Date(n.updatedAt), 'datetime')}</Text>
              </View>
              <Text testID='detail-content' selectable style={{ fontSize: 16, lineHeight: 26, color: col('text') }}>{n.content}</Text>
            </View>
          );
        }}
      </Show>
    </Screen>
  );
};
