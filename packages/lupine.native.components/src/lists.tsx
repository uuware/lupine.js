import {
  Child,
  createMotion,
  createTween,
  Easing,
  For,
  gesture,
  Handle,
  MaybeSignal,
  onFrame,
  Platform,
  ScrollView,
  ScrollViewProps,
  Show,
  Spinner,
  Style,
  Text,
  View,
  ViewStyle,
} from 'lupine.native.core';
import { Accessor, createEffect, createMemo, createSignal, onCleanup, untrack } from 'lupine.core';
import { clamp } from './controls';
import { tr } from './i18n';
import { col, theme } from './theme';
import { Color, Icon, IconButton, Line, Str, val } from './ui';
import type { IconName } from './icons';
import * as icons from 'lupine.core/icons';

// ---- long lists

export interface VirtualListHandle {
  scrollTo(p: { y: number; animated?: boolean }): void;
  scrollToIndex(index: number, animated?: boolean): void;
}
export interface VirtualListProps<T> extends Omit<ScrollViewProps, 'children' | 'horizontal' | 'paging' | 'ref'> {
  items: MaybeSignal<readonly T[]>;
  children: (item: T, index: Accessor<number>) => Child;
  /** of a row that hasn't been shown yet */
  estimatedHeight?: number;
  /** what a height is remembered by, if not the item itself */
  keyOf?: (item: T) => unknown;
  /** px above and below what is visible, default 300 */
  overscan?: number;
  header?: Child;
  footer?: Child;
  empty?: Child;
  /** rows that stay at the top until the next one of them comes */
  sticky?: (item: T) => boolean;
  /** near the end */
  onEnd?: () => void;
  ref?: (handle: VirtualListHandle) => void;
}

/** Rows of any height: they are measured, and only those near what is visible exist. */
export const VirtualList = <T,>(p: VirtualListProps<T>) => {
  const { items, children, estimatedHeight = 50, keyOf = (x: T) => x, overscan = 300, header, footer, empty, sticky, onEnd, ref, onScroll, onLayout, style, ...rest } = p;
  const render = (Array.isArray(children) ? children[0] : children) as VirtualListProps<T>['children'];
  const all = () => val(items);
  const heights = new Map<unknown, number>();
  const [measured, setMeasured] = createSignal(0);
  const [view, setView] = createSignal({ y: 0, height: 800 });
  const [top, setTop] = createSignal(0); // height of the header
  let scroller: Handle;

  const offsets = createMemo(() => {
    measured();
    let y = 0;
    const list = [0];
    for (const item of all()) list.push((y += heights.get(keyOf(item)) ?? estimatedHeight));
    return list;
  });
  /** the row at y */
  const find = (y: number) => {
    const list = offsets();
    let lo = 0;
    let hi = list.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (list[mid] <= y) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const first = createMemo(() => find(view().y - top() - overscan));
  const last = createMemo(() => find(view().y - top() + view().height + overscan) + 1);
  const shown = createMemo(() => all().slice(first(), last()));

  const measure = (item: T, i: number, height: number) => {
    const key = keyOf(item);
    const old = heights.get(key) ?? estimatedHeight;
    heights.set(key, height);
    if (old === height) return;
    // what is visible stays where it is
    const above = offsets()[i] + top() + old <= view().y;
    setMeasured(measured() + 1);
    if (above) scroller.scrollTo({ y: view().y + height - old, animated: false });
  };
  ref?.({
    scrollTo: (o) => scroller.scrollTo(o),
    // the heights on the way may not be known: again when they are
    scrollToIndex: (i, animated) => {
      const go = () => scroller.scrollTo({ y: offsets()[i] + top(), animated });
      go();
      setTimeout(go, animated === false ? 60 : 400);
    },
  });
  if (onEnd) {
    let asked = -1;
    createEffect(() => {
      const n = all().length;
      const left = offsets()[n] + top() - view().y - view().height;
      if (left > 400 || asked === n) return;
      asked = n;
      untrack(onEnd);
    });
  }

  const stuck = createMemo(() => {
    if (!sticky) return -1;
    let i = Math.min(find(view().y - top()), all().length - 1);
    while (i >= 0 && !sticky(all()[i])) i--;
    return i >= 0 && view().y > offsets()[i] + top() ? i : -1;
  });
  const push = () => {
    const i = stuck();
    if (i < 0) return 0;
    let next = i + 1;
    while (next < all().length && !sticky!(all()[next])) next++;
    const height = offsets()[i + 1] - offsets()[i];
    return next < all().length ? Math.min(0, offsets()[next] + top() - view().y - height) : 0;
  };

  return (
    <View style={[{ flex: 1, overflow: 'hidden' }, style as Style<ViewStyle>]}>
      <ScrollView
        {...rest} ref={(h) => (scroller = h)} style={{ flex: 1 }}
        onScroll={(s) => {
          setView({ y: s.y, height: s.height });
          onScroll?.(s);
        }}
        onLayout={(l) => {
          if (l.height !== view().height) setView({ y: view().y, height: l.height });
          onLayout?.(l);
        }}
      >
        <View onLayout={(l) => setTop(l.height)}>{header}</View>
        <View style={{ height: () => offsets()[all().length] }}>
          <For each={shown}>
            {(item, i) => {
              const index = () => first() + i();
              return (
                <View onLayout={(l) => measure(item, untrack(index), l.height)} style={{ position: 'absolute', left: 0, right: 0, top: () => offsets()[index()] ?? 0 }}>
                  {render(item, index)}
                </View>
              );
            }}
          </For>
        </View>
        {() => (all().length ? null : empty)}
        {footer}
      </ScrollView>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, translateY: push }}>
        {() => {
          const i = stuck();
          return i < 0 ? null : untrack(() => render(all()[i], () => i));
        }}
      </View>
    </View>
  );
};

