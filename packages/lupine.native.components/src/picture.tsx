// A picture with its states (Image of lupine.native.core is the plain one): a placeholder while it loads, a fade when it
// is there, a broken picture to press for another try, loading only when it comes near the window (lazy), a press to
// see it in full size (preview).
import { Child, Handle, Image, MaybeSignal, RequestHeaders, Style, Text, View, ViewStyle, windowInfo } from 'lupine.native.core';
import { createEffect, createMemo, createSignal, onCleanup, untrack } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { Skeleton } from './controls';
import { tr } from './i18n';
import { Icon } from './icons';
import { openImages } from './image-viewer';
import { col } from './theme';
import { val } from './ui';

type Box = Style<ViewStyle>;
const cover = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

// lazy pictures that are waiting: they look where they are on a scroll, and every 300 ms
const waiting = new Set<() => void>();
let poll: ReturnType<typeof setInterval> | undefined;
const look = () => waiting.forEach((check) => check());
const wait = (check: () => void) => {
  waiting.add(check);
  poll = poll ?? setInterval(look, 300);
  return () => {
    waiting.delete(check);
    if (!waiting.size && poll !== undefined) {
      clearInterval(poll);
      poll = undefined;
    }
  };
};
/** Lazy Pictures look at once whether they have come near the window: give it to the onScroll of a scroll view (optional: they also look every 300 ms). */
export const lazyPictures = () => look();

/** Is a box of the window (pageY, height) within margin px of what is visible? */
export const nearWindow = (pageY: number, height: number, windowHeight: number, margin: number) => pageY + height >= -margin && pageY <= windowHeight + margin;

/** Something that can be measured: the scroll view that a lazy one is in. */
export type LazyRoot = Handle | undefined | (() => Handle | undefined);
/** Is a box near what is visible: of the window, and of the scroll view it is in (root) if it is given? */
export const nearRoot = (m: { pageY: number; height: number }, margin: number, root?: LazyRoot) => {
  if (!nearWindow(m.pageY, m.height, windowInfo().height, margin)) return false;
  const r = typeof root === 'function' ? root() : root;
  if (!r) return true;
  const v = r.measure();
  return v.height <= 0 || nearWindow(m.pageY - v.pageY, m.height, v.height, margin);
};

export interface PictureProps {
  src: MaybeSignal<string | undefined>;
  /** a size, or a width and an aspectRatio (width / height); without a width it is as wide as there is room */
  width?: number | `${number}%`;
  height?: number;
  aspectRatio?: number;
  /** default cover */
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
  radius?: number;
  /** a circle */
  round?: boolean;
  /** what is shown while it loads: 'skeleton' (default), 'icon', 'none', or anything */
  placeholder?: 'skeleton' | 'icon' | 'none' | Child;
  /** ms of the fade when it is there, 0 for none; default 250 */
  fade?: number;
  /** it is loaded when it comes near the window (margin px, default 300); see lazyPictures */
  lazy?: boolean;
  margin?: number;
  /** the scroll view it is in: near what is visible of it, not only of the window (a short scroll view in a page) */
  root?: LazyRoot;
  /** the broken picture can be pressed for another try, default true */
  retry?: boolean;
  /** a press shows it in full size (openImages); or the pictures to swipe through, with index: this one among them */
  preview?: boolean | readonly string[];
  index?: number;
  onPress?: () => void;
  onLoad?: (size: { width: number; height: number }) => void;
  onError?: (message: string) => void;
  headers?: MaybeSignal<RequestHeaders | undefined>;
  /** the background: while there is no picture, and around one that doesn't fill the box (contain); default a gray until it is there */
  background?: MaybeSignal<string>;
  style?: Box;
  testID?: string;
}

/**
 * <Picture src={url} width={160} aspectRatio={4 / 3} radius={8} lazy preview />
 * testIDs: <id>, <id>-image, <id>-loading (the placeholder), <id>-error, <id>-retry; <id>-loaded is there once it is.
 */
