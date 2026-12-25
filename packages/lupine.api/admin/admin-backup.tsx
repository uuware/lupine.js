import { createSignal, uploadFile } from 'lupine.core';
import { For, Show } from 'lupine.web';
import { createField } from 'lupine.web';
import {
  adminCall,
  AdminPage,
  adminUrl,
  attempt,
  Button,
  bytes,
  Card,
  confirmSheet,
  createLoad,
  download,
  Field,
  LupineStateHint,
  Meter,
  Notice,
  openDialog,
  Table,
  toast,
  toastError,
  when,
} from './ui/admin-ui';
import { SiteBackupCard, restoreSite } from './admin-site-backup';

type Backup = { name: string; size: number; mtime: number };
type BackupTable = { name: string; rows: number; current: number | null };

/** empties or drops all tables: after a backup, and asked twice */
export const wipeTables = async (mode: 'TRUNCATE' | 'DROP', count: number) => {
  const what = mode === 'DROP' ? `drop all ${count} tables` : `remove all rows of ${count} tables`;
  if (!(await confirmSheet(`Really ${what}?\nA backup is made first.`, 'Make a backup'))) return;
  await attempt(async () => {
    const { name } = await adminCall('/backup/create', { format: 'json' });
    if (
      !(await confirmSheet(
        `The backup is ${name}.\nNow ${what}? You may not be able to login again!`,
        mode === 'DROP' ? 'Drop all' : 'Truncate all'
      ))
    )
      return;
    toast(
      (await adminCall(mode === 'DROP' ? '/db/tables/drop' : '/db/tables/truncate', { confirm: mode, backup: name }))
        .message
    );
  });
};

const openRestore = async (backup: Backup) => {
  let dump: { app: string; type: string; createdAt: string; tables: BackupTable[] };
  try {
    dump = await adminCall('/backup/tables', { name: backup.name });
  } catch (e) {
    return toastError(e);
  }
  const [selected, setSelected] = createSignal<string[]>([]);
  const word = createField('');
  const usable = dump.tables.filter((t) => t.current !== null).map((t) => t.name);
  const toggle = (name: string) => setSelected((s) => (s.includes(name) ? s.filter((n) => n !== name) : [...s, name]));
  openDialog({
    title: 'Restore from ' + backup.name,
    width: '720px',
    content: () => (
      <div>
        <p class='adm-hint'>{`${dump.app} · ${dump.type} · ${when(dump.createdAt)}`}</p>
        <Notice kind='err'>
          The selected tables are emptied and filled with the rows of the backup. Newer rows are lost.
        </Notice>
        <label class='adm-check'>
          <input
            type='checkbox'
            checked={() => usable.length > 0 && selected().length === usable.length}
            onChange={() => setSelected(selected().length === usable.length ? [] : usable)}
          />{' '}
          all
        </label>
        <Table
          columns={[
            {
              title: '',
              cell: (t: BackupTable) => (
                <input
                  type='checkbox'
                  disabled={t.current === null}
                  checked={() => selected().includes(t.name)}
                  onChange={() => toggle(t.name)}
                />
              ),
            },
            { title: 'Table', cell: (t) => t.name },
            { title: 'Rows in the backup', class: 'num', cell: (t) => String(t.rows) },
            {
              title: 'Rows now',
              class: 'num',
              cell: (t) => (t.current === null ? 'no such table' : String(t.current)),
            },
          ]}
          rows={() => dump.tables}
        />
        <Field label='Type REPLACE to confirm'>
          <input class='adm-input' autocomplete='off' {...word.input} />
        </Field>
      </div>
    ),
    footer: (close) => (
      <Button
        kind='danger'
        disabled={() => !selected().length || word() !== 'REPLACE'}
        onClick={() =>
          attempt(async () => {
            const { report } = await adminCall('/backup/restore', {
              name: backup.name,
              tables: selected(),
              confirm: word(),
            });
            toast(report.map((r: any) => `${r.table}: ${r.rows}`).join(', '));
            close();
          })
        }
      >
        {() => `Replace ${selected().length} tables`}
      </Button>
    ),
  });
};

