import { Child, createMotion, gesture, Handle, insets, MaybeSignal, onBack, Spinner, Style, Text, View, ViewStyle, windowInfo } from 'lupine.native.core';
import { createEffect, createMemo, createSignal, onCleanup, untrack } from 'lupine.core';
import { clamp } from './controls';
import { t } from './i18n';
import { BottomSheet, openOverlay } from './overlay';
import { col, theme } from './theme';
import { Button, Icon, Str, val } from './ui';
import type { IconName } from './icons';
import * as icons from 'lupine.core/icons';

// ---- next to something

export type Placement = 'top' | 'bottom' | 'left' | 'right';
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
type Size = { width: number; height: number };

/** Where a box goes: on the wanted side of the anchor if there is room, else on the other side or where there is most. */
export const placeNear = (anchor: Rect, size: Size, area: Size, wanted: Placement, o: { gap?: number; align?: 'start' | 'center' | 'end' } = {}) => {
  const { gap = 8, align = 'center' } = o;
  const margin = 8;
  const room = { top: anchor.y, bottom: area.height - anchor.y - anchor.height, left: anchor.x, right: area.width - anchor.x - anchor.width };
  const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
  const spare = (p: Placement) => room[p] - gap - margin - (p === 'top' || p === 'bottom' ? size.height : size.width);
  let side = wanted;
  if (spare(side) < 0) side = spare(opposite[side]) >= 0 ? opposite[side] : (Object.keys(room) as Placement[]).reduce((a, b) => (spare(b) > spare(a) ? b : a), side);
  const inside = (v: number, length: number, all: number) => clamp(v, margin, Math.max(margin, all - length - margin));
  const along = (at: number, length: number, own: number) => (align === 'start' ? at : align === 'end' ? at + length - own : at + (length - own) / 2);
  const vertical = side === 'top' || side === 'bottom';
  const x = inside(vertical ? along(anchor.x, anchor.width, size.width) : side === 'left' ? anchor.x - gap - size.width : anchor.x + anchor.width + gap, size.width, area.width);
  const y = inside(vertical ? (side === 'top' ? anchor.y - gap - size.height : anchor.y + anchor.height + gap) : along(anchor.y, anchor.height, size.height), size.height, area.height);
  // where an arrow belongs, along the side that faces the anchor
  const arrow = vertical ? clamp(anchor.x + anchor.width / 2 - x, 14, size.width - 14) : clamp(anchor.y + anchor.height / 2 - y, 14, size.height - 14);
  return { side, x: Math.round(x), y: Math.round(y), arrow };
};

const rectOf = (h: Handle): Rect => {
  const m = h.measure();
  return { x: m.pageX, y: m.pageY, width: m.width, height: m.height };
};

/** A box next to a part of the window. It is laid out first, then it has a size and can be placed. */
const Floating = (p: {
  anchor: () => Rect; placement: Placement; align?: 'start' | 'center' | 'end'; gap?: number; arrow?: boolean; shown: () => boolean; color: () => string; style?: Style<ViewStyle>; testID?: string; children?: Child;
}) => {
  const [size, setSize] = createSignal<Size | null>(null);
  const at = createMemo(() => (size() ? placeNear(p.anchor(), size()!, windowInfo(), p.placement, p) : null));
  const on = () => !!at() && p.shown();
  const arrow = () => {
    const a = at();
    if (!a || !p.arrow) return null;
    const along = { top: 'left', bottom: 'left', left: 'top', right: 'top' }[a.side];
    const edge = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[a.side];
    return <View style={{ position: 'absolute', [along]: a.arrow - 6, [edge]: -5, width: 12, height: 12, rotate: 45, borderRadius: 2, backgroundColor: p.color }} />;
  };
  return (
    <View
      onLayout={(l) => setSize({ width: l.width, height: l.height })} testID={p.testID} catchTouches
      style={{ position: 'absolute', left: 0, top: 0, maxWidth: () => windowInfo().width - 16, translateX: () => at()?.x ?? 0, translateY: () => at()?.y ?? 0, opacity: () => (on() ? 1 : 0) }}
    >
      <View transition={140} style={{ opacity: () => (on() ? 1 : 0), scale: () => (on() ? 1 : 0.94) }}>
        {arrow}
        <View style={{ backgroundColor: p.color, borderRadius: 12, ...p.style }}>{p.children}</View>
      </View>
    </View>
  );
};

