// Files that a visitor or a member uploaded into a field and that no record has a day later (the form was never sent): once
// a night they are looked for, and deleted with CMS_UPLOAD_CLEAN=1 (.env); without it the log says which they would be.
// Only files of that kind are looked at (cms_upload, uploads.ts), never those of the editors.

import { defineJob } from 'lupine.api';
import { listCollections } from './collections';
import { db } from './db';
import { appEnv } from './mail';
import { deleteMedia, deletePrivateMedia, isMediaName } from './media';

const DAY = 86400000;
const AT_ONCE = 500;

/** the file is named in a record, its history, a comment, a page or a setting */
const isUsed = async (name: string): Promise<boolean> => {
  const d = await db();
  const like = `%${name.replace(/[!%_]/g, (m) => '!' + m)}%`;
  const has = async (table: string, columns: string[]) =>
    columns.length > 0 && (await d.select(`SELECT 1 AS ok FROM ${table} WHERE ${columns.map((c) => `${d.escapeId(c)} LIKE ? ESCAPE '!'`).join(' OR ')} LIMIT 1`, columns.map(() => like))).length > 0;
  for (const c of await listCollections()) {
    if (!c.def) continue;
    const texts = c.def.fields.filter((f) => !['int', 'number', 'bool', 'ref', 'date', 'datetime'].includes(f.type)).map((f) => f.name);
    if (await has(`$__c_${c.name}`, texts)) return true;
  }
  return (
    (await has('$__cms_history', ['changes'])) || (await has('$__cms_comment', ['body'])) || (await has('$__cms_page', ['draft', 'published'])) || (await has('$__cms_setting', ['value'])) || (await has('$__cms_flow_job', ['input', 'ctx']))
  );
};

/** looks through the uploads of more than a day ago: { used, unused } (their names) */
export const cleanUploads = async (remove = appEnv('CMS_UPLOAD_CLEAN') === '1', now = Date.now()) => {
  const d = await db();
  const rows = await d.select<{ name: string }>(`SELECT name FROM $__cms_upload WHERE created_at < ? ORDER BY created_at LIMIT ${AT_ONCE}`, [new Date(now - DAY).toISOString()]);
  const used: string[] = [];
  const unused: string[] = [];
  for (const { name } of rows) {
    // (a private one: private/2026-12/…, in the record without that)
    const secret = name.startsWith('private/');
    const bare = secret ? name.slice(8) : name;
    if (!isMediaName(bare) || (await isUsed(bare))) {
      // (its record has it: from now on it is the record's)
      await d.execute('DELETE FROM $__cms_upload WHERE name = ?', [name]);
      used.push(name);
      continue;
    }
    unused.push(name);
    if (!remove) continue;
    await (secret ? deletePrivateMedia(bare) : deleteMedia(name));
    await d.execute('DELETE FROM $__cms_upload WHERE name = ?', [name]);
  }
  if (unused.length) console.log(`[lupine.cms] uploads that no record has: ${unused.length}${remove ? ', deleted' : ' (CMS_UPLOAD_CLEAN=1 deletes them)'}: ${unused.slice(0, 20).join(', ')}${unused.length > 20 ? ' …' : ''}`);
  return { used, unused };
};

export const startUploadClean = () => defineJob('cms:upload-clean', { at: ['04:20'] }, async () => void (await cleanUploads()), { label: 'CMS: uploads that no record has', quiet: true });
