// The mail of a site (codes to reset a password, the step mail.send): the app's own (CmsApi({ mail })), else CMS_MAIL of
// the .env (CMS_MAIL:<app> for one app of a server):
//   smtps://user:password@smtp.example.com:465   (TLS from the start)
//   smtp://user:password@smtp.example.com:587    (STARTTLS; a password is never sent without it, but to this computer)
//   outbox                                       (no mail: each one is a file in <data>/cms-outbox, for development)
// CMS_MAIL_FROM: the sender ("Shop <noreply@example.com>"; default: the user of the address). A user or a password with
// @ : / in it is written with %40 %3A %2F. The SMTP client: lupine.api/mail.

import crypto from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { apiCache } from 'lupine.api';
import { addressOf, checkMessage, isAddress, MailMessage, mimeOf, SendMail, smtpMail } from 'lupine.api/mail';

export { addressOf, checkMessage, isAddress, mimeOf, smtpMail };
export type { MailMessage, SendMail };

/** a setting of the .env for this app: KEY:<app> before KEY */
export const appEnv = (key: string): string | undefined => {
  let app = '';
  try {
    app = apiCache.getAppData()?.appName || '';
  } catch {} // no app (tests)
  return (app && process.env[`${key}:${app}`]) || process.env[key] || undefined;
};

/** no mail: each message is a file of <data>/cms-outbox (development; the tests read them) */
export const outboxMail = (dir?: string): SendMail => async (m) => {
  checkMessage(m);
  const folder = dir || path.join(apiCache.getAppData().dataPath, 'cms-outbox');
  await fs.mkdir(folder, { recursive: true });
  const at = new Date().toISOString().replace(/[:.]/g, '-');
  await fs.writeFile(path.join(folder, `${at}-${crypto.randomBytes(3).toString('hex')}.json`), JSON.stringify({ at: new Date().toISOString(), ...m }, null, 2));
};

/**
 * A mail that didn't go out. message: what the page may show; detail: what the mail server said (the log, the Runs of a
 * flow, editors).
 */
export class MailError extends Error {
  readonly status = 500;
  readonly code = 'mail_failed';
  constructor(readonly detail: string) {
    super('The mail could not be sent. Try again later.');
  }
}

// A mail goes out while the page waits for it: there is no queue that could fill up, and nothing is sent again by
// itself. So many at the same time (in one process), and so long each: what is more is refused at once.
const AT_ONCE = 20;
const WAIT_MS = 30000;
let sending = 0;
/** those of siteMail(): they do it themselves */
const theirs = new WeakSet<SendMail>();
/** sends now, or says at once that it didn't work (MailError) */
export const sendNow = async (send: SendMail, m: MailMessage): Promise<void> => {
  if (theirs.has(send)) return send(m);
  if (sending >= AT_ONCE) throw new MailError(`${AT_ONCE} mails are being sent already`);
  sending++;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([send(m), new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error(`no answer in ${WAIT_MS / 1000} seconds`)), WAIT_MS)))]);
  } catch (e: any) {
    if (e instanceof MailError) throw e;
    throw new MailError(String(e?.message || e).slice(0, 500));
  } finally {
    clearTimeout(timer);
    sending--;
  }
};

/** the mail of CMS_MAIL (CMS_MAIL:<app>), read when a message is sent */
const envSmtp = () => smtpMail(appEnv('CMS_MAIL') || '', appEnv('CMS_MAIL_FROM'));
const envMail: SendMail = async (m) => {
  const url = appEnv('CMS_MAIL');
  if (!url) throw new Error('No mail: CMS_MAIL is not set.');
  await (url === 'outbox' ? outboxMail() : envSmtp())(m);
};
let own: SendMail | undefined;
/** the app's own way (CmsApi({ mail })) */
export const setSiteMail = (fn: SendMail | undefined) => {
  own = fn && (async (m) => {
    // (the same checks as for ours: a line break or a second address in a value)
    checkMessage(m);
    await sendNow(fn, { ...m, subject: m.subject.replace(/[\r\n]+/g, ' ') });
  });
  if (own) theirs.add(own);
};
const sendEnv: SendMail = (m) => sendNow(envMail, m);
theirs.add(sendEnv);
/** how this site sends mail now: the app's, or CMS_MAIL; none: undefined. It sends while you wait, or throws a MailError. */
export const siteMail = (): SendMail | undefined => own || (appEnv('CMS_MAIL') ? sendEnv : undefined);

/** does the mail of the site work now (as far as it can be asked without sending one)? MailError if not */
export const checkSiteMail = async () => {
  const url = appEnv('CMS_MAIL');
  if (own || !url || url === 'outbox') return;
  await sendNow(() => envSmtp().check(), { to: [], subject: '' });
};