/** A list in parts; the title of the part that is visible stays at the top. */
export const SectionList = <T, S extends { items: readonly T[] }>(
  p: Omit<VirtualListProps<any>, 'items' | 'children' | 'sticky'> & { sections: MaybeSignal<readonly S[]>; title: (section: S) => Child; children: (item: T, section: S) => Child }
) => {
  const { sections, title, children, ...rest } = p;
  const render = (Array.isArray(children) ? children[0] : children) as typeof children;
  type Entry = { section: S; item?: T };
  const known = new Map<unknown, Entry>(); // the same object for the same thing
  const entry = (key: unknown, make: () => Entry) => known.get(key) || (known.set(key, make()), known.get(key)!);
  const rows = createMemo(() =>
    val(sections).flatMap((section) => [
      entry(section, () => ({ section })),
      ...section.items.map((item) => (typeof item === 'object' ? entry(item, () => ({ section, item })) : { section, item })),
    ])
  );
  return (
    <VirtualList<Entry> {...rest} items={rows} sticky={(e) => !('item' in e)}>
      {(e) => ('item' in e ? render(e.item as T, e.section) : title(e.section))}
    </VirtualList>
  );
};

/** Loads more when its end comes near. load: the next page (0, 1, ...); one with less than pageSize items is the last. */
export const InfiniteList = <T,>(p: Omit<VirtualListProps<T>, 'items' | 'footer' | 'onEnd' | 'refreshing' | 'onRefresh'> & { load: (page: number) => Promise<readonly T[]>; pageSize: number; pullToRefresh?: boolean }) => {
  const { load, pageSize, pullToRefresh, ...rest } = p;
  const [items, setItems] = createSignal<readonly T[]>([]);
  const [state, setState] = createSignal<'idle' | 'loading' | 'done' | 'failed'>('idle');
  const [refreshing, setRefreshing] = createSignal(false);
  let page = 0;
  let round = 0;
  onCleanup(() => round++);
  const more = async () => {
    if (state() === 'loading' || state() === 'done') return;
    const own = round;
    setState('loading');
    try {
      const next = await load(page);
      if (own !== round) return;
      setItems(page ? [...items(), ...next] : next);
      page++;
      setState(next.length < pageSize ? 'done' : 'idle');
    } catch {
      if (own === round) setState('failed');
    }
  };
  const refresh = async () => {
    round++;
    page = 0;
    setState('idle');
    setRefreshing(true);
    await more();
    setRefreshing(false);
  };
  const footer = () => {
    const s = state();
    if (s === 'failed') return <Text onPress={more} style={{ fontSize: 15, color: col('primary') }}>{tr('ln.retry', 'Try again')}</Text>;
    if (s === 'done') return items().length ? <Text style={{ fontSize: 13, color: col('textTertiary') }}>{tr('ln.noMore', 'That’s all')}</Text> : null;
    return refreshing() ? null : <Spinner style={{ color: col('textTertiary') }} />;
  };
  return (
    <VirtualList<T>
      {...rest} items={items} onEnd={more} {...(pullToRefresh ? { refreshing, onRefresh: refresh } : {})}
      footer={<View style={{ minHeight: 52, alignItems: 'center', justifyContent: 'center' }}>{footer}</View>}
    />
  );
};

