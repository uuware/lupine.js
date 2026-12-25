// The structure of a page: dividers, columns of different heights (Masonry), a scroll view whose edges fade, headers
// that stick at the top, a table of contents, a grid of pictures, parts that are made when they come near the window,
// a row that shows what fits and "+N".
import { Child, For, Handle, MaybeSignal, ScrollView, ScrollViewProps, Style, Text, TextStyle, View, ViewStyle, windowInfo } from 'lupine.native.core';
import { Accessor, createEffect, createMemo, createSignal, hexToRgb, onCleanup, untrack } from 'lupine.core';
import { LazyRoot, lazyPictures, nearRoot, Picture } from './picture';
import { col, theme } from './theme';
import { Color, Line, Str, val } from './ui';

type Box = Style<ViewStyle>;
const list = (child: Child): Child[] => (Array.isArray(child) ? child.flatMap(list) : child === null || child === undefined || typeof child === 'boolean' ? [] : [child]);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// ---- pure logic (structure.test.ts)

/** Each in the shortest column (the left one of equal ones): where it is, and the height of all. */
export const masonryLayout = (heights: readonly number[], columns: number, columnWidth: number, gap: number) => {
  const bottoms = new Array(Math.max(1, columns)).fill(0);
  const x: number[] = [];
  const y: number[] = [];
  for (const h of heights) {
    let c = 0;
    for (let i = 1; i < bottoms.length; i++) if (bottoms[i] < bottoms[c] - 0.5) c = i;
    x.push(c * (columnWidth + gap));
    y.push(bottoms[c]);
    bottoms[c] += h + gap;
  }
  return { x, y, height: Math.max(0, Math.max(...bottoms) - gap) };
};

/** How strong the fades at the start and at the end of a scroll view are (0 to 1): fade px from the edge. */
export const scrollEdges = (offset: number, size: number, content: number, fade: number): [number, number] => [
  clamp01(offset / fade),
  clamp01((content - size - offset) / fade),
];

/** The header that sticks (the last one scrolled past, or -1) and how far the next one pushes it up (<= 0). */
export const stickyAt = (tops: readonly number[], heights: readonly number[], y: number) => {
  let index = -1;
  for (let i = 0; i < tops.length; i++) if (tops[i] < y) index = i;
  const push = index >= 0 && index + 1 < tops.length ? Math.min(0, tops[index + 1] - y - heights[index]) : 0;
  return { index, push };
};

/** The part of the page one is in: the last whose top is above y + offset; at the end the last one; -1 before the first. */
export const activeAnchor = (tops: readonly number[], y: number, height: number, content: number, offset = 0) => {
  if (!tops.length) return -1;
  if (content > height && y > 0 && y + height >= content - 2) return tops.length - 1;
  let index = -1;
  for (let i = 0; i < tops.length; i++) if (tops[i] <= y + offset + 1) index = i;
  return index;
};

/** How many of the items fit in room px, with gap px between them and, if not all fit, a "+N" moreWidth px wide. */
export const overflowCount = (widths: readonly number[], room: number, gap: number, moreWidth: number) => {
  const all = widths.reduce((sum, w, i) => sum + w + (i ? gap : 0), 0);
  if (all <= room + 0.5) return widths.length;
  let used = moreWidth;
  let n = 0;
  while (n < widths.length && used + widths[n] + gap <= room + 0.5) used += widths[n++] + gap;
  return n;
};

// ---- Divider

export interface DividerProps {
  /** a text in the line (or children) */
  text?: Str;
  /** where the text is, default center */
  align?: 'center' | 'left' | 'right';
  /** a line between things beside each other (as high as their row) */
  vertical?: boolean;
  dashed?: boolean;
  color?: Color;
  thickness?: number;
  /** the space around it: above and below (beside it when vertical), default 12 (8) */
  spacing?: number;
  style?: Box;
  textStyle?: Style<TextStyle>;
  testID?: string;
  children?: Child;
}
/** A line between parts: <Divider />, <Divider text='or' />, <Divider text='Details' align='left' dashed />, <Divider vertical />. testIDs: <id>, <id>-text. */
export const Divider = (p: DividerProps) => {
  const space = p.spacing ?? (p.vertical ? 8 : 12);
  const line = (style: Box, testID?: string) => <Line testID={testID} vertical={p.vertical} dashed={p.dashed} color={p.color} thickness={p.thickness} style={style} />;
  if (p.vertical) return line({ marginHorizontal: space, marginVertical: 2, ...p.style }, p.testID);
  const label =
    p.children ?? (p.text !== undefined ? <Text testID={p.testID && `${p.testID}-text`} numberOfLines={1} style={{ fontSize: 14, color: col('textSecondary'), ...p.textStyle }}>{p.text}</Text> : undefined);
  if (label === undefined) return line({ marginVertical: space, ...p.style }, p.testID);
  const align = p.align ?? 'center';
  return (
    <View testID={p.testID} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: space, ...p.style }}>
      {line(align === 'left' ? { width: 20 } : { flex: 1 })}
      {label}
      {line(align === 'right' ? { width: 20 } : { flex: 1 })}
    </View>
  );
};

