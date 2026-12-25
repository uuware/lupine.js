// Backups of the site in a bucket of S3-compatible storage (AWS S3, R2, OSS, COS, MinIO, B2). In the server's code:
//
//   import { useS3Backup } from 'lupine.api/backup-s3';
//   useS3Backup();
//
// .env: BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_KEY_ID, BACKUP_S3_SECRET, BACKUP_S3_REGION (default
// us-east-1; R2: auto), BACKUP_S3_PREFIX (default backups/), BACKUP_S3_PATH_STYLE (true/false). A bucket of its own
// that nobody can read from the web: not the public bucket of the media.

import { BackupTarget, backupEnv, defineBackupTarget } from 'lupine.api';
import { S3Client, S3Options } from '../s3/index';
import { TargetName } from './common';

export type S3BackupOptions = TargetName & Partial<S3Options> & { prefix?: string };

export const s3BackupOptionsFromEnv = (): S3BackupOptions => {
  const pathStyle = backupEnv('BACKUP_S3_PATH_STYLE');
  return {
    endpoint: backupEnv('BACKUP_S3_ENDPOINT'),
    bucket: backupEnv('BACKUP_S3_BUCKET'),
    accessKeyId: backupEnv('BACKUP_S3_KEY_ID'),
    secretAccessKey: backupEnv('BACKUP_S3_SECRET'),
    region: backupEnv('BACKUP_S3_REGION') || undefined,
    prefix: backupEnv('BACKUP_S3_PREFIX') || undefined,
    pathStyle: pathStyle ? pathStyle === 'true' || pathStyle === '1' : undefined,
  };
};

export const s3BackupTarget = (options?: S3BackupOptions): BackupTarget => {
  let client: S3Client | null = null;
  const o = () => ({ ...(options?.name ? {} : s3BackupOptionsFromEnv()), ...options });
  const prefix = () => (o().prefix ?? 'backups/').replace(/^\/+/, '');
  const s3 = () => (client ||= new S3Client({ ...(o() as S3Options), timeout: 120000 }));
  return {
    name: options?.name || 's3',
    label: options?.label || 'S3',
    ready: async () => {
      const c = o();
      const missing = (['endpoint', 'bucket', 'accessKeyId', 'secretAccessKey'] as const).filter((k) => !c[k]);
      return missing.length ? 'Not set: ' + missing.map((k) => ({ endpoint: 'BACKUP_S3_ENDPOINT', bucket: 'BACKUP_S3_BUCKET', accessKeyId: 'BACKUP_S3_KEY_ID', secretAccessKey: 'BACKUP_S3_SECRET' })[k]).join(', ') : null;
    },
    put: (name, file) => s3().putFile(prefix() + name, file, { contentType: 'application/gzip' }),
    list: async () =>
      (await s3().list(prefix()))
        .map((x) => ({ name: x.key.slice(prefix().length), size: x.size, mtime: Date.parse(x.lastModified) || 0 }))
        .filter((x) => x.name && !x.name.includes('/')),
    get: async (name, file) => {
      if (!(await s3().getFile(prefix() + name, file))) throw new Error('S3: not found: ' + name);
    },
    remove: (name) => s3().delete(prefix() + name),
  };
};

export const useS3Backup = (options?: S3BackupOptions) => defineBackupTarget(s3BackupTarget(options));