const cover = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
const shadow = '0 6px 24px rgba(0,0,0,0.25)';

/** An overlay that comes and goes softly (as `shown` says); returns what closes it. */
export const openSoft = (render: (shown: () => boolean, close: () => void) => Child) => {
  const [shown, setShown] = createSignal(false);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    setShown(false);
    setTimeout(remove, 200);
  };
  const remove = openOverlay(() => {
    setTimeout(() => !closed && setShown(true), 30);
    return render(shown, close);
  });
  return close;
};

// ---- menu

export interface PopupItem {
  label: Str;
  value: string;
  icon?: IconName;
  destructive?: boolean;
  disabled?: boolean;
  selected?: boolean;
}

/** A menu at a part of the window; null: nothing was chosen. */
export const showPopup = (anchor: Rect, items: readonly PopupItem[], o: { placement?: Placement; align?: 'start' | 'center' | 'end'; width?: number } = {}) =>
  new Promise<string | null>((resolve) => {
    openSoft((shown, close) => {
      const done = (value: string | null) => {
        close();
        resolve(value);
      };
      onBack(() => done(null));
      return (
        <>
          <View testID='popup-mask' feedback={false} onPress={() => done(null)} style={cover} />
          <Floating anchor={() => anchor} placement={o.placement ?? 'bottom'} align={o.align ?? 'end'} gap={4} shown={shown} color={() => theme().c[theme().mode === 'dark' ? 'buttonBg' : 'bgElevated']} style={{ width: o.width ?? 220, paddingVertical: 5, boxShadow: shadow }} testID='popup'>
            {items.map((item) => {
              const color = () => theme().c[item.destructive ? 'error' : 'text'];
              return (
                <View testID={`popup-${item.value}`} onPress={() => !item.disabled && done(item.value)} style={{ minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, opacity: item.disabled ? 0.4 : 1 }}>
                  {item.icon && <Icon name={item.icon} size={19} color={color} />}
                  <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, color }}>{item.label}</Text>
                  {item.selected && <Icon name={icons.check} size={18} color={col('primary')} />}
                </View>
              );
            })}
          </Floating>
        </>
      );
    });
  });

/** What opens a menu next to it when it is pressed. */
export const PopupMenu = (p: { items: MaybeSignal<readonly PopupItem[]>; onSelect: (value: string) => void; placement?: Placement; align?: 'start' | 'center' | 'end'; width?: number; style?: Style<ViewStyle>; testID?: string; children?: Child }) => {
  let own: Handle;
  const open = async () => {
    const value = await showPopup(rectOf(own), val(p.items), p);
    if (value !== null) p.onSelect(value);
  };
  return <View ref={(h) => (own = h)} testID={p.testID} onPress={open} style={{ alignSelf: 'flex-start', ...p.style }}>{p.children}</View>;
};

// ---- tooltip

/** A hint that is shown when its children are held (or pressed), for a moment. */
export const Tooltip = (p: { text: Str; placement?: Placement; trigger?: 'longPress' | 'press'; ms?: number; style?: Style<ViewStyle>; testID?: string; children?: Child }) => {
  let own: Handle;
  const open = (hovered = false) => {
    const anchor = rectOf(own);
    return openSoft((shown, close) => {
      if (!hovered) {
        const timer = setTimeout(close, p.ms ?? 2500);
        onCleanup(() => clearTimeout(timer));
      }
      onBack(close);
      return (
        <>
          {!hovered && <View testID='tooltip-mask' feedback={false} onPress={close} style={cover} />}
          <Floating anchor={() => anchor} placement={p.placement ?? 'top'} gap={9} arrow shown={shown} color={() => theme().c[theme().mode === 'dark' ? 'border' : 'text']} testID='tooltip' style={{ maxWidth: 260, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 9 }}>
            <Text testID='tooltip-text' style={{ fontSize: 14, color: '#ffffff' }}>{p.text}</Text>
          </Floating>
        </>
      );
    });
  };
  // a mouse that stays there
  let wait: any;
  let hide = () => {};
  const onHover = (inside: boolean) => {
    clearTimeout(wait);
    hide();
    hide = () => {};
    if (inside) wait = setTimeout(() => (hide = open(true)), 500);
  };
  onCleanup(() => onHover(false));
  return <View ref={(h) => (own = h)} testID={p.testID} onHover={onHover} {...(p.trigger === 'press' ? { onPress: () => void open() } : { onLongPress: () => void open() })} style={{ alignSelf: 'flex-start', ...p.style }}>{p.children}</View>;
};

