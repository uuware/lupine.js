/** @jsxImportSource lupine.web */
// The media library: the pictures (and videos, pdf files) of the site. Upload (a button, or files dropped on it), find,
// choose one for an image field, copy its address, delete. Big photos are made smaller in the browser first.

import { createMemo, createSignal } from 'lupine.web';
import { call } from './store';
import { askSure, closeModal, openModal, T } from './ui';
import { FILE_EXTENSIONS } from '../shared/collections';

/** what the file chooser offers: pictures, videos and the files the server takes (the server checks each) */
const MEDIA_ACCEPT = ['image/*', 'video/mp4', 'video/webm', ...FILE_EXTENSIONS].join(',');

export interface MediaFile {
  name: string;
  size: number;
  at: string;
  kind: 'image' | 'video' | 'file';
}
export const mediaUrl = (name: string) => `/api/cms/media/${name}`;

/** the longest side of an uploaded photo; the server takes 5 MB at most */
const MAX_SIDE = 2400;
const MAX_BYTES = 5 * 1024 * 1024 - 4096;

const toBlob = (c: HTMLCanvasElement, type: string) => new Promise<Blob | null>((resolve) => c.toBlob(resolve, type, 0.86));
/** a photo smaller than it came (when that makes it smaller); a png too big even then becomes a jpg */
const shrink = async (file: File): Promise<{ blob: Blob; name: string }> => {
  const same = { blob: file as Blob, name: file.name };
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== 'function') return same;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return same;
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size <= MAX_BYTES) return same;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * scale));
  c.height = Math.max(1, Math.round(bmp.height * scale));
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  let blob = await toBlob(c, file.type);
  let name = file.name;
  if (blob && blob.size > MAX_BYTES && file.type !== 'image/jpeg') {
    blob = await toBlob(c, 'image/jpeg');
    name = name.replace(/\.[^.]*$/, '') + '.jpg';
  }
  return blob && blob.size < file.size ? { blob, name } : same;
};