// ---- Masonry

export interface MasonryProps<T> {
  /** what is shown, with render; or children */
  items?: MaybeSignal<readonly T[]>;
  render?: (item: T, index: Accessor<number>) => Child;
  children?: Child;
  /** a number, or as many as fit columns of minWidth (default 150) */
  columns?: MaybeSignal<number>;
  minWidth?: number;
  /** between the columns and the items, default 10 */
  gap?: number;
  style?: Box;
  testID?: string;
}
/**
 * Columns of items of different heights (a waterfall): each goes into the shortest column. The items are measured;
 * the items of items are told apart by themselves (no two equal ones). testIDs: <id>, <id>-<index>.
 */
export const Masonry = <T,>(p: MasonryProps<T>) => {
  const gap = p.gap ?? 10;
  const [width, setWidth] = createSignal(0);
  const columns = createMemo(() => Math.max(1, Math.floor(p.columns !== undefined ? val(p.columns) : (width() + gap) / ((p.minWidth ?? 150) + gap))));
  // a little less: the width is rounded to pixels
  const columnWidth = createMemo(() => Math.max(0, (width() - 0.5 - gap * (columns() - 1)) / columns()));
  const kids = list(p.children);
  const keys = (): readonly unknown[] => (p.items ? val(p.items) : kids.map((_, i) => i));
  const heights = new Map<unknown, number>();
  const [measured, setMeasured] = createSignal(0);
  const place = createMemo(() => (measured(), masonryLayout(keys().map((k) => heights.get(k) ?? 0), columns(), columnWidth(), gap)));
  return (
    <View testID={p.testID} onLayout={(l) => setWidth(l.width)} style={{ height: () => place().height, ...p.style }}>
      <For each={keys}>
        {(key: unknown, i: Accessor<number>) => (
          <View
            testID={p.testID && `${p.testID}-${untrack(i)}`}
            onLayout={(l) => {
              if (heights.get(key) === l.height) return;
              heights.set(key, l.height);
              setMeasured(measured() + 1);
            }}
            style={{ position: 'absolute', width: columnWidth, left: () => place().x[i()] ?? 0, top: () => place().y[i()] ?? 0, opacity: () => (measured() && width() && heights.has(key) ? 1 : 0) }}
          >
            {p.items ? p.render!(key as T, i) : kids[key as number]}
          </View>
        )}
      </For>
    </View>
  );
};

// ---- ScrollShadow

const transparent = (color: string) => {
  const { r, g, b } = hexToRgb(color);
  return `rgba(${r}, ${g}, ${b}, 0)`;
};

/**
 * A ScrollView whose edges fade where there is more to scroll to (top and bottom, or left and right when horizontal).
 * size: of the fade (default 28); color: of what is behind it (default the background of the theme). It needs a bounded
 * height (style height or flex), as a ScrollView. testIDs: <id>, <id>-scroll, <id>-start, <id>-end (while they are there).
 */
