import { createSignal, onCleanup } from 'lupine.core';
import { For, getRenderPageProps, Show } from 'lupine.web';
import { createField } from 'lupine.web';
import { localLogs } from './admin-logs';
import {
  adminCall,
  AdminPage,
  attempt,
  Button,
  bytes,
  Card,
  confirmSheet,
  Field,
  Icon,
  promptSheet,
  Table,
  toast,
  toastError,
} from './ui/admin-ui';
import { LogSource, LogViewer } from './ui/log-viewer';

/** the browser saves it as a download */
const saveBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
};

const STORAGE_RELEASE_KEY = 'admin-release';
const STORAGE_PRESETS_KEY = 'admin-release-targets';
const MAX_WAIT_MS = 15 * 60 * 1000;

// a token is only stored encrypted by the server (bound to this admin, for a month)
type SealedToken = { encToken: string; masked: string; expiresAt: number };
type StoredState = Partial<SealedToken> & { targetUrl?: string; fromList?: string };
type Preset = SealedToken & { name: string; targetUrl: string };

const isValidToken = (t: Partial<SealedToken> | null | undefined): t is SealedToken =>
  !!t &&
  typeof t.encToken === 'string' &&
  t.encToken.startsWith('enc_v1:') &&
  typeof t.expiresAt === 'number' &&
  t.expiresAt > Date.now();

const readJson = (key: string): any => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
};
const readState = (): StoredState => {
  const { targetUrl, fromList, encToken, masked, expiresAt } = readJson(STORAGE_RELEASE_KEY) || {};
  const token = { encToken, masked, expiresAt };
  return { targetUrl, fromList, ...(isValidToken(token) ? token : {}) };
};
const writeState = (state: StoredState) => localStorage.setItem(STORAGE_RELEASE_KEY, JSON.stringify(state));
const readPresets = (): Preset[] => {
  const list = readJson(STORAGE_PRESETS_KEY);
  // expired ones go, so do those of old versions with a plain token
  return Array.isArray(list) ? list.filter((p) => !p.accessToken && isValidToken(p)) : [];
};

type Check = {
  appsFrom: string[];
  apps: string[];
  webSub: string[];
  logs: { name: string; size: number; time: string }[];
  foldersWithTime: {
    name: string;
    time: string;
    items: { name: string; time: string; size?: number; dir?: boolean }[];
  }[];
  releaseProgress?: string;
};

