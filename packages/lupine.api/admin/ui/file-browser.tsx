import { createMemo, createSignal, onCleanup, uploadFile } from 'lupine.core';
import { bindGlobalStyle, CssProps, For, Show } from 'lupine.web';
import { createField } from 'lupine.web';
import {
  adminCall,
  AdminError,
  adminUrl,
  attempt,
  Button,
  bytes,
  confirmSheet,
  createLoad,
  download,
  Icon,
  Notice,
  openDialog,
  promptSheet,
  toast,
  toastError,
  when,
} from './admin-ui';

export type FileItem = {
  name: string;
  path: string;
  dir: boolean;
  size: number;
  mtime: number;
  mode: string;
  link: boolean;
};
type Upload = { id: number; name: string; percent: () => number; state: () => string; failed: () => boolean };
type Dropped = { file: File; folder: string };

const TEXT_MAX = 2 * 1024 * 1024;
const UPLOAD_CHUNK = 1024 * 1024;
const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|ico)$/i;
const MEDIA = /\.(mp4|webm|mov|mp3|wav|ogg|m4a|pdf)$/i;
const VIDEO = /\.(mp4|webm|mov)$/i;
const BINARY =
  /\.(zip|gz|tgz|tar|7z|rar|db|sqlite|sqlite3|db-wal|db-shm|woff2?|ttf|otf|wasm|exe|dll|node|jar|bin|docx?|xlsx?|pptx?)$/i;

const join = (dir: string, name: string) => (dir === '/' ? '' : dir) + '/' + name;
const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/';
const iconOf = (f: FileItem) => (f.dir ? 'folder' : IMAGE.test(f.name) ? 'image' : f.link ? 'link' : 'file');
const compare: Record<string, (a: FileItem, b: FileItem) => number> = {
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  size: (a, b) => a.size - b.size,
  mtime: (a, b) => a.mtime - b.mtime,
};
const remember = (key: string, value: string) => localStorage.setItem('admin-files.' + key, value);
const remembered = (key: string, def: string) => localStorage.getItem('admin-files.' + key) || def;

/** the files and folders of a drop (the entries must be taken in the event itself) */
const droppedFiles = async (dt: DataTransfer): Promise<Dropped[]> => {
  const out: Dropped[] = [];
  const walk = async (entry: any, folder: string): Promise<void> => {
    if (entry.isFile) {
      out.push({ file: await new Promise((res, rej) => entry.file(res, rej)), folder });
      return;
    }
    const reader = entry.createReader();
    for (;;) {
      const some: any[] = await new Promise((res, rej) => reader.readEntries(res, rej));
      if (!some.length) return;
      for (const e of some) await walk(e, folder + '/' + entry.name);
    }
  };
  const entries = Array.from(dt.items)
    .map((i) => i.webkitGetAsEntry())
    .filter(Boolean);
  for (const e of entries) await walk(e, '');
  return out;
};

