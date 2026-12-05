import { createSignal, View } from 'lupine.native.core';
import { Button, ColorGrid, EmptyView, Field, router, Screen, t, TextField, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { notes } from '../shell/store';

/** the colors a note can be marked with; pressed again: none */
const COLORS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#546e7a'];

/** A new note (/edit), or one to change (/edit?id=1). */
export const NoteEdit = (p: { id?: string }) => {
  const old = p.id ? notes.get(Number(p.id)) : undefined;
  const [title, setTitle] = createSignal(old?.title ?? '');
  const [content, setContent] = createSignal(old?.content ?? '');
  const [color, setColor] = createSignal(old?.color ?? '');
  const back = () => void router.back();
  const save = () => {
    if (!title().trim()) return Toast.error(t('edit.needTitle', 'Please enter a title'));
    notes.save({ id: old?.id, title: title().trim(), content: content().trim(), color: color() });
    Toast.success(old ? t('edit.saved', 'Saved') : t('edit.added', 'Note added'));
    back();
  };
  if (p.id && !old)
    return (
      <Screen title={tr('edit.edit', 'Edit note')} onBack={back} testID='page-edit'>
        <EmptyView icon={icons.search} title={tr('detail.missing', 'This note is not there')} />
      </Screen>
    );
  return (
    <Screen
      title={old ? tr('edit.edit', 'Edit note') : tr('edit.new', 'New note')} onBack={back} padded testID='page-edit'
      right={<Button title={tr('edit.save', 'Save')} kind='ghost' size='small' onPress={save} testID='edit-save' />}
    >
      <View style={{ gap: 16, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
        <TextField label={tr('edit.title', 'Title')} value={title} onChangeText={setTitle} placeholder={tr('edit.titlePlaceholder', 'Title…')} maxLength={80} autoFocus={!old} testID='edit-title' />
        <Field label={tr('edit.color', 'Color tag')}>
          <ColorGrid value={color} onChange={(c) => setColor(c === color() ? '' : c)} colors={COLORS} size={32} testID='edit-color' />
        </Field>
        <TextField
          label={tr('edit.content', 'Note')} value={content} onChangeText={setContent} placeholder={tr('edit.contentPlaceholder', 'Write your note…')} multiline
          style={{ minHeight: 220, paddingVertical: 8 }} testID='edit-content'
        />
      </View>
    </Screen>
  );
};
