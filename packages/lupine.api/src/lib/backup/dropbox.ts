// Backups of the site in a Dropbox folder. In the server's code:
//
//   import { useDropboxBackup } from 'lupine.api/backup-dropbox';
//   useDropboxBackup();
//
// .env: BACKUP_DROPBOX_APP_KEY, BACKUP_DROPBOX_APP_SECRET (an app of https://www.dropbox.com/developers/apps with
// files.content.write and files.content.read, its redirect URI https://<site>/api/admin/site-backup/oauth),
// BACKUP_DROPBOX_PATH (default /lupine-backups). Then Backups › Dropbox › Connect in the admin. (Or a refresh token
// got elsewhere: BACKUP_DROPBOX_REFRESH_TOKEN.)

import { BackupTarget, defineBackupTarget, responseToFile } from 'lupine.api';
import { CHUNK, bytesOf, failure, fileParts, envFor, oauthAccount, TargetName } from './common';

export type DropboxBackupOptions = TargetName & { appKey?: string; appSecret?: string; path?: string };

export const dropboxBackupTarget = (o: DropboxBackupOptions = {}): BackupTarget => {
  const env = envFor(o);
  const id = o.name || 'dropbox';
  const label = o.label || 'Dropbox';
  const account = oauthAccount({
    name: id,
    label,
    env,
    authUrl: 'https://www.dropbox.com/oauth2/authorize',
    tokenUrl: 'https://api.dropboxapi.com/oauth2/token',
    authParams: { token_access_type: 'offline' },
    clientId: () => o.appKey || env('BACKUP_DROPBOX_APP_KEY'),
    clientSecret: () => o.appSecret || env('BACKUP_DROPBOX_APP_SECRET'),
    refreshEnv: 'BACKUP_DROPBOX_REFRESH_TOKEN',
    idEnv: 'BACKUP_DROPBOX_APP_KEY',
    whoami: async (request) => (await (await request('https://api.dropboxapi.com/2/users/get_current_account', { method: 'POST' }, 15000)).json())?.email,
  });
  const folder = () => '/' + (o.path || env('BACKUP_DROPBOX_PATH') || '/lupine-backups').replace(/^\/+|\/+$/g, '');
  const api = async (endpoint: string, body: any) => {
    const res = await account.request(`https://api.dropboxapi.com/2/${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 60000);
    return res;
  };
  const content = (endpoint: string, arg: any, data?: Buffer) =>
    account.request(`https://content.dropboxapi.com/2/${endpoint}`, {
      method: 'POST',
      headers: { 'Dropbox-API-Arg': JSON.stringify(arg).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')), 'Content-Type': 'application/octet-stream' },
      body: data ? bytesOf(data) : undefined,
    });
  return {
    name: id,
    label,
    ready: account.ready,
    connect: account.connect,
    put: async (name, file, size) => {
      const path = `${folder()}/${name}`;
      const commit = { path, mode: 'overwrite', mute: true };
      if (size <= CHUNK) {
        for await (const p of fileParts(file, size)) {
          const res = await content('files/upload', commit, p.data);
          if (!res.ok) throw await failure('Dropbox', res);
          await res.arrayBuffer();
        }
        return;
      }
      let session = '';
      for await (const p of fileParts(file, size)) {
        let res: Response;
        if (!session) {
          res = await content('files/upload_session/start', { close: false }, p.data);
          if (!res.ok) throw await failure('Dropbox', res);
          session = (await res.json()).session_id;
          continue;
        }
        const cursor = { session_id: session, offset: p.start };
        res = p.last ? await content('files/upload_session/finish', { cursor, commit }, p.data) : await content('files/upload_session/append_v2', { cursor, close: false }, p.data);
        if (!res.ok) throw await failure('Dropbox', res);
        await res.arrayBuffer();
      }
    },
    list: async () => {
      const out: { name: string; size: number; mtime: number }[] = [];
      let res = await api('files/list_folder', { path: folder() });
      if (res.status === 409) return out; // not there yet
      for (;;) {
        if (!res.ok) throw await failure('Dropbox', res);
        const body = await res.json();
        for (const e of body.entries || []) if (e['.tag'] === 'file') out.push({ name: e.name, size: e.size, mtime: Date.parse(e.server_modified) });
        if (!body.has_more) return out;
        res = await api('files/list_folder/continue', { cursor: body.cursor });
      }
    },
    get: async (name, file) => {
      const res = await content('files/download', { path: `${folder()}/${name}` });
      if (!res.ok) throw await failure('Dropbox', res);
      await responseToFile(res, file);
    },
    remove: async (name) => {
      const res = await api('files/delete_v2', { path: `${folder()}/${name}` });
      if (!res.ok && res.status !== 409) throw await failure('Dropbox', res);
      await res.arrayBuffer().catch(() => undefined);
    },
  };
};

export const useDropboxBackup = (o: DropboxBackupOptions = {}) => defineBackupTarget(dropboxBackupTarget(o));