export const ScrollShadow = (p: ScrollViewProps & { size?: number; color?: Color }) => {
  const { size = 28, color, horizontal, onScroll, onLayout, style, children, ref, testID, ...rest } = p;
  const [view, setView] = createSignal({ offset: 0, size: 0, content: 0 });
  const edges = createMemo(() => scrollEdges(view().offset, view().size, view().content, size));
  const bg = () => val(color ?? theme().c.bg);
  const fade = (start: boolean) => () => `linear-gradient(${horizontal ? (start ? 90 : 270) : start ? 180 : 0}deg, ${bg()} 0%, ${transparent(bg())} 100%)`;
  const on = [createMemo(() => edges()[0] > 0), createMemo(() => edges()[1] > 0)];
  const edge = (start: boolean) => () =>
    on[start ? 0 : 1]() ? (
      <View
        testID={testID && `${testID}-${start ? 'start' : 'end'}`} pointerEvents='none'
        style={{
          position: 'absolute', backgroundImage: fade(start), opacity: () => edges()[start ? 0 : 1],
          ...(horizontal ? { top: 0, bottom: 0, width: size, [start ? 'left' : 'right']: 0 } : { left: 0, right: 0, height: size, [start ? 'top' : 'bottom']: 0 }),
        }}
      />
    ) : null;
  return (
    <View testID={testID} style={[{ overflow: 'hidden' }, style as Box]}>
      <ScrollView
        {...rest} ref={ref} horizontal={horizontal} testID={testID && `${testID}-scroll`} style={horizontal ? undefined : { flex: 1 }}
        onLayout={(l) => (setView({ ...view(), size: horizontal ? l.width : l.height }), onLayout?.(l))}
        onScroll={(s) => (setView({ offset: horizontal ? s.x : s.y, size: horizontal ? s.width : s.height, content: horizontal ? s.contentWidth : s.contentHeight }), onScroll?.(s))}
      >
        <View onLayout={(l) => setView({ ...view(), content: horizontal ? l.width : l.height })} style={horizontal ? { flexDirection: 'row' } : undefined}>
          {children}
        </View>
      </ScrollView>
      {edge(true)}
      {edge(false)}
    </View>
  );
};

// ---- Sticky

/** In a StickyScrollView: it stays at the top while one scrolls past it, until the next Sticky pushes it away. */
export const Sticky = (p: { style?: Box; testID?: string; children?: Child }) => (
  <View testID={p.testID} style={{ backgroundColor: col('bg'), ...p.style }}>{p.children}</View>
);
const isSticky = (child: Child) => typeof child === 'object' && child !== null && !Array.isArray(child) && (child as { type?: unknown }).type === Sticky;

/**
 * A ScrollView in which the Sticky ones among its children stay at the top (affix): those directly in it. The one that
 * sticks is drawn a second time over the top (what is in it is made again). testIDs: <id>, <id>-scroll, <id>-stuck.
 */
export const StickyScrollView = (p: ScrollViewProps) => {
  const { children, onScroll, style, testID, ...rest } = p;
  const kids = list(children);
  const stickies = kids.filter(isSticky);
  const [boxes, setBoxes] = createSignal(stickies.map(() => ({ top: 0, height: 0 })));
  const [y, setY] = createSignal(0);
  const at = createMemo(() => stickyAt(boxes().map((b) => b.top), boxes().map((b) => b.height), y()));
  const index = createMemo(() => at().index);
  let n = 0;
  return (
    <View testID={testID} style={[{ overflow: 'hidden' }, style as Box]}>
      <ScrollView {...rest} testID={testID && `${testID}-scroll`} style={{ flex: 1 }} onScroll={(s) => (setY(s.y), onScroll?.(s))}>
        <View>
          {kids.map((child) => {
            if (!isSticky(child)) return child;
            const k = n++;
            return <View onLayout={(l) => setBoxes(boxes().map((b, i) => (i === k ? { top: l.y, height: l.height } : b)))}>{child}</View>;
          })}
        </View>
      </ScrollView>
      <View pointerEvents='box-none' style={{ position: 'absolute', top: 0, left: 0, right: 0, translateY: () => at().push }}>
        {() => (index() < 0 ? null : <View testID={testID && `${testID}-stuck`}>{stickies[index()]}</View>)}
      </View>
    </View>
  );
};

// ---- Anchor: a table of contents

export interface AnchorControl {
  /** give them to the ScrollView: <ScrollView {...anchor.scroll}> (or KeyboardScrollView) */
  scroll: { ref: (h: Handle) => void; onScroll: NonNullable<ScrollViewProps['onScroll']>; onLayout: NonNullable<ScrollViewProps['onLayout']> };
  /** the id of the part one is in */
  active: Accessor<string | undefined>;
  /** scrolls to the part */
  scrollTo: (id: string, animated?: boolean) => void;
  /** (AnchorTarget) */
  add: (id: string, handle: Handle) => () => void;
  /** measure the parts again (AnchorTarget, after a change of their layout) */
  measure: () => void;
}
/**
 * The parts (AnchorTarget) of a long page in a ScrollView, for an Anchor: which one is shown, scrolling to one.
 * offset: px from the top where a part counts as reached (a header over the page).
 */
