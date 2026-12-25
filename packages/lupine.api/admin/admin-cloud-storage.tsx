import { For, Show } from 'lupine.web';
import {
  adminCall,
  AdminPage,
  attempt,
  Button,
  Card,
  confirmSheet,
  copyText,
  createLoad,
  Field,
  openDialog,
  Table,
  toast,
} from './ui/admin-ui';

type StorageField = {
  name: string;
  label: string;
  required?: boolean;
  secret?: boolean;
  type?: 'url' | 'number' | 'bool';
  hint?: string;
  placeholder?: string;
};
type Kind = { kind: string; label: string; hint: string; connect?: boolean; fields: StorageField[] };
export type Storage = {
  id: string;
  kind: string;
  label: string;
  options: { [name: string]: string };
  /** the names of the secrets it has (never what they are) */
  secrets: string[];
  missing: string | null;
  connect: boolean;
  usedBy: string[];
};
type Use = { name: string; label: string; none: string; hint: string; kinds: string[]; id: string; note: string; busy: boolean };
export type StorageState = { kinds: Kind[]; storages: Storage[]; uses: Use[]; redirectUri: string };

export const loadStorages = () => adminCall<StorageState>('/cloud-storage/state');

/** adds one (of a kind), or changes one */
export const editStorage = (state: StorageState, kind: Kind, s: Storage | null, done: () => void) => {
  let label = s?.label || kind.label;
  const values: { [name: string]: string } = { ...(s?.options || {}) };
  openDialog({
    title: s ? s.label : `Add ${kind.label}`,
    width: '600px',
    closeOnMask: false,
    content: () => (
      <div>
        <p class='adm-hint'>{kind.hint}</p>
        {kind.connect && (
          <Field label='Redirect URI (for the app of the cloud)'>
            <div class='adm-row tight' style={{ flexWrap: 'nowrap' }}>
              <input class='adm-input adm-mono' style={{ flex: '1' }} readonly={true} value={state.redirectUri} onFocus={(e: any) => e.target.select()} />
              <Button icon='copy' kind='ghost' small title='Copy' onClick={() => copyText(state.redirectUri)} />
            </div>
          </Field>
        )}
        <Field label='Name' hint='How it is shown where it is chosen'>
          <input class='adm-input' maxLength={60} value={label} onInput={(e: any) => (label = e.target.value)} />
        </Field>
        {kind.fields.map((f) =>
          f.type === 'bool' ? (
            <label class='adm-check'>
              <input type='checkbox' checked={values[f.name] === 'true'} onChange={(e: any) => (values[f.name] = e.target.checked ? 'true' : '')} /> {f.label}
            </label>
          ) : (
            <Field label={f.label + (f.required ? ' *' : '')} hint={f.hint}>
              <input
                class='adm-input'
                type={f.secret ? 'password' : 'text'}
                autocomplete={f.secret ? 'new-password' : 'off'}
                inputMode={f.type === 'number' ? 'numeric' : undefined}
                value={values[f.name] || ''}
                placeholder={f.secret && s?.secrets.includes(f.name) ? 'As it is (type a new one to change it)' : f.placeholder || ''}
                onInput={(e: any) => (values[f.name] = e.target.value)}
              />
            </Field>
          )
        )}
      </div>
    ),
    footer: (close) => (
      <Button
        kind='primary'
        onClick={() =>
          attempt(async () => {
            await adminCall('/cloud-storage/save', { ...(s ? { id: s.id } : { kind: kind.kind }), label, options: values });
            close();
            toast('Saved');
            done();
          })
        }
      >
        Save
      </Button>
    ),
  });
};

/** opens the page of the cloud where the account is signed in; done() when it is connected (looked at for some minutes) */
export const connectStorage = (id: string, done: () => void) =>
  attempt(async () => {
    // (opened with the click: after a request the browser would block it)
    const page = window.open('', '_blank');
    try {
      const { url } = await adminCall('/site-backup/connect', { target: id });
      if (page) page.location.href = url;
      else window.location.href = url;
    } catch (e) {
      page?.close();
      throw e;
    }
    for (let i = 0; i < 100; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const { targets } = await adminCall('/site-backup/state');
      if (targets.find((t: any) => t.name === id)?.missing === null) return done();
      if (page?.closed && i > 2) return done();
    }
  });
