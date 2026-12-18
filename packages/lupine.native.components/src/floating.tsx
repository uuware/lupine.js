import { Child, For, gesture, Icon as PathIcon, insets, MaybeSignal, onBack, Style, Text, View, ViewStyle, windowInfo } from 'lupine.native.core';
import { createEffect, createSignal, onCleanup } from 'lupine.core';
import { clampWindowPos, clampWindowSize, WindowRect } from './nav-logic';
import { openOverlay } from './overlay';
import { col, theme } from './theme';
import { Color, Icon, IconButton, Line, Str, val } from './ui';
import * as icons from 'lupine.core/icons';
import type { IconName } from './icons';

type Corner = { top?: number; left?: number; right?: number; bottom?: number };
const place = (at: Corner | undefined): Style<ViewStyle> => ({
  position: 'absolute', top: at?.top, left: at?.left,
  right: at?.right ?? (at?.left === undefined ? 20 : undefined),
  bottom: () => (at?.bottom !== undefined || at?.top === undefined ? (at?.bottom ?? 20) + insets().bottom : undefined),
});

/** The round button in a corner of a page; with a label a wide one. The last child of the page. */
export const Fab = (p: { icon: IconName; label?: Str; onPress: () => void; at?: Corner; size?: number; color?: Color; visible?: MaybeSignal<boolean>; testID?: string }) => {
  const size = p.size ?? 56;
  const on = () => (p.visible === undefined ? true : val(p.visible));
  return (
    <View
      testID={p.testID} transition={180} onPress={() => on() && p.onPress()} pointerEvents={() => (on() ? 'auto' : 'none')}
      style={{
        ...place(p.at), minWidth: size, height: size, borderRadius: size / 2, paddingHorizontal: p.label ? size * 0.35 : 0, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
        backgroundColor: p.color ?? col('primary'), boxShadow: '0 3px 10px rgba(0,0,0,0.3)', opacity: () => (on() ? 1 : 0), scale: () => (on() ? 1 : 0.6),
      }}
    >
      <Icon name={p.icon} size={Math.round(size * 0.43)} color={col('onPrimary')} />
      {p.label && <Text style={{ fontSize: 16, fontWeight: '600', color: col('onPrimary') }}>{p.label}</Text>}
    </View>
  );
};

/** A round button that opens into several. The last child of the page. */
export const FloatingIconMenu = (p: {
  items: { key: string; icon: IconName; label?: Str; onPress: () => void; color?: Color }[]; icon?: IconName; direction?: 'up' | 'down' | 'left' | 'right'; at?: Corner; size?: number; testID?: string;
}) => {
  const id = p.testID || 'fab';
  const size = p.size ?? 56;
  const small = size - 10;
  const direction = p.direction ?? 'up';
  const vertical = direction === 'up' || direction === 'down';
  const sign = direction === 'up' || direction === 'left' ? -1 : 1;
  const labelRight = p.at?.left !== undefined;
  const [open, setOpen] = createSignal(false);
  createEffect(() => {
    if (open()) onBack(() => setOpen(false));
  });
  return (
    <>
      <View
        testID={`${id}-mask`} transition={200} feedback={false} pointerEvents={() => (open() ? 'auto' : 'none')} onPress={() => setOpen(false)}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: col('mask'), opacity: () => (open() ? 1 : 0) }}
      />
      {p.items.map((item, i) => {
        const distance = sign * (size + 12 + i * (small + 12));
        // from below the main button
        const moved = () => (open() ? 0 : -distance);
        return (
          <View
            transition={180 + i * 30} pointerEvents={() => (open() ? 'auto' : 'none')}
            style={{ ...place(p.at), height: size, width: size, marginTop: vertical ? distance : 0, marginBottom: vertical ? -distance : 0, marginLeft: vertical ? 0 : distance, marginRight: vertical ? 0 : -distance, alignItems: 'center', justifyContent: 'center', opacity: () => (open() ? 1 : 0), translateX: () => (vertical ? 0 : moved()), translateY: () => (vertical ? moved() : 0) }}
          >
            <View
              testID={`${id}-${item.key}`} onPress={() => (setOpen(false), item.onPress())}
              style={{ width: small, height: small, borderRadius: small / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: col('bgElevated'), boxShadow: '0 2px 6px rgba(0,0,0,0.25)' }}
            >
              <Icon name={item.icon} size={Math.round(small * 0.45)} color={item.color ?? col('text')} />
            </View>
            {item.label && vertical && (
              <View pointerEvents='none' style={{ position: 'absolute', top: size / 2 - 14, height: 28, width: 180, flexDirection: 'row', justifyContent: labelRight ? 'flex-start' : 'flex-end', ...(labelRight ? { left: size + 6 } : { right: size + 6 }) }}>
                <View style={{ height: 28, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 8, backgroundColor: col('bgElevated') }}>
                  <Text numberOfLines={1} style={{ fontSize: 13, color: col('text') }}>{item.label}</Text>
                </View>
              </View>
            )}
          </View>
        );
      })}
      <View
        testID={`${id}-main`} onPress={() => setOpen(!open())}
        style={{ ...place(p.at), width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: () => theme().c[open() ? 'textSecondary' : 'primary'], boxShadow: '0 3px 10px rgba(0,0,0,0.3)' }}
      >
        <View transition={200} style={{ rotate: () => (open() ? 135 : 0) }}><Icon name={p.icon || icons.plus} size={Math.round(size * 0.45)} color={col('onPrimary')} /></View>
      </View>
    </>
  );
};

