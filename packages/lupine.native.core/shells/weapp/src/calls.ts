// The native functions (services().call / callSync, see src/api.ts and src/device.ts) in a WeChat mini program, with
// wx.*. What a mini program can't do throws a clear error.
import { assetFile, encodePng, fromBase64, game, isRemoteAsset, localFile, mp as wx, newCanvas, newImage, toBase64 } from './wx';

let emitter: (event: string, payload?: any) => void = () => {};
/** events of the app (appState, network ...) */
export const setEmitter = (fn: typeof emitter) => {
  emitter = fn;
  // opened from a shared link: the app hears it as onURL once it has started
  setTimeout(() => opened(wx.getLaunchOptionsSync?.().query), 500);
};

// ---- sharing: only the user can share a mini program (the menu at the top right), a game can be shared from its code.
// What share() gives is what the menu shares; its url comes back as onURL to the one who opens it (u=... of the page).
let shared = { title: '', url: '' };
const shareQuery = () => (shared.url ? `u=${encodeURIComponent(shared.url)}` : '');
/** the page's onShareAppMessage and onShareTimeline (the default title: the name of the mini program) */
export const shareMessage = (timeline = false) => {
  const title = shared.title || undefined;
  return timeline ? { title, query: shareQuery() } : { title, path: `/pages/index/index${shared.url ? `?${shareQuery()}` : ''}` };
};
const started = Date.now();
const opened = (query: any) => {
  const u = query && query.u;
  if (!u) return;
  let url = String(u);
  try {
    if (/%[0-9a-f]{2}/i.test(url)) url = decodeURIComponent(url);
  } catch {}
  emitter('url', url);
};
const chinese = () => {
  try {
    return /^zh/i.test((wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync()).language || '');
  } catch {
    return false;
  }
};

/** a JPEG: its EXIF orientation (1: as it is) and its size as stored */
const jpegInfo = (b: Uint8Array) => {
  let orientation = 1;
  let size: [number, number] | null = null;
  if (b[0] !== 0xff || b[1] !== 0xd8) return { orientation, size };
  for (let i = 2; i + 4 < b.length && b[i] === 0xff; ) {
    const marker = b[i + 1];
    const length = (b[i + 2] << 8) | b[i + 3];
    if (marker === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
      const t = i + 10;
      const little = b[t] === 0x49;
      const u16 = (o: number) => (little ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
      const u32 = (o: number) => (little ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 0x1000000 : b[o] * 0x1000000 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]));
      const ifd = t + u32(t + 4);
      for (let e = 0, n = u16(ifd); e < n; e++) if (u16(ifd + 2 + e * 12) === 0x0112) orientation = u16(ifd + 2 + e * 12 + 8);
    } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      size = [(b[i + 7] << 8) | b[i + 8], (b[i + 5] << 8) | b[i + 6]];
      break;
    }
    i += 2 + length;
  }
  return { orientation, size };
};
/** whether this mini program turns photos itself (known after one turned by 90°; else: the DevTools and iOS do) */
let exifApplied = (() => {
  try {
    return (wx.getDeviceInfo?.() || wx.getSystemInfoSync()).platform !== 'android';
  } catch {
    return true;
  }
})();

const p = <T = any>(fn: (o: any) => void, options: any = {}): Promise<T> =>
  new Promise((done, fail) => fn({ ...options, success: done, fail: (e: any) => fail(new Error((e && e.errMsg) || String(e))) }));

const fs = () => wx.getFileSystemManager();
/** asset:/name: a file of the package */
const filePath = (path: string) => assetFile(path);
const enc = (text: string) => {
  const bytes: number[] = [];
  for (const c of unescape(encodeURIComponent(text))) bytes.push(c.charCodeAt(0));
  return new Uint8Array(bytes);
};
const dec = (data: ArrayBuffer) => {
  let s = '';
  const b = new Uint8Array(data);
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192) as any);
  try {
    return decodeURIComponent(escape(s));
  } catch {
    return s;
  }
};
const exists = (path: string) => {
  if (isRemoteAsset(path)) return true;
  try {
    fs().accessSync(filePath(path));
    return true;
  } catch {
    return false;
  }
};
const mkdirs = (path: string) => {
  if (!exists(path)) fs().mkdirSync(path, true);
};
const parentOf = (path: string) => path.replace(/\/[^/]*$/, '');
const removeAll = (path: string) => {
  const st = fs().statSync(path);
  if (st.isDirectory()) fs().rmdirSync(path, true);
  else fs().unlinkSync(path);
};
const unsupported = (name: string) => Promise.reject(new Error(`${name}: not available in a mini program`));