const css: CssProps = {
  position: 'relative',
  '.bar': { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '10px' },
  '.crumb': { padding: '2px 6px', borderRadius: '6px', cursor: 'pointer', overflowWrap: 'anywhere' },
  '.crumb:hover': { backgroundColor: 'var(--adm-hover)' },
  '.name': { display: 'inline-flex', gap: '8px', alignItems: 'center', cursor: 'pointer', maxWidth: '100%' },
  '.name > span:last-child': { overflow: 'hidden', textOverflow: 'ellipsis' },
  '.name:hover > span:last-child': { textDecoration: 'underline' },
  '.acts': { display: 'inline-flex', gap: '2px' },
  '.acts .no-edit': { visibility: 'hidden', display: 'inline-flex' },
  '.sel': { backgroundColor: 'var(--adm-selected)', borderRadius: '8px', padding: '4px 8px' },
  '.grid': { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '10px' },
  '.tile': {
    border: '1px solid var(--adm-line)',
    borderRadius: '10px',
    padding: '8px',
    cursor: 'pointer',
    minWidth: '0',
    position: 'relative',
  },
  '.tile:hover, .tile.on': { borderColor: 'var(--adm-accent)' },
  '.tile > input': { position: 'absolute', top: '12px', left: '12px' },
  '.tile .pic': {
    height: '100px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: 'var(--adm-hover)',
    borderRadius: '6px',
  },
  '.tile img': { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' },
  '.tile .text': {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: '13px',
    marginTop: '4px',
  },
  '.ups': {
    border: '1px solid var(--adm-line)',
    borderRadius: '8px',
    padding: '8px 10px',
    marginBottom: '10px',
    maxHeight: '200px',
    overflow: 'auto',
  },
  '.up': { display: 'flex', gap: '10px', alignItems: 'center', fontSize: '13px' },
  '.up > span:first-child': { flex: '1', overflow: 'hidden', textOverflow: 'ellipsis' },
  '.drop': {
    position: 'absolute',
    inset: '0',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: '600',
    border: '2px dashed var(--adm-accent)',
    borderRadius: '12px',
    backgroundColor: 'color-mix(in srgb, var(--primary-bg-color) 85%, transparent)',
    pointerEvents: 'none',
  },
  '@media only screen and (max-width: 700px)': { '.only-wide': { display: 'none' } },
};

/** asks again when the server wants a confirmation for a file with settings or keys */
const withSensitive = async <T,>(fn: (sensitive: boolean) => Promise<T>): Promise<T> => {
  try {
    return await fn(false);
  } catch (e) {
    if (!(e instanceof AdminError) || e.statusCode !== 428) throw e;
    if (!(await confirmSheet(e.message + '\nA mistake here can stop the server.', 'Change it')))
      throw new AdminError('Cancelled');
    return await fn(true);
  }
};

const openEditor = async (root: string, item: FileItem, onSaved: () => void) => {
  let opened: { content: string; mtime: number };
  try {
    opened = await adminCall('/files/text', { root, path: item.path });
  } catch (e) {
    return toastError(e);
  }
  const text = createField(opened.content);
  const wrap = createField(false);
  let mtime = opened.mtime;
  const [saved, setSaved] = createSignal(opened.content);
  const save = async (force = false): Promise<void> => {
    const content = text();
    try {
      const r = await withSensitive((sensitive) =>
        adminCall('/files/save-text', { root, path: item.path, content, mtime, force, sensitive })
      );
      mtime = r.mtime;
      setSaved(content);
      toast('Saved ' + item.name);
      onSaved();
    } catch (e: any) {
      if (e.statusCode === 409 && (await confirmSheet(e.message + '. Overwrite it?', 'Overwrite'))) return save(true);
      if (e.statusCode !== 409) toastError(e);
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      save();
    }
  };
  openDialog({
    title: item.path,
    width: '1100px',
    canClose: async () => text() === saved() || (await confirmSheet('Close without saving?', 'Close')),
    content: () => (
      <textarea
        class='adm-input adm-mono'
        style={() => ({ height: '62vh', fontSize: '13px', whiteSpace: wrap() ? 'pre-wrap' : 'pre' })}
        spellcheck={false}
        {...text.input}
        onKeyDown={onKeyDown}
      ></textarea>
    ),
    footer: (close) => (
      <>
        <Button kind='primary' disabled={() => text() === saved()} onClick={() => save()}>
          Save
        </Button>
        <Button onClick={close}>Close</Button>
        <label class='adm-check'>
          <input type='checkbox' {...wrap.check} /> wrap
        </label>
        <span class='adm-grow'></span>
        <span class='adm-muted adm-small'>{() => (text() === saved() ? '' : 'not saved')}</span>
      </>
    ),
  });
};

const openPreview = (root: string, item: FileItem, onEdit: () => void) => {
  const url = adminUrl('/files/download', { root, path: item.path, inline: '1' });
  const fit = { maxWidth: '100%', maxHeight: '62vh', display: 'block', margin: 'auto' };
  openDialog({
    title: item.name,
    width: '900px',
    content: () => (
      <div>
        {IMAGE.test(item.name) ? (
          <img src={url} style={fit} />
        ) : VIDEO.test(item.name) ? (
          <video src={url} controls style={fit}></video>
        ) : /\.(mp3|wav|ogg|m4a)$/i.test(item.name) ? (
          <audio src={url} controls></audio>
        ) : (
          <p class='adm-hint'>No preview</p>
        )}
        <p class='adm-muted adm-small'>{`${item.path} · ${bytes(item.size)} · ${when(item.mtime)} · ${item.mode}`}</p>
      </div>
    ),
    footer: (close) => (
      <>
        <Button
          icon='download'
          onClick={() => download(adminUrl('/files/download', { root, path: item.path }), item.name)}
        >
          Download
        </Button>
        {/\.pdf$/i.test(item.name) && <Button onClick={() => window.open(url)}>Open</Button>}
        {item.size <= TEXT_MAX && (
          <Button
            onClick={() => {
              close();
              onEdit();
            }}
          >
            Open as text
          </Button>
        )}
      </>
    ),
  });
};

/** The files of one root of /api/admin/files: list or pictures, find, upload (also by drop), edit, rename, move, delete. */
export const FileBrowser = (props: { root: string; label: string }) => {
  bindGlobalStyle('adm-files', css);
  const { root } = props;
  const pathKey = 'path.' + root;
  const [path, setPathSignal] = createSignal(remembered(pathKey, '/'));
  const filter = createField('');
  const [search, setSearch] = createSignal('');
  const [view, setView] = createSignal(remembered('view', 'list'));
  const [sort, setSort] = createSignal(remembered('sort', 'name'));
  const [selected, setSelected] = createSignal<string[]>([]);
  const [uploads, setUploads] = createSignal<Upload[]>([]);
  const [drag, setDrag] = createSignal(false);
  let fileInput: HTMLInputElement;
  let folderInput: HTMLInputElement;
  let gone = false;
  onCleanup(() => (gone = true));

  const data = createLoad(async () => {
    const folder = path();
    try {
      return await adminCall('/files/list', { root, path: folder, q: search() });
    } catch (e) {
      // a folder that was remembered and is gone
      if (folder !== '/') setPath('/');
      throw e;
    }
  });
  const setPath = (p: string) => {
    remember(pathKey, p);
    setPathSignal(p);
    setSearch('');
    filter.set('');
    setSelected([]);
  };
  const items = createMemo<FileItem[]>(() => {
    const f = search() ? '' : filter().trim().toLowerCase();
    const key = sort().replace('-', '');
    const sign = sort().startsWith('-') ? -1 : 1;
    return ((data()?.items as FileItem[]) || [])
      .filter((i) => i.name.toLowerCase().includes(f))
      .sort((a, b) => Number(b.dir) - Number(a.dir) || compare[key](a, b) * sign || compare.name(a, b));
  });
  const crumbs = createMemo(() =>
    path()
      .split('/')
      .filter(Boolean)
      .map((name, i, all) => ({ name, path: '/' + all.slice(0, i + 1).join('/') }))
  );
  const chosen = () => items().filter((i) => selected().includes(i.path));

  const post = (url: string, body: any) => withSensitive((sensitive) => adminCall(url, { root, ...body, sensitive }));
  const change = async (fn: () => Promise<any>, message = '') => {
    if (await attempt(fn)) message && toast(message);
    if (!gone) data.reload();
  };
  const edit = (item: FileItem) => openEditor(root, item, data.reload);
  // a text file: opened in the editor (also by its name); the others: a preview
  const editable = (item: FileItem) =>
    !item.dir && !(item.size > TEXT_MAX || IMAGE.test(item.name) || MEDIA.test(item.name) || BINARY.test(item.name));
  const open = (item: FileItem) =>
    item.dir ? setPath(item.path) : editable(item) ? edit(item) : openPreview(root, item, () => edit(item));
  const fetchItems = async (list: FileItem[]) => {
    for (const i of list) {
      download(adminUrl('/files/download', { root, path: i.path }), i.name + (i.dir ? '.tar.gz' : ''));
      await new Promise((r) => setTimeout(r, 400));
    }
  };
  const remove = async (list: FileItem[]) => {
    const what =
      list.length === 1
        ? list[0].name + (list[0].dir ? ' and everything in it' : '')
        : `${list.length} files and folders`;
    if (!(await confirmSheet(`Delete ${what}?\nThis can't be undone.`, 'Delete'))) return;
    await change(async () => {
      for (const i of list) await post('/files/remove', { path: i.path, recursive: i.dir });
    }, 'Deleted');
    setSelected([]);
  };
  const rename = async (item: FileItem) => {
    const name = await promptSheet('Rename ' + item.name, item.name);
    if (name && name !== item.name)
      change(() => post('/files/rename', { from: item.path, to: join(parentOf(item.path), name) }), 'Renamed');
  };
  const move = async (list: FileItem[]) => {
    const to = await promptSheet('Move to the folder', path());
    if (!to || to === path()) return;
    const folder = '/' + to.replace(/^\/+|\/+$/g, '');
    await change(async () => {
      for (const i of list) await post('/files/rename', { from: i.path, to: join(folder, i.name) });
    }, 'Moved');
    setSelected([]);
  };
  const newFolder = async () => {
    const name = await promptSheet('New folder');
    if (name) change(() => post('/files/mkdir', { path: join(path(), name) }));
  };
  const newFile = async () => {
    const name = await promptSheet('New file');
    if (!name) return;
    const item: FileItem = { name, path: join(path(), name), dir: false, size: 0, mtime: 0, mode: '', link: false };
    await change(async () => {
      await post('/files/new-file', { path: item.path });
      edit(item);
    });
  };

  let uploadId = 0;
  const upload = async (files: Dropped[]) => {
    const folder = path();
    const names = new Set(((data()?.items as FileItem[]) || []).map((i) => i.name));
    const known = files.filter((f) => !f.folder && names.has(f.file.name));
    const overwrite =
      known.length > 0 &&
      (await confirmSheet(`Already there: ${known.map((f) => f.file.name).join(', ')}`, 'Overwrite'));
    if (known.length && !overwrite) files = files.filter((f) => !known.includes(f));
    const jobs = files.map((f) => {
      const [percent, setPercent] = createSignal(0);
      const [state, setState] = createSignal('waiting');
      const [failed, setFailed] = createSignal(false);
      return {
        ...f,
        setPercent,
        setState,
        setFailed,
        row: { id: ++uploadId, name: f.folder.slice(1) + (f.folder ? '/' : '') + f.file.name, percent, state, failed },
      };
    });
    setUploads((old) => [...old.filter((u) => u.state() !== 'done'), ...jobs.map((j) => j.row)]);
    // folders first, parents before children
    const folders = new Set<string>();
    for (const j of jobs)
      j.folder
        .split('/')
        .slice(1)
        .forEach((_, i, all) => folders.add('/' + all.slice(0, i + 1).join('/')));
    for (const f of [...folders].sort())
      await adminCall('/files/mkdir', { root, path: join(folder, f.slice(1)) }).catch(() => {});
    for (const j of jobs) {
      const target = join(folder, j.row.name);
      j.setState('uploading');
      try {
        await withSensitive(async (sensitive) => {
          const url =
            '/api/admin/files/upload?' +
            new URLSearchParams({
              root,
              path: target,
              overwrite: overwrite ? '1' : '0',
              sensitive: sensitive ? '1' : '0',
            });
          // an empty file has no chunk
          if (!j.file.size) return await adminCall('/files/new-file', { root, path: target, sensitive });
          const r: any = await uploadFile(j.file, url, {
            chunkSize: UPLOAD_CHUNK,
            onProgress: (p) => j.setPercent(Math.round(p * 100)),
          });
          if (r !== true) throw new AdminError(r?.message || 'Upload failed', r?.statusCode);
        });
        j.setState('done');
      } catch (e: any) {
        j.setState(e.message);
        j.setFailed(true);
      }
    }
    if (!gone) data.reload();
  };
  const onFiles = (e: any) => {
    const files = [...e.target.files].map((file: any) => ({
      file,
      folder: file.webkitRelativePath ? '/' + parentOf(file.webkitRelativePath) : '',
    }));
    e.target.value = '';
    files.length && upload(files);
  };
  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const files = await droppedFiles(e.dataTransfer!);
    files.length && upload(files);
  };
  const onDragOver = (e: DragEvent) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    setDrag(true);
  };

  const toggle = (item: FileItem) =>
    setSelected((s) => (s.includes(item.path) ? s.filter((p) => p !== item.path) : [...s, item.path]));
  const allOn = () => items().length > 0 && items().every((i) => selected().includes(i.path));
  const sortBy = (key: string) => {
    const next = sort() === key ? '-' + key : key;
    remember('sort', next);
    setSort(next);
  };
  const changeView = (v: string) => {
    remember('view', v);
    setView(v);
  };
  const arrow = (key: string) => () => sort() === key ? ' ▲' : sort() === '-' + key ? ' ▼' : '';
  const Check = ({ item }: { item: FileItem }) => (
    <input
      type='checkbox'
      checked={() => selected().includes(item.path)}
      onClick={(e: Event) => e.stopPropagation()}
      onChange={() => toggle(item)}
    />
  );
  const Actions = ({ item }: { item: FileItem }) => (
    <span class='acts' onClick={(e: Event) => e.stopPropagation()}>
      {editable(item) ? (
        <Button kind='ghost' small icon='edit' title='Edit' onClick={() => edit(item)} />
      ) : (
        // the place of Edit stays: the buttons of all rows are in line
        <span class='no-edit'>
          <Button kind='ghost' small icon='edit' disabled onClick={() => {}} />
        </span>
      )}
      <Button
        kind='ghost'
        small
        icon='download'
        title={item.dir ? 'Download as .tar.gz' : 'Download'}
        onClick={() => fetchItems([item])}
      />
      <Button kind='ghost' small icon='rename' title='Rename' onClick={() => rename(item)} />
      <Button kind='ghost' small icon='trash' title='Delete' onClick={() => remove([item])} />
    </span>
  );
  const emptyText = () =>
    data() ? (search() || filter() ? 'Nothing found' : 'Empty folder: drop files here') : 'Loading ...';
  const label = (i: FileItem) => (search() ? i.path.slice(1) : i.name);

  const List = () => (
    <div class='adm-table-wrap'>
      <table class='adm-table'>
        <thead>
          <tr>
            <th style={{ width: '24px' }}>
              <input
                type='checkbox'
                checked={allOn}
                onChange={() => setSelected(allOn() ? [] : items().map((i) => i.path))}
              />
            </th>
            <th class='sort' onClick={() => sortBy('name')}>
              Name{arrow('name')}
            </th>
            <th class='sort num' onClick={() => sortBy('size')}>
              Size{arrow('size')}
            </th>
            <th class='sort only-wide' onClick={() => sortBy('mtime')}>
              Changed{arrow('mtime')}
            </th>
            <th class='only-wide'>Mode</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <For
            each={items}
            fallback={
              <tr>
                <td class='empty' colSpan={6}>
                  {emptyText}
                </td>
              </tr>
            }
          >
            {(i) => (
              <tr class={() => (selected().includes(i.path) ? 'on' : '')}>
                <td>
                  <Check item={i} />
                </td>
                <td>
                  <span class='name' title={i.path} onClick={() => open(i)}>
                    <Icon name={iconOf(i)} size={16} />
                    <span>{label(i)}</span>
                  </span>
                  {i.link && <span class='adm-tag'>link</span>}
                </td>
                <td class='num adm-muted'>{i.dir ? '' : bytes(i.size)}</td>
                <td class='adm-muted only-wide'>{when(i.mtime)}</td>
                <td class='adm-muted adm-mono only-wide'>{i.mode}</td>
                <td class='act'>
                  <Actions item={i} />
                </td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </div>
  );
  const Grid = () => (
    <div class='grid'>
      <For each={items} fallback={<div class='adm-muted'>{emptyText}</div>}>
        {(i) => (
          <div class={() => 'tile' + (selected().includes(i.path) ? ' on' : '')} title={i.path} onClick={() => open(i)}>
            <Check item={i} />
            <div class='pic'>
              {IMAGE.test(i.name) && !i.dir ? (
                <img loading='lazy' src={adminUrl('/files/download', { root, path: i.path, inline: '1' })} />
              ) : (
                <Icon name={iconOf(i)} size={40} />
              )}
            </div>
            <div class='text'>{label(i)}</div>
            <div class='adm-muted adm-small'>{i.dir ? 'folder' : bytes(i.size)}</div>
            <Actions item={i} />
          </div>
        )}
      </For>
    </div>
  );

  return (
    <div
      class='adm-files'
      onDragOver={onDragOver}
      onDragLeave={(e: any) => e.target === e.currentTarget && setDrag(false)}
      onDrop={onDrop}
    >
      <div class='bar'>
        <span class='crumb' onClick={() => setPath('/')}>
          <Icon name='home' size={15} /> {props.label}
        </span>
        <For each={crumbs}>
          {(c) => (
            <span class='crumb' onClick={() => setPath(c.path)}>
              {'/ ' + c.name}
            </span>
          )}
        </For>
      </div>
      <div class='bar'>
        <input
          class='adm-input'
          placeholder='Filter (Enter: search below)'
          {...filter.input}
          onKeyDown={(e: KeyboardEvent) => e.key === 'Enter' && setSearch(filter().trim())}
        />
        <Show when={search}>
          <Button kind='ghost' icon='close' onClick={() => (setSearch(''), filter.set(''))}>
            {() => `"${search()}"`}
          </Button>
        </Show>
        <Button kind='ghost' small icon='list' title='List' onClick={() => changeView('list')} />
        <Button kind='ghost' small icon='grid' title='Pictures' onClick={() => changeView('grid')} />
        <Button kind='ghost' small icon='refresh' title='Refresh' onClick={data.reload} />
        <span class='adm-grow'></span>
        <Button icon='folder' onClick={newFolder}>
          New folder
        </Button>
        <Button icon='plus' onClick={newFile}>
          New file
        </Button>
        <Button icon='upload' title='Upload a folder' onClick={() => folderInput.click()}>
          Folder
        </Button>
        <Button kind='primary' icon='upload' onClick={() => fileInput.click()}>
          Upload
        </Button>
        <input
          ref={(el: any) => (fileInput = el)}
          type='file'
          multiple
          style={{ display: 'none' }}
          onChange={onFiles}
        />
        <input
          ref={(el: any) => {
            folderInput = el;
            el.webkitdirectory = true;
          }}
          type='file'
          multiple
          style={{ display: 'none' }}
          onChange={onFiles}
        />
      </div>
      <Show when={() => selected().length}>
        <div class='bar sel'>
          <b>{() => `${selected().length} selected`}</b>
          <Button kind='ghost' icon='forward' onClick={() => move(chosen())}>
            Move
          </Button>
          <Button kind='ghost' icon='download' onClick={() => fetchItems(chosen())}>
            Download
          </Button>
          <Button kind='danger' icon='trash' onClick={() => remove(chosen())}>
            Delete
          </Button>
          <Button kind='ghost' onClick={() => setSelected([])}>
            Clear
          </Button>
        </div>
      </Show>
      <Show when={() => uploads().length}>
        <div class='ups'>
          <For each={uploads}>
            {(u) => (
              <div class='up'>
                <span>{u.name}</span>
                <span class='adm-meter'>
                  <span
                    style={() => ({ width: (u.state() === 'done' ? 100 : u.percent()) + '%' })}
                    class={() => (u.failed() ? 'err' : '')}
                  ></span>
                </span>
                <span class='adm-muted'>{u.state}</span>
              </div>
            )}
          </For>
          <Button
            kind='ghost'
            onClick={() => setUploads((l) => l.filter((u) => /^(waiting|uploading)$/.test(u.state())))}
          >
            Clear
          </Button>
        </div>
      </Show>
      <Show when={data.error}>
        <Notice kind='err'>{data.error}</Notice>
      </Show>
      <Show when={() => view() === 'grid'} fallback={<List />}>
        <Grid />
      </Show>
      <Show when={drag}>
        <div class='drop'>{() => `Drop to upload to ${path()}`}</div>
      </Show>
    </div>
  );
};