export const AdminReleasePage = () => {
  // what is stored without a token of this version is cleaned up
  writeState(readState());
  const stored = readState();
  const targetUrl = createField(stored.targetUrl || '');
  const rawToken = createField('');
  const [token, setToken] = createSignal<SealedToken | null>(isValidToken(stored) ? stored : null);
  const [presets, setPresets] = createSignal(readPresets());
  const fromList = createField(stored.fromList || '');
  const toList = createField('');
  const chkServer = createField(false);
  const chkApi = createField(false);
  const chkEnv = createField(false);
  const chkBackup = createField(false);
  const [webSubs, setWebSubs] = createSignal<string[]>([]);
  const cmd = createField('');
  const [check, setCheck] = createSignal<Check | null>(null);
  const [answer, setAnswer] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const [progress, setProgress] = createSignal({ text: '', kind: '' });
  const [logs, setLogs] = createSignal<LogSource | null>(null);
  let gone = false;
  onCleanup(() => (gone = true));

  const savePresets = (list: Preset[]) => {
    localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(list));
    setPresets(list);
  };
  const saveState = () => writeState({ targetUrl: targetUrl().trim(), fromList: fromList(), ...(token() || {}) });
  /** what was typed is encrypted by the server and never stays here as it is */
  const sealToken = async () => {
    const accessToken = rawToken().trim();
    if (accessToken) {
      const { encToken, masked, expiresAt } = await adminCall('/release/seal-token', { accessToken });
      setToken({ encToken, masked, expiresAt });
      rawToken.set('');
    } else if (!isValidToken(token())) setToken(null);
    saveState();
  };
  const target = async () => {
    await sealToken();
    if (!targetUrl().trim() || !token()) throw new Error('Please fill in Target Url and Access token');
    return { targetUrl: targetUrl().trim(), accessToken: token()!.encToken, fromList: fromList() };
  };
  const clearToken = () => {
    setToken(null);
    rawToken.set('');
    saveState();
    toast('Saved encrypted token cleared');
  };

  const onAddPreset = () =>
    attempt(async () => {
      await target();
      const name = await promptSheet('Please enter a name for this target');
      if (!name) return;
      savePresets([...presets().filter((p) => p.name !== name), { name, targetUrl: targetUrl().trim(), ...token()! }]);
    });
  const onSelectPreset = (p: Preset) => {
    targetUrl.set(p.targetUrl);
    rawToken.set('');
    setToken({ encToken: p.encToken, masked: p.masked, expiresAt: p.expiresAt });
    setCheck(null);
    saveState();
  };

  const onCheck = () =>
    attempt(async () => {
      setProgress({ text: '', kind: '' });
      const result: Check = await adminCall('/release/check', await target());
      if (!result.appsFrom.includes(fromList())) fromList.set(result.appsFrom[0] || '');
      if (!result.apps.includes(toList()))
        toList.set(result.apps.includes(fromList()) ? fromList() : result.apps[0] || '');
      setWebSubs([]);
      setCheck(result);
      setAnswer('');
      let last: any = null;
      try {
        last = JSON.parse(result.releaseProgress || 'null');
      } catch {}
      if (last?.status === 'processing') setProgress({ text: `[Ongoing] ${last.message}`, kind: 'warn' });
      if (last?.status === 'error') setProgress({ text: `[Last Failed] ${last.message}`, kind: 'err' });
    });

  /** a step runs in the background of the server; asks until it is done */
  const runStep = async (title: string, options: any) => {
    setProgress({ text: `Updating ${title} ...`, kind: 'warn' });
    await adminCall('/release/update', options);
    const start = Date.now();
    while (!gone) {
      await new Promise((r) => setTimeout(r, 1000));
      const { data } = await adminCall('/release/progress').catch(() => ({ data: null }));
      if (data?.status === 'ok') return;
      if (data?.status === 'error') throw new Error(`[${title}] ${data.message || 'failed'}`);
      if (data) setProgress({ text: `[${title}] ${data.message || 'Processing...'}`, kind: 'warn' });
      if (Date.now() - start > MAX_WAIT_MS) throw new Error(`Timeout waiting for release update step: ${title}`);
    }
  };
  const onUpdate = async () => {
    const subs = webSubs();
    const rest = chkServer() || chkApi() || chkEnv();
    if (!rest && !subs.length) return toastError('Please select the release options');
    if (subs.some((s) => !s.startsWith(fromList() + '_web/')))
      return toastError(`Some web sub folder is not under ${fromList()}`);
    if (fromList() !== toList() && !(await confirmSheet('The From and To are not the same, are you sure?'))) return;
    if (
      !(await confirmSheet(
        'Are you sure you want to update the release? (Assets are not copied, so it may cause issues)'
      ))
    )
      return;
    setBusy(true);
    try {
      const options = { ...(await target()), fromList: fromList(), toList: toList(), chkWeb: true };
      const none = { chkServer: false, chkApi: false, chkEnv: false, chkBackup: false };
      if (rest) {
        await runStep('Server/API/Env', {
          ...options,
          chkServer: chkServer(),
          chkApi: chkApi(),
          chkEnv: chkEnv(),
          chkBackup: chkBackup(),
          webSubs: [],
        });
      }
      for (const [i, sub] of subs.entries()) {
        await runStep(`Web Sub (${i + 1}/${subs.length}): ${sub}`, { ...options, ...none, webSubs: [sub] });
      }
      setProgress({ text: 'Release updated successfully', kind: 'ok' });
      toast('Release updated successfully');
    } catch (e: any) {
      setProgress({ text: e.message, kind: 'err' });
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const onLog = (logName: string) =>
    attempt(async () => {
      const response = await getRenderPageProps().renderPageFunctions.fetchData(
        '/api/admin/release/view-log',
        { ...(await target()), logName },
        true
      );
      saveBlob(await response.blob(), logName);
    });
  const run = (path: string, isLocal: boolean, question: string, done: string, body: any = {}) =>
    attempt(async () => {
      const where = isLocal ? {} : await target();
      if (question && !(await confirmSheet(question))) return;
      const json = await adminCall('/release/' + path, { ...where, isLocal, ...body });
      setAnswer(typeof json.result === 'string' ? json.message + '\n' + json.result : JSON.stringify(json, null, 2));
      toast(done);
    });
  const remoteLogs = () =>
    attempt(async () => {
      await target();
      setLogs({
        label: targetUrl(),
        files: async () =>
          check()?.logs.map((l) => ({ name: l.name, size: l.size })) ||
          [0, 1, 2, 3, 4].map((n) => ({ name: `log-${n}.log`, size: 0 })),
        tail: async (logName, offset, fileId) =>
          adminCall('/release/tail-log', { ...(await target()), isLocal: false, logName, offset, fileId }),
        download: onLog,
      });
    });

  const Actions = (props: { isLocal: boolean }) => {
    const { isLocal } = props;
    return (
      <div class='adm-row'>
        <Button onClick={() => run('refresh-cache', isLocal, '', 'Cache refreshed successfully')}>Refresh cache</Button>
        <Button
          onClick={() =>
            run('reload-certs', isLocal, 'Reload Certificates Zero-Downtime?', 'Reload Certs successfully')
          }
        >
          Reload certs
        </Button>
        <Button
          kind='danger'
          onClick={() =>
            run('restart-app', isLocal, 'Restart App (users may get disconnected errors) ?', 'Restart App successfully')
          }
        >
          Restart app
        </Button>
        <Button icon='terminal' onClick={() => (isLocal ? setLogs(localLogs) : remoteLogs())}>
          Console
        </Button>
        <Button
          kind={isLocal ? undefined : 'danger'}
          disabled={() => !cmd().trim()}
          onClick={() =>
            run(
              'shell',
              isLocal,
              `Run this ${isLocal ? 'here' : 'on ' + targetUrl()}?\n${cmd()}`,
              'Run cmd successfully',
              { cmd: cmd() }
            )
          }
        >
          Run cmd
        </Button>
      </div>
    );
  };
  const Checkbox = (props: { label: string; field: ReturnType<typeof createField<boolean>> }) => (
    <label class='adm-check'>
      <input type='checkbox' disabled={busy} {...props.field.check} /> {props.label}
    </label>
  );
  const toggleSub = (folder: string) =>
    setWebSubs((s) => (s.includes(folder) ? s.filter((f) => f !== folder) : [...s, folder]));
  const subFolders = () => (check()?.webSub || []).filter((f) => f.startsWith(fromList() + '_web/'));

  return (
    <AdminPage>
      <Card
        title='Target server'
        actions={
          <Button kind='primary' icon='check' disabled={busy} onClick={onCheck}>
            Check
          </Button>
        }
      >
        <Field label='Target Url'>
          <input class='adm-input' placeholder='https://example.com' disabled={busy} {...targetUrl.input} />
        </Field>
        <Field label='Access token'>
          <input
            class='adm-input'
            type='password'
            autocomplete='off'
            disabled={busy}
            placeholder={() =>
              token() ? 'Enter a new token to replace the saved one' : 'username:password or lpt_...'
            }
            {...rawToken.input}
          />
        </Field>
        <Show when={token}>
          <div class='adm-row'>
            <span class='adm-tag ok'>
              {() =>
                token() &&
                `saved encrypted: ${token()!.masked}, until ${new Date(token()!.expiresAt).toLocaleDateString()}`
              }
            </span>
            <Button kind='ghost' onClick={clearToken}>
              Clear token
            </Button>
          </div>
        </Show>
        <div class='adm-chips adm-row'>
          <span class='adm-label'>Presets</span>
          <For each={presets}>
            {(p) => (
              <span class='adm-chip click' title={p.targetUrl} onClick={() => onSelectPreset(p)}>
                {p.name}
                <span
                  title='Delete'
                  onClick={async (e: Event) => {
                    e.stopPropagation();
                    if (await confirmSheet(`Delete the preset ${p.name}?`, 'Delete'))
                      savePresets(presets().filter((x) => x !== p));
                  }}
                >
                  <Icon name='close' size={12} />
                </span>
              </span>
            )}
          </For>
          <Button
            kind='ghost'
            small
            icon='plus'
            title='Save current Target Url and Access token'
            onClick={onAddPreset}
          />
        </div>
      </Card>

      {() =>
        check() && (
          <Card
            title='Release'
            actions={
              <Button kind='primary' icon='upload' disabled={busy} onClick={onUpdate}>
                Update
              </Button>
            }
          >
            <div class='adm-row'>
              <span class='adm-label'>From</span>
              <select
                class='adm-input'
                disabled={busy}
                onChange={(e: any) => (fromList.set(e.target.value), setWebSubs([]), saveState())}
              >
                {check()!.appsFrom.map((app) => (
                  <option value={app} selected={app === fromList()}>
                    {app}
                  </option>
                ))}
              </select>
              <Icon name='forward' size={14} />
              <span class='adm-label'>To</span>
              <select class='adm-input' disabled={busy} onChange={toList.input.onInput}>
                {check()!.apps.map((app) => (
                  <option value={app} selected={app === toList()}>
                    {app}
                  </option>
                ))}
              </select>
            </div>
            <div class='adm-row'>
              <Checkbox label='Server' field={chkServer} />
              <Checkbox label='API' field={chkApi} />
              <Checkbox label='Env' field={chkEnv} />
              <Checkbox label='keep a backup of what is replaced' field={chkBackup} />
            </div>
            <Field label='Web folders (without *.map files)'>
              <div style={{ maxHeight: '260px', overflow: 'auto' }}>
                <For each={subFolders} fallback={<span class='adm-muted'>none</span>}>
                  {(folder) => (
                    <div>
                      <label class='adm-check'>
                        <input
                          type='checkbox'
                          disabled={busy}
                          checked={() => webSubs().includes(folder)}
                          onChange={() => toggleSub(folder)}
                        />{' '}
                        {folder}
                      </label>
                    </div>
                  )}
                </For>
              </div>
            </Field>
          </Card>
        )
      }
      <Show when={() => progress().text}>
        <div class='adm-card adm-row'>
          <span class={() => 'adm-dot ' + progress().kind}></span> <span>{() => progress().text}</span>
        </div>
      </Show>

      <Card title='Control'>
        <Field label='Command for "Run cmd" (DEV_ENABLE_SHELL=true on that server)'>
          <input class='adm-input adm-mono' {...cmd.input} />
        </Field>
        <span class='adm-label'>Target server</span>
        <Actions isLocal={false} />
        <span class='adm-label'>This server</span>
        <Actions isLocal={true} />
        <Show when={answer}>
          <pre class='adm-log' style={{ maxHeight: '40vh' }}>
            {answer}
          </pre>
        </Show>
      </Card>

      {() =>
        logs() && (
          <Card>
            <LogViewer source={logs()!} height='50vh' onClose={() => setLogs(null)} />
          </Card>
        )
      }

      {() =>
        check() && (
          <Card title='On the target server'>
            <Table
              columns={[
                { title: 'Folder', cell: (f: any) => f.folder },
                { title: 'File', cell: (f) => f.name },
                { title: 'Time', cell: (f) => f.time },
                { title: 'Size', class: 'num', cell: (f) => (f.dir ? 'folder' : bytes(f.size || 0)) },
              ]}
              rows={() => [
                ...(check()?.foldersWithTime || []).flatMap((f) => f.items.map((i) => ({ ...i, folder: f.name }))),
                ...(check()?.logs || []).map((l) => ({ ...l, folder: 'log', dir: false })),
              ]}
              onRow={(f) => f.folder === 'log' && onLog(f.name)}
            />
            <p class='adm-hint'>A click on a log downloads it.</p>
            <details>
              <summary class='adm-muted'>Everything the server answered</summary>
              <pre class='adm-log'>{JSON.stringify(check(), null, 2)}</pre>
            </details>
          </Card>
        )
      }
    </AdminPage>
  );
};
