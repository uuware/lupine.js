// Backups of the site in a WebDAV folder (Nextcloud, ownCloud, 坚果云 Nutstore, a NAS). In the server's code:
//
//   import { useWebdavBackup } from 'lupine.api/backup-webdav';
//   useWebdavBackup();
//
// .env: BACKUP_WEBDAV_URL (the folder: https://cloud.example.com/remote.php/dav/files/<user>/backups/,
// https://dav.jianguoyun.com/dav/backups/), BACKUP_WEBDAV_USER, BACKUP_WEBDAV_PASSWORD (an app password).

import http from 'http';
import https from 'https';
import { createReadStream } from 'fs';
import { BackupTarget, defineBackupTarget, responseToFile } from 'lupine.api';
import { envFor, failure, TargetName } from './common';

export type WebdavBackupOptions = TargetName & { url?: string; user?: string; password?: string };

const xmlText = (s: string) => s.replace(/&(lt|gt|quot|apos|amp);/g, (_m, n) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' } as any)[n]);
const prop = (xml: string, name: string) => {
  const m = new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'i').exec(xml);
  return m ? xmlText(m[1].trim()) : '';
};

export const webdavBackupTarget = (o: WebdavBackupOptions = {}): BackupTarget => {
  const env = envFor(o);
  const base = () => {
    const u = o.url || env('BACKUP_WEBDAV_URL');
    return u ? u.replace(/\/*$/, '/') : '';
  };
  const auth = () => 'Basic ' + Buffer.from(`${o.user ?? env('BACKUP_WEBDAV_USER')}:${o.password ?? env('BACKUP_WEBDAV_PASSWORD')}`).toString('base64');
  const urlOf = (name = '') => base() + encodeURIComponent(name);
  const request = (method: string, url: string, headers: Record<string, string> = {}, body?: string) =>
    fetch(url, { method, headers: { Authorization: auth(), ...headers }, body, signal: AbortSignal.timeout(300000) });
  let made = false;
  const makeFolder = async () => {
    if (made) return;
    const res = await request('MKCOL', base());
    await res.arrayBuffer().catch(() => undefined);
    // 405: it is there already
    if (!res.ok && res.status !== 405 && res.status !== 301) throw await failure('WebDAV', res);
    made = true;
  };
  /** a PUT of a file as it is read (with its length: some servers don't take chunked uploads) */
  const putFile = (url: string, file: string, size: number) =>
    new Promise<void>((resolve, reject) => {
      const u = new URL(url);
      const req = (u.protocol === 'https:' ? https : http).request(
        u,
        { method: 'PUT', headers: { Authorization: auth(), 'Content-Type': 'application/octet-stream', 'Content-Length': size } },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            const code = res.statusCode || 0;
            if (code >= 200 && code < 300) resolve();
            else reject(new Error(`WebDAV: ${code} ${Buffer.concat(chunks).toString('utf8').slice(0, 200)}`));
          });
        },
      );
      req.setTimeout(600000, () => req.destroy(new Error('WebDAV: no answer')));
      req.on('error', reject);
      createReadStream(file).on('error', reject).pipe(req);
    });
  return {
    name: o.name || 'webdav',
    label: o.label || 'WebDAV',
    ready: async () => (base() ? null : 'BACKUP_WEBDAV_URL is not set'),
    put: async (name, file, size) => {
      await makeFolder();
      await putFile(urlOf(name), file, size);
    },
    list: async () => {
      const res = await request('PROPFIND', base(), { Depth: '1', 'Content-Type': 'application/xml' }, '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getcontentlength/><d:getlastmodified/><d:resourcetype/></d:prop></d:propfind>');
      if (res.status === 404) return [];
      if (!res.ok) throw await failure('WebDAV', res);
      const xml = await res.text();
      const out: { name: string; size: number; mtime: number }[] = [];
      for (const m of xml.matchAll(/<(?:[\w-]+:)?response(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?response>/gi)) {
        const r = m[1];
        if (/<(?:[\w-]+:)?collection\s*\/?>/i.test(r)) continue;
        const href = prop(r, 'href');
        const name = decodeURIComponent(href.replace(/\/+$/, '').split('/').pop() || '');
        if (name) out.push({ name, size: Number(prop(r, 'getcontentlength') || 0), mtime: Date.parse(prop(r, 'getlastmodified')) || 0 });
      }
      return out;
    },
    get: async (name, file) => {
      const res = await request('GET', urlOf(name));
      if (!res.ok) throw await failure('WebDAV', res);
      await responseToFile(res, file);
    },
    remove: async (name) => {
      const res = await request('DELETE', urlOf(name));
      await res.arrayBuffer().catch(() => undefined);
      if (!res.ok && res.status !== 404) throw new Error(`WebDAV: ${res.status}`);
    },
  };
};

export const useWebdavBackup = (o: WebdavBackupOptions = {}) => defineBackupTarget(webdavBackupTarget(o));