/** 4 bytes: size of the head. head: status \n final url \n name: value ... (polyfills.ts) */
const packReply = (status: number, url: string, headers: any, body: ArrayBuffer) => {
  const lines = [String(status), url];
  for (const k in headers || {}) lines.push(`${k}: ${headers[k]}`);
  const head = enc(lines.join('\n'));
  const data = new Uint8Array(4 + head.length + body.byteLength);
  new DataView(data.buffer).setUint32(0, head.length, true);
  data.set(head, 4);
  data.set(new Uint8Array(body), 4 + head.length);
  return data.buffer;
};

let awake = false;
let recorder: any = null;
// motion: the accelerometer (in g, with gravity; gravity by a low pass), the gyroscope (rad/s), the orientation (degrees)
let motion: { gravity: number[]; rotation: number[]; orientation: number[] } | null = null;
const watchMotion = () => {
  if (motion) return;
  const m = (motion = { gravity: [0, 0, 0], rotation: [0, 0, 0], orientation: [0, 0, 0] });
  const g = 9.80665;
  wx.onAccelerometerChange((r: any) => {
    const all = [r.x * g, r.y * g, r.z * g];
    m.gravity = m.gravity.map((v, i) => v * 0.8 + all[i] * 0.2);
    const moving = all.map((v, i) => v - m.gravity[i]);
    emitter('motion', [...moving, ...all, ...m.rotation, ...m.orientation].map((v) => +v.toFixed(4)).join(','));
  });
  wx.onGyroscopeChange?.((r: any) => (m.rotation = [r.x, r.y, r.z].map((v) => (v * 180) / Math.PI)));
  wx.onDeviceMotionChange?.((r: any) => (m.orientation = [r.alpha || 0, r.beta || 0, r.gamma || 0]));
};