export const Picture = (p: PictureProps) => {
  const [state, setState] = createSignal<'waiting' | 'loading' | 'loaded' | 'error'>(p.lazy ? 'waiting' : 'loading');
  const [attempt, setAttempt] = createSignal(0);
  const started = createMemo(() => state() !== 'waiting');
  const pending = createMemo(() => state() === 'waiting' || state() === 'loading');
  const loaded = createMemo(() => state() === 'loaded');
  const failed = createMemo(() => state() === 'error');
  const again = () => {
    if (state() !== 'error' || !(p.retry ?? true)) return;
    setAttempt(attempt() + 1);
    setState('loading');
  };
  const [box, setBox] = createSignal({ width: 0, height: 0 });
  let self: Handle | undefined;
  if (p.lazy) {
    const margin = p.margin ?? 300;
    const check = () => {
      if (!self || box().height <= 0) return;
      const m = self.measure();
      if (nearRoot(m, margin, p.root)) {
        stop();
        setState('loading');
      }
    };
    const stop = wait(check);
    onCleanup(stop);
    createEffect(() => box().height > 0 && untrack(check));
  }
  const radius = () => (p.round ? Math.max(box().width, box().height) / 2 : p.radius ?? 0);
  const fade = p.fade ?? 250;
  const press = p.onPress ?? (p.preview ? () => {
    const src = val(p.src);
    if (!src) return;
    const list = Array.isArray(p.preview) ? (p.preview as readonly string[]) : [src];
    openImages({ images: list, index: Array.isArray(p.preview) ? p.index ?? Math.max(0, list.indexOf(src)) : 0 });
  } : undefined);

  const placeholder = () => {
    const kind = p.placeholder ?? 'skeleton';
    if (kind === 'none') return null;
    if (kind === 'skeleton') return <Skeleton radius={0} style={{ ...cover, height: '100%' }} />;
    if (kind === 'icon') return <View style={{ ...cover, alignItems: 'center', justifyContent: 'center' }}><Icon name={icons.image} size={Math.max(16, Math.min(40, box().width / 3))} color={col('textTertiary')} /></View>;
    return kind as Child;
  };
  return (
    <View
      testID={p.testID} ref={(h) => (self = h)} onLayout={(l) => setBox({ width: l.width, height: l.height })}
      onPress={() => (state() === 'error' ? again() : state() === 'loaded' && press?.())}
      feedback={!!press}
      style={{
        overflow: 'hidden', width: p.width, height: p.height, aspectRatio: p.aspectRatio ?? (p.round && p.height === undefined ? 1 : undefined),
        borderRadius: radius, backgroundColor: () => (p.background !== undefined ? val(p.background) : loaded() ? 'transparent' : col('separator')()), ...p.style,
      }}
    >
      {() => (pending() ? <View testID={p.testID && `${p.testID}-loading`} pointerEvents='none' style={cover}>{placeholder()}</View> : null)}
      {() => {
        const src = val(p.src);
        attempt(); // another try: a new image
        if (!started() || !src) return null;
        // another src or try: from the start, before the new image can say it is there (a data: one can at once)
        untrack(() => state() !== 'loading' && setState('loading'));
        return (
          <Image
            testID={p.testID && `${p.testID}-image`} src={src} resizeMode={p.resizeMode ?? 'cover'} headers={p.headers} transition={fade}
            onLoad={(size) => {
              setState('loaded');
              p.onLoad?.(size);
            }}
            onError={(message) => {
              setState('error');
              p.onError?.(message);
            }}
            style={{ ...cover, opacity: () => (loaded() ? 1 : 0) }}
          />
        );
      }}
      {() =>
        loaded() ? <View testID={p.testID && `${p.testID}-loaded`} pointerEvents='none' style={{ position: 'absolute', width: 0, height: 0 }} /> : null
      }
      {() =>
        failed() ? (
          <View testID={p.testID && `${p.testID}-error`} style={{ ...cover, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 4 }}>
            <Icon name={icons.image} size={Math.max(16, Math.min(32, box().width / 4))} color={col('textTertiary')} />
            {(p.retry ?? true) && box().height >= 64 && (
              <View testID={p.testID && `${p.testID}-retry`} onPress={again} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Icon name={icons.rotateCw} size={13} color={col('textSecondary')} />
                <Text style={{ fontSize: 12, color: col('textSecondary') }}>{tr('ln.retry', 'Try again')}</Text>
              </View>
            )}
          </View>
        ) : null
      }
    </View>
  );
};
