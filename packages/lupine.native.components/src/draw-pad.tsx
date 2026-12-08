// Drawing with a finger: a signature, and cropping a picture (an avatar).
import { Canvas, CanvasImage, Context2D, gesture, loadImage, MaybeSignal, paintPng, Style, Text, TouchEvent, View, ViewStyle } from 'lupine.native.core';
import { createEffect, createSignal, onCleanup, untrack } from 'lupine.core';
import { clamp, MarkSlider } from './controls';
import { tr } from './i18n';
import { col, theme } from './theme';
import { Color, IconButton, Str, val } from './ui';
import * as icons from 'lupine.core/icons';

type Box = Style<ViewStyle>;

/** PNG bytes as a data: URL */
export const pngDataUrl = (bytes: Uint8Array) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/png;base64,${btoa(text)}`;
};

// ---- signature

/** the points of one line: x0, y0, x1, y1, … */
export type Stroke = number[];

const round = (n: number) => String(Math.round(n * 10) / 10);
/** SVG path data of strokes, smoothed (a curve through the middles of the points); a single point is a dot. */
export const strokesToPath = (strokes: readonly Stroke[]): string =>
  strokes
    .filter((s) => s.length >= 2)
    .map((s) => {
      const p = (i: number) => `${round(s[i])} ${round(s[i + 1])}`;
      if (s.length < 4) return `M${p(0)}l0 0`;
      let d = `M${p(0)}`;
      for (let i = 2; i < s.length - 2; i += 2) d += `Q${p(i)} ${round((s[i] + s[i + 2]) / 2)} ${round((s[i + 1] + s[i + 3]) / 2)}`;
      return d + `L${p(s.length - 2)}`;
    })
    .join('');

const drawStrokes = (ctx: Context2D, strokes: readonly Stroke[], color: string, width: number) => {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  for (const s of strokes) {
    if (s.length < 2) continue;
    ctx.beginPath();
    if (s.length < 4) {
      ctx.arc(s[0], s[1], width / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.moveTo(s[0], s[1]);
    for (let i = 2; i < s.length - 2; i += 2) ctx.quadraticCurveTo(s[i], s[i + 1], (s[i] + s[i + 2]) / 2, (s[i + 1] + s[i + 3]) / 2);
    ctx.lineTo(s[s.length - 2], s[s.length - 1]);
    ctx.stroke();
  }
};

export interface SignatureHandle {
  clear(): void;
  /** the last line goes */
  undo(): void;
  isEmpty(): boolean;
  strokes(): Stroke[];
  /** SVG path data (strokesToPath) */
  toPath(): string;
  /** a whole SVG file */
  toSvg(o?: { color?: string; background?: string }): string;
  /** a PNG as a data: URL; scale: pixels per point (default 2) */
  toPng(o?: { color?: string; background?: string; scale?: number }): Promise<string>;
}

/**
 * A pad to sign on with a finger or the mouse. Undo and clear at the top right (toolbar={false}: without them, see
 * ref). Exports: strokes, SVG path data, an SVG, a PNG.
 */
export const Signature = (p: {
  penColor?: Color; penWidth?: number; height?: number; placeholder?: Str; toolbar?: boolean; disabled?: MaybeSignal<boolean>;
  onChange?: (strokes: Stroke[]) => void; ref?: (h: SignatureHandle) => void; style?: Box; testID?: string;
}) => {
  const width = p.penWidth ?? 2.5;
  const height = p.height ?? 200;
  const [strokes, setStrokes] = createSignal<Stroke[]>([], { equals: false });
  let size = { width: 0, height };
  let line: Stroke | null = null;
  const color = () => val(p.penColor ?? theme().c.text);
  const changed = () => p.onChange?.(untrack(strokes).map((s) => [...s]));
  const touch = (e: TouchEvent) => {
    if (val(p.disabled)) return;
    const { x, y } = e.point;
    if (e.type === 'start' && e.touches.length === 1) {
      line = [x, y];
      setStrokes([...untrack(strokes), line]);
    } else if (e.type === 'move' && line) {
      if (Math.hypot(x - line[line.length - 2], y - line[line.length - 1]) < 1.5) return;
      line.push(x, y);
      setStrokes(untrack(strokes));
    } else if ((e.type === 'end' || e.type === 'cancel') && line) {
      line = null;
      changed();
    }
  };
  const handle: SignatureHandle = {
    clear: () => (setStrokes([]), changed()),
    undo: () => (setStrokes(untrack(strokes).slice(0, -1)), changed()),
    isEmpty: () => !untrack(strokes).length,
    strokes: () => untrack(strokes).map((s) => [...s]),
    toPath: () => strokesToPath(untrack(strokes)),
    toSvg: (o = {}) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(size.width)}" height="${Math.round(size.height)}" viewBox="0 0 ${Math.round(size.width)} ${Math.round(size.height)}">` +
      (o.background ? `<rect width="100%" height="100%" fill="${o.background}"/>` : '') +
      `<path d="${handle.toPath()}" fill="none" stroke="${o.color ?? untrack(color)}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    toPng: async (o = {}) => {
      const list = untrack(strokes);
      const bytes = await paintPng(Math.max(1, Math.round(size.width)), Math.max(1, Math.round(size.height)), o.scale ?? 2, (ctx) => {
        if (o.background) {
          ctx.fillStyle = o.background;
          ctx.fillRect(0, 0, size.width, size.height);
        }
        drawStrokes(ctx, list, o.color ?? untrack(color), width);
      });
      return pngDataUrl(bytes);
    },
  };
  p.ref?.(handle);
  return (
    <View
      testID={p.testID} onLayout={(l) => (size = { width: l.width, height: l.height })}
      style={{ height, borderRadius: 12, borderWidth: 1, borderColor: col('border'), backgroundColor: col('inputBg'), overflow: 'hidden', ...p.style }}
    >
      <View pointerEvents='none' style={{ position: 'absolute', left: 24, right: 24, bottom: height * 0.28, height: 1, backgroundColor: col('separator') }} />
      <View pointerEvents='none' style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', opacity: () => (strokes().length ? 0 : 1) }}>
        <Text style={{ fontSize: 15, color: col('textTertiary') }}>{p.placeholder ?? tr('ln.signHere', 'Sign here')}</Text>
      </View>
      <Canvas testID={p.testID && `${p.testID}-pad`} grabTouches onTouch={touch} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} draw={(ctx) => drawStrokes(ctx, strokes(), color(), width)} />
      {p.toolbar !== false && (
        <View style={{ position: 'absolute', top: 2, right: 2, flexDirection: 'row', opacity: () => (strokes().length ? 1 : 0.35) }}>
          <IconButton name={icons.undo} size={18} color={col('textSecondary')} onPress={handle.undo} testID={p.testID && `${p.testID}-undo`} />
          <IconButton name={icons.eraser} size={18} color={col('textSecondary')} onPress={handle.clear} testID={p.testID && `${p.testID}-clear`} />
        </View>
      )}
    </View>
  );
};

// ---- cropper

/** where the picture is under the frame: scale (points per pixel of the picture), x, y (its top left in the frame) */
export interface CropState {
  scale: number;
  x: number;
  y: number;
}
/** a part of a picture, in its pixels */
export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The picture (iw × ih) as small as it can be while it covers the frame (fw × fh), in the middle. */
export const fitCrop = (iw: number, ih: number, fw: number, fh: number): CropState => {
  const scale = Math.max(fw / iw, fh / ih);
  return { scale, x: (fw - iw * scale) / 2, y: (fh - ih * scale) / 2 };
};
/** It covers the frame, and it is magnified at most maxZoom times. */
export const clampCrop = (s: CropState, iw: number, ih: number, fw: number, fh: number, maxZoom = 4): CropState => {
  const least = Math.max(fw / iw, fh / ih);
  const scale = clamp(s.scale, least, least * maxZoom);
  return { scale, x: clamp(s.x, fw - iw * scale, 0), y: clamp(s.y, fh - ih * scale, 0) };
};
/** Magnified by factor around a point of the frame (it stays where it is). */
export const zoomCrop = (s: CropState, factor: number, px: number, py: number): CropState => ({ scale: s.scale * factor, x: px - (px - s.x) * factor, y: py - (py - s.y) * factor });
/** what is in the frame, in pixels of the picture */
export const cropRect = (s: CropState, fw: number, fh: number): CropRect => ({ x: Math.round(-s.x / s.scale) + 0, y: Math.round(-s.y / s.scale) + 0, width: Math.round(fw / s.scale), height: Math.round(fh / s.scale) });

export interface CropperHandle {
  /** what is in the frame, in pixels of the picture (null: not loaded yet) */
  rect(): CropRect | null;
  /** that part as a PNG data: URL; width: of the PNG (default that of the part); a circle: transparent corners */
  toPng(o?: { width?: number }): Promise<string>;
  reset(): void;
}

/**
 * A picture moved and zoomed (two fingers, a double tap, the slider) under a fixed frame: a rectangle of aspect
 * (width / height, default 1) or a circle (an avatar). onChange: the part in the frame, in pixels of the picture.
 */
export const Cropper = (p: {
  src: MaybeSignal<string>; shape?: 'rect' | 'circle'; aspect?: number; height?: number; maxZoom?: number; zoomBar?: boolean;
  onChange?: (rect: CropRect) => void; ref?: (h: CropperHandle) => void; style?: Box; testID?: string;
}) => {
  const height = p.height ?? 320;
  const maxZoom = p.maxZoom ?? 4;
  const aspect = p.shape === 'circle' ? 1 : p.aspect ?? 1;
  const [image, setImage] = createSignal<CanvasImage | null>(null);
  const [view, setView] = createSignal({ width: 0, height });
  const [state, setState] = createSignal<CropState | null>(null);
  const frame = () => {
    const { width: w, height: h } = view();
    const fw = Math.max(1, Math.min(w - 32, (h - 32) * aspect));
    const fh = fw / aspect;
    return { x: (w - fw) / 2, y: (h - fh) / 2, w: fw, h: fh };
  };
  let gone = false;
  onCleanup(() => (gone = true));
  createEffect(() => {
    const src = val(p.src);
    setImage(null);
    setState(null);
    if (src) loadImage(src).then((img) => !gone && untrack(() => val(p.src)) === src && setImage(img), () => {});
  });
  // a new picture, or another size: it fits again
  createEffect(() => {
    const img = image();
    const f = frame();
    if (img && view().width > 0) setState(fitCrop(img.width, img.height, f.w, f.h));
  });
  const set = (s: CropState) => {
    const img = untrack(image);
    if (!img) return;
    const f = untrack(frame);
    const next = clampCrop(s, img.width, img.height, f.w, f.h, maxZoom);
    setState(next);
    p.onChange?.(cropRect(next, f.w, f.h));
  };
  const least = () => {
    const img = image();
    const f = frame();
    return img ? Math.max(f.w / img.width, f.h / img.height) : 1;
  };
  const zoom = () => (state() ? state()!.scale / least() : 1);
  const zoomTo = (z: number, px?: number, py?: number) => {
    const s = untrack(state);
    if (!s) return;
    const f = untrack(frame);
    set(zoomCrop(s, (z * untrack(least)) / s.scale, px ?? f.w / 2, py ?? f.h / 2));
  };
  let from: CropState | null = null;
  let pinchFrom: CropState | null = null;
  const touch = gesture({
    onStart: () => (from = untrack(state)),
    onPan: (g) => from && set({ ...from, x: from.x + g.dx, y: from.y + g.dy }),
    onPinch: (g) => {
      pinchFrom ??= untrack(state);
      if (!pinchFrom) return;
      const f = untrack(frame);
      const z = zoomCrop(pinchFrom, g.scale, g.x - f.x, g.y - f.y);
      set({ ...z, x: z.x + g.dx, y: z.y + g.dy });
    },
    onPinchEnd: () => {
      pinchFrom = null;
      from = untrack(state);
    },
    onDoubleTap: (g) => {
      const f = untrack(frame);
      zoomTo(untrack(zoom) > 1.5 ? 1 : 2, g.x - f.x, g.y - f.y);
    },
  });
  p.ref?.({
    rect: () => {
      const s = untrack(state);
      const f = untrack(frame);
      return s ? cropRect(s, f.w, f.h) : null;
    },
    toPng: async (o = {}) => {
      const s = untrack(state);
      const img = untrack(image);
      if (!s || !img) return '';
      const f = untrack(frame);
      const r = cropRect(s, f.w, f.h);
      const w = Math.max(1, Math.round(o.width ?? r.width));
      const h = Math.max(1, Math.round(w / aspect));
      const bytes = await paintPng(w, h, 1, (ctx) => {
        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
          ctx.clip();
        }
        ctx.drawImage(img, r.x, r.y, r.width, r.height, 0, 0, w, h);
      });
      return pngDataUrl(bytes);
    },
    reset: () => zoomTo(1),
  });
  return (
    <View testID={p.testID} style={{ gap: 6, ...p.style }}>
      <View onLayout={(l) => setView({ width: l.width, height: l.height })} style={{ height, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000000' }}>
        <Canvas
          testID={p.testID && `${p.testID}-area`} grabTouches onTouch={touch} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
          draw={(ctx, size) => {
            const img = image();
            const s = state();
            const f = frame();
            if (img && s) ctx.drawImage(img, f.x + s.x, f.y + s.y, img.width * s.scale, img.height * s.scale);
            // dark outside the frame
            ctx.fillStyle = 'rgba(0,0,0,0.55)';
            ctx.beginPath();
            ctx.rect(0, 0, size.width, size.height);
            if (p.shape === 'circle') {
              ctx.moveTo(f.x + f.w, f.y + f.h / 2);
              ctx.arc(f.x + f.w / 2, f.y + f.h / 2, f.w / 2, 0, Math.PI * 2);
            } else ctx.rect(f.x, f.y, f.w, f.h);
            ctx.fill('evenodd');
            ctx.strokeStyle = 'rgba(255,255,255,0.9)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            if (p.shape === 'circle') ctx.arc(f.x + f.w / 2, f.y + f.h / 2, f.w / 2, 0, Math.PI * 2);
            else ctx.rect(f.x, f.y, f.w, f.h);
            ctx.stroke();
            if (p.shape !== 'circle') {
              // thirds
              ctx.strokeStyle = 'rgba(255,255,255,0.35)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              for (const i of [1, 2]) {
                ctx.moveTo(f.x + (f.w * i) / 3, f.y);
                ctx.lineTo(f.x + (f.w * i) / 3, f.y + f.h);
                ctx.moveTo(f.x, f.y + (f.h * i) / 3);
                ctx.lineTo(f.x + f.w, f.y + (f.h * i) / 3);
              }
              ctx.stroke();
            }
          }}
        />
      </View>
      {p.zoomBar !== false && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <IconButton name={icons.zoomOut} size={20} color={col('textSecondary')} onPress={() => zoomTo(Math.max(1, untrack(zoom) / 1.25))} testID={p.testID && `${p.testID}-zoom-out`} />
          <View style={{ flex: 1 }}>
            <MarkSlider value={zoom} min={1} max={maxZoom} step={0.01} onChange={(z) => zoomTo(z)} testID={p.testID && `${p.testID}-zoom`} />
          </View>
          <IconButton name={icons.zoomIn} size={20} color={col('textSecondary')} onPress={() => zoomTo(Math.min(maxZoom, untrack(zoom) * 1.25))} testID={p.testID && `${p.testID}-zoom-in`} />
        </View>
      )}
    </View>
  );
};