export const call = async (name: string, args: any[]): Promise<any> => {
  switch (name) {
    case 'keepAwake':
      if (awake === !!args[0]) return;
      awake = !!args[0];
      return p(wx.setKeepScreenOn, { keepScreenOn: awake });
    case 'haptics':
      return p(wx.vibrateShort, { type: args[0] === 'heavy' || args[0] === 'error' ? 'heavy' : args[0] === 'medium' || args[0] === 'warning' ? 'medium' : 'light' }).catch(() => {});
    case 'device.vibrate': {
      const ms = Number(String(args[0]).split(',')[0]) || 0;
      if (!ms) return;
      return ms > 100 ? p(wx.vibrateLong) : p(wx.vibrateShort, { type: 'medium' });
    }
    case 'clipboard.set':
      return p(wx.setClipboardData, { data: String(args[0] ?? '') });
    case 'clipboard.get':
      return (await p(wx.getClipboardData)).data;
    case 'link.open': {
      const url = String(args[0]);
      // tel: a call (the mini program's own dialog); geo:lat,lng?q=…(name): its map
      const tel = /^tel:([+\d\s().-]+)$/i.exec(url);
      if (tel) return p(wx.makePhoneCall, { phoneNumber: tel[1].replace(/[^\d+]/g, '') }).catch(() => {});
      const geo = /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:\?q=[^(]*(?:\((.*)\))?)?$/i.exec(url);
      if (geo) {
        const name = geo[3] ? decodeURIComponent(geo[3]) : '';
        return p(wx.openLocation, { latitude: Number(geo[1]), longitude: Number(geo[2]), scale: 16, ...(name ? { name } : {}) }).catch(() => {});
      }
      // a mini program opens no other apps or sites: the link is copied
      await p(wx.setClipboardData, { data: url });
      return;
    }
    case 'link.canOpen':
      return /^(tel|geo):/i.test(String(args[0]));
    case 'statusBar':
      return p(wx.setNavigationBarColor, { frontColor: args[0] === 'light' ? '#ffffff' : '#000000', backgroundColor: '#00000000' }).catch(() => {});
    case 'orientation':
      return;
    case 'permission': {
      const scope = args[0] === 'microphone' ? 'scope.record' : args[0] === 'camera' ? 'scope.camera' : args[0] === 'photos' ? 'scope.writePhotosAlbum' : '';
      if (!scope) return 'granted';
      return p(wx.authorize, { scope }).then(
        () => 'granted',
        () => 'denied'
      );
    }
    case 'geolocation.permission':
      return p(wx.authorize, { scope: 'scope.userLocation' }).then(
        () => 'granted',
        () => 'denied'
      );
    case 'motion.start': {
      // ms -> what the mini program has: game 20 ms, ui 60 ms, normal 200 ms
      const interval = args[0] <= 20 ? 'game' : args[0] <= 60 ? 'ui' : 'normal';
      watchMotion();
      // a phone may have it on already (its listener starts it): "has enable, should stop pre operation"
      await p(wx.stopAccelerometer).catch(() => {});
      await p(wx.startAccelerometer, { interval }).catch((e: any) => {
        if (!/has enable/.test(String((e && e.errMsg) || e))) throw e;
      });
      await p(wx.startGyroscope, { interval }).catch(() => {});
      await p(wx.startDeviceMotionListening, { interval }).catch(() => {});
      return;
    }
    case 'motion.stop':
      await p(wx.stopAccelerometer).catch(() => {});
      await p(wx.stopGyroscope).catch(() => {});
      await p(wx.stopDeviceMotionListening).catch(() => {});
      return;
    case 'geolocation.get': {
      const r = await p(wx.getLocation, { type: 'wgs84', isHighAccuracy: !!args[0] });
      return [r.latitude, r.longitude, r.accuracy ?? '', r.altitude ?? '', '', r.speed ?? '', Date.now()].join(',');
    }
    case 'geolocation.start':
      // the app in front only (startLocationUpdateBackground needs a declaration and the user's choice)
      if (!watchingPlace) {
        watchingPlace = true;
        wx.onLocationChange(placeChanged);
      }
      return p(wx.startLocationUpdate, { type: 'wgs84' }).catch((e) => {
        stopPlace();
        throw e;
      });
    case 'geolocation.stop':
      stopPlace();
      return p(wx.stopLocationUpdate).catch(() => {});
    case 'ws.open': {
      // a SocketTask; its events as those of the native shells (websocket.ts)
      const [id, url, protocols] = args;
      const list = String(protocols || '').split(',').map((x: string) => x.trim()).filter(Boolean);
      const task = wx.connectSocket({ url, ...(list.length && { protocols: list }), fail: () => {} });
      if (!task) throw new Error('connectSocket');
      const said = (kind: string, rest = '') => emitter('ws', `${id},${kind},${rest}`);
      let closed = false;
      let failed = false;
      sockets.set(id, task);
      task.onOpen((r: any) => {
        // the protocol the server chose: in the header of its answer (the DevTools give none)
        const h = (r && r.header) || {};
        said('open', h['Sec-WebSocket-Protocol'] || h['sec-websocket-protocol'] || '');
      });
      task.onMessage((r: any) => {
        if (typeof r.data === 'string') return said('text', r.data);
        const out = new Uint8Array(4 + r.data.byteLength);
        new DataView(out.buffer).setUint32(0, id, true);
        out.set(new Uint8Array(r.data), 4);
        emitter('ws', out.buffer);
      });
      task.onError((e: any) => {
        failed = true;
        said('error', (e && e.errMsg) || 'error');
        // a connection that never opened: WeChat on a phone says nothing more; a browser closes it (1006)
        setTimeout(() => ended({ code: 1006 }), 1000);
      });
      const ended = (r: any) => {
        if (closed) return;
        closed = true;
        sockets.delete(id);
        const code = Number(r && r.code) || 1006;
        // a connection that broke: an error first, as in a browser
        if (code === 1006 && !failed) said('error', 'connection lost');
        // the reason the server gave (the mini program puts its own words where there was none)
        const reason = String((r && r.reason) || '').replace(/^(abnormal|normal) closure$/i, '');
        said('close', `${code},${!failed && code !== 1006 ? 1 : 0},${reason}`);
      };
      task.onClose(ended);
      return;
    }
    case 'ws.send': {
      const task = sockets.get(args[0]);
      if (!task) throw new Error('ws.send: not open');
      return p((o: any) => task.send(o), { data: args[1] });
    }
    case 'ws.close': {
      const task = sockets.get(args[0]);
      return task && p((o: any) => task.close(o), { code: args[1], reason: args[2] || '' });
    }
    case 'picture.decode': {
      // the bytes as a data url, drawn on a canvas (no smaller than it has to be: max)
      const bytes = new Uint8Array(args[0]);
      const image = await pictureOf(`data:${mimeOf(bytes)};base64,${toBase64(bytes)}`);
      // a photo as the camera was held (EXIF), which a phone's mini program doesn't turn (the DevTools do)
      const { orientation, size } = jpegInfo(bytes);
      const turned = orientation >= 5 && size ? image.width === size[1] && image.height === size[0] : orientation > 1 && orientation < 5 ? exifApplied : true;
      if (orientation >= 5 && size && size[0] !== size[1]) exifApplied = turned;
      const turn = turned ? 1 : orientation;
      const max = Number(args[1]) || 0;
      const k = max > 0 ? Math.min(1, max / Math.max(image.width, image.height)) : 1;
      // w, h: the picture as it is drawn; width, height: as it comes out
      const w = Math.max(1, Math.round(image.width * k));
      const h = Math.max(1, Math.round(image.height * k));
      const [width, height] = turn >= 5 ? [h, w] : [w, h];
      const ctx = newCanvas(width, height).getContext('2d');
      const m = ([[1, 0, 0, 1, 0, 0], [1, 0, 0, 1, 0, 0], [-1, 0, 0, 1, w, 0], [-1, 0, 0, -1, w, h], [1, 0, 0, -1, 0, h], [0, 1, 1, 0, 0, 0], [0, 1, -1, 0, h, 0], [0, -1, -1, 0, h, w], [0, -1, 1, 0, 0, w]] as number[][])[turn] || [1, 0, 0, 1, 0, 0];
      ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
      ctx.drawImage(image, 0, 0, w, h);
      const out = new Uint8Array(8 + width * height * 4);
      new Uint32Array(out.buffer, 0, 2).set([width, height]);
      out.set(new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer), 8);
      return out.buffer;
    }
    case 'picture.encode': {
      const [data, width, height, type, quality] = args;
      if (type !== 'image/png' && type !== 'image/jpeg') throw new Error(`picture.encode: ${type} is not available in a mini program`);
      const canvas = newCanvas(width, height);
      // a canvas without toDataURL (Douyin's offscreen): PNG only, encoded here
      if (typeof canvas.toDataURL !== 'function') {
        if (type !== 'image/png') throw new Error(`picture.encode: ${type} is not available in this mini program`);
        return encodePng(width, height, new Uint8Array(data)).buffer;
      }
      const ctx = canvas.getContext('2d');
      const pixels = ctx.createImageData(width, height);
      pixels.data.set(new Uint8Array(data));
      ctx.putImageData(pixels, 0, 0);
      const url: string = canvas.toDataURL(type, quality);
      return fromBase64(url.slice(url.indexOf(',') + 1)).buffer;
    }
    case 'pick.image': {
      const r = await p(wx.chooseMedia, { count: args[1] ? 9 : 1, mediaType: ['image'], sourceType: args[0] ? ['camera'] : ['album', 'camera'] }).catch(() => ({ tempFiles: [] }));
      return (r.tempFiles || []).map((f: any) => f.tempFilePath).join('\n');
    }
    case 'pick.file': {
      const r = await p(wx.chooseMessageFile, { count: args[1] ? 10 : 1, type: 'file' }).catch(() => ({ tempFiles: [] }));
      return (r.tempFiles || []).map((f: any) => f.path).join('\n');
    }
    case 'save.image':
      return p(wx.saveImageToPhotosAlbum, { filePath: await localFile(args[0]) });
    case 'secure.get': {
      const v = wx.getStorageSync(`lupine.secure.${args[0]}`);
      return v === '' ? null : v;
    }
    case 'secure.set':
      return wx.setStorageSync(`lupine.secure.${args[0]}`, args[1]);
    case 'secure.remove':
      return wx.removeStorageSync(`lupine.secure.${args[0]}`);
    case 'biometrics.available': {
      const r = await p(wx.checkIsSupportSoterAuthentication).catch(() => ({ supportMode: [] }));
      const modes: string[] = r.supportMode || [];
      return modes.includes('facial') ? 'face' : modes.includes('fingerPrint') ? 'fingerprint' : 'none';
    }
    case 'biometrics.authenticate': {
      const r = await p(wx.checkIsSupportSoterAuthentication).catch(() => ({ supportMode: [] }));
      const mode = (r.supportMode || [])[0];
      if (!mode) return false;
      return p(wx.startSoterAuthentication, { requestAuthModes: [mode], challenge: String(Date.now()), authContent: String(args[0] || '') }).then(
        () => true,
        () => false
      );
    }
    case 'mini.login':
      // a code of wx.login / tt.login: the app's server swaps it for the user's id (jscode2session)
      return (await p(wx.login)).code || '';
    case 'device.brightness':
      return (await p(wx.getScreenBrightness)).value;
    case 'device.setBrightness':
      return p(wx.setScreenBrightness, { value: Number(args[0]) < 0 ? -1 : Number(args[0]) });
    case 'device.openSettings':
      return p(wx.openSetting);
    case 'http.fetch': {
      const [method, url, headerText, body] = args;
      // a file of the app (asset:/name): read as it is
      if (String(url).startsWith('asset:/')) return packReply(200, url, {}, (await p(fs().readFile.bind(fs()), { filePath: await localFile(url) })).data);
      const header: any = {};
      for (const line of String(headerText || '').split('\n')) {
        const i = line.indexOf(':');
        if (i > 0) header[line.slice(0, i).trim()] = line.slice(i + 1).trim();
      }
      const r = await p(wx.request, { url, method, header, data: body === undefined || body === null || body === '' ? undefined : body, responseType: 'arraybuffer', dataType: 'other' });
      const data = r.data instanceof ArrayBuffer ? r.data : enc(typeof r.data === 'string' ? r.data : JSON.stringify(r.data)).buffer;
      if (args[4] > 0 && data.byteLength > args[4]) throw new Error(`the answer is larger than ${args[4]} bytes`);
      if (args[5] && r.statusCode >= 200 && r.statusCode < 300) {
        await call('fs.write', [args[5], data]);
        return packReply(r.statusCode, url, r.header, enc(String(data.byteLength)).buffer);
      }
      return packReply(r.statusCode, url, r.header, data);
    }
    // files
    case 'fs.read':
      return (await p(fs().readFile.bind(fs()), { filePath: await localFile(args[0]) })).data;
    case 'fs.readText':
      return dec((await p(fs().readFile.bind(fs()), { filePath: await localFile(args[0]) })).data);
    case 'fs.readBase64':
      return (await p(fs().readFile.bind(fs()), { filePath: await localFile(args[0]), encoding: 'base64' })).data;
    case 'fs.write':
      changed.add(args[0]);
      mkdirs(parentOf(args[0]));
      return p(fs().writeFile.bind(fs()), { filePath: args[0], data: args[1], ...(typeof args[1] === 'string' && { encoding: 'utf8' }) });
    case 'fs.writeBase64':
      changed.add(args[0]);
      mkdirs(parentOf(args[0]));
      return p(fs().writeFile.bind(fs()), { filePath: args[0], data: args[1], encoding: 'base64' });
    case 'fs.append':
      changed.add(args[0]);
      mkdirs(parentOf(args[0]));
      if (!exists(args[0])) return p(fs().writeFile.bind(fs()), { filePath: args[0], data: args[1], ...(typeof args[1] === 'string' && { encoding: 'utf8' }) });
      return p(fs().appendFile.bind(fs()), { filePath: args[0], data: args[1], ...(typeof args[1] === 'string' && { encoding: 'utf8' }) });
    case 'fs.remove':
      if (exists(args[0])) removeAll(args[0]);
      return;
    case 'fs.mkdir':
      return mkdirs(args[0]);
    case 'fs.move':
      changed.add(args[1]);
      mkdirs(parentOf(args[1]));
      return fs().renameSync(args[0], args[1]);
    case 'fs.copy':
      changed.add(args[1]);
      mkdirs(parentOf(args[1]));
      return fs().copyFileSync(await localFile(args[0]), args[1]);
    case 'fs.list':
      return exists(args[0]) ? fs().readdirSync(args[0]).join('\n') : '';
    case 'fs.stat': {
      if (!exists(args[0])) return undefined;
      const st = fs().statSync(await localFile(args[0]));
      return `${st.size},${(st.lastModifiedTime || 0) * 1000},${st.isDirectory() ? 1 : 0}`;
    }
    case 'audio.record': {
      // PCM frames of the recorder, in blocks of the size asked for
      const [rate, size] = [Number(args[0]) || 44100, Number(args[1]) || 2048];
      const rates = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];
      const sampleRate = rates.reduce((a, b) => (Math.abs(b - rate) < Math.abs(a - rate) ? b : a));
      // PCM has no bit rate, but WeChat checks it: one in the range of each sample rate (48000 at 48 kHz is refused)
      const bitRates: { [rate: number]: number } = { 8000: 24000, 11025: 32000, 12000: 32000, 16000: 48000, 22050: 64000, 24000: 64000, 32000: 96000, 44100: 128000, 48000: 128000 };
      recorder = recorder || wx.getRecorderManager();
      let block = new Float32Array(size);
      let n = 0;
      recorder.onFrameRecorded((r: any) => {
        const pcm = new Int16Array(r.frameBuffer);
        for (let i = 0; i < pcm.length; i++) {
          block[n++] = pcm[i] / 32768;
          if (n === size) {
            emitter('mic', block.buffer);
            block = new Float32Array(size);
            n = 0;
          }
        }
      });
      await new Promise<void>((done, fail) => {
        recorder.onStart(() => done());
        recorder.onError((e: any) => fail(new Error((e && e.errMsg) || 'record')));
        recorder.start({ duration: 600000, sampleRate, numberOfChannels: 1, encodeBitRate: bitRates[sampleRate], format: 'PCM', frameSize: Math.max(1, Math.round((size * 2) / 1024)) });
      });
      return;
    }
    case 'audio.stopRecording':
      recorder?.stop();
      return;
    case 'share': {
      const [text, url, file, title] = args;
      shared = { title: String(title || text || ''), url: String(url || '') };
      if (game) return wx.shareAppMessage({ title: shared.title || undefined, query: shareQuery(), ...(file && { imageUrl: await localFile(file) }) });
      // a picture: the menu of the system for it; anything else: the menu at the top right shares it
      if (file && !url) return p(wx.showShareImageMenu, { path: await localFile(file) });
      wx.showShareMenu?.({ menus: ['shareAppMessage', 'shareTimeline'] });
      await p(wx.showModal, {
        content: chinese() ? '点右上角的 ··· 分享给朋友' : 'Tap ··· at the top right to share',
        showCancel: false,
      }).catch(() => {});
      return;
    }
  }
  return unsupported(name);
};

