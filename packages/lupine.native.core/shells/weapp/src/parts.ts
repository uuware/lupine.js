// What a WeChat mini program does for the parts of the api that are not native functions (src/web-parts.weapp.ts):
// drawing (canvas 2d of wx), fonts (wx.loadFontFace), audio (wx.createWebAudioContext, RecorderManager).
import { addServices } from '../../../src/app-services';
import { changed, images } from './calls';
import { complete, RecordedPath } from './context';

import { canvasPng, download, flavor, fromBase64, localFile, mp as wx, newCanvas, newImage, toPath } from './wx';

let measuring: any = null;
let nextImage = 1;
const offscreen = (width: number, height: number) => {
  const canvas = newCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  // its 2d context with what it lacks (roundRect), however the app asks for it
  const get = canvas.getContext.bind(canvas);
  try {
    canvas.getContext = (type: string, options?: any) => (type === '2d' ? complete(get(type, options)) : get(type, options));
  } catch {}
  return canvas;
};
const readFile = async (path: string, encoding?: string) => {
  const filePath = await localFile(path);
  return new Promise<any>((done, fail) =>
    wx.getFileSystemManager().readFile({
      filePath,
      ...(encoding && { encoding }),
      success: (r: any) => done(r.data),
      fail: (e: any) => fail(new Error(e && e.errMsg)),
    })
  );
};
const toPng = (canvas: any): Uint8Array => canvasPng(canvas);

export const addCanvas = () =>
  addServices({
    measureText: (text: string, font: string) => {
      measuring = measuring || offscreen(1, 1).getContext('2d');
      measuring.font = font;
      return measuring.measureText(text).width;
    },
    // a list of what to do, which the context that paints does (context.ts)
    createPath: (d?: string) => new RecordedPath(d),
    loadImage: async (src: string, headers?: string) => {
      // a file that the app has written again: as data, the mini program keeps the old picture of its path
      const from = changed.has(src)
        ? `data:image/${/\.jpe?g$/i.test(src) ? 'jpeg' : 'png'};base64,${await readFile(src, 'base64')}`
        : headers && /^https?:/i.test(src)
          ? await download(src, headers).catch((e) => Promise.reject(new Error(`image: ${e.message}`)))
          : toPath(src);
      return new Promise((done, fail) => {
        const image = newImage(offscreen(1, 1));
        image.onload = () => {
          image.id = nextImage++;
          images.set(image.id, image);
          // the newest ones only: they are for image.pixels (textures, tests)
          if (images.size > 64) images.delete(images.keys().next().value!);
          done(image);
        };
        image.onerror = (e: any) => fail(new Error(`image: ${src} ${(e && e.errMsg) || ''}`));
        image.src = from;
      }) as any;
    },
    createOffscreen: (width: number, height: number) => {
      const canvas = offscreen(width, height);
      const ctx = canvas.getContext('2d');
      // a phone gives white outside the canvas, browsers nothing (0,0,0,0)
      const pixels = ctx.getImageData.bind(ctx);
      ctx.getImageData = (x: number, y: number, w: number, h: number) => {
        const image = pixels(x, y, w, h);
        if (x >= 0 && y >= 0 && x + w <= canvas.width && y + h <= canvas.height) return image;
        for (let row = 0; row < h; row++)
          for (let col = 0; col < w; col++) {
            const [px, py] = [x + col, y + row];
            if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) image.data.fill(0, (row * w + col) * 4, (row * w + col) * 4 + 4);
          }
        return image;
      };
      canvas.context = ctx;
      return canvas;
    },
    createImage: ({ width, height, data }: { width: number; height: number; data: Uint8ClampedArray | Uint8Array }, opaque: boolean) => {
      const canvas = offscreen(width, height);
      const ctx = canvas.getContext('2d');
      const image = ctx.createImageData(width, height);
      image.data.set(data);
      if (opaque) for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
      ctx.putImageData(image, 0, 0);
      return canvas;
    },
    paintPng: async (width: number, height: number, scale: number, paint: (ctx: any) => void) => {
      const canvas = offscreen(width * scale, height * scale);
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);
      paint(ctx);
      return toPng(canvas);
    },
    paintPixels: async (width: number, height: number, paint: (ctx: any) => void) => {
      const ctx = offscreen(width, height).getContext('2d');
      paint(ctx);
      return new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer);
    },
  });

export const addFonts = () =>
  addServices({
    loadFont: async (family: string, src: string) => {
      // a mini game: its runtime loads it for the canvas (wx.loadFont)
      const own = (globalThis as any).__lupine.loadFont;
      if (own) {
        await own(family, src);
        return (globalThis as any).__lupine.fontsChanged();
      }
      // a font of the package or a file: as data; an address: as it is
      const source = /^https?:/.test(src) ? `url("${src}")` : `url("data:font/ttf;base64,${await readFile(src, 'base64')}")`;
      // the scope webview never answers in a Skyline page (and Skyline in a WebView one): Skyline first; native: canvases
      const load = (scopes?: string[]) =>
        new Promise<void>((done, fail) => {
          const late = setTimeout(() => fail(new Error(`font ${family}: no answer`)), 5000);
          wx.loadFontFace({
            family,
            source,
            global: true,
            ...(scopes && { scopes }),
            success: () => (clearTimeout(late), done()),
            fail: (e: any) => (clearTimeout(late), fail(new Error(`font ${family}: ${e && (e.errMsg || e.status)}`))),
          });
        });
      // (a phone's Skyline canvases don't take it, they keep their font; a file, wxfile://, isn't taken at all)
      await (flavor === 'douyin' ? load() : load(['skyline', 'native']).catch(() => load(['webview', 'native'])));
      (globalThis as any).__lupine.fontsChanged();
    },
  });

