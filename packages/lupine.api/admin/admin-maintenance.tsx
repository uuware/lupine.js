import { createField } from 'lupine.web';
import {
  adminCall,
  AdminPage,
  attempt,
  Button,
  Card,
  confirmSheet,
  createLoad,
  Field,
  KeyValues,
  LupineStateHint,
  toast,
  when,
} from './ui/admin-ui';

export const AdminMaintenancePage = () => {
  const message = createField('');
  const ips = createField('');
  const days = createField('180');
  const data = createLoad(async () => {
    const d = await adminCall('/maintenance/load');
    message.set(d.mode.message || '');
    ips.set((d.mode.allowIps || []).join(', '));
    return d;
  });
  const save = async (enabled: boolean) => {
    if (
      enabled &&
      !data()?.mode.enabled &&
      !(await confirmSheet(
        'Switch the maintenance mode on?\nVisitors see a page with your message instead of the site.'
      ))
    )
      return;
    await attempt(async () => {
      await adminCall('/maintenance/save', {
        enabled,
        message: message(),
        allowIps: ips()
          .split(/[\s,]+/)
          .filter(Boolean),
      });
      toast('Saved');
      data.reload();
    });
  };
  const cleanup = async (what: string, question: string) => {
    if (!(await confirmSheet(question))) return;
    await attempt(async () => {
      const { removed } = await adminCall('/maintenance/cleanup', { what, days: Number(days()) });
      toast(`${removed} removed`);
      data.reload();
    });
  };
  const on = () => !!data()?.mode.enabled;
  return (
    <AdminPage>
      <Card title='Maintenance mode'>
        <p class='adm-hint'>
          <span class={() => 'adm-tag ' + (on() ? 'err' : 'ok')}>
            {() => {
              if (!on()) return 'off';
              const m = data()!.mode;
              return `on since ${when(m.since)}${m.by ? ` (by ${m.by})` : ''}${m.until ? `, ends by itself at ${when(m.until)}` : ''}`;
            }}
          </span>{' '}
          Visitors get your message (503), also from the API. The admin, signed-in admins and the addresses below are
          let through; the admins see a note in the bottom right corner. A backup can close the site by itself while it
          is made (Backups › The whole site) and opens it again when done.
        </p>
        <Field label='Message'>
          <textarea
            class='adm-input'
            rows={3}
            placeholder='We are doing some maintenance. Please come back soon.'
            {...message.input}
          ></textarea>
        </Field>
        <Field label='Allowed addresses'>
          <input class='adm-input' {...ips.input} />
          <span class='adm-muted adm-small'>
            {() =>
              `Separated by commas. The server sees you as ${
                data()?.ip || '?'
              } (behind a proxy that is the proxy, and so everyone: leave it empty then).`
            }
          </span>
        </Field>
        <div class='adm-row'>
          <Button kind='danger' onClick={() => save(true)}>
            {() => (on() ? 'Update' : 'Switch on')}
          </Button>
          <Button disabled={() => !on()} onClick={() => save(false)}>
            Switch off
          </Button>
        </div>
      </Card>
      <Card title='Clean up'>
        {() =>
          data() && (
            <KeyValues
              rows={[
                [
                  'Access tokens',
                  <div class='adm-row tight'>
                    {`${data()!.stats.tokens} (${data()!.stats.expiredTokens} expired)`}
                    <Button
                      disabled={!data()!.stats.expiredTokens}
                      onClick={() => cleanup('tokens', 'Remove the expired tokens?')}
                    >
                      Remove expired
                    </Button>
                  </div>,
                ],
                [
                  'Audit log',
                  <div class='adm-row tight'>
                    {`${data()!.stats.audit} entries since ${when(data()!.stats.auditOldest)}, keep`}
                    <input class='adm-input' type='number' min='7' style={{ width: '80px' }} {...days.input} /> days
                    <Button onClick={() => cleanup('audit', `Remove entries that are older than ${days()} days?`)}>
                      Remove older
                    </Button>
                  </div>,
                ],
              ]}
            />
          )
        }
      </Card>
      <LupineStateHint feature='Maintenance mode (shared across processes and servers)' />
    </AdminPage>
  );
};
