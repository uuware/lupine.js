// The mail of a site (codes to reset a password, the step mail.send): the app's own (CmsApi({ mail })), else CMS_MAIL of
// the .env (CMS_MAIL:<app> for one app of a server):
//   smtps://user:password@smtp.example.com:465   (TLS from the start)
//   smtp://user:password@smtp.example.com:587    (STARTTLS; a password is never sent without it, but to this computer)
//   outbox                                       (no mail: each one is a file in <data>/cms-outbox, for development)
// CMS_MAIL_FROM: the sender ("Shop <noreply@example.com>"; default: the user of the address). A user or a password with
// @ : / in it is written with %40 %3A %2F.
// The SMTP client is small: EHLO, STARTTLS, AUTH PLAIN or LOGIN, one message in UTF-8 (base64), text and/or html.

import crypto from 'crypto';
import { promises as fs } from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import tls from 'tls';
import { apiCache } from 'lupine.api';
import type { MailMessage } from './flows';

export type SendMail = (m: MailMessage) => Promise<void>;

/** a setting of the .env for this app: KEY:<app> before KEY */
export const appEnv = (key: string): string | undefined => {
  let app = '';
  try {
    app = apiCache.getAppData()?.appName || '';
  } catch {} // no app (tests)
  return (app && process.env[`${key}:${app}`]) || process.env[key] || undefined;
};

const ADDRESS = /^[^\s@<>",;:()[\]\\]+@[^\s@<>",;:()[\]\\]+\.[^\s@<>",;:()[\]\\]+$/;
/** one address: a@b.c, or "Name <a@b.c>" (a name with a comma in quotes): nothing that is read as two */
export const isAddress = (s: string) => {
  if (!/[<>]/.test(s)) return ADDRESS.test(s.trim());
  const m = /^\s*(?:"[^"]*"|[^<>",;]*)\s*<([^<>]+)>\s*$/.exec(s);
  return !!m && ADDRESS.test(m[1].trim());
};
/** the address in "Name <a@b.c>" or "a@b.c" */
export const addressOf = (s: string) => (/<([^<>]+)>\s*$/.exec(s)?.[1] || s).trim();

const encodeWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
const encodeName = (s: string) => {
  const m = /^\s*"?([^"<]*?)"?\s*<([^<>]+)>\s*$/.exec(s);
  return m && m[1] ? `${encodeWord(m[1])} <${m[2]}>` : s.trim();
};
const base64Lines = (s: string) => (Buffer.from(s, 'utf8').toString('base64').match(/.{1,76}/g) || []).join('\r\n');