export const AdminBackupPage = () => {
  const data = createLoad(() => adminCall('/backup/list'));
  const [busy, setBusy] = createSignal(false);
  const [progress, setProgress] = createSignal(-1);
  let fileInput: HTMLInputElement;
  const sqlite = () => data()?.type === 'sqlite';

  const create = async (format: string) => {
    setBusy(true);
    await attempt(async () => toast('Made ' + (await adminCall('/backup/create', { format })).name));
    setBusy(false);
    data.reload();
  };
  const remove = async (b: Backup) => {
    if (!(await confirmSheet(`Delete the backup ${b.name}?\nThis can't be undone.`, 'Delete'))) return;
    await attempt(() => adminCall('/backup/remove', { name: b.name }));
    data.reload();
  };
  const onFile = async (e: any) => {
    const file: File | undefined = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    setProgress(0);
    const url = '/api/admin/backup/upload?name=' + encodeURIComponent(file.name);
    const r: any = await uploadFile(file, url, {
      chunkSize: 1024 * 1024,
      onProgress: (p) => setProgress(Math.round(p * 100)),
    });
    setProgress(-1);
    r === true ? toast('Uploaded ' + file.name) : toastError(r?.message || 'Upload failed');
    data.reload();
  };
  return (
    <AdminPage>
      <Card
        title='Backups of the database'
        actions={
          <>
            <Button kind='primary' icon='plus' disabled={busy} onClick={() => create('json')}>
              All tables (JSON)
            </Button>
            <Show when={sqlite}>
              <Button icon='database' disabled={busy} onClick={() => create('sqlite')}>
                Copy of the SQLite file
              </Button>
            </Show>
            <Button icon='upload' onClick={() => fileInput.click()}>
              Upload
            </Button>
            <input
              ref={(el: any) => (fileInput = el)}
              type='file'
              accept='.gz,.sqlite'
              style={{ display: 'none' }}
              onChange={onFile}
            />
            <Button icon='refresh' kind='ghost' small title='Refresh' onClick={data.reload} />
          </>
        }
      >
        <p class='adm-hint'>
          {() =>
            `They are in the folder "backups" of the data. The newest ${
              data()?.keep ?? 10
            } are kept (uploaded ones stay): download what you want to keep. The .tar.gz files are backups of the whole site (below).`
          }
        </p>
        {() => progress() >= 0 && <Meter percent={progress()} />}
        <Table
          columns={[
            { title: 'Name', cell: (b: Backup) => b.name },
            { title: 'Size', class: 'num', cell: (b) => bytes(b.size) },
            { title: 'Time', cell: (b) => when(b.mtime) },
            {
              title: '',
              class: 'act',
              cell: (b) => (
                <div class='adm-row tight' style={{ flexWrap: 'nowrap' }}>
                  {b.name.endsWith('.json.gz') && <Button onClick={() => openRestore(b)}>Restore ...</Button>}
                  {b.name.endsWith('.tar.gz') && <Button onClick={() => restoreSite('local', b, data.reload)}>Restore site ...</Button>}
                  <Button
                    kind='ghost'
                    small
                    icon='download'
                    title='Download'
                    onClick={() => download(adminUrl('/backup/download', { name: b.name }))}
                  />
                  <Button kind='ghost' small icon='trash' title='Delete' onClick={() => remove(b)} />
                </div>
              ),
            },
          ]}
          rows={() => data()?.rows || []}
          empty={() => data.error() || 'No backups yet'}
        />
      </Card>
      <SiteBackupCard onChange={data.reload} />
      <Show when={sqlite}>
        <Card title='To restore a copy of the SQLite file'>
          <ol class='adm-muted'>
            <For
              each={[
                'Switch the maintenance mode on and stop the server.',
                'Replace the database file in the data folder with the copy; remove its -wal and -shm files.',
                'Start the server, check it, switch the maintenance mode off.',
              ]}
            >
              {(step) => <li>{step}</li>}
            </For>
          </ol>
        </Card>
      </Show>
      <LupineStateHint feature='Whole-site backups (schedule, run history, encrypted remote credentials, and maintenance mode during backup)' />
    </AdminPage>
  );
};
