import { CanvasImage, Context2D, loadImage } from 'lupine.native.core';
import type { Area, XY } from '../logic/board';

// Pictures on a canvas.

export interface DrawOptions {
  w?: number;
  h?: number;
  /** radians */
  rotate?: number;
  scale?: number;
  alpha?: number;
  flip?: boolean;
  /** of the picture that is at the point, 0.5 = the middle (default) */
  anchor?: number;
}

const draw = (ctx: Context2D, image: CanvasImage, f: Area, at: XY, o: DrawOptions) => {
  const [w, h, a] = [o.w ?? f.w, o.h ?? (o.w ? (f.h * o.w) / f.w : f.h), o.anchor ?? 0.5];
  ctx.save();
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  ctx.translate(at.x, at.y);
  if (o.rotate) ctx.rotate(o.rotate);
  if (o.scale !== undefined || o.flip) ctx.scale((o.flip ? -1 : 1) * (o.scale ?? 1), o.scale ?? 1);
  ctx.drawImage(image, f.x, f.y, f.w, f.h, -w * a, -h * a, w, h);
  ctx.restore();
};

/** Frames of one size from a picture, by number, or by name with their places. */
export const loadAtlas = async (src: string, o: { frameWidth: number; frameHeight: number; margin?: number } | { frames: { [name: string]: Area } }) => {
  const image = await loadImage(src);
  const place = (name: string | number): Area => {
    if ('frames' in o) return o.frames[name];
    const margin = o.margin ?? 0;
    const columns = Math.max(1, Math.floor((image.width + margin) / (o.frameWidth + margin)));
    return { x: (Number(name) % columns) * (o.frameWidth + margin), y: Math.floor(Number(name) / columns) * (o.frameHeight + margin), w: o.frameWidth, h: o.frameHeight };
  };
  return { image, frame: place, draw: (ctx: Context2D, name: string | number, at: XY, options: DrawOptions = {}) => draw(ctx, image, place(name), at, options) };
};
export type Atlas = Awaited<ReturnType<typeof loadAtlas>>;

/** which of `count` frames is shown after `ms`; once: stops at the last one */
export const frameAt = (ms: number, count: number, fps: number, once = false) => {
  const n = Math.floor((Math.max(0, ms) * fps) / 1000);
  return once ? Math.min(count - 1, n) : n % count;
};

/** Text in the middle of a place, as large as it may be. */
export const centerText = (ctx: Context2D, text: string, a: Area, o: { size: number; color: string; weight?: number; width?: number }) => {
  ctx.font = `${o.weight ?? 700} ${o.size}px sans-serif`;
  const room = o.width ?? a.w * 0.86;
  const width = ctx.measureText(text).width;
  if (width > room) ctx.font = `${o.weight ?? 700} ${(o.size * room) / width}px sans-serif`;
  ctx.fillStyle = o.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, a.x + a.w / 2, a.y + a.h / 2);
};
export const polygon = (ctx: Context2D, points: readonly XY[]) => {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
};
