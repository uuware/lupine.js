// A board of columns with cards: Kanban (a card is held, then dragged to another place in its column or to another
// column; the board scrolls sideways at its edges; how many cards a column may have). moveCard is the pure part.
import { Child, For, gesture, Handle, MaybeSignal, onFrame, ScrollView, Style, Text, View, ViewStyle } from 'lupine.native.core';
import { createMemo, createSignal, onCleanup, untrack } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { Icon } from './icons';
import { col, theme } from './theme';
import { Str, val } from './ui';

export interface KanbanColumn<T> {
  id: string;
  title: Str;
  items: readonly T[];
  /** a dot of this color before the title */
  color?: string;
  /** at most this many cards (the count turns red above it; with strict no more can be dropped) */
  limit?: number;
}
export interface KanbanMove<T> {
  item: T;
  from: { column: string; index: number };
  to: { column: string; index: number };
}

/** The columns after a card has moved: from (column, index) to (column, index among the others). */
export const moveCard = <T,>(columns: readonly KanbanColumn<T>[], from: { column: string; index: number }, to: { column: string; index: number }): KanbanColumn<T>[] => {
  const item = columns.find((c) => c.id === from.column)?.items[from.index];
  if (item === undefined) return [...columns];
  return columns.map((c) => {
    let items = c.items;
    if (c.id === from.column) items = items.filter((_, i) => i !== from.index);
    if (c.id === to.column) items = [...items.slice(0, to.index), item, ...items.slice(to.index)];
    return items === c.items ? c : { ...c, items };
  });
};

export interface KanbanProps<T> {
  columns: MaybeSignal<readonly KanbanColumn<T>[]>;
  /** a card */
  renderCard: (item: T, column: KanbanColumn<T>) => Child;
  /** the new columns after a card was dropped somewhere else */
  onChange: (columns: KanbanColumn<T>[], move: KanbanMove<T>) => void;
  /** may it go there? (a card that may not leave Done) */
  canMove?: (move: KanbanMove<T>) => boolean;
  /** limit is a hard limit: a full column takes no more */
  strict?: boolean;
  onPressCard?: (item: T, column: KanbanColumn<T>) => void;
  /** a + in the header of each column */
  onAdd?: (column: KanbanColumn<T>) => void;
  /** the width of a column (default 264) */
  columnWidth?: number;
  /** a card is dragged at once by a grip at its side, not after holding it (better in a page that scrolls up and down) */
  handle?: boolean;
  style?: Style<ViewStyle>;
  testID?: string;
}

/**
 * Columns of cards; a card is held (0.5 s) and dragged to another place: <Kanban columns={board} renderCard={(t) => <T>{t.title}</T>} onChange={setBoard} />
 * testIDs: <testID>-col-<id> (a column), -col-<id>-count, -col-<id>-add, -card-<column>-<index>, -card-<column>-<index>-grip (handle), -drop (where it goes).
 */
