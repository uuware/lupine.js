// The api of the mini program: wx (WeChat) or tt (Douyin), which has the same names for what lupine uses.
declare const wx: any;
declare const tt: any;
const base: any = typeof tt !== 'undefined' ? tt : typeof wx !== 'undefined' ? wx : (globalThis as any).wx;
/**
 * Douyin hasn't the newer names of WeChat: they come from what it has (getSystemInfoSync, getEnvInfoSync). Its own
 * functions stay as they are (on the object, not copies: they may need their this).
 */
const withDouyin = (t: any) => {
  const info = () => t.getSystemInfoSync();
  const extra: any = {
    getWindowInfo: info,
    getDeviceInfo: info,
    getAppBaseInfo: () => ({ ...info(), enableDebug: false }),
    getAccountInfoSync: () => {
      const m = (t.getEnvInfoSync?.() || {}).microapp || {};
      return { miniProgram: { appId: m.appId || '', envVersion: m.envType || '', version: m.mpVersion || '' } };
    },
  };
  const out = Object.create(t);
  for (const name of Object.keys(extra)) if (typeof t[name] !== 'function') out[name] = extra[name];
  return out;
};
export const mp: any = typeof tt !== 'undefined' ? withDouyin(tt) : base;
/** douyin or weapp */
export const flavor = typeof tt !== 'undefined' ? 'douyin' : 'weapp';

declare const GameGlobal: any;
/** a mini game (one canvas), not a mini program */
export const game = typeof GameGlobal !== 'undefined';
// the build adds .bin to the files that a mini program does not read (bin/weapp.js); a game keeps its fonts; Douyin
// keeps fonts too, and other files get .wasm (it leaves out the types it doesn't know)
const readable = game
  ? /\.(png|jpe?g|gif|webp|svg|mp3|m4a|aac|wav|ogg|mp4|wasm|br|bin|ttf|otf)$/i
  : flavor === 'douyin'
    ? /\.(png|jpe?g|gif|webp|svg|mp3|m4a|aac|wav|ogg|mp4|wasm|ttf|otf|woff)$/i
    : /\.(png|jpe?g|gif|webp|svg|mp3|m4a|aac|wav|ogg|mp4|wasm|br|bin)$/i;
const added = flavor === 'douyin' ? '.wasm' : '.bin';

