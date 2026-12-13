import { createSignal, For, View } from 'lupine.native.core';
import { Accordion, Avatar, Button, Carousel, col, Collapse, Icon, InfiniteList, Line, SectionList, SortList, Swipeable, T, Toast, VirtualList, VirtualListHandle } from '../../index';
import type { Example } from '../types';
import * as icons from 'lupine.core/icons';

const frame = { height: 260, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: col('separator') } as const;

const Swipes = () => {
  const [items, setItems] = createSignal<readonly { id: number; name: string }[]>(['Ada Lovelace', 'Grace Hopper', 'Alan Turing'].map((name, id) => ({ id, name })));
  const [log, setLog] = createSignal('');
  return (
    <>
      <View style={{ borderRadius: 10, overflow: 'hidden' }}>
        <For each={items}>
          {(item, i) => (
            <View>
              <Swipeable
                testID={`swipe-${item.id}`} onPress={() => setLog(`press ${item.name}`)}
                left={[{ label: 'Pin', icon: icons.star, color: '#ff9500', testID: `pin-${item.id}`, onPress: () => setLog(`pin ${item.name}`) }]}
                right={[{ label: 'More', icon: icons.ellipsis, color: '#8e8e93', onPress: () => setLog('more') }, { label: 'Delete', icon: icons.trash, color: '#ff3b30', testID: `delete-${item.id}`, onPress: () => setItems(items().filter((x) => x !== item)) }]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}><Avatar name={item.name} /><T style={{ flex: 1 }}>{item.name}</T></View>
              </Swipeable>
              {() => (i() < items().length - 1 ? <Line /> : null)}
            </View>
          )}
        </For>
      </View>
      <T kind='caption' testID='swipe-value'>{() => log() || ' '}</T>
    </>
  );
};

const Sorting = () => {
  const [items, setItems] = createSignal<readonly string[]>(['Banjo', 'Viola', 'Cello', 'Double bass']);
  const [numbers, setNumbers] = createSignal<readonly number[]>(Array.from({ length: 12 }, (_, i) => i + 1));
  return (
    <>
      <View style={{ borderRadius: 10, borderWidth: 1, borderColor: col('separator') }}>
        <SortList testID='sort' items={items} onChange={setItems} itemHeight={48}>
          {(item, handle) => (
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 14 }}><T style={{ flex: 1 }}>{item}</T>{handle}</View>
          )}
        </SortList>
      </View>
      <T kind='caption' testID='sort-value'>{() => items().join(' ')}</T>
      <View style={{ borderRadius: 10, borderWidth: 1, borderColor: col('separator'), overflow: 'hidden' }}>
        <SortList testID='long' items={numbers} onChange={setNumbers} itemHeight={40} style={{ height: 130 }}>
          {(n, handle) => (
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 14 }}><T style={{ flex: 1 }}>{`Track ${n}`}</T>{handle}</View>
          )}
        </SortList>
      </View>
      <T kind='caption' testID='long-value'>{() => `first ${numbers()[0]}, 1 is number ${numbers().indexOf(1) + 1}`}</T>
    </>
  );
};

const words = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen'.split(' ');
const texts = Array.from({ length: 2000 }, (_, i) => ({ id: i, text: Array.from({ length: 3 + ((i * 7) % 40) }, (_, k) => words[(i + k) % words.length]).join(' ') }));
const Virtual = () => {
  let list: VirtualListHandle;
  return (
    <>
      <View style={frame}>
        <VirtualList testID='virtual' ref={(h) => (list = h)} items={texts} estimatedHeight={60} header={<T kind='caption' style={{ padding: 12 }}>2000 rows of any height</T>}>
          {(item) => (
            <View testID={`virtual-${item.id}`} style={{ paddingHorizontal: 12, paddingVertical: 9 }}><T>{`${item.id}. ${item.text}`}</T></View>
          )}
        </VirtualList>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button testID='virtual-go' size='small' title='Row 1000' onPress={() => list.scrollToIndex(1000, false)} />
        <Button testID='virtual-top' size='small' title='Top' onPress={() => list.scrollTo({ y: 0, animated: false })} />
      </View>
    </>
  );
};

export const letters = 'ABCDEFGH'.split('').map((letter) => ({ letter, items: Array.from({ length: 3 + (letter.charCodeAt(0) % 4) }, (_, i) => ({ name: `${letter}${'aeiou'[i % 5]}${'nrstl'[(i * 3) % 5]} ${i + 1}` })) }));
let sectionList: VirtualListHandle;
export const sectionScroll = (y: number) => sectionList.scrollTo({ y, animated: false });
const Sections = () => (
  <View style={frame}>
    <SectionList
      ref={(h) => (sectionList = h)} sections={letters} estimatedHeight={44}
      title={(s) => <View testID={`section-${s.letter}`} style={{ height: 28, justifyContent: 'center', paddingHorizontal: 12, backgroundColor: col('bgSecondary') }}><T style={{ fontSize: 14, fontWeight: '700', color: col('textSecondary') }}>{s.letter}</T></View>}
    >
      {(item: { name: string }) => <View style={{ height: 44, justifyContent: 'center', paddingHorizontal: 12 }}><T>{item.name}</T></View>}
    </SectionList>
  </View>
);