export const Kanban = <T,>(p: KanbanProps<T>) => {
  const id = p.testID ?? 'kanban';
  const width = p.columnWidth ?? 264;
  const columns = () => val(p.columns);
  // the drag: what, from where, where it would go
  const [drag, setDrag] = createSignal<{ column: string; index: number; height: number } | null>(null);
  const [target, setTarget] = createSignal<{ column: string; index: number } | null>(null);
  const [ghost, setGhost] = createSignal({ x: 0, y: 0 });
  let root: Handle | undefined;
  let scroller: Handle | undefined;
  let scrollX = 0;
  let scrollMax = 0;
  let viewWidth = 0;
  const columnRefs = new Map<string, Handle>();
  const cardRefs = new Map<string, Handle>();
  // measured when a drag starts (page coordinates, scrollX then)
  let rects: { column: string; x: number; width: number; cards: { mid: number }[] }[] = [];
  let startScroll = 0;
  let finger = { x: 0, y: 0 };
  let grab = { x: 0, y: 0 };
  let rootAt = { x: 0, y: 0 };
  let stop: (() => void) | null = null;
  onCleanup(() => stop?.());

  const fits = (move: KanbanMove<T>) => {
    if (p.canMove && !p.canMove(move)) return false;
    const c = columns().find((x) => x.id === move.to.column);
    return !(p.strict && c?.limit !== undefined && move.from.column !== move.to.column && c.items.length >= c.limit);
  };
  const aim = () => {
    const d = untrack(drag);
    if (!d) return;
    const shift = scrollX - startScroll;
    const x = finger.x + shift;
    const r = rects.find((c) => x >= c.x - 6 && x < c.x + c.width + 6) ?? (x < (rects[0]?.x ?? 0) ? rects[0] : rects[rects.length - 1]);
    if (!r) return;
    // its place among the other cards (the dragged one is not counted)
    const others = r.cards.filter((_, i) => !(r.column === d.column && i === d.index));
    const index = others.filter((c) => c.mid < finger.y).length;
    const item = columns().find((c) => c.id === d.column)!.items[d.index];
    const move = { item, from: { column: d.column, index: d.index }, to: { column: r.column, index } };
    setTarget(fits(move) ? { column: r.column, index } : null);
    setGhost({ x: finger.x - grab.x - rootAt.x, y: finger.y - grab.y - rootAt.y });
  };
  // at the left and right edges the board scrolls
  const edge = () => {
    if (!scroller || !untrack(drag)) return;
    const left = rootAt.x + 40;
    const right = rootAt.x + viewWidth - 40;
    const speed = finger.x < left ? -(left - finger.x) / 4 : finger.x > right ? (finger.x - right) / 4 : 0;
    if (!speed) return;
    const next = Math.max(0, Math.min(scrollMax, scrollX + Math.max(-14, Math.min(14, speed))));
    if (next === scrollX) return;
    scrollX = next;
    scroller.scrollTo({ x: next, animated: false });
    aim();
  };
  const start = (column: string, index: number, point: { x: number; y: number }) => {
    if (untrack(drag)) return;
    const card = cardRefs.get(`${column}/${index}`)?.measure();
    if (!card) return;
    const r = root?.measure();
    rootAt = { x: r?.pageX ?? 0, y: r?.pageY ?? 0 };
    viewWidth = r?.width ?? 0;
    grab = { x: point.x, y: point.y };
    finger = { x: card.pageX + point.x, y: card.pageY + point.y };
    startScroll = scrollX;
    rects = columns().map((c) => {
      const m = columnRefs.get(c.id)?.measure();
      return {
        column: c.id, x: m?.pageX ?? 0, width: m?.width ?? width,
        cards: c.items.map((_, i) => {
          const k = cardRefs.get(`${c.id}/${i}`)?.measure();
          return { mid: k ? k.pageY + k.height / 2 : 0 };
        }),
      };
    });
    setDrag({ column, index, height: card.height });
    aim();
    stop = onFrame(edge);
  };
  const end = (cancelled: boolean) => {
    stop?.();
    stop = null;
    const d = untrack(drag);
    const t = untrack(target);
    setDrag(null);
    setTarget(null);
    if (!d || !t || cancelled || (t.column === d.column && t.index === d.index)) return;
    const from = { column: d.column, index: d.index };
    const item = columns().find((c) => c.id === d.column)!.items[d.index];
    p.onChange(moveCard(columns(), from, t), { item, from, to: t });
  };
  // where the finger was when the drag started (page)
  let first = { x: 0, y: 0 };
  const startAndKeep = (column: string, index: number, point: { x: number; y: number }) => {
    start(column, index, point);
    first = { ...finger };
  };

  const columnView = (c: KanbanColumn<T>) => {
    // the cards, and where the dragged one would go
    type Entry = { kind: 'card'; item: T; index: number } | { kind: 'drop' };
    const drop: Entry = { kind: 'drop' };
    // one entry for each card while the cards stay the same: only the drop place changes. The dragged card stays
    // (faded): the view that has the finger must not go away while it is dragged.
    const made = new Map<T, Entry>();
    const entries = createMemo<Entry[]>(() => {
      const now = columns().find((x) => x.id === c.id) ?? c;
      const d = drag();
      const t = target();
      const list: Entry[] = [];
      now.items.forEach((item, index) => {
        let e = made.get(item) as Extract<Entry, { kind: 'card' }> | undefined;
        if (!e || e.index !== index) made.set(item, (e = { kind: 'card', item, index }));
        list.push(e);
      });
      if (t && t.column === c.id) {
        // t.index counts the cards without the dragged one; where it is now needs no drop place
        const own = d && d.column === c.id;
        if (!(own && t.index === d.index)) list.splice(own && t.index > d.index ? t.index + 1 : t.index, 0, drop);
      }
      return list;
    });
    const isDragged = (index: number) => {
      const d = drag();
      return !!d && d.column === c.id && d.index === index;
    };
    const current = () => columns().find((x) => x.id === c.id) ?? c;
    const over = () => current().limit !== undefined && current().items.length > current().limit!;
    return (
      <View testID={`${id}-col-${c.id}`} ref={(h) => columnRefs.set(c.id, h)} style={{ width, borderRadius: 12, padding: 8, gap: 8, backgroundColor: () => theme().c.hover }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 32, paddingHorizontal: 4 }}>
          {c.color && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.color }} />}
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, fontWeight: '600', color: col('text') }}>{c.title}</Text>
          <Text testID={`${id}-col-${c.id}-count`} style={{ fontSize: 12, fontWeight: '600', color: () => theme().c[over() ? 'error' : 'textTertiary'] }}>
            {() => (current().limit !== undefined ? `${current().items.length}/${current().limit}` : String(current().items.length))}
          </Text>
          {p.onAdd && (
            <View testID={`${id}-col-${c.id}-add`} onPress={() => p.onAdd!(current())} style={{ padding: 4 }}>
              <Icon name={icons.plus} size={16} color={col('textSecondary')} />
            </View>
          )}
        </View>
        <For each={entries}>
          {(e) =>
            e.kind === 'drop' ? (
              <View
                testID={`${id}-drop`}
                style={{ height: () => drag()?.height ?? 60, borderRadius: 10, borderWidth: 2, borderColor: () => theme().c.primary, backgroundColor: () => `${theme().c.primary}14` }}
              />
            ) : (
              <View
                testID={`${id}-card-${c.id}-${e.index}`} ref={(h) => cardRefs.set(`${c.id}/${e.index}`, h)}
                grabTouches={() => !!drag() || !!p.handle}
                onTouch={p.handle ? undefined : touchOf(c.id, e.index, () => p.onPressCard?.(e.item, current()))}
                style={{ flexDirection: 'row', borderRadius: 10, backgroundColor: () => theme().c.bgElevated, borderWidth: 1, borderColor: () => theme().c.separator, opacity: () => (isDragged(e.index) ? 0.35 : 1) }}
              >
                <View style={{ flex: 1, padding: 10 }}>{p.renderCard(e.item, current())}</View>
                {p.handle && (
                  <View testID={`${id}-card-${c.id}-${e.index}-grip`} grabTouches onTouch={touchOf(c.id, e.index)} style={{ width: 28, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={icons.gripVertical} size={16} color={col('textTertiary')} />
                  </View>
                )}
              </View>
            )
          }
        </For>
        {() => (current().items.length === 0 && !target() ? <View style={{ height: 44 }} /> : null)}
      </View>
    );
  };
  // the touch handler of a card: holds and drags it
  function touchOf(column: string, index: number, onTap?: () => void) {
    let started = false;
    let at = { x: 0, y: 0 };
    const begin = () => {
      started = true;
      startAndKeep(column, index, at);
    };
    return gesture({
      slop: 2,
      onStart: (pt) => {
        started = false;
        at = { x: pt.x, y: pt.y };
        if (p.handle) {
          // the grip is at the right of the card: where the finger is in the card
          const card = cardRefs.get(`${column}/${index}`)?.measure();
          at = { x: (card?.width ?? width) - 28 + pt.x, y: pt.y };
          begin();
        }
      },
      onLongPress: p.handle ? undefined : () => begin(),
      onPan: (g) => {
        if (!started || !untrack(drag)) return;
        finger = { x: first.x + g.dx, y: first.y + g.dy };
        aim();
      },
      onEnd: (_g, cancelled) => started && end(cancelled),
      onTap: () => !started && onTap?.(),
    });
  }

  const dragged = () => {
    const d = drag();
    if (!d) return null;
    const c = columns().find((x) => x.id === d.column);
    const item = c?.items[d.index];
    return c && item !== undefined ? { c, item } : null;
  };
  return (
    <View ref={(h) => (root = h)} testID={id} style={{ ...p.style }}>
      <ScrollView
        horizontal ref={(h) => (scroller = h)} style={{ flexGrow: 0 }}
        onScroll={(s) => {
          scrollX = s.x;
          scrollMax = Math.max(0, s.contentWidth - s.width);
        }}
        onLayout={(l) => (viewWidth = l.width)}
      >
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 2 }}>
          <For each={() => columns().map((c) => c.id)}>{(cid) => columnView(columns().find((c) => c.id === cid)!)}</For>
        </View>
      </ScrollView>
      {() => {
        const g = dragged();
        return g ? (
          <View
            pointerEvents='none' testID={`${id}-ghost`}
            style={{
              position: 'absolute', left: 0, top: 0, width: width - 16, translateX: () => ghost().x, translateY: () => ghost().y, rotate: 2, opacity: 0.95,
              borderRadius: 10, padding: 10, backgroundColor: () => theme().c.bgElevated, borderWidth: 1, borderColor: () => theme().c.primary, boxShadow: '0 10px 28px rgba(0,0,0,0.3)',
            }}
          >
            {p.renderCard(g.item, g.c)}
          </View>
        ) : null;
      }}
    </View>
  );
};