/** one file to the server: the file, or what went wrong */
export const uploadMedia = async (file: File): Promise<MediaFile | string> => {
  const { blob, name } = await shrink(file);
  if (blob.size > MAX_BYTES) return `${file.name}: ${T('media.tooBig5Mb', 'too big (5 MB at most)')}`;
  try {
    const r = await fetch(`/api/cms/admin/media/upload?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: blob,
    });
    const json = await r.json().catch(() => null);
    return json?.status === 'ok' ? (json.file as MediaFile) : `${file.name}: ${json?.message || `HTTP ${r.status}`}`;
  } catch (e: any) {
    return `${file.name}: ${e?.message || e}`;
  }
};

const sizeText = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
/** the name without the month and the random letters */
const shortName = (name: string) => name.replace(/^\d{4}-\d{2}\//, '').replace(/-[a-z0-9]{6}(\.[a-z0-9]+)$/, '$1');

// a file dropped next to the window (not on it) would open in the browser instead of the designer
if (typeof window !== 'undefined') {
  const guard = (e: DragEvent) => e.dataTransfer?.types?.includes('Files') && e.preventDefault();
  window.addEventListener('dragover', guard);
  window.addEventListener('drop', guard);
}

/** the library; pick: an image field chooses one (double click, or "Use it") */
export const openMediaLibrary = (o: { pick?: (url: string) => void; only?: MediaFile['kind'] } = {}) => {
  const [files, setFiles] = createSignal<MediaFile[]>([]);
  const [q, setQ] = createSignal('');
  const [busy, setBusy] = createSignal('');
  const [error, setError] = createSignal('');
  const [chosen, setChosen] = createSignal('');
  const [over, setOver] = createSignal(false);
  const [loaded, setLoaded] = createSignal(false);
  const load = async () => {
    const r = await call('admin/media');
    if (r.status === 'ok') setFiles(r.files);
    else setError(r.message);
    setLoaded(true);
  };
  const upload = async (list: ArrayLike<File>) => {
    const all = Array.from(list);
    const errors: string[] = [];
    let last = '';
    for (let i = 0; i < all.length; i++) {
      setBusy(`${T('media.uploading', 'Uploading')} ${i + 1}/${all.length}…`);
      const r = await uploadMedia(all[i]);
      if (typeof r === 'string') errors.push(r);
      else last = r.name;
    }
    setBusy('');
    setError(errors.join('\n'));
    await load();
    if (last) setChosen(last);
  };
  const remove = async (name: string) => {
    if (!(await askSure(T('media.deleteName', 'Delete {name}? Pages that show it will miss it.', { name: shortName(name) }), { okText: T('media.delete', 'Delete'), destructive: true }))) return;
    const r = await call('admin/media/delete', { name });
    if (r.status !== 'ok' || !r.done) setError(r.message || T('media.notDeleted', 'Not deleted'));
    setChosen('');
    await load();
  };
  const shown = createMemo(() => {
    const words = q().toLowerCase().trim();
    return files().filter((f) => (!o.only || f.kind === o.only) && (!words || f.name.includes(words)));
  });
  const accept = o.only === 'image' ? 'image/*' : MEDIA_ACCEPT;
  void load();
  openModal({
    title: o.pick ? T('media.chooseAPicture', 'Choose a picture') : T('media.mediaLibrary', 'Media library'),
    wide: true,
    okText: T('media.useIt', 'Use it'),
    ok: o.pick
      ? () => {
          if (!chosen()) return false;
          o.pick!(mediaUrl(chosen()));
        }
      : undefined,
    body: (
      <div
        class={() => `cms-media${over() ? ' over' : ''}`}
        onDragOver={(e: any) => (e.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)}
        onDrop={(e: any) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer?.files?.length) void upload(e.dataTransfer.files);
        }}
      >
        <div class='cms-line'>
          <label class='cms-btn'>
            {T('media.upload', 'Upload…')}
            <input type='file' multiple accept={accept} style='display:none' onChange={(e: any) => e.target.files?.length && void upload(e.target.files)} />
          </label>
          <input class='cms-input' placeholder={T('media.searchNames', 'Search names…')} onInput={(e: any) => setQ(e.target.value)} />
          <span class='cms-hint' style='white-space:nowrap'>{busy}</span>
        </div>
        <div class='cms-hint'>{T('media.orDropFilesHere', 'Or drop files here. Big photos are made 2400 pixels at most first.')}</div>
        <div class='cms-error' style='white-space:pre-line'>{error}</div>
        {() =>
          shown().length ? (
            <div class='cms-media-grid'>
              {shown().map((f) => (
                <div
                  class={() => `cms-media-tile${chosen() === f.name ? ' on' : ''}`} title={`${f.name}\n${sizeText(f.size)} · ${f.at.slice(0, 16).replace('T', ' ')}`}
                  onClick={() => setChosen(f.name)} onDblClick={() => o.pick && (o.pick(mediaUrl(f.name)), closeModal())}
                >
                  {f.kind === 'image' ? <img src={mediaUrl(f.name)} loading='lazy' /> : <div class='ph'>{f.kind === 'video' ? '▶' : 'PDF'}</div>}
                  <div class='nm'>{shortName(f.name)}</div>
                  <div class='sz'>{sizeText(f.size)}</div>
                </div>
              ))}
            </div>
          ) : (
            <div class='cms-hint' style='padding:36px;text-align:center'>{() => (loaded() ? (files().length ? T('media.nothingFound', 'Nothing found') : T('media.noFilesYetUpload', 'No files yet: upload one')) : '…')}</div>
          )
        }
        {() =>
          chosen() ? (
            <div class='cms-line' style='margin-top:10px'>
              <input class='cms-input' readOnly value={mediaUrl(chosen())} onFocus={(e: any) => e.target.select()} />
              <button class='cms-btn' onClick={() => void navigator.clipboard?.writeText(location.origin + mediaUrl(chosen()))}>{T('media.copyAddress', 'Copy address')}</button>
              <button class='cms-btn' style='color:var(--cms-red)' onClick={() => void remove(chosen())}>{T('media.delete', 'Delete')}</button>
            </div>
          ) : null
        }
      </div>
    ),
  });
};
