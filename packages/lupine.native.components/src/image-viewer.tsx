import { Child, createMotion, For, gesture, Image, insets, onBack, Platform, Text, TouchPoint, View, windowInfo } from 'lupine.native.core';
import { createMemo, createSignal } from 'lupine.core';
import { clamp } from './controls';
import { openSoft } from './popups';
import { IconButton } from './ui';
import * as icons from 'lupine.core/icons';
import type { IconDef } from './icons';

const cover = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
const gap = 16; // between two pictures

type Zoom = { scale: number; x: number; y: number };
type Size = { width: number; height: number };
const still: Zoom = { scale: 1, x: 0, y: 0 };
/** inside its limits */
const limit = (z: Zoom, size: Size, max: number): Zoom => {
  const scale = clamp(z.scale, 1, max);
  const w = ((scale - 1) * size.width) / 2;
  const h = ((scale - 1) * size.height) / 2;
  return { scale, x: clamp(z.x, -w, w), y: clamp(z.y, -h, h) };
};
/** another scale; what is at (x, y) stays there */
const zoomAt = (from: Zoom, scale: number, x: number, y: number, size: Size): Zoom => {
  const cx = x - size.width / 2;
  const cy = y - size.height / 2;
  const k = scale / from.scale;
  return { scale, x: cx - (cx - from.x) * k, y: cy - (cy - from.y) * k };
};

