// Backups of the site in a Google Drive folder. In the server's code:
//
//   import { useGoogleDriveBackup } from 'lupine.api/backup-gdrive';
//   useGoogleDriveBackup();
//
// .env: BACKUP_GDRIVE_CLIENT_ID, BACKUP_GDRIVE_CLIENT_SECRET (an OAuth client "Web application" of Google Cloud with the
// Drive API on, its redirect URI https://<site>/api/admin/site-backup/oauth), BACKUP_GDRIVE_FOLDER (the name of the
// folder in My Drive, default lupine-backups: the app only sees what it made, scope drive.file). Then Backups ›
// Google Drive › Connect in the admin. (Or a refresh token got elsewhere: BACKUP_GDRIVE_REFRESH_TOKEN.)

import { BackupTarget, defineBackupTarget, responseToFile } from 'lupine.api';
import { bytesOf, failure, fileParts, envFor, oauthAccount, TargetName } from './common';

export type GoogleDriveBackupOptions = TargetName & { clientId?: string; clientSecret?: string; folder?: string };

const DRIVE = 'https://www.googleapis.com/drive/v3/files';

export const googleDriveBackupTarget = (o: GoogleDriveBackupOptions = {}): BackupTarget => {
  const env = envFor(o);
  const id = o.name || 'gdrive';
  const label = o.label || 'Google Drive';
  const account = oauthAccount({
    name: id,
    label,
    env,
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/drive.file',
    authParams: { access_type: 'offline', prompt: 'consent' },
    clientId: () => o.clientId || env('BACKUP_GDRIVE_CLIENT_ID'),
    clientSecret: () => o.clientSecret || env('BACKUP_GDRIVE_CLIENT_SECRET'),
    refreshEnv: 'BACKUP_GDRIVE_REFRESH_TOKEN',
    idEnv: 'BACKUP_GDRIVE_CLIENT_ID',
    whoami: async (request) => (await (await request('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)', {}, 15000)).json())?.user?.emailAddress,
  });
  const folderName = () => o.folder || env('BACKUP_GDRIVE_FOLDER') || 'lupine-backups';
  let folderId = '';
  const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const find = async (query: string) => {
    const files: any[] = [];
    let page = '';
    for (;;) {
      const url = `${DRIVE}?q=${encodeURIComponent(query)}&fields=nextPageToken,files(id,name,size,modifiedTime)&pageSize=1000${page ? '&pageToken=' + encodeURIComponent(page) : ''}`;
      const res = await account.request(url, {}, 60000);
      if (!res.ok) throw await failure('Google Drive', res);
      const body = await res.json();
      files.push(...(body.files || []));
      if (!body.nextPageToken) return files;
      page = body.nextPageToken;
    }
  };
  const folder = async (create: boolean) => {
    if (folderId) return folderId;
    const found = await find(`name='${q(folderName())}' and mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false`);
    if (found[0]) return (folderId = found[0].id);
    if (!create) return '';
    const res = await account.request(DRIVE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: folderName(), mimeType: 'application/vnd.google-apps.folder', parents: ['root'] }) }, 60000);
    if (!res.ok) throw await failure('Google Drive', res);
    return (folderId = (await res.json()).id);
  };
  const fileId = async (name: string) => {
    const parent = await folder(false);
    if (!parent) return '';
    return (await find(`name='${q(name)}' and '${parent}' in parents and trashed=false`))[0]?.id || '';
  };
  return {
    name: id,
    label,
    ready: account.ready,
    connect: account.connect,
    put: async (name, file, size) => {
      const parent = await folder(true);
      const old = await fileId(name);
      const start = await account.request(
        `https://www.googleapis.com/upload/drive/v3/files${old ? '/' + old : ''}?uploadType=resumable`,
        { method: old ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'application/gzip' }, body: JSON.stringify(old ? {} : { name, parents: [parent] }) },
        60000,
      );
      if (!start.ok) throw await failure('Google Drive', start);
      const session = start.headers.get('location');
      await start.arrayBuffer().catch(() => undefined);
      if (!session) throw new Error('Google Drive: no upload address');
      for await (const p of fileParts(file, size)) {
        const res = await account.request(session, { method: 'PUT', headers: { 'Content-Range': `bytes ${p.start}-${p.end - 1}/${size}` }, body: bytesOf(p.data) });
        if (res.status === 308 && !p.last) {
          await res.arrayBuffer().catch(() => undefined);
          continue;
        }
        if (!res.ok) throw await failure('Google Drive', res);
        await res.arrayBuffer().catch(() => undefined);
      }
    },
    list: async () => {
      const parent = await folder(false);
      if (!parent) return [];
      return (await find(`'${parent}' in parents and trashed=false`)).map((f) => ({ name: f.name, size: Number(f.size || 0), mtime: Date.parse(f.modifiedTime) }));
    },
    get: async (name, file) => {
      const id = await fileId(name);
      if (!id) throw new Error('Google Drive: not found: ' + name);
      const res = await account.request(`${DRIVE}/${id}?alt=media`);
      if (!res.ok) throw await failure('Google Drive', res);
      await responseToFile(res, file);
    },
    remove: async (name) => {
      const id = await fileId(name);
      if (!id) return;
      const res = await account.request(`${DRIVE}/${id}`, { method: 'DELETE' }, 60000);
      if (!res.ok && res.status !== 404) throw await failure('Google Drive', res);
    },
  };
};

export const useGoogleDriveBackup = (o: GoogleDriveBackupOptions = {}) => defineBackupTarget(googleDriveBackupTarget(o));