// ---- a row with actions

export interface SwipeAction {
  label: Str;
  icon?: IconName;
  color?: string;
  onPress: () => void;
  testID?: string;
}
const actionWidth = 78;
let closeOpen: (() => void) | null = null; // only one row is open

/** A row that is pushed aside to show what can be done with it. Its own press is onPress (a child's would also follow a swipe). */
export const Swipeable = (p: { left?: SwipeAction[]; right?: SwipeAction[]; onPress?: () => void; style?: Style<ViewStyle>; testID?: string; children?: Child }) => {
  const x = createMotion(0);
  const widths = { left: (p.left?.length || 0) * actionWidth, right: (p.right?.length || 0) * actionWidth };
  let from = 0;
  let moved = false;
  const close = () => {
    if (closeOpen === close) closeOpen = null;
    x.to(0, { duration: 200 });
  };
  const settle = (vx: number) => {
    const to = x() + vx * 0.12;
    const open = to > widths.left / 2 && x() > 0 ? widths.left : to < -widths.right / 2 && x() < 0 ? -widths.right : 0;
    if (!open) return close();
    closeOpen = close;
    x.to(open, { duration: 200 });
  };
  onCleanup(() => closeOpen === close && (closeOpen = null));
  const actions = (list: SwipeAction[] | undefined, side: 'left' | 'right') =>
    list && (
      <View style={{ position: 'absolute', top: 0, bottom: 0, [side]: 0, flexDirection: 'row', opacity: () => ((side === 'left' ? x() > 0 : x() < 0) ? 1 : 0) }} pointerEvents={() => ((side === 'left' ? x() > 0 : x() < 0) ? 'auto' : 'none')}>
        {list.map((a) => (
          <View
            testID={a.testID}
            onPress={() => {
              close();
              a.onPress();
            }}
            style={{ width: actionWidth, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: a.color ?? col('primary') }}
          >
            {a.icon && <Icon name={a.icon} size={20} color='#ffffff' />}
            <Text numberOfLines={1} style={{ fontSize: 13, color: '#ffffff' }}>{a.label}</Text>
          </View>
        ))}
      </View>
    );
  return (
    <View style={{ overflow: 'hidden' }}>
      {actions(p.left, 'left')}
      {actions(p.right, 'right')}
      <View
        testID={p.testID} grabTouches='x'
        onTouch={gesture({
          axis: 'x',
          onStart: () => {
            x.stop();
            from = x();
            moved = false;
            if (closeOpen && closeOpen !== close) closeOpen();
          },
          onPan: (g) => {
            moved = true;
            const to = from + g.dx;
            const over = clamp(to, -widths.right, widths.left);
            x.set(over + (to - over) / 4);
          },
          onEnd: (g) => moved && settle(g.vx),
          onTap: () => (from ? close() : p.onPress?.()),
        })}
        style={{ backgroundColor: col('bgElevated'), translateX: x, ...p.style }}
      >
        {p.children}
      </View>
    </View>
  );
};

// ---- sorting

