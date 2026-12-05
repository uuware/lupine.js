---
title: Lists
---

# Lists

| | For |
| --- | --- |
| `For` | some dozens of rows |
| `List` | many rows of one height |
| `VirtualList` | many rows of any height, sticky rows |
| `SectionList` | groups with sticky titles |
| `InfiniteList` | more is loaded at the end; pull to refresh |
| `SortList` | rows that are dragged into order |
| `Swipeable` | rows with actions at the side |

All of them keep rows by the identity of their items: when you update a list, keep the objects that haven't changed.

## List

```tsx
import { createSignal, List, Text } from 'lupine.native.core';

const names = Array.from({ length: 10000 }, (_, i) => ({ name: `#${i}` }));
const Names = () => {
  const [items] = createSignal(names);
  return (
    <List items={items} itemHeight={44} style={{ flex: 1 }} header={<Text>Header</Text>} empty={<Text>Nothing here</Text>}>
      {(item, index) => <Text style={{ lineHeight: 44, paddingHorizontal: 16 }}>{() => `${index()} ${item.name}`}</Text>}
    </List>
  );
};
```

Only the visible rows exist.

| Prop | Default | Meaning |
| --- | --- | --- |
| `items` | | an array or a signal of one |
| `itemHeight` | | height of every row |
| `overscan` | 6 | rows kept above and below what is visible |
| `header` `footer` `empty` | | above the rows, below them, instead of them when there are none |
| `children` | | `(item, index) => row`; `index` is a signal |

The props of `ScrollView` work, too (`onScroll`, `refreshing`, `onRefresh` ...).

## VirtualList

```tsx
import { createSignal, Text, View } from 'lupine.native.core';
import { VirtualList, VirtualListHandle } from 'lupine.native.components';

interface Message { id: number; text: string; date?: string }

const Chat = () => {
  const [messages, setMessages] = createSignal<Message[]>([{ id: 1, text: 'Today', date: '2026-12-06' }, { id: 2, text: 'Hello' }]);
  const loadOlder = () => setMessages([...messages(), { id: messages().length + 1, text: 'older' }]); // near the end
  let list: VirtualListHandle;
  return (
    <VirtualList items={messages} keyOf={(m) => m.id} estimatedHeight={60} sticky={(m) => !!m.date} onEnd={loadOlder} ref={(h) => (list = h)} style={{ flex: 1 }}>
      {(m) => (
        <View style={{ padding: 12 }}>
          <Text onPress={() => list.scrollToIndex(0, true)}>{m.text}</Text>
        </View>
      )}
    </VirtualList>
  );
};
```

## SectionList

```tsx
import { Text } from 'lupine.native.core';
import { SectionList, T } from 'lupine.native.components';

const sections = [
  { name: 'A', items: ['Ada', 'Alan'] },
  { name: 'B', items: ['Barbara'] },
];
const Contacts = () => (
  <SectionList sections={sections} title={(s) => <T kind='caption'>{s.name}</T>} style={{ flex: 1 }}>
    {(name: string) => <Text style={{ padding: 12 }}>{name}</Text>}
  </SectionList>
);
```

## InfiniteList

```tsx
import { Text } from 'lupine.native.core';
import { InfiniteList } from 'lupine.native.components';

interface Post { title: string }
const load = async (page: number): Promise<Post[]> => (await fetch(`https://example.com/posts?page=${page}`)).json();
const Posts = () => (
  <InfiniteList load={load} pageSize={20} pullToRefresh style={{ flex: 1 }}>
    {(post) => <Text style={{ padding: 16 }}>{post.title}</Text>}
  </InfiniteList>
);
```

## Sorting and swiping

```tsx
import { createSignal, Text, View } from 'lupine.native.core';
import { SortList, Swipeable } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Tasks = () => {
  const [tasks, setTasks] = createSignal([{ name: 'A' }, { name: 'B' }, { name: 'C' }]);
  return (
    <SortList items={tasks} onChange={setTasks} itemHeight={48}>
      {(task, handle) => (
        <Swipeable right={[{ label: 'Delete', icon: icons.trash, color: '#e5383b', onPress: () => setTasks(tasks().filter((t) => t !== task)) }]}>
          <View style={{ height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, backgroundColor: '#ffffff' }}>
            <Text style={{ flex: 1 }}>{task.name}</Text>
            {handle}
          </View>
        </Swipeable>
      )}
    </SortList>
  );
};
```

More list components and their props: [Data components](../native-components/data).
