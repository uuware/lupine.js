// The cloud storages of a site (Admin › Cloud storage): buckets, drives, WebDAV folders and mailboxes that the dev admin
// adds with their keys, as many of each kind as wanted. What needs one chooses among them: the backups (each is a place
// they can go), the media of lupine.cms (defineStorageUse). They are kept in the settings of the app (config.json),
// encrypted with CRYPTO_KEY; the keys never go back to the browser. The refresh token of a drive that was connected is
// a secret of the backups' state (targetSecret), under the id of the storage.

import { randomBytes } from 'crypto';
import { apiCache, apiStorage, canSeal, openValue, sealValue } from 'lupine.api';
import { BackupTarget, targetSecret } from './site-backup';
import { dropboxBackupTarget } from '../lib/backup/dropbox';
import { emailBackupTarget } from '../lib/backup/email';
import { googleDriveBackupTarget } from '../lib/backup/gdrive';
import { oneDriveBackupTarget } from '../lib/backup/onedrive';
import { s3BackupTarget } from '../lib/backup/s3';
import { webdavBackupTarget } from '../lib/backup/webdav';
import { isAddress } from '../lib/mail/index';
import type { S3Options } from '../lib/s3/index';

export type StorageKind = 's3' | 'webdav' | 'dropbox' | 'gdrive' | 'onedrive' | 'email';
export type CloudStorage = { id: string; kind: StorageKind; label: string; options: { [name: string]: string } };
export type StorageField = {
  name: string;
  label: string;
  required?: boolean;
  /** never sent to the browser; left empty when it is edited: as it was */
  secret?: boolean;
  /** a url, a number, true or false (a tick box) */
  type?: 'url' | 'number' | 'bool';
  hint?: string;
  placeholder?: string;
};
export type StorageKindInfo = { kind: StorageKind; label: string; hint: string; connect?: boolean; fields: StorageField[] };

export const STORAGE_KINDS: StorageKindInfo[] = [
  {
    kind: 's3',
    label: 'S3',
    hint: 'A bucket of AWS S3, Cloudflare R2, Aliyun OSS, Tencent COS, Backblaze B2, MinIO … For backups: one that nobody can read from the web.',
    fields: [
      { name: 'endpoint', label: 'Endpoint', required: true, type: 'url', placeholder: 'https://s3.us-east-1.amazonaws.com' },
      { name: 'bucket', label: 'Bucket', required: true },
      { name: 'region', label: 'Region', placeholder: 'us-east-1', hint: 'R2: auto' },
      { name: 'accessKeyId', label: 'Access key ID', required: true },
      { name: 'secretAccessKey', label: 'Secret access key', required: true, secret: true },
      { name: 'prefix', label: 'Folder in the bucket', placeholder: 'site1/', hint: 'Backups go to backups/ in it, media to media/' },
      { name: 'pathStyle', label: 'The bucket in the path (MinIO)', type: 'bool' },
    ],
  },
  {
    kind: 'webdav',
    label: 'WebDAV',
    hint: 'A folder of Nextcloud, ownCloud, Nutstore, a NAS.',
    fields: [
      { name: 'url', label: 'Address of the folder', required: true, type: 'url', placeholder: 'https://cloud.example.com/remote.php/dav/files/me/backups/' },
      { name: 'user', label: 'User' },
      { name: 'password', label: 'Password', secret: true, hint: 'An app password' },
    ],
  },
  {
    kind: 'dropbox',
    label: 'Dropbox',
    connect: true,
    hint: 'An app of dropbox.com/developers/apps with files.content.write and files.content.read, and the redirect URI below. Then: Connect.',
    fields: [
      { name: 'appKey', label: 'App key', required: true },
      { name: 'appSecret', label: 'App secret', required: true, secret: true },
      { name: 'path', label: 'Folder', placeholder: '/lupine-backups' },
    ],
  },
  {
    kind: 'gdrive',
    label: 'Google Drive',
    connect: true,
    hint: 'An OAuth client "Web application" of Google Cloud with the Drive API on, and the redirect URI below. Then: Connect.',
    fields: [
      { name: 'clientId', label: 'Client ID', required: true },
      { name: 'clientSecret', label: 'Client secret', required: true, secret: true },
      { name: 'folder', label: 'Folder in My Drive', placeholder: 'lupine-backups' },
    ],
  },
  {
    kind: 'onedrive',
    label: 'OneDrive',
    connect: true,
    hint: 'An app registration of Microsoft Entra (platform Web, permissions Files.ReadWrite and offline_access) with the redirect URI below. Then: Connect.',
    fields: [
      { name: 'clientId', label: 'Application (client) ID', required: true },
      { name: 'clientSecret', label: 'Client secret', required: true, secret: true },
      { name: 'path', label: 'Folder', placeholder: 'lupine-backups' },
      { name: 'tenant', label: 'Tenant', placeholder: 'common', hint: 'consumers: personal accounts only' },
    ],
  },
  {
    kind: 'email',
    label: 'Email',
    hint: 'Sends the file as an attachment. For small sites: mail servers take about 20 MB, and a backup in a mailbox can only be downloaded there.',
    fields: [
      { name: 'host', label: 'SMTP server', required: true, placeholder: 'smtp.example.com' },
      { name: 'port', label: 'Port', type: 'number', placeholder: '465', hint: '465: TLS from the start; 587: STARTTLS' },
      { name: 'user', label: 'User' },
      { name: 'password', label: 'Password', secret: true },
      { name: 'from', label: 'Sender', placeholder: 'Shop <noreply@example.com>', hint: 'Empty: the user' },
      { name: 'to', label: 'To', required: true, hint: 'Commas between several' },
      { name: 'maxMb', label: 'Largest file (MB)', type: 'number', placeholder: '20' },
    ],
  },
];
const kindOf = (kind: unknown) => STORAGE_KINDS.find((k) => k.kind === kind);

