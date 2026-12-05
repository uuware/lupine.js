---
title: 列表
---

# 列表

| | 用于 |
| --- | --- |
| `For` | 几十行以内 |
| `List` | 很多行，高度相同 |
| `VirtualList` | 很多行，高度不同，吸顶 |
| `SectionList` | 分组，组标题吸顶 |
| `InfiniteList` | 滚动到底加载更多、下拉刷新 |
| `SortList` | 拖动排序 |
| `Swipeable` | 侧滑操作的行 |

所有列表都按对象的身份保留行：更新列表时保留没有变化的对象。

## List

```tsx
import { createSignal, List, Text } from 'lupine.native.core';

const names = Array.from({ length: 10000 }, (_, i) => ({ name: `#${i}` }));
const Names = () => {
  const [items] = createSignal(names);
  return (
    <List items={items} itemHeight={44} style={{ flex: 1 }} header={<Text>标题</Text>} empty={<Text>没有内容</Text>}>
      {(item, index) => <Text style={{ lineHeight: 44, paddingHorizontal: 16 }}>{() => `${index()} ${item.name}`}</Text>}
    </List>
  );
};
```

只有看得见的行才存在。

| 属性 | 默认值 | 含义 |
| --- | --- | --- |
| `items` | | 数组，或返回数组的 signal |
| `itemHeight` | | 每一行的高度 |
| `overscan` | 6 | 在可见区域上下各多保留几行 |
| `header` `footer` `empty` | | 行的上方、下方、没有任何行时显示的内容 |
| `children` | | `(item, index) => 行`；`index` 是 signal |

`ScrollView` 的属性同样可用（`onScroll`、`refreshing`、`onRefresh` 等）。

## VirtualList

```tsx
import { createSignal, Text, View } from 'lupine.native.core';
import { VirtualList, VirtualListHandle } from 'lupine.native.components';

interface Message { id: number; text: string; date?: string }

const Chat = () => {
  const [messages, setMessages] = createSignal<Message[]>([{ id: 1, text: '今天', date: '2026-12-06' }, { id: 2, text: '你好' }]);
  const loadOlder = () => setMessages([...messages(), { id: messages().length + 1, text: '更早的' }]); // 快到末尾时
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

## 排序与侧滑

```tsx
import { createSignal, Text, View } from 'lupine.native.core';
import { SortList, Swipeable } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Tasks = () => {
  const [tasks, setTasks] = createSignal([{ name: 'A' }, { name: 'B' }, { name: 'C' }]);
  return (
    <SortList items={tasks} onChange={setTasks} itemHeight={48}>
      {(task, handle) => (
        <Swipeable right={[{ label: '删除', icon: icons.trash, color: '#e5383b', onPress: () => setTasks(tasks().filter((t) => t !== task)) }]}>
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

更多列表组件及其属性见 [数据组件](../native-components/data)。
