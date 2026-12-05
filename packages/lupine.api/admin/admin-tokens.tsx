import { createSignal } from 'lupine.core';
import { createField } from 'lupine.web';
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
  Notice,
  openDialog,
  Pager,
  promptSheet,
  Table,
  when,
} from './ui/admin-ui';

export type TokenProps = {
  id?: string;
  token?: string;
  displayToken?: string;
  description: string;
  timestamp?: number;
  expires?: number;
  createdBy?: string;
};

// the only time that it is shown
const showNewToken = (token: string) => {
  let copied = false;
  openDialog({
    title: 'New token',
    canClose: async () =>
      copied || (await confirmSheet("You have not copied the token, and it can't be shown again.", 'Close')),
    content: () => (
      <div>
        <Notice>Please copy your token now. You will NOT be able to see it again!</Notice>
        <input
          class='adm-input adm-mono'
          style={{ width: '100%' }}
          readonly={true}
          value={token}
          onFocus={(e: any) => e.target.select()}
        />
      </div>
    ),
    footer: (close) => (
      <>
        <Button kind='primary' icon='copy' onClick={async () => (copied = await copyText(token))}>
          Copy
        </Button>
        <Button
          onClick={() => {
            copied = true;
            close();
          }}
        >
          I have copied it
        </Button>
      </>
    ),
  });
};

const openAdd = (onDone: () => void) => {
  const description = createField('');
  const days = createField('');
  openDialog({
    title: 'New token',
    content: () => (
      <div>
        <Field label='Description'>
          <input class='adm-input' autofocus {...description.input} />
        </Field>
        <Field label='Valid for (days)' hint='Empty: it does not expire.'>
          <input class='adm-input' type='number' min='1' {...days.input} />
        </Field>
      </div>
    ),
    footer: (close) => (
      <Button
        kind='primary'
        disabled={() => !description().trim()}
        onClick={() =>
          attempt(async () => {
            const { result: token } = await adminCall('/tokens/generate');
            await adminCall('/tokens/add', { token, description: description().trim(), days: Number(days()) || 0 });
            close();
            onDone();
            showNewToken(token);
          })
        }
      >
        Create
      </Button>
    ),
  });
};

/** Tokens for releases from another server. Only their hashes are stored. */
export const AdminTokensPage = () => {
  const q = createField('');
  const [offset, setOffset] = createSignal(0);
  const data = createLoad(() => adminCall('/tokens/list', { q: q() }));
  const limit = () => Number(data()?.pageLimit) || 15;
  const list = () => (data()?.result || []) as TokenProps[];
  const onEdit = async (t: TokenProps) => {
    const description = await promptSheet('Description', t.description);
    if (!description) return;
    await attempt(() => adminCall('/tokens/update', { id: t.id, description }));
    data.reload();
  };
  const onRemove = async (t: TokenProps) => {
    if (!(await confirmSheet(`Delete the token "${t.description}"?\nWhat uses it stops working.`, 'Delete'))) return;
    await attempt(() => adminCall('/tokens/remove', { id: t.id }));
    data.reload();
  };
  const onSearch = (e: any) => {
    setOffset(0);
    q.input.onInput(e);
  };
  return (
    <AdminPage>
      <Card
        title='Access tokens'
        actions={
          <>
            <input class='adm-input' placeholder='Search' value={q} onInput={onSearch} />
            <Button kind='primary' icon='plus' onClick={() => openAdd(data.reload)}>
              Add
            </Button>
          </>
        }
      >
        <p class='adm-hint'>
          For releases and server control from another server (its Release page). A token is no login to this admin.
        </p>
        <Table
          columns={[
            { title: 'Description', class: 'wrap', cell: (t: TokenProps) => t.description },
            { title: 'Token', cell: (t) => <code>{t.displayToken || MASKED}</code> },
            { title: 'Created', cell: (t) => when(t.timestamp) + (t.createdBy ? ' · ' + t.createdBy : '') },
            {
              title: 'Expires',
              cell: (t) =>
                !t.expires ? (
                  'never'
                ) : t.expires < Date.now() ? (
                  <span class='adm-tag err'>expired</span>
                ) : (
                  when(t.expires)
                ),
            },
            {
              title: '',
              class: 'act',
              cell: (t) => (
                <div class='adm-row tight' style={{ flexWrap: 'nowrap' }}>
                  <Button kind='ghost' small icon='edit' title='Edit' onClick={() => onEdit(t)} />
                  <Button kind='ghost' small icon='trash' title='Delete' onClick={() => onRemove(t)} />
                </div>
              ),
            },
          ]}
          rows={() => list().slice(offset(), offset() + limit())}
          empty={() => data.error() || 'No tokens'}
        />
        <Pager total={() => list().length} limit={limit} offset={offset} onChange={setOffset} />
      </Card>
    </AdminPage>
  );
};

const MASKED = '••••••••••••••••';