export const createAnchor = (o: { offset?: number; onChange?: (id: string | undefined) => void } = {}): AnchorControl => {
  const offset = o.offset ?? 0;
  const targets = new Map<string, Handle>();
  let scroller: Handle | undefined;
  const [view, setView] = createSignal({ y: 0, height: 0, content: 0 });
  const [tops, setTops] = createSignal<{ id: string; top: number }[]>([]);
  const [pin, setPin] = createSignal<{ id: string; y: number } | null>(null);
  const measure = () => {
    if (!scroller) return;
    const top = scroller.measure().pageY - view().y;
    setTops([...targets].map(([id, h]) => ({ id, top: h.measure().pageY - top })).sort((a, b) => a.top - b.top));
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  // (the views are gone before what was asked for later)
  let gone = false;
  onCleanup(() => {
    gone = true;
    clearTimeout(timer);
  });
  const later = () => {
    if (timer === undefined && !gone) timer = setTimeout(() => ((timer = undefined), measure()), 30);
  };
  const active = createMemo(() => {
    const v = view();
    const pinned = pin();
    // where a press sent it (the end of the page may be reached before a short last part is at the top)
    if (pinned && Math.abs(v.y - (v.content > v.height ? Math.min(pinned.y, v.content - v.height) : pinned.y)) < 2) return pinned.id;
    const list = tops();
    const i = activeAnchor(list.map((t) => t.top), v.y, v.height, v.content, offset);
    return i < 0 ? undefined : list[i].id;
  });
  if (o.onChange) createEffect(() => o.onChange!(active()));
  return {
    scroll: {
      ref: (h) => (scroller = h),
      onScroll: (s) => {
        const content = view().content;
        setView({ y: s.y, height: s.height, content: s.contentHeight });
        if (content !== s.contentHeight) later();
      },
      onLayout: (l) => (setView({ ...view(), height: l.height }), later()),
    },
    active,
    scrollTo: (id, animated) => {
      measure();
      const target = tops().find((t) => t.id === id);
      if (!target || !scroller) return;
      const v = view();
      const y = Math.max(0, target.top - offset);
      setPin({ id, y });
      scroller.scrollTo({ y: v.content > v.height ? Math.min(y, v.content - v.height) : y, animated });
    },
    add: (id, handle) => {
      targets.set(id, handle);
      later();
      return () => (targets.delete(id), later());
    },
    measure,
  };
};

/** A part of the page of an anchor (createAnchor), anywhere in its ScrollView. */
export const AnchorTarget = (p: { anchor: AnchorControl; id: string; style?: Box; testID?: string; children?: Child }) => {
  let stop: (() => void) | undefined;
  onCleanup(() => stop?.());
  return (
    <View testID={p.testID} ref={(h) => (stop = p.anchor.add(p.id, h))} onLayout={() => p.anchor.measure()} style={p.style}>
      {p.children}
    </View>
  );
};

export interface AnchorItem {
  id: string;
  title: Str;
  /** 0, 1, 2: further in */
  level?: number;
}
/**
 * The links to the parts of a page (a table of contents): a press scrolls to one; the one shown is marked while one
 * scrolls. Below each other with a line on the left, or horizontal (a row that scrolls). testIDs: <id>-<item id>.
 */
export const Anchor = (p: { anchor: AnchorControl; items: MaybeSignal<readonly AnchorItem[]>; horizontal?: boolean; style?: Box; testID?: string }) => {
  const on = (item: AnchorItem) => () => p.anchor.active() === item.id;
  if (p.horizontal)
    return (
      <ScrollView horizontal showsIndicator={false} testID={p.testID} style={p.style}>
        {() =>
          val(p.items).map((item) => (
            <View testID={p.testID && `${p.testID}-${item.id}`} onPress={() => p.anchor.scrollTo(item.id)} style={{ height: 40, paddingHorizontal: 12, justifyContent: 'center' }}>
              <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: () => (on(item)() ? '600' : 'normal'), color: () => theme().c[on(item)() ? 'primary' : 'textSecondary'] }}>{item.title}</Text>
              <View style={{ position: 'absolute', left: 10, right: 10, bottom: 0, height: 2, borderRadius: 1, backgroundColor: () => (on(item)() ? theme().c.primary : 'transparent') }} />
            </View>
          ))
        }
      </ScrollView>
    );
  return (
    <View testID={p.testID} style={p.style}>
      {() =>
        val(p.items).map((item) => (
          <View testID={p.testID && `${p.testID}-${item.id}`} onPress={() => p.anchor.scrollTo(item.id)} style={{ flexDirection: 'row', alignItems: 'stretch', minHeight: 32 }}>
            <View style={{ width: 2, backgroundColor: () => theme().c[on(item)() ? 'primary' : 'separator'] }} />
            <Text
              numberOfLines={2}
              style={{ flex: 1, alignSelf: 'center', paddingVertical: 5, paddingLeft: 12 + (item.level ?? 0) * 12, fontSize: 14, fontWeight: () => (on(item)() ? '600' : 'normal'), color: () => theme().c[on(item)() ? 'primary' : 'textSecondary'] }}
            >
              {item.title}
            </Text>
          </View>
        ))
      }
    </View>
  );
};

