import { createRenderEffect, createSignal, onCleanup, untrack } from 'lupine.core';
import { createRenderer as createCoreRenderer, longestIncreasing } from 'lupine.core/render';
import { Host, PropValue } from './host';
import { looks } from './fonts';
import { parseTouch, parseWheel } from './gestures';
import { Repeat, repeatText, repeatValue } from './animation';
import { onFrame } from './api';
import { Platform } from './platform';

/** hosts that run repeats themselves */
const hostRepeats = Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'web';

// The renderer is that of lupine.core (lupine.web uses it, too). What is native about it: events come as text,
// a ref is a Handle, a canvas is painted by draw. nativeHost adds these to a host of a platform; on the web the
// result is the native host of the html host (primitives and html elements in one tree).
export const nativeHost = <N>(host: Host<N>): Host<N> => {
  const createHandle = (node: N): Handle => ({
    focus: () => host.command?.(node, 'focus'),
    blur: () => host.command?.(node, 'blur'),
    scrollTo: (p) => host.command?.(node, 'scrollTo', `${p.x ?? 0},${p.y ?? 0},${p.animated === false ? 0 : 1}`),
    measure: () => host.measure!(node),
    command: (name, value) => host.command?.(node, name, value),
  });

  /** A canvas is painted again when its size or a signal it reads changes. */
  const bindDraw = (node: N, paint: (ctx: any, size: { width: number; height: number }) => void, props: any) => {
    // a width and a height in its style: painted at once, before the layout tells the size (a mini program measures late)
    const st = props.style;
    const fixed = st && typeof st === 'object' && !Array.isArray(st) && typeof st.width === 'number' && typeof st.height === 'number';
    const [size, setSize] = createSignal(fixed ? { width: st.width as number, height: st.height as number } : { width: 0, height: 0 });
    host.setEvent(node, 'layout', (p) => {
      const l = payloads.layout(p);
      if (l.width !== size().width || l.height !== size().height) setSize({ width: l.width, height: l.height });
      props.onLayout?.(l);
    });
    createRenderEffect(() => {
      looks();
      const s = size();
      if (s.width > 0 && s.height > 0) host.draw!(node, s.width, s.height, (ctx) => paint(ctx, s));
    });
    return true;
  };

  /** repeat: the host runs it (iOS, Android, HarmonyOS, the web: no JavaScript in its frames); elsewhere a frame loop here */
  const bindRepeat = (node: N, value: any) => {
    createRenderEffect(() => {
      const v = typeof value === 'function' ? value() : value;
      const list: Repeat[] = !v ? [] : Array.isArray(v) ? v : [v];
      // HarmonyOS: all but those that rest
      const harmony = Platform.OS === 'harmony';
      if (hostRepeats || (harmony && list.every((l) => !l.rest))) return host.setProp(node, 'repeat', list.length ? repeatText(list) : undefined);
      if (harmony) host.setProp(node, 'repeat', undefined);
      if (!list.length) return;
      let start: number | null = null;
      const stop = onFrame((now) => {
        if (start === null) start = now;
        for (const l of list) host.setStyle(node, l.prop, repeatValue(l, now - start));
      });
      onCleanup(() => {
        stop();
        for (const l of list) host.setStyle(node, l.prop, undefined);
      });
    });
    return false;
  };

  return {
    ...host,
    handle: createHandle,
    event: (node, name, handler, props) => {
      // draw has the layout
      if (name === 'layout' && props.draw) return null;
      const current = name === 'changeText' && props.value;
      if (typeof current === 'function') {
        // what the app has rejected must not stay in the field
        return (text) => {
          handler(text);
          const kept = untrack(current);
          if (kept !== text) host.setProp(node, 'value', kept as PropValue);
        };
      }
      const convert = payloads[name];
      return convert ? (p) => handler(convert(p)) : handler;
    },
    special: { draw: bindDraw, repeat: bindRepeat },
  };
};

export const createRenderer = <N>(host: Host<N>) => createCoreRenderer(nativeHost(host));

/** What `ref` gets. */
export interface Handle {
  focus(): void;
  blur(): void;
  scrollTo(p: { x?: number; y?: number; animated?: boolean }): void;
  measure(): { x: number; y: number; width: number; height: number; pageX: number; pageY: number };
  command(name: string, value?: string | number | boolean): void;
}

/** Events that the hosts send as text. */
const payloads: { [event: string]: (p: any) => any } = {
  touch: (p) => (typeof p === 'string' ? parseTouch(p) : p),
  wheel: (p) => (typeof p === 'string' ? parseWheel(p) : p),
  overscroll: Number,
  layout: (p) => {
    if (typeof p !== 'string') return p;
    const [x, y, width, height] = p.split(',').map(Number);
    return { x, y, width, height };
  },
  scroll: (p) => {
    if (typeof p !== 'string') return p;
    const [x, y, contentWidth, contentHeight, width, height] = p.split(',').map(Number);
    return { x, y, contentWidth, contentHeight, width, height };
  },
  load: (p) => {
    if (typeof p !== 'string' || !/^[\d.]+,[\d.]+(,[\d.]+)?$/.test(p)) return p;
    const [width, height, duration] = p.split(',').map(Number);
    return duration === undefined ? { width, height } : { width, height, duration };
  },
  progress: (p) => {
    if (typeof p !== 'string') return p;
    const [position, duration] = p.split(',').map(Number);
    return { position, duration };
  },
  contentSize: (p) => {
    if (typeof p !== 'string') return p;
    const [width, height] = p.split(',').map(Number);
    return { width, height };
  },
  buffering: (p) => p === true || p === 1 || p === '1' || p === 'true',
};

export { longestIncreasing };
