// Backups of the site in a OneDrive folder. In the server's code:
//
//   import { useOneDriveBackup } from 'lupine.api/backup-onedrive';
//   useOneDriveBackup();
//
// .env: BACKUP_ONEDRIVE_CLIENT_ID, BACKUP_ONEDRIVE_CLIENT_SECRET (an app registration of Microsoft Entra, platform Web,
// its redirect URI https://<site>/api/admin/site-backup/oauth, permissions Files.ReadWrite and offline_access),
// BACKUP_ONEDRIVE_PATH (default lupine-backups), BACKUP_ONEDRIVE_TENANT (default common; consumers: personal accounts
// only). Then Backups › OneDrive › Connect in the admin. (Or a refresh token: BACKUP_ONEDRIVE_REFRESH_TOKEN.)

import { BackupTarget, defineBackupTarget, responseToFile } from 'lupine.api';
import { bytesOf, failure, fileParts, envFor, oauthAccount, TargetName } from './common';

export type OneDriveBackupOptions = TargetName & { clientId?: string; clientSecret?: string; path?: string; tenant?: string };

const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive';

export const oneDriveBackupTarget = (o: OneDriveBackupOptions = {}): BackupTarget => {
  const env = envFor(o);
  const id = o.name || 'onedrive';
  const label = o.label || 'OneDrive';
  const tenant = () => o.tenant || env('BACKUP_ONEDRIVE_TENANT') || 'common';
  const account = oauthAccount({
    name: id,
    label,
    env,
    get authUrl() {
      return `https://login.microsoftonline.com/${tenant()}/oauth2/v2.0/authorize`;
    },
    get tokenUrl() {
      return `https://login.microsoftonline.com/${tenant()}/oauth2/v2.0/token`;
    },
    scope: 'offline_access Files.ReadWrite',
    clientId: () => o.clientId || env('BACKUP_ONEDRIVE_CLIENT_ID'),
    clientSecret: () => o.clientSecret || env('BACKUP_ONEDRIVE_CLIENT_SECRET'),
    refreshEnv: 'BACKUP_ONEDRIVE_REFRESH_TOKEN',
    idEnv: 'BACKUP_ONEDRIVE_CLIENT_ID',
    whoami: async (request) => {
      const user = (await (await request(`${GRAPH}?$select=owner`, {}, 15000)).json())?.owner?.user;
      return user?.email || user?.displayName;
    },
  });
  const folder = () => (o.path || env('BACKUP_ONEDRIVE_PATH') || 'lupine-backups').replace(/^\/+|\/+$/g, '');
  const item = (name?: string) => `${GRAPH}/root:/${encodeURI(name ? `${folder()}/${name}` : folder())}`;
  return {
    name: id,
    label,
    ready: account.ready,
    connect: account.connect,
    put: async (name, file, size) => {
      const start = await account.request(`${item(name)}:/createUploadSession`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'replace' } }),
      }, 60000);
      if (!start.ok) throw await failure('OneDrive', start);
      const { uploadUrl } = await start.json();
      try {
        for await (const p of fileParts(file, size)) {
          // the address of the session has its own key: no Authorization
          const res = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Range': `bytes ${p.start}-${p.end - 1}/${size}` }, body: bytesOf(p.data), signal: AbortSignal.timeout(300000) });
          if (!res.ok) throw await failure('OneDrive', res);
          await res.arrayBuffer().catch(() => undefined);
        }
      } catch (e) {
        await fetch(uploadUrl, { method: 'DELETE' }).catch(() => undefined);
        throw e;
      }
    },
    list: async () => {
      const out: { name: string; size: number; mtime: number }[] = [];
      let url = `${item()}:/children?$select=name,size,lastModifiedDateTime,file&$top=200`;
      for (;;) {
        const res = await account.request(url, {}, 60000);
        if (res.status === 404) return out;
        if (!res.ok) throw await failure('OneDrive', res);
        const body = await res.json();
        for (const f of body.value || []) if (f.file) out.push({ name: f.name, size: Number(f.size || 0), mtime: Date.parse(f.lastModifiedDateTime) });
        if (!body['@odata.nextLink']) return out;
        url = body['@odata.nextLink'];
      }
    },
    get: async (name, file) => {
      const res = await account.request(`${item(name)}:/content`);
      if (!res.ok) throw await failure('OneDrive', res);
      await responseToFile(res, file);
    },
    remove: async (name) => {
      const res = await account.request(item(name), { method: 'DELETE' }, 60000);
      if (!res.ok && res.status !== 404) throw await failure('OneDrive', res);
    },
  };
};

export const useOneDriveBackup = (o: OneDriveBackupOptions = {}) => defineBackupTarget(oneDriveBackupTarget(o));