// ---- ImageList

export interface ImageListItem {
  src: string;
  caption?: Str;
}
export interface ImageListProps {
  images: MaybeSignal<readonly (string | ImageListItem)[]>;
  /** a number, or as many as fit columns of minWidth (default 100) */
  columns?: MaybeSignal<number>;
  minWidth?: number;
  /** default 4 */
  gap?: number;
  /** width / height of each, default 1 (square) */
  aspectRatio?: number;
  radius?: number;
  /** the captions under the pictures (default) or over their bottom */
  captions?: 'below' | 'over';
  /** a press shows them in full size, to swipe through (default); or onPress */
  preview?: boolean;
  onPress?: (index: number) => void;
  /** each is loaded when it comes near the window (and near what is visible of root, the scroll view it is in) */
  lazy?: boolean;
  root?: LazyRoot;
  style?: Box;
  testID?: string;
}
/** A grid of pictures (Picture): columns, a gap, square or another aspect, captions, a press to see them in full size. testIDs: <id>-<i> (a Picture), <id>-<i>-caption. */
export const ImageList = (p: ImageListProps) => {
  const gap = p.gap ?? 4;
  const [width, setWidth] = createSignal(0);
  const columns = createMemo(() => Math.max(1, Math.floor(p.columns !== undefined ? val(p.columns) : (width() + gap) / ((p.minWidth ?? 100) + gap))));
  const cell = () => (width() ? Math.max(0, (width() - 0.5 - gap * (columns() - 1)) / columns()) : 0);
  const items = createMemo(() => val(p.images).map((x) => (typeof x === 'string' ? { src: x } : x)));
  const over = p.captions === 'over';
  return (
    <View testID={p.testID} onLayout={(l) => setWidth(l.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap, ...p.style }}>
      {() => {
        const all = items();
        const srcs = all.map((x) => x.src);
        return all.map((item, i) => {
          const caption = item.caption !== undefined && (
            <Text
              testID={p.testID && `${p.testID}-${i}-caption`} numberOfLines={2}
              style={over ? { paddingHorizontal: 8, paddingTop: 14, paddingBottom: 6, fontSize: 12, color: '#ffffff', backgroundImage: 'linear-gradient(0deg, rgba(0, 0, 0, 0.6) 0%, rgba(0, 0, 0, 0) 100%)' } : { fontSize: 12, marginTop: 4, color: col('textSecondary') }}
            >
              {item.caption}
            </Text>
          );
          return (
            <View style={{ width: () => cell() || '30%' }}>
              <Picture
                testID={p.testID && `${p.testID}-${i}`} src={item.src} aspectRatio={p.aspectRatio ?? 1} radius={p.radius} lazy={p.lazy} root={p.root}
                preview={p.onPress || p.preview === false ? undefined : srcs} index={i} onPress={p.onPress && (() => p.onPress!(i))}
              />
              {caption && over ? <View pointerEvents='none' style={{ position: 'absolute', left: 0, right: 0, bottom: 0, borderBottomLeftRadius: p.radius, borderBottomRightRadius: p.radius, overflow: 'hidden' }}>{caption}</View> : caption}
            </View>
          );
        });
      }}
    </View>
  );
};

// ---- LazyLoad

const waiting = new Set<() => void>();
let poll: ReturnType<typeof setInterval> | undefined;
const look = () => waiting.forEach((check) => check());
/** LazyLoads and lazy Pictures look at once whether they have come near the window: give it to the onScroll of a scroll view (optional: they also look every 300 ms). */
export const lazyLoads = () => (look(), lazyPictures());

