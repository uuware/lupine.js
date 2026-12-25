import { createSignal } from 'lupine.core';
import { AddStorageButtons, connectStorage, disconnectStorage, testStorage } from './admin-cloud-storage';
import { For, Show, createField } from 'lupine.web';
import {
  adminCall,
  adminUrl,
  attempt,
  Button,
  bytes,
  Card,
  confirmSheet,
  createLoad,
  download,
  Field,
  Notice,
  openDialog,
  Table,
  toast,
  toastError,
  when,
} from './ui/admin-ui';

type Target = { name: string; label: string; missing: string | null; connect: boolean; sendOnly?: boolean };
type Run = {
  id: string;
  kind: 'backup' | 'restore';
  by: string;
  at: string;
  end?: string;
  status: 'running' | 'ok' | 'failed' | 'partly';
  name?: string;
  size?: number;
  files?: number;
  targets?: { target: string; label?: string; ok: boolean; error?: string }[];
  error?: string;
  offline?: boolean;
};
type Schedule = {
  on: boolean;
  time: string;
  days: number[];
  tz: string;
  keep: number;
  targets: string[];
  offline: boolean;
  messages: { [lang: string]: string };
};
type Entry = { name: string; size: number; mtime: number };

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** waits for a run (a backup or a restore) to end */
const waitFor = async (id: string): Promise<Run> => {
  for (let i = 0; ; i++) {
    await new Promise((r) => setTimeout(r, Math.min(4000, 600 + i * 300)));
    const { run } = await adminCall('/site-backup/run', { id });
    if (run.status !== 'running') return run;
  }
};

/** 75000 → 1 min 15 s */
export const tookText = (ms: number) => {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min${s % 60 ? ` ${s % 60} s` : ''}` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
const tookOf = (r: Run) => (r.end ? tookText(Date.parse(r.end) - Date.parse(r.at)) : '');

const outcome = (r: Run) =>
  r.status === 'running'
    ? 'running …'
    : r.error || (r.targets || []).map((t) => `${t.label || t.target}: ${t.ok ? 'ok' : t.error}`).join('; ') || r.status;

export const restoreSite = async (target: string, e: Entry, done: () => void) => {
  const word = createField('');
  openDialog({
    title: 'Restore the site from ' + e.name,
    width: '600px',
    content: () => (
      <div>
        <Notice kind='err'>
          All tables of the database are emptied and filled with the rows of the backup, the folders of the data in it
          (the media) are replaced. What was added since is lost. A dump of the tables as they are is made first (Backups
          of the database). Visitors see the message of the maintenance meanwhile, unless you closed the site yourself
          already (then it stays closed).
        </Notice>
        <Field label='Type REPLACE to confirm'>
          <input class='adm-input' autocomplete='off' {...word.input} />
        </Field>
      </div>
    ),
    footer: (close) => (
      <Button
        kind='danger'
        disabled={() => word() !== 'REPLACE'}
        onClick={() =>
          attempt(async () => {
            const { run } = await adminCall('/site-backup/restore', { name: e.name, target, confirm: word() });
            close();
            toast('Restoring …');
            const r = await waitFor(run.id);
            r.status === 'ok' ? toast('Restored ' + e.name) : toastError(r.error || r.status);
            done();
          })
        }
      >
        Restore
      </Button>
    ),
  });
};

const openTarget = async (t: Target, done: () => void) => {
  const list = createLoad<{ rows: Entry[] }>(() => adminCall('/site-backup/list', { target: t.name }));
  const remove = async (e: Entry) => {
    if (!(await confirmSheet(`Delete ${e.name} from ${t.label}?\nThis can't be undone.`, 'Delete'))) return;
    await attempt(() => adminCall('/site-backup/remove', { target: t.name, name: e.name }));
    list.reload();
  };
  openDialog({
    title: 'Backups in ' + t.label,
    width: '760px',
    content: () => (
      <Table
        columns={[
          { title: 'Name', cell: (e: Entry) => e.name },
          { title: 'Size', class: 'num', cell: (e) => bytes(e.size) },
          { title: 'Time', cell: (e) => when(e.mtime) },
          {
            title: '',
            class: 'act',
            cell: (e) => (
              <div class='adm-row tight' style={{ flexWrap: 'nowrap' }}>
                <Button onClick={() => restoreSite(t.name, e, done)}>Restore ...</Button>
                <Button
                  kind='ghost'
                  small
                  icon='download'
                  title='Download'
                  onClick={() =>
                    attempt(async () => {
                      // (from a cloud: to the server first)
                      if (t.name !== 'local') await adminCall('/site-backup/fetch', { name: e.name, target: t.name });
                      download(adminUrl('/site-backup/download', { name: e.name }));
                    })
                  }
                />
                <Button kind='ghost' small icon='trash' title='Delete' onClick={() => remove(e)} />
              </div>
            ),
          },
        ]}
        rows={() => list()?.rows || []}
        empty={() => list.error() || (list() ? 'No backups of the site there' : 'Loading …')}
      />
    ),
  });
};