let network = false;
/** files that the app has written: a picture of one of them is read again (a mini program keeps pictures by their path) */
export const changed = new Set<string>();
/** the pictures of loadImage, by id */
export const images = new Map<number, any>();
const timezone = () => {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone) return zone;
  } catch {}
  // Etc/GMT-12 is 12 hours ahead
  const hours = -new Date().getTimezoneOffset() / 60;
  return Number.isInteger(hours) ? `Etc/GMT${hours > 0 ? '-' : '+'}${Math.abs(hours)}` : 'UTC';
};

// Random numbers come later here (wx.getRandomValues), crypto.getRandomValues gives them at once: some are kept ready
const POOL = 4096;
let random = new Uint8Array(0);
let filling = false;
const fillRandom = () => {
  if (filling || random.length >= POOL / 2 || !wx.getRandomValues) return;
  filling = true;
  wx.getRandomValues({
    length: POOL,
    success: (r: any) => (random = new Uint8Array(r.randomValues)),
    complete: () => (filling = false),
  });
};
fillRandom();
const randomBytes = (size: number): ArrayBuffer => {
  if (random.length < size) {
    fillRandom();
    throw new Error(size > POOL ? `random numbers: ${POOL} at most here` : 'random numbers: not ready yet, or this version of the app has none');
  }
  const bytes = random.slice(0, size);
  random = random.slice(size);
  fillRandom();
  return bytes.buffer;
};

