// The letters at the side of a long list (contacts): IndexBar, and IndexedList (a SectionList with one). Pressing a
// letter or moving the finger over the letters goes to that part of the list; a bubble shows the letter meanwhile.
import { Child, haptics, MaybeSignal, Style, Text, TouchEvent, View, ViewStyle } from 'lupine.native.core';
import { createEffect, createMemo, createSignal, onCleanup } from 'lupine.core';
import { SectionList, VirtualListHandle, VirtualListProps } from './lists';
import { col, theme } from './theme';
import { Color, val } from './ui';

type Box = Style<ViewStyle>;

// ---- what can be worked out without views

/** A part of an indexed list: its letter (or any short key), a title if not the key, its items. */
export interface IndexSection<T> {
  key: string;
  title?: string;
  items: readonly T[];
}

/** The first letter of a name as a key: A to Z without accents (É is E); '#' for anything else. */
export const firstLetter = (name: string): string => {
  const c = (name.trim()[0] || '').normalize('NFD')[0]?.toUpperCase() || '';
  return c >= 'A' && c <= 'Z' ? c : '#';
};

/** Items in parts by the first letter of their names, A to Z and then '#', each part in the order of the names. */
export const groupByLetter = <T,>(items: readonly T[], nameOf: (item: T) => string, keyOf: (name: string) => string = firstLetter): IndexSection<T>[] => {
  const parts = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(nameOf(item));
    (parts.get(key) || parts.set(key, []).get(key)!).push(item);
  }
  const order = (a: string, b: string) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b));
  return [...parts.keys()].sort(order).map((key) => ({ key, items: parts.get(key)!.sort((a, b) => nameOf(a).localeCompare(nameOf(b))) }));
};

/** Where each part starts, with rows of one height and titles of another; the last number is the height of all. */
export const sectionTops = (sizes: readonly number[], itemHeight: number, titleHeight: number): number[] => {
  const tops = [0];
  for (const n of sizes) tops.push(tops[tops.length - 1] + titleHeight + n * itemHeight);
  return tops;
};

/** The part at y (the one whose top is the last at or above it). */
export const sectionAt = (tops: readonly number[], y: number): number => {
  let lo = 0;
  let hi = Math.max(0, tops.length - 2);
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (tops[mid] <= y) lo = mid;
    else hi = mid - 1;
  }
  return lo;
};

/** The row of the title of a part among all rows of a SectionList (a title is a row, too). */
export const sectionRow = (sizes: readonly number[], index: number): number => {
  let row = 0;
  for (let i = 0; i < index && i < sizes.length; i++) row += sizes[i] + 1;
  return row;
};

/** The letter at y of count letters of a height. */
export const letterAt = (y: number, letterHeight: number, count: number): number => Math.max(0, Math.min(count - 1, Math.floor(y / letterHeight)));

// ---- the bar

export interface IndexBarProps {
  letters: MaybeSignal<readonly string[]>;
  /** the letter of the part that is shown: it is marked */
  current?: MaybeSignal<string | undefined>;
  /** a letter was pressed, or the finger has come to another one */
  onSelect: (letter: string, index: number) => void;
  /** a big bubble with the letter beside the finger, default true */
  bubble?: boolean;
  /** the height of a letter at most, default 16; less when there isn't room for all */
  letterHeight?: number;
  /** of the mark of the current letter and the bubble (default primary) */
  color?: Color;
  style?: Box;
  testID?: string;
}

/**
 * Letters one above the other, to go to a part of a list: <IndexBar letters={['A', 'B']} current={now} onSelect={go} />.
 * It is as high as its letters, or as it is made (top: 0, bottom: 0): then the letters are in the middle of it.
 * testIDs: <id>-<letter>, <id>-bubble, <id>-bubble-text.
 */