/** Backups of the whole site: now, at a time of the day, to the targets the server has (lupine.api/backup-*). */
export const SiteBackupCard = (props: { onChange?: () => void }) => {
  const data = createLoad<{
    app: string;
    db: string;
    folders: string[];
    schedule: Schedule;
    targets: Target[];
    runs: Run[];
    running: boolean;
    lastMs: number;
    defaultMessages: { [lang: string]: string };
  }>(() => adminCall('/site-backup/state'));
  const [busy, setBusy] = createSignal(false);
  const [form, setForm] = createSignal<Schedule | null>(null);
  const s = () => form() || data()?.schedule || null;
  const edit = (change: Partial<Schedule>) => setForm({ ...(s() as Schedule), ...change });
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  // (one of them may be gone: deleted in Cloud storage, or not in the code any more)
  const chosen = () => (s()?.targets || []).filter((n) => data()?.targets.some((t) => t.name === n));
  const make = async () => {
    if (!chosen().length) return toastError('Choose where the backup goes');
    setBusy(true);
    await attempt(async () => {
      const { run } = await adminCall('/site-backup/make', { targets: chosen(), offline: !!s()?.offline, messages: s()?.messages });
      toast('Making a backup of the site …');
      data.reload();
      const r = await waitFor(run.id);
      r.status === 'ok' ? toast(`Made ${r.name} (${bytes(r.size || 0)})`) : toastError(outcome(r));
    });
    setBusy(false);
    data.reload();
    props.onChange?.();
  };
  const save = () =>
    attempt(async () => {
      await adminCall('/site-backup/schedule', { ...s(), targets: chosen() });
      setForm(null);
      toast('Saved');
      data.reload();
    });
  // off: asked again (a backup made while visitors write is not one moment of the site)
  const setOffline = async (e: any) => {
    if (e.target.checked) return edit({ offline: true });
    e.target.checked = true;
    const ok = await confirmSheet(
      'Keep the site open while the backup is made?\nWhat visitors change meanwhile (orders, comments, uploads) may be in the backup only in part: ' +
        'the tables and the files are not read at one moment. Closed, it takes about as long as the last backup took.',
      'Keep it open'
    );
    if (ok) edit({ offline: false });
  };
  const message = (lang: string) => s()?.messages?.[lang] ?? '';
  const setMessage = (lang: string, v: string) => edit({ messages: { ...(s()?.messages || {}), [lang]: v } });

  return (
    <>
      <Card
        title='The whole site'
        actions={
          <>
            <Button kind='primary' icon='plus' disabled={() => busy() || !!data()?.running} onClick={make}>
              Back up now
            </Button>
            <Button icon='refresh' kind='ghost' small title='Refresh' onClick={data.reload} />
          </>
        }
      >
        <p class='adm-hint'>
          {() =>
            data()
              ? `One file (.tar.gz, any tar program opens it): the database (${data()!.db}), the folders of the data ${
                  data()!.folders.length ? data()!.folders.join(', ') : '(none named)'
                } and a manifest with a checksum of each file.`
              : data.error() || 'Loading …'
          }
        </p>
        <Show when={() => !!s()}>
          <div class='adm-row' style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: '12px' }}>
            <label class='adm-check'>
              <input type='checkbox' checked={() => !!s()?.on} onChange={(e: any) => edit({ on: e.target.checked })} /> every
            </label>
            <For each={DAYS}>
              {(d: string, index: () => number) => (
                <label class='adm-check'>
                  <input
                    type='checkbox'
                    checked={() => !!s()?.days.includes(index())}
                    onChange={(e: any) =>
                      edit({ days: e.target.checked ? [...s()!.days, index()].sort() : s()!.days.filter((x) => x !== index()) })
                    }
                  />{' '}
                  {d}
                </label>
              )}
            </For>
            <Field label='at'>
              <input class='adm-input' type='time' value={() => s()?.time || ''} onChange={(e: any) => edit({ time: e.target.value })} />
            </Field>
            <Field label='time zone'>
              <input class='adm-input' value={() => s()?.tz || ''} onChange={(e: any) => edit({ tz: e.target.value.trim() })} />
            </Field>
            <Show when={() => !!s() && s()!.tz !== browserTz}>
              <Button kind='ghost' onClick={() => edit({ tz: browserTz })}>
                {`Use ${browserTz}`}
              </Button>
            </Show>
            <Field label='keep'>
              <input
                class='adm-input'
                type='number'
                min='1'
                max='365'
                style={{ width: '80px' }}
                value={() => String(s()?.keep ?? 7)}
                onChange={(e: any) => edit({ keep: Number(e.target.value) })}
              />
            </Field>
          </div>
          <div class='adm-row' style={{ flexWrap: 'wrap', gap: '12px', alignItems: 'flex-start' }}>
            <label class='adm-check'>
              <input type='checkbox' checked={() => !!s()?.offline} onChange={setOffline} /> Close the site to visitors while the
              backup is made (signed-in admins still see it)
            </label>
            <span class='adm-muted'>
              {() => (data()?.lastMs ? `The last backup took ${tookText(data()!.lastMs)}.` : 'No backup yet: a small site takes seconds.')}
            </span>
          </div>
          <Show when={() => !!s()?.offline}>
            <div class='adm-row' style={{ flexWrap: 'wrap', gap: '12px' }}>
              <For each={['en', 'zh']}>
                {(lang: string) => (
                  <Field label={`Visitors see (${lang}), also during a restore`}>
                    <input
                      class='adm-input'
                      style={{ minWidth: '320px' }}
                      value={() => message(lang)}
                      placeholder={() => data()?.defaultMessages?.[lang] || ''}
                      onChange={(e: any) => setMessage(lang, e.target.value)}
                    />
                  </Field>
                )}
              </For>
            </div>
          </Show>
          <div class='adm-row' style={{ flexWrap: 'wrap', gap: '12px' }}>
            <span class='adm-muted'>Backups go to (also Back up now)</span>
            <For each={() => data()?.targets || []}>
              {(t: Target) => (
                <label class='adm-check'>
                  <input
                    type='checkbox'
                    checked={() => !!s()?.targets.includes(t.name)}
                    onChange={(e: any) =>
                      edit({ targets: e.target.checked ? [...s()!.targets, t.name] : s()!.targets.filter((x) => x !== t.name) })
                    }
                  />{' '}
                  {t.label}
                </label>
              )}
            </For>
            <Button kind='primary' disabled={() => !form()} onClick={save}>
              Save
            </Button>
          </div>
        </Show>
      </Card>
      <Card title='Where backups go'>
        <p class='adm-hint'>
          Add a cloud, then tick it above. The newest of each are kept, as many as "keep". A mail is only sent: it is not
          for large sites. Their keys are changed in Cloud Storage (menu).
        </p>
        <AddStorageButtons onDone={data.reload} />
        <Table
          columns={[
            { title: 'Target', cell: (t: Target) => t.label },
            { title: 'State', cell: (t) => t.missing || 'ready' },
            {
              title: '',
              class: 'act',
              cell: (t) => (
                <div class='adm-row tight' style={{ flexWrap: 'nowrap' }}>
                  {t.connect && t.missing && <Button onClick={() => connectStorage(t.name, data.reload)}>Connect</Button>}
                  {t.connect && !t.missing && <Button kind='ghost' onClick={() => disconnectStorage(t.name, t.label, data.reload)}>Disconnect</Button>}
                  {t.name !== 'local' && !t.missing && <Button kind='ghost' onClick={() => testStorage(t.name, t.label)}>Test</Button>}
                  {!t.sendOnly && <Button onClick={() => openTarget(t, () => (data.reload(), props.onChange?.()))}>Backups ...</Button>}
                </div>
              ),
            },
          ]}
          rows={() => data()?.targets || []}
        />
      </Card>
      <Card title='Last runs'>
        <Table
          columns={[
            { title: 'Time', cell: (r: Run) => when(r.at) },
            { title: '', cell: (r) => `${r.kind} (${r.by})${r.offline ? ' · site closed' : ''}` },
            { title: 'State', cell: (r) => r.status },
            { title: 'Took', cell: (r) => tookOf(r) },
            { title: 'File', cell: (r) => (r.name ? `${r.name}${r.size ? ' · ' + bytes(r.size) : ''}` : '-') },
            { title: 'Result', cell: (r) => outcome(r) },
          ]}
          rows={() => data()?.runs || []}
          empty='No runs yet'
        />
      </Card>
    </>
  );
};
