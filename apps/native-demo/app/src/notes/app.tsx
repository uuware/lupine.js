import { Button, createSignal, For, insets, onMount, ScrollView, Show, Text, TextInput, View } from 'lupine.native.core';
import { Note, notesApi, serverAddress, setServerAddress } from './api';

// Notes on the server: the API of apps/native-demo/api, the same on every platform.

const card = { backgroundColor: '#ffffff', borderRadius: 10, borderWidth: 1, borderColor: '#dddddd', padding: 12, gap: 8 };
const label = { color: '#222222' };
const small = { fontSize: 12, color: '#777777' };

export const App = () => {
  const [notes, setNotes] = createSignal<Note[]>([]);
  const [text, setText] = createSignal('');
  const [error, setError] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const [server, setServer] = createSignal(serverAddress());

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await job();
    } catch (e) {
      setError(`${serverAddress() || 'this server'}: ${(e as Error).message || e}`);
    } finally {
      setBusy(false);
    }
  };
  const load = () =>
    run(async () => {
      setNotes(await notesApi.list());
    });
  const add = () =>
    run(async () => {
      const note = await notesApi.add(text().trim());
      setNotes([note, ...notes()]);
      setText('');
    });
  const remove = (id: number) =>
    run(async () => {
      await notesApi.remove(id);
      setNotes(notes().filter((n) => n.id !== id));
    });
  onMount(load);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#f0f0f3' }}>
      <View style={{ padding: 16, paddingTop: () => insets().top + 16, paddingBottom: () => insets().bottom + 64, gap: 12 }}>
        <Text style={{ fontSize: 22, fontWeight: 'bold', color: '#222222' }}>Notes</Text>
        <View style={card}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput testID='note-text' value={text} onChangeText={setText} onSubmit={add} placeholder='A note' style={{ ...label, flex: 1, backgroundColor: '#ffffff' }} />
            <Button testID='note-add' title='Add' disabled={() => busy() || !text().trim()} onPress={add} />
          </View>
          <Show when={error}>
            <Text testID='note-error' style={{ color: '#c0392b' }}>{error}</Text>
          </Show>
        </View>
        <For each={notes} fallback={<Text style={small}>{() => (busy() ? 'Loading ...' : 'No notes yet')}</Text>}>
          {(n, index) => (
            <View style={{ ...card, flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text testID={index() === 0 ? 'note-first' : undefined} style={label}>{n.text}</Text>
                <Text style={small}>{n.created_at}</Text>
              </View>
              <Button testID={index() === 0 ? 'note-delete' : undefined} title='Delete' disabled={busy} onPress={() => remove(n.id)} />
            </View>
          )}
        </For>
        <View style={card}>
          <Text style={small}>Server (empty: this page's own)</Text>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput testID='note-server' value={server} onChangeText={setServer} placeholder='http://...' style={{ ...label, flex: 1, backgroundColor: '#ffffff' }} />
            <Button
              testID='note-server-save'
              title='Use'
              onPress={() => {
                setServerAddress(server());
                setServer(serverAddress());
                load();
              }}
            />
          </View>
        </View>
      </View>
    </ScrollView>
  );
};
