import { For } from 'lupine.web';
import {
  adminCall,
  AdminPage,
  attempt,
  Button,
  bytes,
  Card,
  confirmSheet,
  createLoad,
  KeyValues,
  Table,
  toast,
  when,
} from './ui/admin-ui';

const built = (b: any) => (b ? `${when(b.time)} · ${bytes(b.size)}` : '-');
const daysLeft = (validTo: string) => Math.floor((new Date(validTo).getTime() - Date.now()) / 86400000);

export const AdminServerPage = () => {
  const data = createLoad(() => adminCall('/server/info'));
  const run = async (path: string, question: string) => {
    if (!(await confirmSheet(question))) return;
    await attempt(async () => {
      const { message } = await adminCall('/release/' + path, { isLocal: true });
      toast(message);
      setTimeout(data.reload, 3000);
    });
  };
  return (
    <AdminPage>
      <Card
        title='Server'
        actions={
          <>
            <Button icon='refresh' kind='ghost' small title='Refresh' onClick={data.reload} />
            <Button onClick={() => run('refresh-cache', 'Load the built apps again?')}>Refresh cache</Button>
            <Button onClick={() => run('reload-certs', 'Load the certificates again (no downtime)?')}>
              Reload certificates
            </Button>
            <Button
              kind='danger'
              onClick={() => run('restart-app', 'Restart App (users may get disconnected errors) ?')}
            >
              Restart
            </Button>
          </>
        }
      >
        {() =>
          data() && (
            <KeyValues
              rows={[
                [
                  'Process',
                  `pid ${data().pid} · ${data().workers} worker(s)${data().debug ? ' · debug' : ''} · since ${when(
                    data().started
                  )}`,
                ],
                ['Ports', `http ${data().http || '-'} · https ${data().https || '-'}`],
                ['Hosts of this app', data().hosts.join(', ') || 'all'],
                ['Folder', data().root],
              ]}
            />
          )
        }
      </Card>
      <Card title='Apps'>
        <Table
          columns={[
            {
              title: 'App',
              cell: (a: any) => (
                <>
                  <span class={'adm-dot ' + (a.running ? 'ok' : '')}></span> {a.name}{' '}
                  {a.current && <span class='adm-tag ok'>this one</span>}
                </>
              ),
            },
            { title: 'Web', cell: (a: any) => built(a.web) },
            { title: 'API', cell: (a: any) => built(a.api) },
          ]}
          rows={() => data()?.apps || []}
        />
      </Card>
      <Card title='Certificates'>
        <Table
          empty='No certificates are configured'
          columns={[
            { title: 'File', class: 'wrap', cell: (c: any) => c.file },
            { title: 'For', class: 'wrap', cell: (c: any) => c.subject || '-' },
            {
              title: 'Valid until',
              cell: (c: any) =>
                c.error ? (
                  <span class='adm-tag err'>{c.error}</span>
                ) : (
                  <>
                    {when(c.validTo)}{' '}
                    <span
                      class={'adm-tag ' + (daysLeft(c.validTo) < 7 ? 'err' : daysLeft(c.validTo) < 30 ? 'warn' : 'ok')}
                    >
                      {daysLeft(c.validTo)} days
                    </span>
                  </>
                ),
            },
          ]}
          rows={() => data()?.certs || []}
        />
      </Card>
      <Card title='Settings in .env files (names only)'>
        <For each={() => data()?.env || []} fallback={<span class='adm-muted'>No .env files here</span>}>
          {(f: any) => (
            <div class='adm-field'>
              <span class='adm-label'>{f.file + (f.imports.length ? ` (imports ${f.imports.join(', ')})` : '')}</span>
              <div class='adm-chips'>
                {f.keys.map((k: string) => (
                  <span class='adm-chip adm-mono adm-small'>{k}</span>
                ))}
              </div>
            </div>
          )}
        </For>
      </Card>
    </AdminPage>
  );
};
