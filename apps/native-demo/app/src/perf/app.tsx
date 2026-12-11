import { createSignal, For, onFrame, ScrollView, Show, Text, View } from 'lupine.native.core';
import { SortList, VirtualList } from 'lupine.native.components';

// How a long list, an animation and a drag feel on a phone (the tests: index.test.tsx; a real finger: FINGER lines)

export const [part, setPart] = createSignal('');
export const handles: Record<string, any> = {};
const note = { color: '#666666', fontSize: 12 };

// 300 rows in a plain scroll view
export const [rowText, setRowText] = createSignal<string[]>(Array.from({ length: 300 }, (_, i) => `row ${i}`));
/** the row with a star: a change inside a row that stays */
export const [marked, setMarked] = createSignal(-1);
const Rows = () => (
  <ScrollView testID='rows' style={{ flex: 1 }}>
    {/* the texts are the items: a changed text is a new row, the others keep theirs */}
    <For each={rowText}>
      {(t, i) => (
        <View style={{ flexDirection: 'row', padding: 10, gap: 8, borderBottomWidth: 1, borderColor: '#eeeeee' }}>
          <Text testID={`n${i()}`} style={{ width: 40, color: '#999999' }}>{() => (marked() === i() ? '★' : String(i()))}</Text>
          <Text testID={`row${i()}`}>{t}</Text>
        </View>
      )}
    </For>
  </ScrollView>
);

// 5000 rows that exist only near what is visible
export const scrolls = { events: 0, y: 0, rows: 0 };
const items = Array.from({ length: 5000 }, (_, i) => i);
const Virtual = () => (
  <VirtualList
    testID='virtual' items={items} estimatedHeight={56} style={{ flex: 1 }}
    onScroll={(e) => ((scrolls.events += 1), (scrolls.y = e.y))}
  >
    {(i: number) => {
      scrolls.rows += 1;
      return (
        <View testID={`v${i}`} style={{ height: 56, paddingHorizontal: 16, justifyContent: 'center', borderBottomWidth: 1, borderColor: '#eeeeee', backgroundColor: i % 2 ? '#ffffff' : '#fafafa' }}>
          <Text>item {i}</Text>
        </View>
      );
    }}
  </VirtualList>
);

// a box that moves every frame
export const frames = { asked: 0 };
const Moving = () => {
  const [x, setX] = createSignal(0);
  const stop = onFrame((now) => {
    frames.asked += 1;
    setX(Math.round(140 + 120 * Math.sin(now / 300)));
  });
  handles.stopFrames = stop;
  return (
    <View style={{ height: 200 }}>
      <View testID='mover' style={{ position: 'absolute', top: 60, left: x, width: 60, height: 60, borderRadius: 30, backgroundColor: '#1677ff' }} />
    </View>
  );
};

// rows that a finger puts in another order
export const [order, setOrder] = createSignal(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
const Sorting = () => (
  <SortList items={order} itemHeight={56} onChange={setOrder} testID='sort'>
    {(item: string, handle: any) => (
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, borderBottomWidth: 1, borderColor: '#eeeeee', backgroundColor: '#ffffff' }}>
        <Text style={{ flex: 1 }}>{item}</Text>
        <View ref={(h) => (handles[`grip${item}`] = h)}>{handle}</View>
      </View>
    )}
  </SortList>
);

export const App = () => (
  <View style={{ flex: 1, paddingTop: 50, backgroundColor: '#f7f7f9' }}>
    <Text style={{ ...note, padding: 8 }}>{() => `perf: ${part() || '...'}`}</Text>
    <Show when={() => part() === 'rows'}><Rows /></Show>
    <Show when={() => part() === 'virtual'}><Virtual /></Show>
    <Show when={() => part() === 'moving'}><Moving /></Show>
    <Show when={() => part() === 'sort'}><Sorting /></Show>
  </View>
);
