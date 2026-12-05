import { Button, createEffect, createMemo, createSignal, For, insets, onCleanup, Platform, ScrollView, Show, Switch, Text, TextInput, View } from 'lupine.native.core';

// The same file runs on Android, iOS, macOS, Windows and the web.

const card = { backgroundColor: '#ffffff', borderRadius: 10, borderWidth: 1, borderColor: '#dddddd', padding: 12, gap: 8 };
const label = { color: '#222222' };

const Counter = () => {
  const [count, setCount] = createSignal(0);
  const double = createMemo(() => count() * 2);
  return (
    <View style={card}>
      <Text testID='count' style={{ ...label, fontSize: 20, fontWeight: 'bold', color: () => (count() > 2 ? '#c0392b' : '#222222') }}>
        Count: {count}
      </Text>
      <Text testID='double' style={label}>{() => `Double: ${double()}`}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button testID='inc' title='Add' onPress={() => setCount((c) => c + 1)} />
        <Button testID='reset' title='Reset' disabled={() => count() === 0} onPress={() => setCount(0)} />
      </View>
    </View>
  );
};

const Input = () => {
  const [name, setName] = createSignal('');
  return (
    <View style={card}>
      <TextInput
        testID='name' value={name} placeholder='Type here (shown in upper case)'
        style={{ ...label, backgroundColor: '#ffffff' }}
        onChangeText={(text) => setName(text.toUpperCase())}
      />
      <Text testID='hello' style={label}>{() => (name() ? `Hello ${name()}` : 'Hello ...')}</Text>
    </View>
  );
};

const Clock = () => {
  const [seconds, setSeconds] = createSignal(0);
  createEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    onCleanup(() => clearInterval(timer));
  });
  return <Text testID='clock' style={label}>Seconds: {seconds}</Text>;
};

const Toggle = () => {
  const [on, setOn] = createSignal(true);
  return (
    <View style={card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Switch testID='switch' value={on} onValueChange={setOn} />
        <Text style={label}>Clock</Text>
      </View>
      <Show when={on} fallback={<Text testID='off' style={label}>The clock is off</Text>}>
        <Clock />
      </Show>
    </View>
  );
};

let nextId = 1;
const newItem = () => ({ id: nextId++ });
const colors = ['#ffe8e0', '#e0f0ff', '#e6f7e0', '#f3e6ff'];

const List = () => {
  const [items, setItems] = createSignal([newItem(), newItem(), newItem()]);
  return (
    <View style={card}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button testID='add' title='Add row' onPress={() => setItems([newItem(), ...items()])} />
        <Button testID='rotate' title='First to last' onPress={() => setItems([...items().slice(1), ...items().slice(0, 1)])} />
      </View>
      <For each={items} fallback={<Text style={label}>Empty</Text>}>
        {(item, index) => (
          <View
            style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 8, borderRadius: 6, backgroundColor: colors[item.id % 4] }}
            onPress={() => setItems(items().filter((i) => i !== item))}
          >
            <Text style={label}>{() => `${index() + 1}. item ${item.id}`}</Text>
            <Text style={{ color: '#888888' }}>tap to remove</Text>
          </View>
        )}
      </For>
    </View>
  );
};

export const App = () => (
  <ScrollView style={{ flex: 1, backgroundColor: '#f2f2f5' }}>
    <View style={{ padding: 16, gap: 12, marginTop: () => insets().top, marginBottom: () => insets().bottom }}>
      <Text testID='title' style={{ fontSize: 24, fontWeight: 'bold', color: '#222222' }}>Lupine on {Platform.OS}</Text>
      <Counter />
      <Input />
      <Toggle />
      <List />
    </View>
  </ScrollView>
);