export const IndexBar = (p: IndexBarProps) => {
  const letters = () => val(p.letters);
  const most = p.letterHeight ?? 16;
  const [height, setHeight] = createSignal(0);
  const size = createMemo(() => (height() > 0 ? Math.min(most, height() / Math.max(1, letters().length)) : most));
  const offset = () => Math.max(0, (height() - size() * letters().length) / 2);
  const [picked, setPicked] = createSignal(-1);
  const [touching, setTouching] = createSignal(false);
  const [flash, setFlash] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let touched = 0; // when the last touch ended: a press of a letter right after it belongs to the touch
  onCleanup(() => clearTimeout(timer));
  const color = () => (p.color ? val(p.color) : theme().c.primary);

  const select = (i: number, feel: boolean) => {
    const list = letters();
    if (!list.length) return;
    const changed = i !== picked();
    setPicked(i);
    if (changed && feel) haptics('selection');
    if (changed || !feel) p.onSelect(list[i], i);
  };
  const at = (y: number) => letterAt(y - offset(), size(), letters().length);
  const onTouch = (e: TouchEvent) => {
    if (e.type === 'start') {
      setTouching(true);
      setPicked(-1);
      select(at(e.point.y), true);
    } else if (e.type === 'move') {
      if (touching()) select(at(e.point.y), true);
    } else {
      setTouching(false);
      touched = Date.now();
    }
  };
  // a press without a touch (a click, a test): the bubble for a moment
  const press = (i: number) => {
    if (touching() || Date.now() - touched < 400) return;
    select(i, false);
    setFlash(true);
    clearTimeout(timer);
    timer = setTimeout(() => setFlash(false), 600);
  };
  const isCurrent = (letter: string, i: number) => (touching() ? picked() === i : val(p.current) === letter);
  const bubbleShown = createMemo(() => (p.bubble ?? true) && (touching() || flash()) && picked() >= 0 && picked() < letters().length);

  return (
    <View
      testID={p.testID} grabTouches onTouch={onTouch} onLayout={(l) => setHeight(l.height)}
      style={{ width: 22, alignItems: 'center', justifyContent: 'center', ...p.style }}
    >
      {() =>
        letters().map((letter, i) => (
          <View
            testID={p.testID && `${p.testID}-${letter}`} feedback={false} onPress={() => press(i)}
            style={{ width: 22, height: size, alignItems: 'center', justifyContent: 'center' }}
          >
            <View style={{ width: () => Math.min(18, size() + 2), height: () => Math.min(18, size() + 2), borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: () => (isCurrent(letter, i) ? color() : 'transparent') }}>
              <Text style={{ fontSize: () => Math.min(11, Math.max(7, size() - 4)), fontWeight: '600', color: () => (isCurrent(letter, i) ? '#ffffff' : theme().c.textSecondary) }}>{letter}</Text>
            </View>
          </View>
        ))
      }
      {() =>
        bubbleShown() ? (
          <View
            testID={p.testID && `${p.testID}-bubble`} pointerEvents='none'
            style={{
              position: 'absolute', right: 34, top: () => offset() + picked() * size() + size() / 2 - 26, width: 52, height: 52, borderRadius: 26,
              alignItems: 'center', justifyContent: 'center', backgroundColor: color, boxShadow: '0 2px 10px rgba(0,0,0,0.25)',
            }}
          >
            <Text testID={p.testID && `${p.testID}-bubble-text`} style={{ fontSize: 24, fontWeight: '700', color: '#ffffff' }}>{() => letters()[picked()]}</Text>
          </View>
        ) : null
      }
    </View>
  );
};

// ---- a list with the bar

export interface IndexedListHandle {
  /** shows the part with this key at the top */
  scrollToSection(key: string): void;
  scrollTo(p: { y: number; animated?: boolean }): void;
}
export interface IndexedListProps<T> extends Omit<VirtualListProps<any>, 'items' | 'children' | 'sticky' | 'estimatedHeight' | 'ref' | 'keyOf'> {
  sections: MaybeSignal<readonly IndexSection<T>[]>;
  /** the height of every row: the bar knows from it where the parts are */
  itemHeight: number;
  /** of the titles, default 28 */
  titleHeight?: number;
  /** the title of a part, if not the key on a grey line */
  title?: (section: IndexSection<T>) => Child;
  children: (item: T, section: IndexSection<T>) => Child;
  /** false: without the bar */
  indexBar?: boolean;
  /** the part at the top has changed */
  onSection?: (key: string) => void;
  ref?: (handle: IndexedListHandle) => void;
}