// ---- tour

const targets = new Map<string, Handle>();
/** What a step of a tour can point at. */
export const TourTarget = (p: { id: string; style?: Style<ViewStyle>; children?: Child }) => {
  let own: Handle;
  onCleanup(() => targets.get(p.id) === own && targets.delete(p.id));
  return <View ref={(h) => targets.set(p.id, (own = h))} style={p.style}>{p.children}</View>;
};

export interface TourStep {
  /** of a TourTarget; without it the card is in the middle */
  target?: string;
  title?: Str;
  text: Str;
  placement?: Placement;
  /** e.g. scroll to the target */
  before?: () => void | Promise<void>;
}

/** Shows one thing after another; true: up to the end. */
export const startTour = (steps: readonly TourStep[]) =>
  new Promise<boolean>((resolve) => {
    openSoft((shown, close) => {
      const [index, setIndex] = createSignal(0);
      const hole = createMotion({ x: windowInfo().width / 2, y: windowInfo().height / 2, width: 0, height: 0 });
      let gone = false;
      onCleanup(() => (gone = true));
      const done = (all: boolean) => {
        close();
        resolve(all);
      };
      onBack(() => done(false));
      const step = () => steps[index()];
      const go = async (i: number, animated: boolean) => {
        setIndex(i);
        await step().before?.();
        if (gone) return;
        const target = targets.get(step().target || '');
        const r = target && rectOf(target);
        const { width, height } = untrack(windowInfo);
        const to = r ? { x: r.x - 6, y: r.y - 6, width: r.width + 12, height: r.height + 12 } : { x: width / 2, y: height / 2, width: 0, height: 0 };
        if (animated) hole.to(to, { duration: 260 });
        else hole.set(to);
      };
      createEffect(() => {
        windowInfo(); // what it points at may have moved
        untrack(() => void go(index(), false));
      });
      const mask = (style: Style<ViewStyle>) => <View transition={180} catchTouches feedback={false} onPress={() => {}} style={{ position: 'absolute', backgroundColor: col('mask'), opacity: () => (shown() ? 1 : 0), ...style }} />;
      const px = (fn: () => number) => () => Math.max(0, fn());
      const bottom = () => hole().y + hole().height;
      const right = () => hole().x + hole().width;
      const last = () => index() === steps.length - 1;
      return (
        <>
          {mask({ top: 0, left: 0, right: 0, height: px(() => hole().y) })}
          {mask({ bottom: 0, left: 0, right: 0, height: px(() => windowInfo().height - bottom()) })}
          {mask({ left: 0, top: px(() => hole().y), width: px(() => hole().x), height: px(() => hole().height) })}
          {mask({ right: 0, top: px(() => hole().y), width: px(() => windowInfo().width - right()), height: px(() => hole().height) })}
          <View testID='tour-hole' catchTouches feedback={false} onPress={() => {}} style={{ position: 'absolute', left: () => hole().x, top: () => hole().y, width: () => hole().width, height: () => hole().height, borderRadius: 8, borderWidth: 2, borderColor: () => (hole().width ? theme().c.primary : 'transparent') }} />
          {() => {
            const s = step();
            return (
              <Floating anchor={hole} placement={s.placement ?? 'bottom'} gap={12} shown={shown} color={col('bgElevated')} testID='tour' style={{ width: Math.min(320, windowInfo().width - 32), padding: 16, gap: 8, borderRadius: 14, boxShadow: shadow }}>
                <Text style={{ fontSize: 12, color: col('textTertiary') }}>{`${index() + 1} / ${steps.length}`}</Text>
                {s.title && <Text testID='tour-title' style={{ fontSize: 17, fontWeight: '700', color: col('text') }}>{s.title}</Text>}
                <Text style={{ fontSize: 15, lineHeight: 21, color: col('textSecondary') }}>{s.text}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                  {!last() && <Button kind='ghost' size='small' title={t('ln.skip', 'Skip')} onPress={() => done(false)} style={{ paddingHorizontal: 4 }} testID='tour-skip' />}
                  <View style={{ flex: 1 }} />
                  {index() > 0 && <Button size='small' title={t('ln.previous', 'Back')} onPress={() => go(index() - 1, true)} testID='tour-previous' />}
                  <Button kind='primary' size='small' title={last() ? t('ln.finish', 'Finish') : t('ln.next', 'Next')} onPress={() => (last() ? done(true) : go(index() + 1, true))} testID='tour-next' />
                </View>
              </Floating>
            );
          }}
        </>
      );
    });
  });