export const disconnectStorage = async (id: string, label: string, done: () => void) => {
  if (!(await confirmSheet(`Disconnect ${label}? Backups can't go there until it is connected again.`, 'Disconnect'))) return;
  if (await attempt(() => adminCall('/site-backup/disconnect', { target: id }))) done();
};
export const testStorage = (id: string, label: string) =>
  attempt(async () => {
    const { count } = await adminCall('/site-backup/test', { target: id });
    toast(count === undefined ? `${label}: a test mail was sent` : `${label}: a file was written, listed (${count}) and removed`);
  });

/** + S3, + WebDAV, + Dropbox …: a button for each kind */
export const AddStorageButtons = (props: { onDone: () => void }) => {
  const data = createLoad<StorageState>(loadStorages);
  return (
    <div class='adm-row' style={{ flexWrap: 'wrap', gap: '8px' }}>
      <For each={() => data()?.kinds || []}>
        {(k: Kind) => (
          <Button icon='plus' onClick={() => editStorage(data()!, k, null, props.onDone)}>
            {k.label}
          </Button>
        )}
      </For>
    </div>
  );
};

/** the cloud storages of the site: with their keys, tested and connected here, chosen where files go */
export const AdminCloudStoragePage = () => {
  const data = createLoad<StorageState>(async () => {
    const state = await loadStorages();
    // something goes on (files are copied to another storage): looked at again
    if (state.uses.some((u) => u.busy)) setTimeout(() => data.reload(), 3000);
    return state;
  });
  const kindOf = (s: Storage) => data()!.kinds.find((k) => k.kind === s.kind)!;
  const remove = async (s: Storage) => {
    if (!(await confirmSheet(`Delete ${s.label} with its keys?\nThe files in the storage stay.`, 'Delete'))) return;
    await attempt(() => adminCall('/cloud-storage/remove', { id: s.id }));
    data.reload();
  };
  const choose = async (u: Use, e: any) => {
    const id = e.target.value;
    const name = data()!.storages.find((s) => s.id === id)?.label || u.none;
    if (await confirmSheet(`${u.label}: ${name}?\nThe files are copied there first; those where they are now stay as they are.`, 'Change it'))
      await attempt(() => adminCall('/cloud-storage/use', { use: u.name, id }));
    data.reload();
  };
  return (
    <AdminPage>
      <Card
        title='Cloud storage'
        actions={<Button icon='refresh' kind='ghost' small title='Refresh' onClick={data.reload} />}
      >
        <p class='adm-hint'>
          Buckets, cloud drives and mailboxes with their keys, kept encrypted (CRYPTO_KEY) in the settings of the site. What
          needs one chooses among them: the backups (Backups › The whole site), and those below.
        </p>
        <AddStorageButtons onDone={data.reload} />
        <Table
          columns={[
            { title: 'Name', cell: (s: Storage) => s.label },
            { title: 'Kind', cell: (s) => kindOf(s).label },
            { title: 'State', cell: (s) => s.missing || 'ready' },
            { title: 'Used by', cell: (s) => s.usedBy.join(', ') || '-' },
            {
              title: '',
              class: 'act',
              cell: (s) => (
                <div class='adm-row tight' style={{ flexWrap: 'nowrap' }}>
                  {s.connect && s.missing && (
                    <Button kind='primary' onClick={() => connectStorage(s.id, data.reload)}>
                      Connect
                    </Button>
                  )}
                  {s.connect && !s.missing && (
                    <Button kind='ghost' onClick={() => disconnectStorage(s.id, s.label, data.reload)}>
                      Disconnect
                    </Button>
                  )}
                  {!s.missing && <Button onClick={() => testStorage(s.id, s.label)}>Test</Button>}
                  <Button onClick={() => editStorage(data()!, kindOf(s), s, data.reload)}>Edit</Button>
                  <Button kind='ghost' small icon='trash' title='Delete' onClick={() => remove(s)} />
                </div>
              ),
            },
          ]}
          rows={() => data()?.storages || []}
          empty={() => data.error() || (data() ? 'None yet: add one above' : 'Loading …')}
        />
      </Card>
      <Show when={() => !!data()?.uses.length}>
        <Card title='Where files are kept'>
          <For each={() => data()?.uses || []}>
            {(u: Use) => (
              <Field label={u.label} hint={u.note || u.hint}>
                <select class='adm-input' disabled={u.busy} onChange={(e: any) => choose(u, e)}>
                  <option value='' selected={!u.id}>
                    {u.none}
                  </option>
                  {data()!
                    .storages.filter((s) => u.kinds.includes(s.kind))
                    .map((s) => (
                      <option value={s.id} selected={s.id === u.id}>
                        {s.label}
                      </option>
                    ))}
                </select>
              </Field>
            )}
          </For>
        </Card>
      </Show>
    </AdminPage>
  );
};