// Web Audio of wx: decodeAudioData has callbacks, and src/native.ts gives it the path of a file (audio.decodeFile)
const withDecoding = (ctx: any) => {
  const decode = ctx.decodeAudioData.bind(ctx);
  ctx.decodeAudioData = async (data: ArrayBuffer | string, done?: (b: any) => void, fail?: (e: any) => void) => {
    try {
      const bytes = typeof data === 'string' ? await readFile(data) : data;
      const buffer = await new Promise((ok, no) => {
        const r = decode(bytes, ok, no);
        if (r && typeof r.then === 'function') r.then(ok, no);
      });
      done?.(buffer);
      return buffer;
    } catch (e) {
      fail?.(e);
      throw e;
    }
  };
  return ctx;
};

// WeChat's AudioParam refuses values under 0 in setValueAtTime, linearRampToValueAtTime and setTargetAtTime ("Property
// 'value' or 'startTime' invalid"): detune, the gain of a filter, an inverted gain. `.value =` and setValueCurveAtTime
// take them: those become a curve. The last event of each param is kept, where a ramp starts from.
let audioNow = () => 0;
const lastEvent = new WeakMap<any, { t: number; v: number }>();
const curveOf = (from: number, to: number, n: number, at: (k: number) => number) => {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = at(i / (n - 1)) * (to - from) + from;
  return out;
};
const allowNegative = (param: any) => {
  const proto = Object.getPrototypeOf(param);
  if (!proto || proto.__lnNegative || typeof proto.setValueCurveAtTime !== 'function') return;
  const own = { set: proto.setValueAtTime, linear: proto.linearRampToValueAtTime, target: proto.setTargetAtTime, exp: proto.exponentialRampToValueAtTime, curve: proto.setValueCurveAtTime, cancel: proto.cancelScheduledValues, hold: proto.cancelAndHoldAtTime };
  const before = (p: any, t: number) => lastEvent.get(p) || { t: Math.min(t, audioNow()), v: p.value };
  const curve = (p: any, values: Float32Array, t: number, d: number) => {
    lastEvent.set(p, { t: t + d, v: values[values.length - 1] });
    return own.curve.call(p, values, t, d);
  };
  try {
    proto.setValueAtTime = function (this: any, v: number, t: number) {
      if (v >= 0) return lastEvent.set(this, { t, v }), own.set.call(this, v, t);
      return curve(this, new Float32Array([v, v]), t, 0.001), this;
    };
    proto.linearRampToValueAtTime = function (this: any, v: number, end: number) {
      const b = before(this, end);
      if (v >= 0 && b.v >= 0) return lastEvent.set(this, { t: end, v }), own.linear.call(this, v, end);
      // from now on, where the ramp is now
      const start = Math.max(b.t, audioNow());
      const from = end > b.t ? b.v + ((v - b.v) * (start - b.t)) / (end - b.t) : v;
      return curve(this, curveOf(from, v, 32, (k) => k), start, Math.max(0.001, end - start)), this;
    };
    proto.setTargetAtTime = function (this: any, v: number, t: number, tc: number) {
      const b = before(this, t);
      if (v >= 0 && b.v >= 0) return lastEvent.set(this, { t, v }), own.target.call(this, v, t, tc);
      // 5 time constants: 99 % of the way
      return curve(this, curveOf(b.v, v, 64, (k) => 1 - Math.exp(-5 * k)), t, Math.max(0.001, 5 * tc)), this;
    };
    proto.exponentialRampToValueAtTime = function (this: any, v: number, end: number) {
      lastEvent.set(this, { t: end, v });
      return own.exp.call(this, v, end);
    };
    proto.setValueCurveAtTime = function (this: any, values: Float32Array, t: number, d: number) {
      return curve(this, values, t, d);
    };
    proto.cancelScheduledValues = function (this: any, t: number) {
      lastEvent.delete(this);
      return own.cancel.call(this, t);
    };
    if (own.hold)
      proto.cancelAndHoldAtTime = function (this: any, t: number) {
        lastEvent.delete(this);
        return own.hold.call(this, t);
      };
    proto.__lnNegative = true;
  } catch {}
};

export const addAudio = () =>
  addServices({
    createAudioContext: () => {
      if (typeof wx.createWebAudioContext !== 'function') throw new Error('audio: no Web Audio in this mini program');
      const ctx = withDecoding(wx.createWebAudioContext());
      audioNow = () => ctx.currentTime;
      try {
        allowNegative(ctx.createGain().gain);
      } catch {}
      // a phone's starts suspended, or its time stands still until something plays: a sample of silence
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') Promise.resolve(ctx.resume()).catch(() => {});
      try {
        const source = ctx.createBufferSource();
        source.buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
        source.connect(ctx.destination);
        source.start(0);
      } catch {}
      return ctx;
    },
    createOfflineAudioContext: () => {
      throw new Error('OfflineAudioContext: not available in a mini program');
    },
  });

const none: (() => void) | undefined = undefined;
export {
  none as addBiometrics,
  none as addCamera,
  none as addClipboard,
  none as addDeviceInfo,
  none as addFiles,
  none as addGeolocation,
  none as addGl,
  none as addHaptics,
  none as addKeepAwake,
  none as addLinks,
  none as addMediaControls,
  none as addMotion,
  none as addNetwork,
  none as addNotifications,
  none as addOrientation,
  none as addPermission,
  none as addPick,
  none as addPicture,
  none as addPrint,
  none as addSaveImage,
  none as addSecure,
  none as addShare,
  none as addSpeech,
  none as addVibrate,
  none as addWebStorage,
};