/**
 * A SectionList of rows of one height with an IndexBar at the right: the bar marks the part that is shown, and goes to a
 * part when a letter is pressed or the finger moves over the letters.
 *   <IndexedList sections={groupByLetter(people, (x) => x.name)} itemHeight={48}>{(person) => <Row label={person.name} />}</IndexedList>
 * testIDs: <id> (the list), <id>-title-<key>, <id>-bar (the IndexBar: <id>-bar-<key>, <id>-bar-bubble).
 */
export const IndexedList = <T,>(p: IndexedListProps<T>) => {
  const { sections, itemHeight, titleHeight = 28, title, children, indexBar = true, onSection, ref, header, onScroll, style, testID, ...rest } = p;
  const render = (Array.isArray(children) ? children[0] : children) as typeof children;
  const all = () => val(sections);
  const sizes = createMemo(() => all().map((s) => s.items.length));
  const tops = createMemo(() => sectionTops(sizes(), itemHeight, titleHeight));
  const keys = createMemo(() => all().map((s) => s.key));
  const [view, setView] = createSignal({ y: 0, end: false });
  const [top, setTop] = createSignal(0); // the height of the header
  // at the end of the list a part near it may not reach the top: the one chosen is the current one then
  const [chosen, setChosen] = createSignal<string | null>(null);
  const current = createMemo(() => {
    const v = view();
    const c = chosen();
    if (c && v.end && keys().includes(c)) return c;
    return keys()[sectionAt(tops(), v.y - top() + 1)];
  });
  let last: string | undefined;
  createEffect(() => {
    const key = current();
    if (key !== undefined && key !== last) {
      last = key;
      onSection?.(key);
    }
  });
  let list: VirtualListHandle;
  const go = (key: string) => {
    const i = keys().indexOf(key);
    if (i < 0) return;
    setChosen(key);
    list.scrollToIndex(sectionRow(sizes(), i), false);
  };
  ref?.({ scrollToSection: go, scrollTo: (o) => list.scrollTo(o) });

  const defaultTitle = (s: IndexSection<T>) => (
    <View style={{ height: titleHeight, justifyContent: 'center', paddingHorizontal: 16, backgroundColor: col('bgSecondary') }}>
      <Text style={{ fontSize: 13, fontWeight: '700', color: col('textSecondary') }}>{s.title ?? s.key}</Text>
    </View>
  );
  return (
    <View style={[{ flex: 1, overflow: 'hidden' }, style as Box]}>
      <SectionList
        {...rest} testID={testID} sections={sections} estimatedHeight={itemHeight} ref={(h) => (list = h)}
        header={header === undefined ? undefined : <View onLayout={(l) => setTop(l.height)}>{header}</View>}
        onScroll={(s) => {
          setView({ y: s.y, end: s.y >= s.contentHeight - s.height - 1 });
          if (!view().end) setChosen(null);
          onScroll?.(s);
        }}
        title={(s: IndexSection<T>) => <View testID={testID && `${testID}-title-${s.key}`} style={{ height: titleHeight, overflow: 'hidden' }}>{(title ?? defaultTitle)(s)}</View>}
      >
        {(item: T, s: IndexSection<T>) => <View style={{ height: itemHeight, overflow: 'hidden' }}>{render(item, s)}</View>}
      </SectionList>
      {indexBar && (
        <View pointerEvents='box-none' style={{ position: 'absolute', top: 8, bottom: 8, right: 2 }}>
          <IndexBar testID={testID && `${testID}-bar`} letters={keys} current={current} onSelect={go} style={{ flex: 1 }} />
        </View>
      )}
    </View>
  );
};
