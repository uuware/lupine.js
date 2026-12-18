// Choosing photos or files to upload: photos in a grid, files in a list; each with its progress while it is uploaded, a
// button to remove it, and another try when it has failed. The app does the network: upload(file, onProgress, signal);
// formUpload makes such a function for a form post with the fetch of lupine.native.core.
import { desktop, files, For, Image, MaybeSignal, pickFiles, pickImages, Platform, Style, Text, View, ViewStyle } from 'lupine.native.core';
import { Accessor, createMemo, createSignal, formatBytes, onCleanup, untrack } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { Progress } from './controls';
import { t, tr } from './i18n';
import { Icon, IconName } from './icons';
import { openImages } from './image-viewer';
import { col, theme } from './theme';
import { Line, Str, val } from './ui';

type Box = Style<ViewStyle>;
const cover = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

export interface UploadFile {
  id: string;
  name: string;
  /** a path (what pickImages / pickFiles give), data: or http(s) */
  uri: string;
  /** bytes */
  size?: number;
  status: 'uploading' | 'done' | 'error';
  /** 0..1 */
  progress: number;
  /** what upload returned (the address on the server) */
  url?: string;
  /** why it has failed */
  error?: string;
}
/** what can be added: a path, or the parts of a file that are known */
export type UploadInput = string | (Partial<UploadFile> & { uri: string });

export interface UploadHandle {
  /** adds files as if they were chosen (and uploads them) */
  add(items: readonly UploadInput[]): Promise<void>;
  /** the picker of the system */
  pick(): Promise<void>;
  remove(id: string): void;
  retry(id: string): void;
  files(): readonly UploadFile[];
}

export interface UploadProps {
  /** the files: a signal that you keep with onChange, or those to start with */
  value?: MaybeSignal<readonly UploadFile[]>;
  onChange?: (files: UploadFile[]) => void;
  /** sends a file; onProgress: 0..1; the result is kept as url. Without it, a file is done at once */
  upload?: (file: UploadFile, onProgress: (part: number) => void, signal: AbortSignal) => Promise<string | void>;
  /** images (default: pickImages, a grid of thumbnails) or files (pickFiles, a list) */
  accept?: 'images' | 'files';
  /** for files: mime types such as 'application/pdf,audio/*' (see pickFiles) */
  types?: string;
  /** more than one at a time, default true */
  multiple?: boolean;
  /** the camera instead of the photos */
  camera?: boolean;
  /** how many at most; the button goes when there are as many */
  max?: number;
  /** bytes at most: larger ones are refused (onReject) */
  maxSize?: number;
  /** files that were not taken: too many or too large */
  onReject?: (items: { name: string; reason: 'max' | 'size' | 'type' }[]) => void;
  /** files dropped on it are added (macOS and Windows: desktop.onDrop), default true there */
  drop?: boolean;
  /** a press on a photo: by default it is shown in full size (openImages) */
  onPreview?: (file: UploadFile, index: number) => void;
  /** the side of a thumbnail, default 84 */
  size?: number;
  /** the text of the button */
  label?: Str;
  icon?: IconName;
  disabled?: MaybeSignal<boolean>;
  ref?: (handle: UploadHandle) => void;
  style?: Box;
  testID?: string;
}