// ---- where they are kept: storage:<id> of the settings of the app

const KEY = 'storage:';
/** ids of storages: s3-1a2b3c (never the name of a place that code defines: local, s3 …) */
const ID = /^(s3|webdav|dropbox|gdrive|onedrive|email)-[a-z0-9]{6}$/;
const appOf = () => apiCache.getAppData()?.appName || '';
const settings = () => {
  try {
    return apiStorage.getAppSharedStorage();
  } catch {
    return null; // no server (a test, a tool)
  }
};
const read = (id: string, v: unknown): CloudStorage | null => {
  const s = openValue<Omit<CloudStorage, 'id'>>(v);
  return s && typeof s === 'object' && kindOf(s.kind) ? { id, kind: s.kind, label: s.label, options: s.options || {} } : null;
};

/** all of them, by name (with their keys: for the server only) */
export const listStorages = async (): Promise<CloudStorage[]> => {
  const all = (await settings()?.getWithPrefix(appOf(), KEY)) || {};
  return Object.entries(all)
    .map(([k, v]) => read(k.slice(KEY.length), v))
    .filter((s): s is CloudStorage => !!s)
    .sort((a, b) => a.label.localeCompare(b.label) || (a.id < b.id ? -1 : 1));
};
export const getStorage = async (id: string): Promise<CloudStorage | null> => (ID.test(id) ? read(id, await settings()?.get(appOf(), KEY + id)) : null);

/** what is written of an input, or an Error that says what is wrong; the secrets that are empty: as they were */
const checked = (info: StorageKindInfo, input: any, old?: CloudStorage) => {
  const out: { [name: string]: string } = {};
  for (const f of info.fields) {
    let v = String(input?.[f.name] ?? '').trim();
    if (!v && f.secret) v = old?.options[f.name] || '';
    if (v.length > 2000 || /[\r\n\0]/.test(v)) throw new Error(`${f.label}: not valid`);
    if (!v) {
      if (f.required) throw new Error(`${f.label} is needed`);
      continue;
    }
    if (f.type === 'bool') v = v === 'true' || v === '1' ? 'true' : '';
    if (f.type === 'number' && !/^\d{1,5}$/.test(v)) throw new Error(`${f.label}: a number`);
    if (f.type === 'url') {
      let u: URL | null = null;
      try {
        u = new URL(v);
      } catch {}
      if (!u || !/^https?:$/.test(u.protocol) || u.username) throw new Error(`${f.label}: an address that starts with https://`);
    }
    if (v) out[f.name] = v;
  }
  if (info.kind === 'email') {
    const to = addresses(out.to);
    if (!to.length || to.some((x) => !isAddress(x))) throw new Error('To: mail addresses with commas between');
    if (!/^[a-z0-9.-]+$/i.test(out.host)) throw new Error('SMTP server: a name (smtp.example.com)');
    if (!isAddress(out.from || out.user || '')) throw new Error('Sender: a mail address');
    if (Number(out.maxMb || 1) < 1 || Number(out.maxMb || 1) > 100) throw new Error('Largest file: 1 to 100 MB');
  }
  if (info.kind === 'onedrive' && out.tenant && !/^[a-z0-9.-]+$/i.test(out.tenant)) throw new Error('Tenant: not valid');
  return out;
};
const addresses = (s = '') => s.split(',').map((x) => x.trim()).filter(Boolean);

