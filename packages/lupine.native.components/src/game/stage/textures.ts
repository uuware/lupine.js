import { CanvasImage, Context2D, loadImage, paintPixels, Platform } from 'lupine.native.core';

/** A picture on the graphics card: a part of a page. width, height: in points */
export interface Texture {
  width: number;
  height: number;
  page: Page;
  /** pixels in the page */
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Page {
  gl: any;
  size: { w: number; h: number };
}

/** Rows of a page that are filled from left to right. */
export const createShelves = (width: number, height: number, gap = 2) => {
  const rows: { y: number; h: number; x: number }[] = [];
  let bottom = gap;
  return (w: number, h: number): { x: number; y: number } | null => {
    // the lowest row that is high enough, unless most of it would be wasted
    let best: (typeof rows)[number] | null = null;
    for (const r of rows) if (r.h >= h && r.x + w + gap <= width && (!best || r.h < best.h)) best = r;
    if (!best || best.h > h * 1.6 + 8) {
      if (bottom + h + gap <= height && w + gap * 2 <= width) {
        best = { y: bottom, h, x: gap };
        rows.push(best);
        bottom += h + gap;
      } else if (!best) return null;
    }
    const at = { x: best.x, y: best.y };
    best.x += w + gap;
    return at;
  };
};

/** The places of a sheet of TexturePacker (JSON hash or array). */
export const sheetFrames = (json: any): { [name: string]: { x: number; y: number; w: number; h: number } } => {
  const list: [string, any][] = Array.isArray(json.frames) ? json.frames.map((f: any) => [f.filename, f]) : Object.entries(json.frames);
  const out: { [name: string]: { x: number; y: number; w: number; h: number } } = {};
  for (const [name, f] of list) {
    if (f.rotated) throw new Error(`${name}: pack it without rotation`);
    out[name] = f.frame ?? f;
  }
  return out;
};

/** Colors times alpha, where the graphics context isn't ours (the web, mini programs). Whole pixels at once: most are clear or full. */
export const premultiplied = (data: Uint8Array): Uint8Array => {
  const out = new Uint32Array(data.length >> 2);
  const from = data.byteOffset % 4 ? new Uint32Array(data.slice().buffer) : new Uint32Array(data.buffer, data.byteOffset, data.length >> 2);
  // the length is asked once: without a compiler that is a call for each pixel
  for (let i = 0, n = from.length; i < n; i++) {
    const p = from[i];
    if (!p) continue;
    const a = p >>> 24;
    if (a === 255) out[i] = p;
    else if (a) out[i] = (((p & 255) * a + 127) / 255) | ((((p >>> 8) & 255) * a + 127) / 255) << 8 | ((((p >>> 16) & 255) * a + 127) / 255) << 16 | a << 24;
  }
  return new Uint8Array(out.buffer);
};

/** the context is cpp/lupine/gl.cpp */
const own = ['android', 'ios', 'macos', 'windows', 'harmony'].includes(Platform.OS);
const size = 2048;
/**
 * Puts pictures together in few large ones, so that a whole stage is drawn at once. Pictures are painted (with the canvas
 * of lupine.native.core: outlines, gradients, texts) or loaded. scale: pixels of a point.
 */
export const createTextures = (gl: any, scale: number) => {
  const pages: { page: Page; put: ReturnType<typeof createShelves> }[] = [];
  const most = Math.min(size, gl.getParameter(gl.MAX_TEXTURE_SIZE));
  const newPage = (w: number, h: number): Page => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [name, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, v);
    return { gl: texture, size: { w, h } };
  };
  const room = (w: number, h: number): { page: Page; x: number; y: number } => {
    if (w > most || h > most) throw new Error(`a picture of ${w} x ${h} pixels is too large`);
    if (w > most / 2 || h > most / 2) return { page: newPage(w, h), x: 0, y: 0 };
    for (const p of pages) {
      const at = p.put(w, h);
      if (at) return { page: p.page, ...at };
    }
    const p = { page: newPage(most, most), put: createShelves(most, most) };
    pages.push(p);
    return { page: p.page, ...p.put(w, h)! };
  };
  const upload = (t: Texture, data: Uint8Array) => {
    // colors times alpha: soft edges stay clean when the picture is made smaller or larger. Apps leave it to C++: in
    // JavaScript, without a compiler, it was nine tenths of the time in which a page with a stage opened
    gl.bindTexture(gl.TEXTURE_2D, t.page.gl);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (own) gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, t.x, t.y, t.w, t.h, gl.RGBA, gl.UNSIGNED_BYTE, own ? data : premultiplied(data));
    if (own) gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  };
  const cut = (t: Texture, f: { x: number; y: number; w: number; h: number }): Texture => ({ width: f.w, height: f.h, page: t.page, x: t.x + (f.x * t.w) / t.width, y: t.y + (f.y * t.h) / t.height, w: (f.w * t.w) / t.width, h: (f.h * t.h) / t.height });
  const made = new Map<string, Promise<Texture>>();
  const paint = async (width: number, height: number, draw: (ctx: Context2D) => void, sharp = scale): Promise<Texture> => {
    const [w, h] = [Math.max(1, Math.ceil(width * sharp)), Math.max(1, Math.ceil(height * sharp))];
    const data = await paintPixels(w, h, (ctx) => {
      ctx.scale(w / width, h / height);
      draw(ctx);
    });
    const t: Texture = { width, height, ...room(w, h), w, h };
    upload(t, data);
    return t;
  };
  const all = {
    scale,
    /** a picture that is drawn once: paint(64, 64, (ctx) => …). The place 0, 0 is its top left corner */
    paint,
    /** the same name: the same texture (texts, numbers, things that come again) */
    named: (name: string, width: number, height: number, draw: (ctx: Context2D) => void) => {
      let t = made.get(name);
      if (!t) made.set(name, (t = paint(width, height, draw)));
      return t;
    },
    /** an address or a picture; width: in points, default its pixels / scale of the file (@2x: 2) */
    load: async (src: string | CanvasImage, o: { width?: number } = {}): Promise<Texture> => {
      const image = typeof src === 'string' ? await loadImage(src) : src;
      const own = typeof src === 'string' ? Number(/@(\d)x\.\w+$/.exec(src)?.[1] ?? 1) : 1;
      const width = o.width ?? image.width / own;
      const height = (image.height * width) / image.width;
      return paint(width, height, (ctx) => ctx.drawImage(image, 0, 0, width, height), Math.min(scale, image.width / width));
    },
    /** pictures in one file: frames of one size (a list), or by name (TexturePacker: sheetFrames(json)) */
    sheet: async <F extends { [name: string]: { x: number; y: number; w: number; h: number } }>(src: string | CanvasImage, frames: F): Promise<{ [K in keyof F]: Texture }> => {
      const image = typeof src === 'string' ? await loadImage(src) : src;
      const t = await paint(image.width, image.height, (ctx) => ctx.drawImage(image, 0, 0, image.width, image.height), 1);
      return Object.fromEntries(Object.entries(frames).map(([name, f]) => [name, cut(t, f)])) as any;
    },
    /** a part of a texture, in its points */
    cut,
    /** the parts of a row or a grid of equal frames */
    grid: (t: Texture, frameWidth: number, frameHeight: number, count = Math.floor(t.width / frameWidth) * Math.floor(t.height / frameHeight)): Texture[] => {
      const columns = Math.floor(t.width / frameWidth);
      return Array.from({ length: count }, (_, i) => cut(t, { x: (i % columns) * frameWidth, y: Math.floor(i / columns) * frameHeight, w: frameWidth, h: frameHeight }));
    },
    /** how many large pictures there are */
    pages: () => pages.length,
  };
  return all;
};
export type Textures = ReturnType<typeof createTextures>;