/** Pictures in full size: swipe from one to the next, pinch or double tap to zoom, push down to close. */
export const openImages = (p: { images: readonly string[]; index?: number; onLongPress?: (index: number) => void; onIndex?: (index: number) => void }) =>
  openSoft((shown, close) => {
    const [index, setIndex] = createSignal(p.index ?? 0);
    const strip = createMotion(0); // beside the picture
    const down = createMotion(0);
    const zoom = createMotion(still);
    const size = windowInfo;
    onBack(close);

    const go = (by: number) => {
      const next = clamp(index() + by, 0, p.images.length - 1);
      const width = size().width + gap;
      if (next === index()) return void strip.to(0, { duration: 200 });
      // the next one becomes the one in the middle, from where it is now
      setIndex(next);
      p.onIndex?.(next);
      zoom.set(still);
      strip.set(strip() + by * width);
      strip.to(0, { duration: 260 });
    };

    let from = zoom();
    let axis: 'x' | 'y' | null = null;
    const begin = () => {
      zoom.stop();
      from = zoom();
      axis = null;
    };
    const onDoubleTap = (f: TouchPoint) => zoom.to(zoom().scale > 1 ? still : limit(zoomAt(zoom(), 2.5, f.x, f.y, size()), size(), 5), { duration: 220 });
    const touch = gesture({
      slop: 6,
      onStart: begin,
      // also a pinch of a trackpad, which has no finger that starts
      onPinchStart: begin,
      onPinch: (g) => {
        const z = zoomAt(from, clamp(from.scale * g.scale, 0.7, 6), g.x, g.y, size());
        zoom.set({ ...z, x: z.x + g.dx, y: z.y + g.dy });
      },
      onPinchEnd: () => {
        from = limit(zoom(), size(), 5);
        zoom.to(from, { duration: 180 });
      },
      onPan: (g) => {
        if (from.scale > 1) return void zoom.set(limit({ ...from, x: from.x + g.dx, y: from.y + g.dy }, size(), 5));
        axis = axis || (Math.abs(g.dx) > Math.abs(g.dy) ? 'x' : 'y');
        const edge = (g.dx > 0 && index() === 0) || (g.dx < 0 && index() === p.images.length - 1);
        if (axis === 'x') strip.set(edge ? g.dx / 3 : g.dx);
        else down.set(Math.max(0, g.dy));
      },
      onEnd: (g) => {
        if (axis === 'x') {
          const far = Math.abs(g.dx) > size().width / 3 || Math.abs(g.vx) > 400;
          go(far ? (g.dx < 0 ? 1 : -1) : 0);
        } else if (axis === 'y') {
          if (g.dy > 110 || g.vy > 700) close();
          else down.to(0, { duration: 180 });
        }
      },
      onDoubleTap,
      onLongPress: () => p.onLongPress?.(index()),
    });
    const near = createMemo(() => [index() - 1, index(), index() + 1].filter((i) => p.images[i]));
    const picture = (i: number) => {
      const on = () => i === index();
      return (
        <View
          pointerEvents='none'
          style={{ ...cover, overflow: 'hidden', translateX: () => strip() + (i - index()) * (size().width + gap), translateY: () => (on() ? down() : 0), opacity: () => (on() ? clamp(1 - down() / 500, 0.4, 1) : 1) }}
        >
          <View style={{ ...cover, scale: () => (on() ? zoom().scale : 1), translateX: () => (on() ? zoom().x : 0), translateY: () => (on() ? zoom().y : 0) }}>
            <Image src={p.images[i]} resizeMode='contain' style={cover} />
          </View>
        </View>
      );
    };
    const desktop = !/android|ios/.test(Platform.OS);
    const arrow = (by: number, name: IconDef) =>
      desktop && (
        <View pointerEvents={() => (p.images[index() + by] ? 'auto' : 'none')} style={{ position: 'absolute', top: '50%', marginTop: -20, ...(by < 0 ? { left: 12 } : { right: 12 }), borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.45)', opacity: () => (p.images[index() + by] ? 1 : 0) }}>
          <IconButton name={name} size={24} color='#ffffff' onPress={() => go(by)} testID={by < 0 ? 'images-previous' : 'images-next'} />
        </View>
      );
    return (
      <View testID='images' transition={200} catchTouches style={{ ...cover, opacity: () => (shown() ? 1 : 0) }}>
        <View style={{ ...cover, backgroundColor: '#000000', opacity: () => clamp(1 - down() / 400, 0.2, 1) }} />
        <View testID='images-touch' grabTouches onTouch={touch} style={cover}>
          <For each={near}>{picture}</For>
        </View>
        {arrow(-1, icons.chevronLeft)}
        {arrow(1, icons.chevronRight)}
        <View style={{ position: 'absolute', top: () => insets().top + 6, left: 10, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.45)' }}><IconButton name={icons.x} size={22} color='#ffffff' onPress={close} testID='images-close' /></View>
        {p.images.length > 1 && (
          <View pointerEvents='none' style={{ position: 'absolute', left: 0, right: 0, bottom: () => insets().bottom + 14, alignItems: 'center' }}>
            <View style={{ paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.45)' }}><Text testID='images-index' style={{ fontSize: 14, color: '#ffffff' }}>{() => `${index() + 1} / ${p.images.length}`}</Text></View>
          </View>
        )}
      </View>
    );
  });

/** Something that can be zoomed where it is: pinch, double tap, move. onZoom: e.g. to stop a pager around it meanwhile. */
export const Zoomable = (p: { max?: number; onZoom?: (zoomed: boolean) => void; onLongPress?: () => void; testID?: string; children?: Child }) => {
  const max = p.max ?? 4;
  const zoom = createMotion(still);
  const [size, setSize] = createSignal<Size>({ width: 0, height: 0 });
  let from = still;
  const settle = (z: Zoom) => {
    from = limit(z, size(), max);
    zoom.to(from, { duration: 180 });
    p.onZoom?.(from.scale > 1);
  };
  return (
    <View
      testID={p.testID} onLayout={setSize} grabTouches={() => zoom().scale > 1} style={{ flex: 1, overflow: 'hidden' }}
      onTouch={gesture({
        onStart: () => {
          zoom.stop();
          from = zoom();
        },
        onPinchStart: () => {
          zoom.stop();
          from = zoom();
        },
        onPinch: (g) => {
          const z = zoomAt(from, clamp(from.scale * g.scale, 0.8, max * 1.2), g.x, g.y, size());
          zoom.set({ ...z, x: z.x + g.dx, y: z.y + g.dy });
        },
        onPinchEnd: () => settle(zoom()),
        onPan: (g) => from.scale > 1 && zoom.set(limit({ ...from, x: from.x + g.dx, y: from.y + g.dy }, size(), max)),
        onDoubleTap: (f) => settle(zoom().scale > 1 ? still : zoomAt(zoom(), 2.5, f.x, f.y, size())),
        onLongPress: () => p.onLongPress?.(),
      })}
    >
      <View style={{ flex: 1, scale: () => zoom().scale, translateX: () => zoom().x, translateY: () => zoom().y }}>{p.children}</View>
    </View>
  );
};
