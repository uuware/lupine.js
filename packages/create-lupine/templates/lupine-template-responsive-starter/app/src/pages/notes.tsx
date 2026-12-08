import { Child, Show, Text, View } from 'lupine.native.core';
import { col, EmptyView, Fab, formatDate, Header, IconButton, MessageBox, router, SortList, Swipeable, t, theme, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { MenuButton } from '../shell/menu';
import { Note, notes } from '../shell/store';

/** the height of a row: SortList needs one height */
const ROW = 96;

const newNote = () => router.push('/edit');

export const confirmDelete = async (note: Note) => {
  if (!(await MessageBox.confirm({ title: note.title, message: t('notes.confirmDelete', 'Delete this note?'), okText: t('ln.delete', 'Delete'), destructive: true }))) return false;
  notes.remove(note.id);
  Toast.info(t('notes.deleted', 'Note deleted'));
  return true;
};

/** A note: tap it to read it, push it to the left to edit or delete it, drag it by its handle to move it. */
const NoteRow = (p: { note: Note; handle: Child }) => {
  const { note } = p;
  return (
    <View style={{ height: ROW, paddingHorizontal: 12, paddingTop: 10 }}>
      <View style={{ flex: 1, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: () => theme().c[theme().mode === 'dark' ? 'bgElevated' : 'separator'] }}>
        <Swipeable
          testID={`note-${note.id}`} onPress={() => router.push(`/note/${note.id}`)}
          right={[
            { label: tr('notes.edit', 'Edit'), icon: icons.pencil, color: '#1677ff', onPress: () => router.push('/edit', { id: note.id }), testID: `note-edit-${note.id}` },
            { label: tr('ln.delete', 'Delete'), icon: icons.trash, color: '#e5383b', onPress: () => void confirmDelete(note), testID: `note-delete-${note.id}` },
          ]}
        >
          <View style={{ height: ROW - 12, flexDirection: 'row' }}>
            <View style={{ width: 6, backgroundColor: note.color || 'transparent' }} />
            <View style={{ flex: 1, paddingLeft: 12, justifyContent: 'center', gap: 3 }}>
              <Text numberOfLines={1} testID={`note-title-${note.id}`} style={{ fontSize: 16, fontWeight: '600', color: col('text') }}>{note.title}</Text>
              <Text numberOfLines={1} style={{ fontSize: 14, color: col('textSecondary') }}>{note.content.replace(/\s+/g, ' ')}</Text>
              <Text style={{ fontSize: 12, color: col('textTertiary') }}>{() => formatDate(new Date(note.updatedAt), 'datetime')}</Text>
            </View>
            {p.handle}
          </View>
        </Swipeable>
      </View>
    </View>
  );
};

/** The first tab: the notes kept on the device. */
export const Notes = () => (
  <View testID='page-notes' style={{ flex: 1, backgroundColor: col('bgSecondary') }}>
    <Header
      title={tr('nav.notes', 'Notes')} left={<MenuButton />}
      right={<IconButton name={icons.search} color={col('headerText')} onPress={() => router.push('/search')} testID='notes-search' />}
    />
    <Show
      when={() => notes.list().length > 0}
      fallback={
        <View testID='notes-empty' style={{ flex: 1, justifyContent: 'center' }}>
          <EmptyView icon={icons.pencil} title={tr('notes.empty', 'No notes yet')} action={tr('notes.new', 'New note')} onAction={newNote} />
        </View>
      }
    >
      <View style={{ flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        {/* space: the last one can be scrolled above the button */}
        <SortList items={notes.list} onChange={notes.reorder} itemHeight={ROW} space={96} style={{ flex: 1 }} testID='notes-list'>
          {(note, handle) => <NoteRow note={note} handle={handle} />}
        </SortList>
      </View>
    </Show>
    <Fab icon={icons.plus} onPress={newNote} testID='note-add' />
  </View>
);
