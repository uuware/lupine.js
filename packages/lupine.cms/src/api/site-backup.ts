import { apiCache, defineBackupFolder, defineBackupNote, onSiteBackup } from 'lupine.api';
import type { BackupRun } from 'lupine.api';
import { currentStore } from './media-store';
import { appEnv, siteMail } from './mail';

// What backups of the whole site (lupine.api: Backups › The whole site, lupine-backup) take of the CMS: the folders of
// the media and of the app packs (when they are on this server), else the list of the files in the bucket (they are
// kept there: a backup of the bucket is the business of the bucket). A backup or restore that goes wrong is mailed to
// BACKUP_NOTIFY_EMAIL (with the site's mail, CMS_MAIL).

let done = false;
export const useCmsBackups = () => {
  if (done) return;
  done = true;
  defineBackupFolder('cms-media');
  defineBackupFolder('cms-packs');
  defineBackupFolder('cms-private');
  defineBackupNote('cms-store', async () => {
    const store = await currentStore();
    if (store.kind === 'local') return { kind: 'local' };
    const files = [...(await store.list('media/')), ...(await store.list('packs/')), ...(await store.list('private/'))];
    return { kind: store.kind, count: files.length, size: files.reduce((n, f) => n + f.size, 0), files: files.map((f) => [f.key, f.size, f.etag || '']) };
  });
  onSiteBackup(async (run: BackupRun) => {
    const to = (appEnv('BACKUP_NOTIFY_EMAIL') || '').split(',').map((s) => s.trim()).filter(Boolean);
    const mail = siteMail();
    if (run.status === 'ok' || !to.length || !mail) return;
    const lines = [
      `The ${run.kind} of the site (${run.by}) at ${run.at}: ${run.status}.`,
      run.name ? `File: ${run.name}` : '',
      run.error ? `Error: ${run.error}` : '',
      ...(run.targets || []).map((t) => `${t.label || t.target}: ${t.ok ? 'ok' : t.error}`),
      '',
      'Admin › Backups shows the last runs.',
    ];
    await mail({ to, subject: `${run.kind === 'restore' ? 'Restore' : 'Backup'} ${run.status === 'partly' ? 'partly failed' : 'failed'}: ${apiCache.getAppData()?.appName || 'site'}`, text: lines.filter((l, i) => l || i === lines.length - 2).join('\n') });
  });
};