const imageName = /\.(jpe?g|png|gif|webp|heic|heif|bmp|avif)$/i;
/** Is it a picture (by its name, or a data: address)? */
export const isImageFile = (name: string) => imageName.test(name) || /^data:image\//.test(name);
/** The name of a file from its path (the web shell's picked-<time>- in front is taken away). */
export const fileName = (uri: string) => {
  if (/^data:/.test(uri)) return 'image';
  const last = uri.split(/[\\/]/).pop()?.split('?')[0] || 'file';
  return decodeURIComponent(last).replace(/^picked-\d+-/, '');
};
const mimes: { [ext: string]: string } = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', bmp: 'image/bmp', avif: 'image/avif',
  pdf: 'application/pdf', txt: 'text/plain', json: 'application/json', zip: 'application/zip', mp3: 'audio/mpeg', mp4: 'video/mp4', mov: 'video/quicktime', wav: 'audio/wav',
  m4a: 'audio/mp4', csv: 'text/csv', md: 'text/markdown', doc: 'application/msword', xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet',
};
export const mimeType = (name: string) => mimes[(name.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';

/**
 * What is added: the files that fit (max, maxSize) and those that don't. count: how many there are already.
 * Pure, for the component and its tests.
 */
export const takeFiles = <F extends { name: string; size?: number }>(items: readonly F[], count: number, max = Infinity, maxSize = Infinity) => {
  const taken: F[] = [];
  const rejected: { name: string; reason: 'max' | 'size' }[] = [];
  for (const f of items) {
    if (f.size !== undefined && f.size > maxSize) rejected.push({ name: f.name, reason: 'size' });
    else if (count + taken.length >= max) rejected.push({ name: f.name, reason: 'max' });
    else taken.push(f);
  }
  return { taken, rejected };
};

let ids = 0;
const newId = () => `${Date.now().toString(36)}${(ids++).toString(36)}`;

/**
 * An upload function for a form post (multipart/form-data) with the fetch of lupine.native.core: the file goes as the
 * field (default 'file'), data as more fields; result: what to keep from the answer (default its JSON's url, if any).
 * The fetch of lupine.native.core doesn't say how far it is: the progress goes from 0 to 1 when the answer comes.
 */
export const formUpload =
  (url: string, o: { field?: string; data?: { [name: string]: string }; headers?: { [name: string]: string }; method?: string; result?: (response: Response) => Promise<string | void> } = {}) =>
  async (file: UploadFile, onProgress: (part: number) => void, signal?: AbortSignal): Promise<string | void> => {
    const form = new FormData();
    for (const name in o.data || {}) form.append(name, o.data![name]);
    const type = mimeType(file.name);
    const Blob = (globalThis as any).Blob;
    // a browser wants a Blob; the platforms read the file themselves: { uri, name, type }
    if (Platform.OS === 'web' && Blob) form.append(o.field || 'file', new Blob([await files.read(file.uri)], { type }), file.name);
    else form.append(o.field || 'file', { uri: file.uri, name: file.name, type } as any); // not a Blob of the DOM's types
    onProgress(0);
    const response = await fetch(url, { method: o.method || 'POST', headers: o.headers, body: form, signal });
    if (!response.ok) {
      // the message of a JSON answer ({ message }) says why
      const why = await response.json().then((j: any) => (typeof j?.message === 'string' ? j.message : ''), () => '');
      throw new Error(why || `${response.status} ${response.statusText}`.trim());
    }
    onProgress(1);
    if (o.result) return o.result(response);
    try {
      const json = await response.json();
      return typeof json?.url === 'string' ? json.url : undefined;
    } catch {
      return undefined;
    }
  };

/**
 * <Upload value={photos} onChange={setPhotos} upload={formUpload('https://example.com/upload')} max={9} />
 * testIDs: <id>-add (the button), <id>-<file id>, -<file id>-remove, -<file id>-retry, -<file id>-progress, -<file id>-done.
 */
export const Upload = (p: UploadProps) => {
  const images = (p.accept ?? 'images') === 'images';
  const size = p.size ?? 84;
  const controlled = typeof p.value === 'function';
  const [own, setOwn] = createSignal<readonly UploadFile[]>(controlled ? [] : ((p.value as readonly UploadFile[]) ?? []));
  const list = (): readonly UploadFile[] => (controlled ? val(p.value as Accessor<readonly UploadFile[]>) : own());
  const set = (next: UploadFile[]) => {
    if (!controlled) setOwn(next);
    p.onChange?.(next);
  };
  const find = (id: string) => untrack(list).find((f) => f.id === id);
  const update = (id: string, change: Partial<UploadFile>) => {
    if (!find(id)) return;
    set(untrack(list).map((f) => (f.id === id ? { ...f, ...change } : f)));
  };
  const running = new Map<string, AbortController>();
  onCleanup(() => running.forEach((c) => c.abort()));

  const send = async (id: string) => {
    const file = find(id);
    if (!file) return;
    if (!p.upload) return update(id, { status: 'done', progress: 1 });
    running.get(id)?.abort();
    const control = new AbortController();
    running.set(id, control);
    update(id, { status: 'uploading', progress: 0, error: undefined });
    try {
      const url = await p.upload({ ...file, status: 'uploading', progress: 0 }, (part) => {
        if (running.get(id) === control) update(id, { progress: Math.max(0, Math.min(1, part)) });
      }, control.signal);
      if (running.get(id) === control) update(id, { status: 'done', progress: 1, ...(url ? { url } : null) });
    } catch (e: any) {
      if (running.get(id) === control) update(id, { status: 'error', error: String(e?.message ?? e) });
    } finally {
      if (running.get(id) === control) running.delete(id);
    }
  };

  const add = async (items: readonly UploadInput[]) => {
    const all = await Promise.all(
      items.map(async (item) => {
        const f = typeof item === 'string' ? { uri: item } : item;
        const name = f.name || fileName(f.uri);
        const size = f.size ?? (/^(data:|https?:)/.test(f.uri) ? undefined : (await files.stat(f.uri).catch(() => null))?.size);
        return { id: f.id || newId(), name, uri: f.uri, size, status: f.status || 'uploading', progress: f.progress ?? 0, ...(f.url ? { url: f.url } : null) } as UploadFile;
      })
    );
    // a name without an extension may be a picture (some pickers give such names)
    const usable = (f: UploadFile) => !images || isImageFile(f.name) || isImageFile(f.uri) || !/\.\w+$/.test(f.name);
    const known = new Set(untrack(list).map((f) => f.id));
    const { taken, rejected } = takeFiles(all.filter((f) => usable(f) && !known.has(f.id)), known.size, p.max, p.maxSize);
    const wrong = all.filter((f) => !usable(f)).map((f) => ({ name: f.name, reason: 'type' as const }));
    if (rejected.length || wrong.length) p.onReject?.([...wrong, ...rejected]);
    if (!taken.length) return;
    set([...untrack(list), ...taken]);
    taken.forEach((f) => f.status === 'uploading' && send(f.id));
  };

  const remove = (id: string) => {
    running.get(id)?.abort();
    running.delete(id);
    set(untrack(list).filter((f) => f.id !== id));
  };
  const retry = (id: string) => void send(id);
  const off = () => val(p.disabled ?? false);
  const full = () => p.max !== undefined && list().length >= p.max;
  const pick = async () => {
    if (off() || full()) return;
    const many = (p.multiple ?? true) && (p.max === undefined || p.max - untrack(list).length > 1);
    const paths = images ? await pickImages({ camera: p.camera, multiple: many }) : await pickFiles({ types: p.types, multiple: many });
    if (paths.length) await add(paths);
  };
  p.ref?.({ add, pick, remove, retry, files: () => untrack(list) });

  // files dropped on the window, where it is (only desktops can)
  let area: { measure(): { pageX: number; pageY: number; width: number; height: number } } | undefined;
  if ((p.drop ?? true) && (Platform.OS === 'macos' || Platform.OS === 'windows')) {
    try {
      const stop = desktop.onDrop((paths, x, y) => {
        const m = area?.measure();
        if (!m || off() || x < m.pageX || y < m.pageY || x > m.pageX + m.width || y > m.pageY + m.height) return;
        void add(paths);
      });
      onCleanup(() => stop?.());
    } catch {} // a host without drops
  }

  const ids = createMemo(() => list().map((f) => f.id));
  const tid = (id: string, part?: string) => p.testID && `${p.testID}-${id}${part ? `-${part}` : ''}`;
  const removeButton = (id: string, onPhoto: boolean) => (
    <View
      testID={tid(id, 'remove')} onPress={() => remove(id)}
      style={onPhoto
        ? { position: 'absolute', top: 3, right: 3, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' }
        : { padding: 6 }}
    >
      <Icon name={icons.x} size={onPhoto ? 13 : 18} color={onPhoto ? '#ffffff' : col('textTertiary')} strokeWidth='bold' />
    </View>
  );

  // a file by its id; status, progress ... as memos: a row is changed, not made again, while the file is uploaded
  const watch = (id: string) => {
    const file = createMemo(() => list().find((f) => f.id === id));
    return { file, status: createMemo(() => file()?.status), progress: createMemo(() => file()?.progress ?? 0), uri: createMemo(() => file()?.uri) };
  };
  const percent = (progress: Accessor<number>) => () => `${Math.round(progress() * 100)}%`;

  const photo = (id: string) => {
    const { file, status, progress, uri } = watch(id);
    const preview = () => {
      const f = file();
      if (!f) return;
      const all = list().filter((x) => x.status !== 'error');
      const index = Math.max(0, all.findIndex((x) => x.id === id));
      if (p.onPreview) p.onPreview(f, index);
      else openImages({ images: all.map((x) => x.uri), index });
    };
    return (
      <View testID={tid(id)} onPress={() => (status() === 'error' ? retry(id) : preview())} style={{ width: size, height: size, borderRadius: 8, overflow: 'hidden', backgroundColor: col('separator') }}>
        <View style={{ ...cover, alignItems: 'center', justifyContent: 'center' }}><Icon name={icons.image} size={24} color={col('textTertiary')} /></View>
        {() => (uri() ? <Thumb uri={uri()!} /> : null)}
        {() =>
          status() === 'uploading' ? (
            <View pointerEvents='none' style={{ ...cover, justifyContent: 'flex-end', padding: 8, gap: 4, backgroundColor: 'rgba(0,0,0,0.45)' }}>
              <Text testID={tid(id, 'progress')} style={{ fontSize: 12, fontWeight: '600', color: '#ffffff', textAlign: 'center' }}>{percent(progress)}</Text>
              <Progress value={progress} height={4} color='#ffffff' style={{ backgroundColor: 'rgba(255,255,255,0.3)' }} />
            </View>
          ) : status() === 'error' ? (
            <View testID={tid(id, 'retry')} onPress={() => retry(id)} style={{ ...cover, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: 'rgba(0,0,0,0.55)' }}>
              <Icon name={icons.rotateCw} size={20} color='#ffffff' />
              <Text style={{ fontSize: 11, color: '#ffffff' }}>{tr('ln.retry', 'Try again')}</Text>
            </View>
          ) : status() === 'done' ? (
            <View testID={tid(id, 'done')} pointerEvents='none' style={{ position: 'absolute', width: 0, height: 0 }} />
          ) : null
        }
        {removeButton(id, true)}
      </View>
    );
  };

  const row = (id: string) => {
    const { file, status, progress, uri } = watch(id);
    const picture = createMemo(() => isImageFile(file()?.name ?? '') || isImageFile(uri() ?? ''));
    return (
      <View testID={tid(id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
        <View style={{ width: 36, height: 36, borderRadius: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: () => theme().c[status() === 'error' ? 'errorBg' : 'primaryBg'] }}>
          {() => (picture() ? <Thumb uri={uri()!} /> : <Icon name={icons.fileText} size={20} color={() => theme().c[status() === 'error' ? 'error' : 'primary']} />)}
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text numberOfLines={1} style={{ fontSize: 15, color: () => theme().c[status() === 'error' ? 'error' : 'text'] }}>{() => file()?.name ?? ''}</Text>
          {() =>
            status() === 'uploading' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Progress value={progress} height={4} style={{ flex: 1 }} />
                <Text testID={tid(id, 'progress')} style={{ fontSize: 12, color: col('textSecondary'), minWidth: 34, textAlign: 'right' }}>{percent(progress)}</Text>
              </View>
            ) : (
              <Text style={{ fontSize: 12, color: () => theme().c[status() === 'error' ? 'error' : 'textTertiary'] }}>
                {() => {
                  const f = file();
                  if (!f) return '';
                  if (f.status === 'error') return f.error || '';
                  return f.size !== undefined ? formatBytes(f.size, 1) : '';
                }}
              </Text>
            )
          }
        </View>
        {() =>
          status() === 'error' ? (
            <View testID={tid(id, 'retry')} onPress={() => retry(id)} style={{ padding: 6 }}><Icon name={icons.rotateCw} size={18} color={col('primary')} /></View>
          ) : status() === 'done' ? (
            <View testID={tid(id, 'done')} style={{ padding: 6 }}><Icon name={icons.circleCheck} size={18} color={col('success')} /></View>
          ) : null
        }
        {removeButton(id, false)}
      </View>
    );
  };

  const count = () => (p.max !== undefined ? `${list().length}/${p.max}` : '');
  const addTile = () => (
    <View
      testID={p.testID && `${p.testID}-add`} onPress={pick}
      style={{ width: size, height: size, borderRadius: 8, borderWidth: 1, borderColor: col('border'), backgroundColor: col('bgSecondary'), alignItems: 'center', justifyContent: 'center', gap: 4, opacity: () => (off() ? 0.5 : 1) }}
    >
      <Icon name={p.icon ?? (p.camera ? icons.camera : icons.imagePlus)} size={26} color={col('textSecondary')} />
      <Text style={{ fontSize: 12, color: col('textSecondary') }}>{p.label ?? (() => count() || t('ln.choose', 'Choose'))}</Text>
    </View>
  );
  const addButton = () => (
    <View
      testID={p.testID && `${p.testID}-add`} onPress={pick}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: 10, borderWidth: 1, borderColor: col('border'), backgroundColor: col('bgSecondary'), opacity: () => (off() ? 0.5 : 1) }}
    >
      <Icon name={p.icon ?? icons.upload} size={18} color={col('primary')} />
      <Text style={{ fontSize: 15, fontWeight: '600', color: col('primary') }}>{p.label ?? tr('ln.choose', 'Choose')}</Text>
      {() => (count() ? <Text style={{ fontSize: 13, color: col('textTertiary') }}>{count()}</Text> : null)}
    </View>
  );

  return (
    <View testID={p.testID} ref={(h) => (area = h)} style={p.style}>
      {images ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <For each={ids}>{(id: string) => photo(id)}</For>
          {() => (full() ? null : addTile())}
        </View>
      ) : (
        <View>
          {() => (full() ? null : addButton())}
          <For each={ids}>{(id: string, i: Accessor<number>) => <View>{() => (i() > 0 ? <Line /> : null)}{row(id)}</View>}</For>
        </View>
      )}
    </View>
  );
};

/** The picture of a file, filling what it is in; nothing if it can't be shown (the icon behind it stays). */
const Thumb = (p: { uri: string }) => {
  const [failed, setFailed] = createSignal(false);
  return <>{() => (failed() ? null : <Image src={p.uri} resizeMode='cover' onError={() => setFailed(true)} style={cover} />)}</>;
};
