// The functions of lupine.native.core/api.ts in a browser, a part for each part of the api (src/web-parts.web.ts).
import { bytes, keys, read, StoredFile, store, write } from './files';
import { addDefaults } from './services';

export const addFiles = () =>
  addDefaults({
    'fs.read': read,
    'fs.readText': async (p) => new TextDecoder().decode(await read(p)),
    'fs.readBase64': async (p) => {
      const url = await new Promise<string>((done) => {
        const r = new FileReader();
        r.onload = () => done(String(r.result));
        read(p).then((data) => r.readAsDataURL(new Blob([data])));
      });
      return url.slice(url.indexOf(',') + 1);
    },
    'fs.writeBase64': async (p, text) => void (await write(p, await (await fetch(`data:application/octet-stream;base64,${text}`)).arrayBuffer())),
    'fs.write': async (p, d) => void (await write(p, bytes(d))),
    'fs.append': async (p, d) => {
      const old = await read(p).catch(() => new ArrayBuffer(0));
      const more = bytes(d);
      const all = new Uint8Array(old.byteLength + more.byteLength);
      all.set(new Uint8Array(old));
      all.set(new Uint8Array(more), old.byteLength);
      await write(p, all.buffer);
    },
    'fs.remove': async (p) => {
      for (const k of [p, ...(await keys(p.replace(/\/$/, '') + '/'))]) await store('readwrite', (s) => s.delete(k));
    },
    'fs.mkdir': async () => {},
    'fs.move': async (a, b) => {
      await write(b, await read(a));
      await store('readwrite', (s) => s.delete(a));
    },
    'fs.copy': async (a, b) => void (await write(b, await read(a))),
    'fs.list': async (p) => {
      const prefix = p.replace(/\/$/, '') + '/';
      return [...new Set((await keys(prefix)).map((k) => k.slice(prefix.length).split('/')[0]))].join('\n');
    },
    'fs.stat': async (p) => {
      const f = (await store('readonly', (s) => s.get(p))) as StoredFile | undefined;
      if (f) return `${f.data.byteLength},${f.modified},0`;
      return (await keys(p.replace(/\/$/, '') + '/')).length ? '0,0,1' : undefined;
    },
  });

export const addClipboard = () =>
  addDefaults({
    'clipboard.set': (t) => navigator.clipboard.writeText(t),
    'clipboard.get': () => navigator.clipboard.readText(),
  });

export const addLinks = () =>
  addDefaults({
    // openURL gives what linkOf lets through; another app's scheme (mailto:, weixin://) in this page, the web in a tab
    'link.open': async (url) => void (/^https?:/i.test(url) ? window.open(url, '_blank', 'noopener') : window.open(url, '_self')),
    'link.canOpen': async (url) => /^(https?|mailto|tel|sms):/i.test(url),
  });

const saveImage = async (path: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([await read(path)]));
  a.download = path.split('/').pop()!;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
export const addSaveImage = () => addDefaults({ 'save.image': saveImage });

const whyNot = (e: any) => (e?.name === 'AbortError' ? 'dismissed' : 'unknown');
export const addShare = () =>
  addDefaults({
    share: async (text, url, file, title) => {
      if (file) {
        // a computer (its main pointer isn't a finger) downloads the file; a phone shares it, or keeps it when it can't
        if (matchMedia('(pointer: coarse)').matches) {
          const f = new File([await read(file)], file.split('/').pop()!, { type: file.endsWith('.pdf') ? 'application/pdf' : /\.jpe?g$/.test(file) ? 'image/jpeg' : file.endsWith('.png') ? 'image/png' : '' });
          if (navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f], title: title || undefined }).then(() => 'shared', whyNot);
        }
        return saveImage(file);
      }
      if (navigator.share) return navigator.share({ text: text || undefined, url: url || undefined, title: title || undefined }).then(() => 'shared', whyNot);
      await navigator.clipboard.writeText([text, url].filter(Boolean).join('\n'));
      return 'shared';
    },
  });

export const addHaptics = () => addDefaults({ haptics: async (kind) => void navigator.vibrate?.(kind === 'heavy' || kind === 'error' ? 30 : 10) });

let lock: any = null;
export const addKeepAwake = () =>
  addDefaults({
    keepAwake: async (on) => {
      if (on) lock = await (navigator as any).wakeLock?.request('screen');
      else await lock?.release();
    },
  });

export const addOrientation = () =>
  addDefaults({
    orientation: async (o) => {
      const s = screen.orientation as any;
      if (o === 'any') s.unlock?.();
      else await s.lock?.(o).catch(() => {});
    },
  });

export const addPermission = () =>
  addDefaults({
    permission: async (kind) => {
      if (kind === 'photos') return 'granted';
      try {
        const stream = await navigator.mediaDevices.getUserMedia(kind === 'camera' ? { video: true } : { audio: true });
        stream.getTracks().forEach((t) => t.stop());
        return 'granted';
      } catch {
        return 'denied';
      }
    },
  });

const pick = (accept: string, multiple: boolean, capture: boolean) =>
  new Promise<string>((done) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    if (capture) input.setAttribute('capture', 'environment');
    input.onchange = async () => {
      const paths: string[] = [];
      for (const f of Array.from(input.files || [])) {
        const path = `/files/cache/picked-${Date.now()}-${f.name}`;
        await write(path, await f.arrayBuffer());
        paths.push(path);
      }
      done(paths.join('\n'));
    };
    input.oncancel = () => done('');
    input.click();
  });
export const addPick = () =>
  addDefaults({
    'pick.image': (camera, multiple) => pick('image/*', multiple, camera),
    'pick.file': (types, multiple) => pick(types, multiple, false),
  });

export const addPrint = () =>
  addDefaults({
    print: async (path) => {
      const w = window.open(/^\/files\//.test(path) ? URL.createObjectURL(new Blob([await read(path)], { type: path.endsWith('.pdf') ? 'application/pdf' : undefined })) : path);
      w?.addEventListener('load', () => w.print());
    },
  });
