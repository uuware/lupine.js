import { createEffect, createMemo, createSignal, For, Show, untrack, View } from 'lupine.native.core';
import { Button, Card, col, EmptyView, Icon, IconButton, router, Screen, T, t, TextField, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { api, messageOf, Note } from '../shell/api';

/** the time of a note (ISO, UTC) in the time zone of the device */
const when = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const two = (n: number) => (n < 10 ? '0' : '') + n;
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
};

/** The notes of the signed-in user, on the server: newest first, pull down (or the button) to load them again. */
export const Notes = () => {
  const [notes, setNotes] = createSignal<Note[]>([]);
  const [more, setMore] = createSignal(false);
  const [loading, setLoading] = createSignal(false);
  const [loaded, setLoaded] = createSignal(false);
  // the message of the last load that failed (offline, an error of the server); the notes of before stay
  const [error, setError] = createSignal('');
  const [text, setText] = createSignal('');
  const [adding, setAdding] = createSignal(false);

  const load = async (older = false): Promise<void> => {
    const uid = api.user()?.id;
    if (!uid || loading()) return;
    setLoading(true);
    const list = notes();
    const answer = await api.notes(older && list.length ? list[list.length - 1].id : undefined);
    setLoading(false);
    // the session is over: signed out already (shell/api.ts), the page asks to sign in again
    if (answer.code === 'not_signed_in') {
      Toast.info(messageOf(answer));
      return;
    }
    // signed out meanwhile, or in as someone else: not these notes
    if (api.user()?.id !== uid) return api.user() ? load() : undefined;
    if (answer.status !== 'ok') {
      setError(messageOf(answer));
      return;
    }
    setNotes(older ? [...list, ...(answer.notes || [])] : answer.notes || []);
    setMore(!!answer.more);
    setLoaded(true);
    setError('');
  };
  // when someone signs in (and again for another user); signed out: nothing is left on the page
  const userId = createMemo(() => api.user()?.id ?? null);
  createEffect(() => {
    if (userId() !== null) return untrack(() => void load());
    setNotes([]);
    setMore(false);
    setLoaded(false);
    setError('');
  });

  const add = async () => {
    const value = text().trim();
    if (!value || adding()) return;
    setAdding(true);
    const answer = await api.addNote(value);
    setAdding(false);
    if (answer.status === 'ok' && answer.note) {
      setNotes([answer.note, ...notes()]);
      setText('');
    } else Toast.error(messageOf(answer));
  };
  const remove = async (n: Note) => {
    const answer = await api.deleteNote(n.id);
    // gone already: gone here, too
    if (answer.status === 'ok' || answer.code === 'note_not_found') {
      setNotes(notes().filter((x) => x.id !== n.id));
      Toast.info(t('notes.deleted', 'Note deleted'));
    } else Toast.error(messageOf(answer));
  };

  return (
    <Screen
      title={tr('notes.title', 'My notes')} onBack={() => void router.back()} testID='page-notes'
      right={<Show when={api.user}><IconButton name={icons.refreshCw} onPress={() => void load()} testID='notes-refresh' /></Show>}
      refreshing={loading} onRefresh={() => void load()}
    >
      <View style={{ padding: 16, gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
        <Show
          when={api.user}
          fallback={
            <View style={{ alignItems: 'center', padding: 32, gap: 12 }}>
              <Icon name={icons.lock} size={42} color={col('textTertiary')} />
              <T kind='subtitle' style={{ textAlign: 'center' }} testID='notes-signed-out'>{tr('notes.signInFirst', 'Sign in to keep notes on the server')}</T>
              <T kind='secondary' style={{ textAlign: 'center' }}>{tr('notes.signInText', 'They are kept with your account, so you have them on every device and on the web.')}</T>
              <Button title={tr('auth.signIn', 'Sign in')} kind='primary' onPress={() => router.push('/login')} testID='notes-signin' />
            </View>
          }
        >
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <TextField containerStyle={{ flex: 1 }} value={text} onChangeText={setText} placeholder={tr('notes.placeholder', 'Write a note…')} maxLength={2000} onSubmit={add} testID='note-input' />
            <Button title={tr('notes.add', 'Add')} kind='primary' onPress={add} loading={adding} disabled={() => !text().trim()} testID='note-add' />
          </View>
          <Show when={error}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name={icons.triangleAlert} color={col('error')} />
              <T style={{ flex: 1 }} testID='notes-error'>{error}</T>
              <Button title={tr('notes.retry', 'Try again')} size='small' onPress={() => void load()} testID='notes-retry' />
            </Card>
          </Show>
          <Show when={() => loaded() && !notes().length && !error()}>
            <EmptyView icon={icons.pencil} title={tr('notes.empty', 'No notes yet')} />
          </Show>
          <For each={notes}>
            {(n) => (
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <T testID={`note-${n.id}`}>{n.text}</T>
                  <T kind='caption'>{when(n.created_at)}</T>
                </View>
                <IconButton name={icons.trash} testID={`note-delete-${n.id}`} onPress={() => void remove(n)} />
              </Card>
            )}
          </For>
          <Show when={more}>
            <Button title={tr('notes.more', 'Older notes')} kind='ghost' block loading={loading} onPress={() => void load(true)} testID='notes-more' />
          </Show>
        </Show>
      </View>
    </Screen>
  );
};