/** a new one ({ kind, label, options }) or a change ({ id, label, options }) */
export const saveStorage = async (input: any): Promise<CloudStorage> => {
  const store = settings();
  if (!store) throw new Error('No settings to keep it in');
  if (!canSeal()) throw new Error('CRYPTO_KEY is needed in .env: the keys of a storage are kept encrypted');
  const old = input?.id ? await getStorage(String(input.id)) : undefined;
  if (input?.id && !old) throw new Error('No such storage: ' + input.id);
  const info = kindOf(old ? old.kind : input?.kind);
  if (!info) throw new Error('Unknown kind of storage: ' + input?.kind);
  const s: CloudStorage = {
    id: old?.id || `${info.kind}-${randomBytes(3).toString('hex')}`,
    kind: info.kind,
    label: String(input?.label ?? '').replace(/[\r\n\0]+/g, ' ').trim().slice(0, 60) || old?.label || info.label,
    options: checked(info, input?.options, old || undefined),
  };
  // another app of the drive: the account has to be connected again
  if (old && ['appKey', 'clientId', 'tenant'].some((k) => (old.options[k] || '') !== (s.options[k] || ''))) await targetSecret.set(s.id, null);
  store.set(appOf(), KEY + s.id, sealValue({ kind: s.kind, label: s.label, options: s.options }));
  await store.save(appOf());
  return s;
};
export const deleteStorage = async (id: string) => {
  if (!(await getStorage(id))) throw new Error('No such storage: ' + id);
  const store = settings()!;
  store.set(appOf(), KEY + id, undefined);
  await store.save(appOf());
  await targetSecret.set(id, null);
  made.delete(id);
};

/** the options of an S3 storage for S3Client (lupine.api/s3) */
export const s3OptionsOf = (s: CloudStorage): S3Options & { prefix: string } => {
  const o = s.options;
  const prefix = (o.prefix || '').replace(/^\/+|\/+$/g, '');
  return {
    endpoint: o.endpoint,
    bucket: o.bucket,
    accessKeyId: o.accessKeyId,
    secretAccessKey: o.secretAccessKey,
    region: o.region || undefined,
    pathStyle: o.pathStyle === 'true' ? true : undefined,
    prefix: prefix ? prefix + '/' : '',
  };
};

const makeTarget = (s: CloudStorage): BackupTarget => {
  const o = s.options;
  const as = { name: s.id, label: s.label };
  if (s.kind === 's3') {
    const s3 = s3OptionsOf(s);
    return s3BackupTarget({ ...as, ...s3, prefix: s3.prefix + 'backups/' });
  }
  if (s.kind === 'webdav') return webdavBackupTarget({ ...as, url: o.url, user: o.user || '', password: o.password || '' });
  if (s.kind === 'dropbox') return dropboxBackupTarget({ ...as, appKey: o.appKey, appSecret: o.appSecret, path: o.path });
  if (s.kind === 'gdrive') return googleDriveBackupTarget({ ...as, clientId: o.clientId, clientSecret: o.clientSecret, folder: o.folder });
  if (s.kind === 'onedrive') return oneDriveBackupTarget({ ...as, clientId: o.clientId, clientSecret: o.clientSecret, path: o.path, tenant: o.tenant });
  const port = Number(o.port) || 465;
  const auth = o.user ? `${encodeURIComponent(o.user)}:${encodeURIComponent(o.password || '')}@` : '';
  return emailBackupTarget({ ...as, url: `${port === 465 ? 'smtps' : 'smtp'}://${auth}${o.host}:${port}`, from: o.from, to: addresses(o.to), maxMb: Number(o.maxMb) || undefined });
};
// (kept while its settings are the same: the access token of a drive)
const made = new Map<string, { as: string; target: BackupTarget }>();
/** a storage as a place for files (backups): put, list, get, remove */
export const storageTarget = (s: CloudStorage): BackupTarget => {
  const as = JSON.stringify(s);
  const have = made.get(s.id);
  if (have?.as === as) return have.target;
  const target = makeTarget(s);
  made.set(s.id, { as, target });
  return target;
};

// ---- what uses them besides the backups (lupine.cms: the media); the page Cloud storage has a choice for each

export type StorageUse = {
  name: string;
  label: string;
  /** what "none" is: The data folder of the server */
  none: string;
  hint?: string;
  kinds: StorageKind[];
  /** the id of the storage in use ('': none); note: how a change goes on */
  get(): Promise<{ id: string; note?: string; busy?: boolean }>;
  /** another one ('': none); an Error says why not */
  set(id: string): Promise<void>;
};
const uses = new Map<string, StorageUse>();
export const defineStorageUse = (use: StorageUse) => void uses.set(use.name, use);
export const storageUses = () => [...uses.values()];