/** Rows of one height to put into another order: each has a handle to drag it by. With a style that bounds its height it scrolls, also while a row is at its edge. */
export const SortList = <T,>(p: { items: MaybeSignal<readonly T[]>; onChange: (items: T[]) => void; itemHeight: number; /** room below the rows */ space?: number; children: (item: T, handle: Child) => Child; style?: Style<ViewStyle>; testID?: string }) => {
  const render = (Array.isArray(p.children) ? p.children[0] : p.children) as typeof p.children;
  const h = p.itemHeight;
  const all = () => val(p.items);
  const last = () => all().length - 1;
  const [from, setFrom] = createSignal(-1);
  const [y, setY] = createSignal(0);
  const [settling, setSettling] = createSignal(false);
  const to = createMemo(() => (from() < 0 ? -1 : clamp(Math.round(y() / h), 0, last())));
  const place = (i: number) => (from() < 0 || i === from() ? i : i > from() && i <= to() ? i - 1 : i < from() && i >= to() ? i + 1 : i);

  let scroller: Handle | null = null;
  let offset = 0;
  let height = 0;
  let finger = 0; // where it has taken the row, apart from scrolling
  let stop: (() => void) | null = null;
  onCleanup(() => stop?.());
  const move = () => setY(clamp(finger, -h / 3, last() * h + h / 3));
  const scroll = () => {
    const over = Math.min(0, y() - offset) || Math.max(0, y() + h - offset - height);
    const next = clamp(offset + clamp(over / 4, -12, 12), 0, Math.max(0, all().length * h - height));
    if (next === offset) return;
    finger += next - offset;
    offset = next;
    scroller!.scrollTo({ y: offset, animated: false });
    move();
  };
  const drop = () => {
    stop?.();
    const [a, b] = [from(), to()];
    setSettling(true);
    setY(b * h);
    setTimeout(() => {
      const list = [...all()];
      list.splice(b, 0, list.splice(a, 1)[0]);
      setFrom(-1);
      setSettling(false);
      if (a !== b) p.onChange(list);
    }, 160);
  };
  const rows = (
    <View style={{ height: () => all().length * h + (p.space ?? 0) }}>
      <For each={p.items}>
        {(item, i) => {
          const on = () => i() === from();
          let before = 0;
          const handle = (
            <View
              testID={p.testID && `${p.testID}-handle-${untrack(i)}`} grabTouches
              onTouch={gesture({
                slop: 2,
                onStart: () => {
                  if (from() >= 0) return;
                  finger = i() * h;
                  before = 0;
                  setY(finger);
                  setFrom(i());
                  if (scroller) stop = onFrame(scroll);
                },
                onPan: (g) => {
                  if (!on() || settling()) return;
                  finger += g.dy - before;
                  before = g.dy;
                  move();
                },
                onEnd: () => on() && !settling() && drop(),
              })}
              style={{ width: 44, height: '100%', alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name={icons.gripVertical} size={20} color={() => theme().c[on() ? 'primary' : 'textTertiary']} />
            </View>
          );
          return (
            <View
              testID={p.testID && `${p.testID}-${untrack(i)}`} transition={() => (from() < 0 || (on() && !settling()) ? 0 : 150)}
              style={{
                position: 'absolute', left: 0, right: 0, top: 0, height: h, zIndex: () => (on() ? 1 : 0), translateY: () => (on() ? y() : place(i()) * h),
                backgroundColor: () => (on() ? theme().c.bgElevated : 'transparent'), boxShadow: () => (on() ? '0 4px 16px rgba(0,0,0,0.25)' : undefined),
              }}
            >
              {render(item, handle)}
            </View>
          );
        }}
      </For>
    </View>
  );
  return p.style ? <ScrollView ref={(r) => (scroller = r)} onScroll={(s) => (offset = s.y)} onLayout={(l) => (height = l.height)} style={p.style}>{rows}</ScrollView> : rows;
};

/**
 * Cells in a grid to put into another order: a cell is held (0.5 s; with hold={false} at once) and dragged, the others
 * make room. <SortGrid items={apps} columns={4} onChange={setApps}>{(app) => <AppIcon app={app} />}</SortGrid>
 * testIDs: <testID>-<index>.
 */
export const SortGrid = <T,>(p: {
  items: MaybeSignal<readonly T[]>; onChange: (items: T[]) => void; columns?: number; gap?: number;
  /** the height of a cell; default its width (squares) */ itemHeight?: number;
  /** held before it moves (default true): the page can still scroll over the cells */ hold?: boolean;
  children: (item: T, index: Accessor<number>) => Child; style?: Style<ViewStyle>; testID?: string;
}) => {
  const render = (Array.isArray(p.children) ? p.children[0] : p.children) as typeof p.children;
  const cols = p.columns ?? 3;
  const gap = p.gap ?? 8;
  const all = () => val(p.items);
  const [width, setWidth] = createSignal(0);
  const cw = () => Math.max(0, (width() - gap * (cols - 1)) / cols);
  const ch = () => p.itemHeight ?? cw();
  const at = (i: number) => ({ x: (i % cols) * (cw() + gap), y: Math.floor(i / cols) * (ch() + gap) });
  const [from, setFrom] = createSignal(-1);
  const [pos, setPos] = createSignal({ x: 0, y: 0 });
  const [settling, setSettling] = createSignal(false);
  const to = createMemo(() => {
    if (from() < 0) return -1;
    const c = clamp(Math.round(pos().x / (cw() + gap)), 0, cols - 1);
    const r = Math.max(0, Math.round(pos().y / (ch() + gap)));
    return clamp(r * cols + c, 0, all().length - 1);
  });
  const place = (i: number) => (from() < 0 || i === from() ? i : i > from() && i <= to() ? i - 1 : i < from() && i >= to() ? i + 1 : i);
  const drop = () => {
    const [a, b] = [from(), to()];
    setSettling(true);
    setPos(at(b));
    setTimeout(() => {
      const list = [...all()];
      list.splice(b, 0, list.splice(a, 1)[0]);
      setFrom(-1);
      setSettling(false);
      if (a !== b) p.onChange(list);
    }, 160);
  };
  const hold = p.hold !== false;
  return (
    <View
      testID={p.testID} onLayout={(l) => setWidth(l.width)}
      style={{ height: () => Math.ceil(all().length / cols) * (ch() + gap) - gap, ...p.style }}
    >
      <For each={p.items}>
        {(item, i) => {
          const on = () => i() === from();
          let started = false;
          let start = { x: 0, y: 0 };
          const begin = () => {
            if (from() >= 0) return;
            started = true;
            start = at(i());
            setPos(start);
            setFrom(i());
          };
          return (
            <View
              testID={p.testID && `${p.testID}-${untrack(i)}`} grabTouches={() => !hold || on()}
              transition={() => (from() < 0 || (on() && !settling()) ? 0 : 150)}
              onTouch={gesture({
                slop: 3,
                onStart: () => {
                  started = false;
                  if (!hold) begin();
                },
                onLongPress: hold ? begin : undefined,
                onPan: (g) => started && on() && !settling() && setPos({ x: start.x + g.dx, y: start.y + g.dy }),
                onEnd: () => started && on() && !settling() && drop(),
              })}
              style={{
                position: 'absolute', left: 0, top: 0, width: cw, height: ch, zIndex: () => (on() ? 1 : 0),
                translateX: () => (on() ? pos().x : at(place(i())).x), translateY: () => (on() ? pos().y : at(place(i())).y),
                scale: () => (on() && !settling() ? 1.06 : 1), opacity: () => (on() && !settling() ? 0.9 : 1),
              }}
            >
              {render(item, i)}
            </View>
          );
        }}
      </For>
    </View>
  );
};

// ---- carousel

/**
 * Pages to swipe that may go on by themselves: slides, or data and renderItem (data may change).
 * gap: space between two pages while swiping; paused: autoplay waits; dotColor: the dot of the page shown;
 * index: a page to show (also the first); scrollEnabled: false while e.g. a page is zoomed.
 */
export const Carousel = <T,>(p: {
  slides?: Child[]; data?: MaybeSignal<readonly T[]>; renderItem?: (item: T, index: number) => Child;
  height?: MaybeSignal<number>; aspectRatio?: number; gap?: number;
  autoplay?: boolean; interval?: number; paused?: MaybeSignal<boolean>; loop?: boolean;
  dots?: boolean; dotColor?: Color; arrows?: boolean; scrollEnabled?: MaybeSignal<boolean>;
  index?: Accessor<number>; onChange?: (index: number) => void; style?: Style<ViewStyle>; testID?: string;
}) => {
  const { loop = true, interval = 4000, dots = true, arrows = !/android|ios/.test(Platform.OS), gap = 0 } = p;
  const count = () => (p.slides ? p.slides.length : val(p.data ?? []).length);
  const [own, setOwn] = createSignal(p.index ? untrack(p.index) : 0);
  if (p.index) createEffect(() => void setOwn(p.index!()));
  const go = (i: number) => {
    const n = count();
    if (n < 1) return;
    const to = loop ? (i + n) % n : clamp(i, 0, n - 1);
    if (to === own()) return;
    setOwn(to);
    p.onChange?.(to);
  };
  const [held, setHeld] = createSignal(false);
  if (p.autoplay)
    createEffect(() => {
      const i = own(); // a slide that was just reached stays for the whole interval
      const n = count();
      if (held() || val(p.paused ?? false) || n < 2 || (!loop && i === n - 1)) return;
      const timer = setTimeout(() => go(i + 1), interval);
      onCleanup(() => clearTimeout(timer));
    });
  const arrow = (by: number) => (
    <View style={{ position: 'absolute', top: '50%', marginTop: -18, ...(by < 0 ? { left: 10 } : { right: 10 }), borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.35)' }}>
      <IconButton name={by < 0 ? icons.chevronLeft : icons.chevronRight} size={20} color='#ffffff' onPress={() => go(own() + by)} testID={p.testID && `${p.testID}-${by < 0 ? 'previous' : 'next'}`} />
    </View>
  );
  const page = (child: Child) => <View style={{ width: '100%', height: '100%', paddingRight: gap }}>{child}</View>;
  const pages = () => (p.slides ? p.slides.map(page) : () => val(p.data ?? []).map((item, i) => page(p.renderItem!(item, i))));
  // with a gap, a page and the gap after it are as wide as the scroll view, which is wider than what is shown of it
  const [width, setWidth] = createSignal(0);
  const scroller = () => (
    <ScrollView
      horizontal paging page={own} scrollEnabled={p.scrollEnabled} showsIndicator={false}
      onPage={(i) => i !== own() && (setOwn(i), p.onChange?.(i))}
      style={gap ? { width: () => width() + gap, height: '100%' } : { flex: 1 }}
    >
      {pages()}
    </ScrollView>
  );
  return (
    <View
      testID={p.testID} onTouch={gesture({ onStart: () => setHeld(true), onEnd: () => setHeld(false) })} onLayout={gap ? (l) => setWidth(l.width) : undefined}
      style={{ width: '100%', ...(p.height !== undefined ? { height: p.height } : { aspectRatio: p.aspectRatio ?? 16 / 9 }), overflow: 'hidden', borderRadius: 12, ...p.style }}
    >
      {gap ? <Show when={() => width() > 0}>{scroller()}</Show> : scroller()}
      {arrows && <Show when={() => count() > 1}>{[arrow(-1), arrow(1)]}</Show>}
      {dots && (
        <Show when={() => count() > 1}>
          <View pointerEvents='box-none' style={{ position: 'absolute', left: 0, right: 0, bottom: 4, flexDirection: 'row', justifyContent: 'center' }}>
            {() => Array.from({ length: count() }, (_, i) => (
              <View testID={p.testID && `${p.testID}-dot-${i}`} feedback={false} onPress={() => go(i)} style={{ padding: 5 }}>
                <View style={{ height: 7, borderRadius: 4, borderWidth: 0.5, borderColor: 'rgba(0,0,0,0.25)', width: () => (own() === i ? 18 : 7), backgroundColor: () => (own() === i ? val(p.dotColor ?? '#ffffff') : 'rgba(255,255,255,0.5)') }} />
              </View>
            ))}
          </View>
        </Show>
      )}
    </View>
  );
};

// ---- collapse

/** Children that unfold. They are created when they are shown for the first time. */
export const Collapse = (p: { open: MaybeSignal<boolean>; testID?: string; children?: Child }) => {
  const open = createMemo(() => val(p.open));
  const part = createTween(() => (open() ? 1 : 0), { duration: 220, easing: Easing.easeInOut });
  const [height, setHeight] = createSignal(0);
  const [used, setUsed] = createSignal(untrack(open));
  createEffect(() => void (open() && setUsed(true)));
  return (
    <View testID={p.testID} pointerEvents={() => (open() ? 'auto' : 'none')} style={{ overflow: 'hidden', height: () => height() * part() }}>
      <View onLayout={(l) => setHeight(l.height)} style={{ position: 'absolute', left: 0, right: 0, top: 0 }}>
        <Show when={used}>{p.children}</Show>
      </View>
    </View>
  );
};

export interface AccordionItem {
  title: Str;
  content: () => Child;
}
/** Titles that unfold what belongs to them. */
export const Accordion = (p: { items: AccordionItem[]; multiple?: boolean; open?: number[]; onChange?: (open: number[]) => void; testID?: string }) => {
  const [open, setOpen] = createSignal<readonly number[]>(p.open || []);
  const toggle = (i: number) => {
    const next = open().includes(i) ? open().filter((x) => x !== i) : p.multiple ? [...open(), i] : [i];
    setOpen(next);
    p.onChange?.(next);
  };
  return (
    <View testID={p.testID} style={{ borderRadius: 12, borderWidth: 1, borderColor: col('separator'), overflow: 'hidden', backgroundColor: col('bgElevated') }}>
      {p.items.map((item, i) => {
        const on = () => open().includes(i);
        return (
          <View>
            {i > 0 && <Line />}
            <View testID={p.testID && `${p.testID}-${i}`} onPress={() => toggle(i)} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 }}>
              <Text style={{ flex: 1, fontSize: 16, fontWeight: '500', color: () => theme().c[on() ? 'primary' : 'text'] }}>{item.title}</Text>
              <View transition={200} style={{ rotate: () => (on() ? 180 : 0) }}><Icon name={icons.chevronDown} size={18} color={col('textTertiary')} /></View>
            </View>
            <Collapse open={on}><View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>{item.content}</View></Collapse>
          </View>
        );
      })}
    </View>
  );
};