// ---- loading

let hideLoading: (() => void) | null = null;
/** Keeps everything from being touched until it is hidden. */
export const Loading = {
  show: (text?: Str) => {
    Loading.hide();
    const hide = (hideLoading = openSoft((shown) => {
      onBack(() => {}); // it isn't the user's to close
      return (
        <View testID='loading' catchTouches style={{ ...cover, alignItems: 'center', justifyContent: 'center' }}>
          <View transition={160} style={{ ...cover, backgroundColor: col('mask'), opacity: () => (shown() ? 0.6 : 0) }} />
          <View transition={160} style={{ minWidth: 120, minHeight: 110, maxWidth: 240, padding: 18, gap: 14, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(30,30,32,0.92)', opacity: () => (shown() ? 1 : 0) }}>
            <Spinner size='large' style={{ color: '#ffffff' }} />
            <Text testID='loading-text' style={{ fontSize: 15, textAlign: 'center', color: '#ffffff' }}>{text ?? t('ln.loading', 'Loading…')}</Text>
          </View>
        </View>
      );
    }));
    return hide;
  },
  hide: () => {
    hideLoading?.();
    hideLoading = null;
  },
  /** while something is done */
  during: async <T,>(work: Promise<T>, text?: Str): Promise<T> => {
    const hide = Loading.show(text);
    try {
      return await work;
    } finally {
      hide();
    }
  },
};

// ---- notification

let hideBanner: (() => void) | null = null;
/** A message at the top; it goes away by itself, or when it is pushed up. */
export const Banner = {
  show: (p: { title?: Str; text: Str; icon?: IconName; ms?: number; onPress?: () => void }) => {
    hideBanner?.();
    const hide = openSoft((shown, close) => {
      const timer = setTimeout(close, p.ms ?? 4500);
      onCleanup(() => clearTimeout(timer));
      const [drag, setDrag] = createSignal(0);
      const side = () => Math.max(10, (windowInfo().width - 440) / 2);
      return (
        <View
          testID='banner' transition={() => (drag() ? 0 : 220)} grabTouches
          onTouch={gesture({
            onPan: (g) => setDrag(Math.min(6, g.dy)),
            onEnd: (g) => (g.dy < -24 || g.vy < -500 ? (setDrag(0), close()) : setDrag(0)),
            onTap: () => {
              close();
              p.onPress?.();
            },
          })}
          style={{
            position: 'absolute', top: () => insets().top + 8, left: side, right: side, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: col('border'),
            backgroundColor: col('bgElevated'), boxShadow: shadow, translateY: () => (shown() ? drag() : -(insets().top + 140)),
          }}
        >
          <View style={{ width: 36, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: col('primaryBg') }}><Icon name={p.icon ?? icons.bell} size={20} color={col('primary')} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            {p.title && <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: col('text') }}>{p.title}</Text>}
            <Text testID='banner-text' numberOfLines={3} style={{ fontSize: 14, color: col('textSecondary') }}>{p.text}</Text>
          </View>
        </View>
      );
    });
    hideBanner = hide;
    return hide;
  },
};