/** the message as it is sent (lines end with CRLF; base64 parts never start with a dot) */
export const mimeOf = (m: MailMessage, from: string, at = new Date()) => {
  const host = addressOf(from).split('@')[1] || 'localhost';
  const head = [
    `From: ${oneLine('From', encodeName(from))}`,
    `To: ${m.to.map((x) => oneLine('To', x)).join(', ')}`,
    ...(m.replyTo ? [`Reply-To: ${oneLine('Reply-To', m.replyTo)}`] : []),
    `Subject: ${encodeWord(m.subject.replace(/[\r\n]+/g, ' '))}`,
    `Date: ${at.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomBytes(12).toString('hex')}@${host}>`,
    'MIME-Version: 1.0',
  ];
  const part = (type: string, body: string) => [`Content-Type: ${type}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '', base64Lines(body)];
  if (m.html && m.text) {
    const b = `=_${crypto.randomBytes(10).toString('hex')}`;
    return [...head, `Content-Type: multipart/alternative; boundary="${b}"`, '', `--${b}`, ...part('text/plain', m.text), `--${b}`, ...part('text/html', m.html), `--${b}--`, ''].join('\r\n');
  }
  return [...head, ...part(m.html ? 'text/html' : 'text/plain', m.html || m.text || ''), ''].join('\r\n');
};

/**
 * A line break in a value of a header (an address from a form: "x\r\nBcc: …") would add headers of its own: more
 * receivers (the site's mail as a relay for spam), another sender, another body. Such a value is refused.
 */
const oneLine = (what: string, v: string) => {
  if (/[\r\n\0]/.test(v)) throw new Error(`${what}: a line break in a header of the mail`);
  return v;
};

export const checkMessage = (m: MailMessage) => {
  m.to.forEach((x) => oneLine('To', x));
  if (m.replyTo) oneLine('Reply-To', m.replyTo);
  if (!m.to.length || m.to.some((x) => !isAddress(x))) throw new Error(`Not mail addresses: ${m.to.join(', ')}`);
  if (m.replyTo && !isAddress(m.replyTo)) throw new Error(`Not a mail address: ${m.replyTo}`);
};

/** sends by SMTP: url smtp(s)://user:password@host:port, from "Name <a@b.c>" */
export const smtpMail = (url: string, from?: string): SendMail => {
  const u = new URL(url);
  const secure = u.protocol === 'smtps:';
  if (!secure && u.protocol !== 'smtp:') throw new Error(`CMS_MAIL: smtp:// or smtps://, not ${u.protocol}`);
  const host = u.hostname;
  const port = Number(u.port) || (secure ? 465 : 587);
  const user = decodeURIComponent(u.username);
  const pass = decodeURIComponent(u.password);
  const sender = from || user;
  if (!ADDRESS.test(addressOf(sender))) throw new Error('CMS_MAIL_FROM: the sender\'s address is missing.');
  const local = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  return async (m) => {
    checkMessage(m);
    let socket: net.Socket = secure ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
    let buffer = '';
    let waiting: ((line: string) => void) | null = null;
    let failure: Error | null = null;
    const lines: string[] = [];
    const listen = (s: net.Socket) => {
      s.setEncoding('utf8');
      s.setTimeout(20000, () => s.destroy(new Error('SMTP: no answer')));
      s.on('data', (d: string) => {
        buffer += d;
        let i;
        while ((i = buffer.indexOf('\n')) >= 0) {
          lines.push(buffer.slice(0, i).replace(/\r$/, ''));
          buffer = buffer.slice(i + 1);
        }
        if (waiting && lines.length) waiting('');
      });
      s.on('error', (e) => {
        failure = e;
        waiting?.('');
      });
      s.on('close', () => {
        failure = failure || new Error('SMTP: the server closed the connection');
        waiting?.('');
      });
    };
    listen(socket);
    /** one reply (its lines until "250 "), checked against what is wanted */
    const reply = async (want: number[]): Promise<string[]> => {
      const got: string[] = [];
      for (;;) {
        while (!lines.length) {
          if (failure) throw failure;
          await new Promise<string>((r) => (waiting = r));
          waiting = null;
        }
        const line = lines.shift()!;
        got.push(line);
        if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) break;
      }
      const code = Number(got[got.length - 1].slice(0, 3));
      if (!want.includes(code)) throw new Error(`SMTP ${got.join(' / ')}`);
      return got;
    };
    const send = (s: string, want: number[]) => {
      socket.write(s + '\r\n');
      return reply(want);
    };
    try {
      await reply([220]);
      const name = os.hostname().replace(/[^a-z0-9.-]/gi, '') || 'localhost';
      let ext = await send(`EHLO ${name}`, [250]);
      if (!secure) {
        if (ext.some((l) => /^250[ -]STARTTLS/i.test(l))) {
          await send('STARTTLS', [220]);
          socket.removeAllListeners('data').removeAllListeners('error').removeAllListeners('close');
          socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
            const t = tls.connect({ socket, servername: host }, () => resolve(t));
            t.once('error', reject);
          });
          lines.length = 0;
          buffer = '';
          listen(socket);
          ext = await send(`EHLO ${name}`, [250]);
        } else if (user && !local) throw new Error('SMTP: the server offers no STARTTLS; the password is not sent in the clear (use smtps://).');
      }
      if (user) {
        const auth = ext.find((l) => /^250[ -]AUTH /i.test(l)) || '';
        if (/\bPLAIN\b/i.test(auth) || !/\bLOGIN\b/i.test(auth)) await send(`AUTH PLAIN ${Buffer.from(`\0${user}\0${pass}`).toString('base64')}`, [235]);
        else {
          await send('AUTH LOGIN', [334]);
          await send(Buffer.from(user).toString('base64'), [334]);
          await send(Buffer.from(pass).toString('base64'), [235]);
        }
      }
      await send(`MAIL FROM:<${addressOf(sender)}>`, [250]);
      for (const to of m.to) await send(`RCPT TO:<${addressOf(to)}>`, [250, 251]);
      await send('DATA', [354]);
      await send(`${mimeOf(m, sender)}\r\n.`, [250]);
      await send('QUIT', [221]).catch(() => []);
    } finally {
      socket.destroy();
    }
  };
};

/** no mail: each message is a file of <data>/cms-outbox (development; the tests read them) */
export const outboxMail = (dir?: string): SendMail => async (m) => {
  checkMessage(m);
  const folder = dir || path.join(apiCache.getAppData().dataPath, 'cms-outbox');
  await fs.mkdir(folder, { recursive: true });
  const at = new Date().toISOString().replace(/[:.]/g, '-');
  await fs.writeFile(path.join(folder, `${at}-${crypto.randomBytes(3).toString('hex')}.json`), JSON.stringify({ at: new Date().toISOString(), ...m }, null, 2));
};

/** the mail of CMS_MAIL (CMS_MAIL:<app>), read when a message is sent */
const envMail: SendMail = async (m) => {
  const url = appEnv('CMS_MAIL') || '';
  if (!url) throw new Error('No mail: CMS_MAIL is not set.');
  return (url === 'outbox' ? outboxMail() : smtpMail(url, appEnv('CMS_MAIL_FROM')))(m);
};
let own: SendMail | undefined;
/** the app's own way (CmsApi({ mail })) */
export const setSiteMail = (fn: SendMail | undefined) =>
  void (own = fn
    ? async (m) => {
        // (the same checks as for ours: a line break or a second address in a value)
        checkMessage(m);
        await fn({ ...m, subject: m.subject.replace(/[\r\n]+/g, ' ') });
      }
    : undefined);
/** how this site sends mail now: the app's, or CMS_MAIL; none: undefined */
export const siteMail = (): SendMail | undefined => own || (appEnv('CMS_MAIL') ? envMail : undefined);
