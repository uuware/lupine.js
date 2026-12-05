import { adminCall, AdminPage, adminUrl, Card, download } from './ui/admin-ui';
import { LogSource, LogViewer } from './ui/log-viewer';

export const localLogs: LogSource = {
  label: 'This server',
  files: async () => (await adminCall('/logs/files')).files,
  tail: (logName, offset, fileId) => adminCall('/release/tail-log', { isLocal: true, logName, offset, fileId }),
  download: (name) => download(adminUrl('/logs/download', { name }), name),
};

export const AdminLogsPage = () => (
  <AdminPage>
    <Card>
      <LogViewer source={localLogs} />
    </Card>
  </AdminPage>
);