// ---- dialog

export interface DialogButton {
  title: Str;
  kind?: 'primary' | 'secondary' | 'destructive';
  disabled?: MaybeSignal<boolean>;
  onPress: () => void;
  testID?: string;
}
/** A sheet with a title, anything, and buttons. */
export const Dialog = (p: { visible: () => boolean; onClose: () => void; title?: Str; buttons?: DialogButton[]; testID?: string; children?: Child }) => (
  <BottomSheet
    visible={p.visible} onClose={p.onClose} maxWidth={520} maxHeight={() => windowInfo().height * 0.9} color={() => theme().c[theme().mode === 'dark' ? 'bgElevated' : 'bg']} testID={p.testID}
    head={p.title && <Text style={{ paddingTop: 14, paddingHorizontal: 20, fontSize: 19, fontWeight: '700', textAlign: 'center', color: col('text') }}>{p.title}</Text>}
  >
    <View style={{ padding: 20, paddingTop: 14, gap: 18, paddingBottom: () => insets().bottom + 16 }}>
      {p.children}
      {p.buttons && <View style={{ gap: 10 }}>{p.buttons.map((b) => <Button block size='large' {...b} />)}</View>}
    </View>
  </BottomSheet>
);

// ---- a sheet with several heights

/** A sheet in front of a page (its last child). heights: parts of the page's height; its content may scroll. */
export const DragSheet = (p: { heights: readonly number[]; at: MaybeSignal<number>; onChange: (index: number) => void; mask?: boolean; head?: Child; testID?: string; children?: Child }) => {
  const [page, setPage] = createSignal(0);
  const [drag, setDrag] = createSignal<number | null>(null);
  const [room, setRoom] = createSignal(0); // of the content: all it may need on the way
  const heights = createMemo(() => p.heights.map((h) => Math.round(h * page())));
  const max = () => Math.max(0, ...heights());
  const rest = () => heights()[clamp(val(p.at), 0, heights().length - 1)] || 0;
  const height = () => drag() ?? rest();
  createEffect(() => {
    const h = rest();
    if (drag() !== null) return;
    if (h >= untrack(room)) return void setRoom(h);
    const timer = setTimeout(() => setRoom(h), 280);
    onCleanup(() => clearTimeout(timer));
  });
  const end = (h: number, vy: number) => {
    const to = h - vy * 0.15;
    const list = heights();
    const i = list.reduce((best, x, k) => (Math.abs(x - to) < Math.abs(list[best] - to) ? k : best), 0);
    setDrag(null);
    if (i !== val(p.at)) p.onChange(i);
  };
  let from = 0;
  return (
    <View pointerEvents='box-none' onLayout={(l) => setPage(l.height)} style={{ ...cover, overflow: 'hidden' }}>
      {p.mask && (
        <View
          transition={250} feedback={false} onPress={() => p.onChange(0)} pointerEvents={() => (val(p.at) ? 'auto' : 'none')}
          style={{ ...cover, backgroundColor: col('mask'), opacity: () => (val(p.at) ? 1 : 0) }}
        />
      )}
      <View
        testID={p.testID} transition={() => (drag() === null && page() ? 260 : 0)} catchTouches
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: max, translateY: () => max() - height(), borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden', backgroundColor: col('bgElevated'), boxShadow: '0 -2px 14px rgba(0,0,0,0.15)' }}
      >
        <View style={{ height: room }}>
          <View
            testID={p.testID && `${p.testID}-head`} grabTouches
            onTouch={gesture({
              slop: 3,
              onStart: () => (from = rest()),
              onPan: (g) => {
                setRoom(max());
                setDrag(clamp(from - g.dy, Math.min(...heights()) - 20, max()));
              },
              onEnd: (g) => drag() !== null && end(drag()!, g.vy),
              onTap: () => p.onChange((val(p.at) + 1) % p.heights.length),
            })}
          >
            <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: 7, marginBottom: 7, backgroundColor: col('textTertiary') }} />
            {p.head}
          </View>
          <View style={{ flex: 1 }}>{p.children}</View>
        </View>
      </View>
    </View>
  );
};