// ---- windows over the pages

export interface WindowOptions {
  title?: Str;
  content: (close: () => void) => Child;
  footer?: Child;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  resizable?: boolean;
  /** the pages behind it are dimmed and can't be touched while it is open */
  modal?: boolean;
  onClose?: () => void;
  testID?: string;
}
interface Item {
  o: WindowOptions;
  close: () => void;
}
const windows = createSignal<Item[]>([]);
let removeHost: (() => void) | null = null;

/** A window to move and resize, over the pages; returns a function that closes it. The last one touched is in front. */
export const openWindow = (o: WindowOptions) => {
  const [list, setList] = windows;
  const item: Item = {
    o,
    close: () => {
      if (!list().includes(item)) return;
      setList((l) => l.filter((x) => x !== item));
      if (!list().length) {
        removeHost?.();
        removeHost = null;
      }
      o.onClose?.();
    },
  };
  setList((l) => [...l, item]);
  if (!removeHost) removeHost = openOverlay(() => <For each={list}>{(x) => <WindowView item={x} />}</For>);
  return item.close;
};

/** Shows a window while `visible`. */
export const FloatingWindow = (p: Omit<WindowOptions, 'content'> & { visible: () => boolean; children?: Child }) => {
  let close: (() => void) | null = null;
  createEffect(() => {
    if (p.visible() && !close) close = openWindow({ ...p, content: () => p.children, onClose: () => ((close = null), p.onClose?.()) });
    else if (!p.visible()) close?.();
  });
  onCleanup(() => close?.());
  return null;
};

const WindowView = (p: { item: Item }) => {
  const { o, close } = p.item;
  const area = () => ({ w: windowInfo().width, h: windowInfo().height });
  const min = { w: o.minWidth ?? 200, h: o.minHeight ?? 120 };
  const w = Math.min(o.width ?? 400, area().w - 24);
  const h = Math.min(o.height ?? 300, area().h - insets().top - insets().bottom - 24);
  const [rect, setRect] = createSignal<WindowRect>({ x: o.x ?? Math.round((area().w - w) / 2), y: o.y ?? Math.round((area().h - h) / 2), w, h });
  const [shown, setShown] = createSignal(false);
  const timer = setTimeout(() => setShown(true), 20);
  onCleanup(() => clearTimeout(timer));
  // the window of the app may become smaller
  createEffect(() => {
    const a = area();
    setRect((r) => ({ ...r, ...clampWindowPos(r, a) }));
  });
  onBack(close);
  let start = rect();
  const front = () => {
    const [list, setList] = windows;
    if (list()[list().length - 1] !== p.item) setList((l) => [...l.filter((x) => x !== p.item), p.item]);
  };
  const win = (
    <View
      testID={o.testID} catchTouches
      style={{
        position: 'absolute', left: () => rect().x, top: () => rect().y, width: () => rect().w, height: () => rect().h, borderRadius: 12, borderWidth: 1, borderColor: col('border'), backgroundColor: col('bgElevated'), boxShadow: '0 8px 30px rgba(0,0,0,0.3)',
        opacity: () => (shown() ? 1 : 0),
      }}
    >
      <View
        testID={o.testID && `${o.testID}-title`} grabTouches
        onTouch={gesture({
          slop: 3,
          onStart: () => (start = rect()),
          onPan: (g) => setRect((r) => ({ ...r, ...clampWindowPos({ ...start, x: start.x + g.dx, y: Math.max(insets().top, start.y + g.dy) }, area()) })),
          onEnd: front,
        })}
        style={{ flexDirection: 'row', alignItems: 'center', height: 42, paddingLeft: 14, paddingRight: 46 }}
      >
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontWeight: '600', color: col('text') }}>{o.title || ''}</Text>
      </View>
      <View style={{ position: 'absolute', top: 4, right: 6 }}><IconButton name={icons.x} size={18} color={col('textSecondary')} onPress={close} testID={o.testID && `${o.testID}-close`} /></View>
      <Line />
      <View style={{ flex: 1, overflow: 'hidden', borderBottomLeftRadius: 11, borderBottomRightRadius: 11 }}>{o.content(close)}</View>
      {o.footer && [<Line />, <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, padding: 10, paddingRight: 24 }}>{o.footer}</View>]}
      {o.resizable !== false && (
        <View
          testID={o.testID && `${o.testID}-size`} grabTouches
          onTouch={gesture({
            slop: 0,
            onStart: () => (start = rect()),
            onPan: (g) => setRect((r) => ({ ...r, ...clampWindowSize({ ...start, w: start.w + g.dx, h: start.h + g.dy }, area(), min) })),
            onEnd: front,
          })}
          style={{ position: 'absolute', right: 0, bottom: 0, width: 24, height: 24 }}
        >
          <PathIcon path='M14 20L20 14M9 20L20 9' style={{ position: 'absolute', right: 3, bottom: 3, width: 14, height: 14, color: col('textTertiary') }} />
        </View>
      )}
    </View>
  );
  if (!o.modal) return win;
  return (
    <View testID={o.testID && `${o.testID}-mask`} catchTouches transition={150} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: col('mask'), opacity: () => (shown() ? 1 : 0) }}>
      {win}
    </View>
  );
};