/**
 * What is in it is made only when it comes near the window (margin px, default 300), and near what is visible of root
 * (the scroll view it is in) if it is given; till then a placeholder of height (default 120). testIDs: <id>, <id>-placeholder (while it waits).
 */
export const LazyLoad = (p: { height?: number; margin?: number; root?: LazyRoot; placeholder?: Child; onShow?: () => void; style?: Box; testID?: string; children?: Child }) => {
  const [shown, setShown] = createSignal(false);
  let self: Handle | undefined;
  const check = () => {
    if (!self) return;
    const m = self.measure();
    if (m.height > 0 && nearRoot(m, p.margin ?? 300, p.root)) {
      stop();
      setShown(true);
      p.onShow?.();
    }
  };
  const stop = () => {
    waiting.delete(check);
    if (!waiting.size && poll !== undefined) {
      clearInterval(poll);
      poll = undefined;
    }
  };
  waiting.add(check);
  poll = poll ?? setInterval(look, 300);
  onCleanup(stop);
  return (
    <View testID={p.testID} ref={(h) => (self = h)} onLayout={() => !shown() && setTimeout(check, 0)} style={p.style}>
      {() =>
        shown() ? p.children : <View testID={p.testID && `${p.testID}-placeholder`} style={{ height: p.height ?? 120 }}>{p.placeholder}</View>
      }
    </View>
  );
};

// ---- OverflowList

export interface OverflowListProps<T> {
  items: MaybeSignal<readonly T[]>;
  render: (item: T, index: number) => Child;
  /** default 6 */
  gap?: number;
  /** the end that stands for those that don't fit (default a "+N" pill) */
  more?: (hidden: number) => Child;
  /** a press on it: those that don't fit */
  onMore?: (hidden: readonly T[]) => void;
  style?: Box;
  testID?: string;
}
/**
 * A row of items (tags, avatars) that shows as many as fit in its width, and "+N" for the rest. The items are measured
 * (each is made twice: once hidden). testIDs: <id>, <id>-<i>, <id>-more, <id>-more-text.
 */
export const OverflowList = <T,>(p: OverflowListProps<T>) => {
  const gap = p.gap ?? 6;
  const items = () => val(p.items);
  const [room, setRoom] = createSignal(0);
  const [widths, setWidths] = createSignal<number[] | null>(null);
  const [moreWidth, setMoreWidth] = createSignal(0);
  const count = createMemo(() => {
    const w = widths();
    return w && w.length === items().length && room() ? overflowCount(w, room(), gap, moreWidth()) : items().length;
  });
  const more =
    p.more ??
    ((n: number) => (
      <View style={{ minWidth: 28, height: 26, paddingHorizontal: 8, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: col('separator') }}>
        <Text testID={p.testID && `${p.testID}-more-text`} numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: col('textSecondary') }}>{`+${n}`}</Text>
      </View>
    ));
  return (
    <View testID={p.testID} style={{ overflow: 'hidden', ...p.style }}>
      {() => {
        const all = items();
        const w: number[] = [];
        let left = all.length;
        untrack(() => setWidths(null));
        return (
          <View pointerEvents='none' style={{ position: 'absolute', left: 0, top: 0, flexDirection: 'row', alignItems: 'center', gap, opacity: 0 }}>
            {all.map((item, i) => (
              <View
                style={{ flexShrink: 0 }}
                onLayout={(l) => {
                  if (w[i] === undefined) left--;
                  w[i] = l.width;
                  if (!left) setWidths([...w]);
                }}
              >
                {p.render(item, i)}
              </View>
            ))}
            <View style={{ flexShrink: 0 }} onLayout={(l) => setMoreWidth(l.width)}>{more(Math.max(all.length, 9))}</View>
          </View>
        );
      }}
      <View onLayout={(l) => setRoom(l.width)} style={{ flexDirection: 'row', alignItems: 'center', gap, opacity: () => (widths() ? 1 : 0) }}>
        {() => {
          const all = items();
          const n = count();
          return [
            ...all.slice(0, n).map((item, i) => <View testID={p.testID && `${p.testID}-${i}`} style={{ flexShrink: 0 }}>{p.render(item, i)}</View>),
            n < all.length ? <View testID={p.testID && `${p.testID}-more`} onPress={p.onMore && (() => p.onMore!(all.slice(n)))} style={{ flexShrink: 0 }}>{untrack(() => more(all.length - n))}</View> : null,
          ];
        }}
      </View>
    </View>
  );
};
