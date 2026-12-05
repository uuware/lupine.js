import { Show } from 'lupine.web';
import { AuditTable } from './admin-audit';
import { adminFrameHelper } from './admin-frame-helper';
import { adminCall, AdminPage, bytes, Card, createLoad, duration, Notice, when } from './ui/admin-ui';

const Stat = (props: { label: string; children?: any }) => (
  <div class='adm-card'>
    <div class='adm-muted'>{props.label}</div>
    <div class='adm-stat-value'>{props.children}</div>
  </div>
);

export const AdminDashboardPage = () => {
  const status = createLoad(() => adminCall('/server/status'));
  const info = createLoad(() => adminCall('/server/info'));
  const maintenance = createLoad(() => adminCall('/maintenance/load'));
  const audit = createLoad(() => adminCall('/audit/list?limit=10'));
  return (
    <AdminPage>
      <Show when={() => maintenance()?.mode.enabled}>
        <Notice>
          {() => `Maintenance mode is on since ${when(maintenance()!.mode.since)}: visitors don't see the site.`}
        </Notice>
      </Show>
      <Card title={adminFrameHelper.getConsoleTitle()}>
        <div class='adm-muted'>
          {() => status() && `${status().app} · ${status().env || '-'} · Node ${status().node} · ${status().platform}`}
        </div>
      </Card>
      <div class='adm-stats'>
        <Stat label='Uptime'>{() => status() && duration(status().uptime)}</Stat>
        <Stat label='Memory'>{() => status() && bytes(status().memory.rss)}</Stat>
        <Stat label='Database'>{() => status()?.db}</Stat>
        <Stat label='Disk free'>{() => status()?.disk && bytes(status().disk.free)}</Stat>
        <Stat label='Apps'>{() => info() && info().apps.filter((a: any) => a.running).length}</Stat>
      </div>
      <Card title='Recent activity'>
        <AuditTable rows={() => audit()?.rows || []} />
      </Card>
    </AdminPage>
  );
};