export const callSync = (name: string, args: any[]): any => {
  switch (name) {
    case 'random.bytes':
      return randomBytes(Number(args[0]) || 0);
    case 'launchArgs':
      return '';
    case 'device.info': {
      const d = wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync();
      const w = wx.getWindowInfo();
      const a = wx.getAppBaseInfo();
      let version = '';
      try {
        version = wx.getAccountInfoSync().miniProgram.version || '';
      } catch {}
      let appId = '';
      try {
        appId = wx.getAccountInfoSync().miniProgram.appId || '';
      } catch {}
      return [d.system || '', d.model || '', d.brand || '', version, appId, Math.min(w.screenWidth, w.screenHeight) >= 600 ? '1' : '0', w.pixelRatio || 2, timezone(), '1', (a.fontSizeScaleFactor || 1).toString(), '0'].join('\n');
    }
    case 'network.watch': {
      if (!network) {
        network = true;
        wx.onNetworkStatusChange((r: any) => emitter('network', kindOf(r.networkType)));
        wx.getNetworkType({ success: (r: any) => emitter('network', kindOf(r.networkType)) });
      }
      return 'unknown';
    }
    case 'speech.stop':
    case 'speech.pause':
    case 'speech.resume':
      return;
    case 'image.pixels': {
      // a picture of loadImage (parts.ts): its pixels, RGBA
      const image = images.get(args[0]);
      if (!image) throw new Error(`image.pixels: no picture ${args[0]}`);
      const ctx = newCanvas(image.width, image.height).getContext('2d');
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height).data.buffer;
    }
  }
  throw new Error(`${name}: not available in a mini program`);
};
const sockets = new Map<number, any>();
let watchingPlace = false;
const placeChanged = (r: any) => emitter('geolocation', [r.latitude, r.longitude, r.accuracy ?? '', r.altitude ?? '', '', r.speed ?? '', Date.now()].join(','));
const stopPlace = () => {
  if (!watchingPlace) return;
  watchingPlace = false;
  try {
    wx.offLocationChange(placeChanged);
  } catch {}
};
/** the type of a picture from its first bytes */
const mimeOf = (b: Uint8Array) =>
  b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[0] === 0x47 && b[1] === 0x49 ? 'image/gif' : b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 ? 'image/webp' : 'image/png';
const pictureOf = (src: string) =>
  new Promise<any>((done, fail) => {
    const image = newImage();
    image.onload = () => done(image);
    image.onerror = (e: any) => fail(new Error(`picture.decode: ${(e && e.errMsg) || 'not a picture'}`));
    image.src = src;
  });
const kindOf = (t: string) => (t === 'wifi' ? 'wifi' : t === 'none' ? 'none' : t === 'unknown' ? 'unknown' : 'cellular');

// the app goes to the background and comes back
try {
  (game ? wx.onHide : wx.onAppHide)(() => emitter('appState', 'background'));
  (game ? wx.onShow : wx.onAppShow)((r: any) => {
    emitter('appState', 'active');
    // back from the background through a shared link (the first start: setEmitter)
    if (Date.now() - started > 2000) opened(r && r.query);
  });
} catch {}