let infinite: VirtualListHandle;
export const infiniteScroll = (y: number) => infinite.scrollTo({ y, animated: false });
export const [loads, setLoads] = createSignal('');
const Infinite = () => {
  // the pages loaded since it was shown (the page of the group may be opened again by a test)
  setLoads('');
  const load = async (page: number) => {
    setLoads(`${loads()}${page} `);
    await new Promise((done) => setTimeout(done, 500));
    return Array.from({ length: page < 2 ? 12 : 5 }, (_, i) => ({ id: page * 12 + i }));
  };
  return (
    <>
      <View style={frame}>
        <InfiniteList ref={(h) => (infinite = h)} load={load} pageSize={12} estimatedHeight={44} pullToRefresh>
          {(item) => <View testID={`infinite-${item.id}`} style={{ height: 44, justifyContent: 'center', paddingHorizontal: 12 }}><T>{`Item ${item.id + 1}`}</T></View>}
        </InfiniteList>
      </View>
      <T kind='caption' testID='infinite-value'>{() => `pages: ${loads()}`}</T>
    </>
  );
};

const Slides = () => {
  const [i, setI] = createSignal(0);
  // data and renderItem, a gap between the pages, the third one first, paused by a signal
  const cards = [{ text: 'A', color: '#5856d6' }, { text: 'B', color: '#ff9500' }, { text: 'C', color: '#34c759' }, { text: 'D', color: '#ff2d55' }];
  const [j, setJ] = createSignal(2);
  const [paused, setPaused] = createSignal(true);
  const slide = (color: string, text: string) => <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundImage: `linear-gradient(135deg, ${color})` }}><T style={{ fontSize: 28, fontWeight: '700', color: '#ffffff' }}>{text}</T></View>;
  return (
    <>
      <Carousel testID='carousel' height={150} autoplay interval={3000} onChange={setI} slides={[slide('#ff7a18, #af002d', 'one'), slide('#36c2f0, #0b2a3c', 'two'), slide('#34c759, #0a5c2a', 'three')]} />
      <T kind='caption' testID='carousel-value'>{() => `slide ${i() + 1}`}</T>
      <Carousel
        testID='cards' height={130} gap={8} autoplay interval={1500} paused={paused} dotColor={col('error')} arrows={false} index={() => 2} onChange={setJ}
        style={{ borderRadius: 8 }} data={cards}
        renderItem={(c) => <View style={{ flex: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: c.color }}><T style={{ fontSize: 22, fontWeight: '700', color: '#ffffff' }}>{c.text}</T></View>}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <T kind='caption' testID='cards-value'>{() => `card ${j() + 1}`}</T>
        <Button testID='cards-pause' title={() => (paused() ? 'Go on' : 'Pause')} onPress={() => setPaused(!paused())} />
      </View>
    </>
  );
};

const Folding = () => {
  const [open, setOpen] = createSignal(false);
  return (
    <>
      <Accordion
        testID='accordion' open={[0]}
        items={[
          { title: 'What is it?', content: () => <T kind='secondary'>A framework for five platforms, with signals and without a virtual DOM.</T> },
          { title: 'How long is a section?', content: () => <T kind='secondary'>As long as its content, on any number of lines. This one has a few more words, so that it needs three of them on a phone.</T> },
          { title: 'Anything inside?', content: () => <Button title='Yes' size='small' onPress={() => Toast.info('Yes')} style={{ alignSelf: 'flex-start' }} /> },
        ]}
      />
      <View testID='collapse-toggle' onPress={() => setOpen(!open())} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Icon name={() => (open() ? icons.chevronUp : icons.chevronDown)} /><T>Collapse</T></View>
      <Collapse testID='collapse' open={open}><View style={{ height: 70, borderRadius: 8, backgroundColor: col('primaryBg') }} /></Collapse>
    </>
  );
};

export const lists: Example[] = [
  { id: 'swipeable', title: 'Swipeable', render: Swipes },
  { id: 'sortlist', title: 'SortList', render: Sorting },
  { id: 'carousel-demo', title: 'Carousel', render: Slides },
  { id: 'folding', title: 'Accordion, Collapse', render: Folding },
  { id: 'virtuallist', title: 'VirtualList', render: Virtual },
  { id: 'sectionlist', title: 'SectionList', render: Sections },
  { id: 'infinitelist', title: 'InfiniteList', render: Infinite },
];