// ---- assets on a server: what didn't fit in the package (bin/weapp.js, remoteAssets). The build puts their list in
// app.js; the app downloads one when it is used, into USER_DATA_PATH/lupine-assets (names have a hash: they don't change)
type Remote = { base: string; files: { [name: string]: number } };
const remote = (): Remote | undefined => (globalThis as any).__lupineRemote;
const nameOf = (src: string) => src.slice(7).replace(/^assets\//, '');
const remoteName = (src: string) => {
  const r = remote();
  const name = src && src.startsWith('asset:/') ? nameOf(src) : '';
  return r && name && r.files[name] !== undefined ? name : '';
};
const cacheDir = () => `${mp.env.USER_DATA_PATH}/lupine-assets`;
const onDisk = new Set<string>();
const has = (name: string) => {
  if (onDisk.has(name)) return true;
  try {
    if (mp.getFileSystemManager().statSync(`${cacheDir()}/${name}`).size === remote()!.files[name]) onDisk.add(name);
  } catch {}
  return onDisk.has(name);
};
let cleaned = false;
/** the files of older builds go */
const clean = () => {
  if (cleaned) return;
  cleaned = true;
  const fs = mp.getFileSystemManager();
  try {
    fs.mkdirSync(cacheDir(), true);
  } catch {}
  try {
    for (const name of fs.readdirSync(cacheDir())) if (remote()!.files[name] === undefined) fs.unlinkSync(`${cacheDir()}/${name}`);
  } catch {}
};
const fetching = new Map<string, Promise<string>>();
/** a file of the server, downloaded once */
const fetchAsset = (name: string): Promise<string> => {
  if (has(name)) return Promise.resolve(`${cacheDir()}/${name}`);
  clean();
  let job = fetching.get(name);
  if (!job) {
    const url = `${remote()!.base}/${encodeURIComponent(name)}`;
    job = new Promise<string>((done, fail) =>
      mp.downloadFile({
        url,
        filePath: `${cacheDir()}/${name}`,
        success: (r: any) => (r.statusCode >= 200 && r.statusCode < 300 ? (onDisk.add(name), done(`${cacheDir()}/${name}`)) : fail(new Error(`${url}: ${r.statusCode}`))),
        fail: (e: any) => fail(new Error(`${url}: ${(e && e.errMsg) || 'download'}`)),
      })
    ).finally(() => fetching.delete(name));
    fetching.set(name, job);
  }
  return job;
};

/**
 * asset:/name: its file in the package (assets/name), with the root (/assets/name) for components; other paths as
 * they are. A file on the server: its download, or else its address (pictures, videos and sounds take it; it is
 * downloaded for the next time)
 */
export const assetFile = (src: string, root = false) => {
  if (!src || !src.startsWith('asset:/')) return src;
  const far = remoteName(src);
  if (far) {
    if (has(far)) return `${cacheDir()}/${far}`;
    fetchAsset(far).catch(() => {});
    return `${remote()!.base}/${encodeURIComponent(far)}`;
  }
  const name = nameOf(src);
  return `${root ? '/' : ''}assets/${name}${readable.test(name) ? '' : added}`;
};
/** asset:/name as a file that can be read (one of the server: downloaded first) */
export const localFile = async (src: string) => {
  const far = remoteName(src);
  return far ? fetchAsset(far) : assetFile(src);
};
/** whether asset:/name is a file of the server (it is there, though not yet downloaded) */
export const isRemoteAsset = (src: string) => !!remoteName(src);
/** asset:/name: in the package; documents and cache: as they are */
export const toPath = (src: string) => assetFile(src, true);

// ---- WebAssembly: WeChat has WXWebAssembly (Douyin TTWebAssembly), which loads a .wasm of the package, not bytes.
// WebAssembly.instantiateStreaming(fetch('asset:/x.wasm'), imports) and instantiate(that reply, or 'asset:/x.wasm')
// load the file (as the glue of wasm-bindgen does: init({ module_or_path: 'asset:/x.wasm' }))
declare const WXWebAssembly: any;
declare const TTWebAssembly: any;
const wasmOf = typeof WXWebAssembly !== 'undefined' ? WXWebAssembly : typeof TTWebAssembly !== 'undefined' ? TTWebAssembly : null;
if (wasmOf && typeof (globalThis as any).WebAssembly === 'undefined') {
  const load = async (source: any, imports?: any) => {
    const r = await source;
    const src = String(typeof r === 'string' || r instanceof String ? r : (r && r.url) || '');
    if (!src.startsWith('asset:/') || isRemoteAsset(src)) throw new Error('WebAssembly: a mini program loads only a .wasm of its package (asset:/name.wasm)');
    const out = await wasmOf.instantiate(assetFile(src, true), imports);
    return out && out.instance ? out : { instance: out, module: undefined };
  };
  (globalThis as any).WebAssembly = {
    Memory: wasmOf.Memory,
    Table: wasmOf.Table,
    Global: wasmOf.Global,
    Instance: wasmOf.Instance || class Instance {},
    Module: wasmOf.Module || class Module {},
    RuntimeError: wasmOf.RuntimeError || Error,
    instantiate: load,
    instantiateStreaming: load,
  };
}
/** a canvas that isn't shown; a mini game has no createOffscreenCanvas: its canvases after the first are not shown */
export const newCanvas = (width: number, height: number) => {
  // (Douyin's takes no options: its canvas has 1 x 1)
  const c = typeof mp.createOffscreenCanvas === 'function' ? mp.createOffscreenCanvas({ type: '2d', width, height }) : mp.createCanvas();
  if (c.width !== width) c.width = width;
  if (c.height !== height) c.height = height;
  return c;
};

const crcTable = /* @__PURE__ */ (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
/** a picture for a canvas: the canvas's, the mini program's (a game), or a browser's (Douyin's DevTools) */
export const newImage = (canvas: any = null) => {
  if (canvas && typeof canvas.createImage === 'function') return canvas.createImage();
  if (typeof mp.createImage === 'function') return mp.createImage();
  const own = newCanvas(1, 1);
  if (typeof own.createImage === 'function') return own.createImage();
  const I = (globalThis as any).Image;
  if (typeof I === 'function') return new I();
  throw new Error('image: this mini program has no pictures for an offscreen canvas');
};
/** a PNG of RGBA pixels, not compressed (deflate's stored blocks): for a canvas without toDataURL (Douyin's offscreen) */
export const encodePng = (width: number, height: number, rgba: Uint8Array | Uint8ClampedArray): Uint8Array => {
  const row = width * 4 + 1;
  const raw = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * row + 1);
  // zlib: header, stored blocks of at most 65535 bytes, adler32
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const z = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  z[0] = 0x78;
  z[1] = 0x01;
  let at = 2;
  for (let b = 0; b < blocks; b++) {
    const part = raw.subarray(b * 65535, Math.min(raw.length, (b + 1) * 65535));
    z[at] = b === blocks - 1 ? 1 : 0;
    z[at + 1] = part.length & 255;
    z[at + 2] = part.length >> 8;
    z[at + 3] = ~part.length & 255;
    z[at + 4] = (~part.length >> 8) & 255;
    z.set(part, at + 5);
    at += 5 + part.length;
  }
  let a = 1;
  let b2 = 0;
  for (let i = 0; i < raw.length; i++) {
    a = (a + raw[i]) % 65521;
    b2 = (b2 + a) % 65521;
  }
  new DataView(z.buffer).setUint32(at, ((b2 << 16) | a) >>> 0);
  const chunks: Uint8Array[] = [];
  const chunk = (type: string, data: Uint8Array) => {
    const c = new Uint8Array(12 + data.length);
    const v = new DataView(c.buffer);
    v.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) c[4 + i] = type.charCodeAt(i);
    c.set(data, 8);
    let crc = 0xffffffff;
    for (let i = 4; i < 8 + data.length; i++) crc = crcTable[(crc ^ c[i]) & 255] ^ (crc >>> 8);
    v.setUint32(8 + data.length, (crc ^ 0xffffffff) >>> 0);
    chunks.push(c);
  };
  const head = new Uint8Array(13);
  const hv = new DataView(head.buffer);
  hv.setUint32(0, width);
  hv.setUint32(4, height);
  head[8] = 8;
  head[9] = 6;
  chunk('IHDR', head);
  chunk('IDAT', z);
  chunk('IEND', new Uint8Array(0));
  const out = new Uint8Array(8 + chunks.reduce((n, c) => n + c.length, 0));
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let o = 8;
  for (const c of chunks) (out.set(c, o), (o += c.length));
  return out;
};
/** the PNG of a canvas */
export const canvasPng = (canvas: any): Uint8Array => {
  if (typeof canvas.toDataURL === 'function') {
    const url: string = canvas.toDataURL('image/png');
    return fromBase64(url.slice(url.indexOf(',') + 1));
  }
  const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  return encodePng(canvas.width, canvas.height, data);
};
/** bytes of base64 (a mini game has no wx.base64ToArrayBuffer) */
export const toBase64 = (bytes: Uint8Array): string => {
  if (typeof mp.arrayBufferToBase64 === 'function') return mp.arrayBufferToBase64(bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer);
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
    out += abc[n >> 18] + abc[(n >> 12) & 63] + (i + 1 < bytes.length ? abc[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? abc[n & 63] : '=');
  }
  return out;
};
export const fromBase64 = (text: string): Uint8Array => {
  if (typeof mp.base64ToArrayBuffer === 'function') return new Uint8Array(mp.base64ToArrayBuffer(text));
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const out = new Uint8Array(Math.floor((text.replace(/[^A-Za-z0-9+/]/g, '').length * 3) / 4));
  let bits = 0;
  let n = 0;
  let o = 0;
  for (let i = 0; i < text.length; i++) {
    const v = abc.indexOf(text[i]);
    if (v < 0) continue;
    bits = ((bits << 6) | v) & 0xffffff;
    n += 6;
    if (n >= 8) out[o++] = (bits >> (n -= 8)) & 255;
  }
  return out;
};

/** "Name: value" lines (components.ts headerLines) as an object */
export const headerObject = (lines: string) => {
  const out: { [name: string]: string } = {};
  for (const line of String(lines || '').split('\n')) {
    const k = line.indexOf(':');
    if (k > 0) out[line.slice(0, k).trim()] = line.slice(k + 1).trim();
  }
  return out;
};
/** a file of a server, asked for with headers: a temporary file (an image or video of a mini program can't send headers) */
export const download = (url: string, headers: string) =>
  new Promise<string>((done, fail) =>
    mp.downloadFile({
      url,
      header: headerObject(headers),
      success: (r: any) => (r.statusCode >= 200 && r.statusCode < 300 ? done(r.tempFilePath) : fail(new Error(`${url}: ${r.statusCode}`))),
      fail: (e: any) => fail(new Error(`${url}: ${(e && e.errMsg) || 'download'}`)),
    })
  );
