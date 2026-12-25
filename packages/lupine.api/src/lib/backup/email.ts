// Backups of the site as an attachment of a mail: only sent, the server can't list, fetch or delete what is in a
// mailbox. A backup larger than what the mail server takes (maxMb, 20 by default) isn't sent, and the run says so.

import * as fs from 'fs/promises';
import { BackupTarget } from 'lupine.api';
import { smtpMail } from '../mail/index';
import { TargetName } from './common';

export type EmailBackupOptions = TargetName & {
  /** smtps://user:password@host:465 or smtp://user:password@host:587 */
  url: string;
  from?: string;
  to: string[];
  maxMb?: number;
};

export const emailBackupTarget = (o: EmailBackupOptions): BackupTarget => {
  const maxMb = o.maxMb || 20;
  const none = async (): Promise<never> => {
    throw new Error('What was sent by mail is in the mailbox, not here');
  };
  return {
    name: o.name || 'email',
    label: o.label || 'Email',
    sendOnly: true,
    ready: async () => null,
    put: async (name, file, size) => {
      const mb = Math.ceil((size / 1024 / 1024) * 10) / 10;
      if (size > maxMb * 1024 * 1024) throw new Error(`The file has ${mb} MB, more than the ${maxMb} MB of a mail`);
      await smtpMail(o.url, o.from)({
        to: o.to,
        subject: name,
        text: `${name} (${mb} MB)\n${new Date().toISOString()}`,
        attachments: [{ name, content: await fs.readFile(file), type: name.endsWith('.gz') ? 'application/gzip' : 'text/plain' }],
      });
    },
    list: async () => [],
    get: none,
    remove: async () => {},
  };
};
