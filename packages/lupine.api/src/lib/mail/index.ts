// Sending a mail by SMTP, without a package: import { smtpMail } from 'lupine.api/mail';
//
//   const send = smtpMail('smtps://user:password@smtp.example.com:465', 'Shop <noreply@example.com>');
//   await send({ to: ['ann@example.com'], subject: 'Hello', text: 'Hi', attachments: [{ name: 'a.txt', content }] });
//
//   smtps://…:465   TLS from the start
//   smtp://…:587    STARTTLS; a password is never sent without it, but to this computer
// A user or a password with @ : / in it is written with %40 %3A %2F. The mail goes out while the caller waits: when the
// promise resolves the server has taken it, else it throws what the server said. Nothing is queued or tried again.
// The client is small: EHLO, STARTTLS, AUTH PLAIN or LOGIN, one message in UTF-8 (base64): text and/or html, attachments.

import crypto from 'crypto';
import net from 'net';
import os from 'os';
import tls from 'tls';

export interface MailMessage {
  to: string[];
  subject: string;
  text?: string;
  html?: string;
  replyTo?: string;
  attachments?: { name: string; content: Buffer; type?: string }[];
}
export type SendMail = (m: MailMessage) => Promise<void>;
/** sends by SMTP; check(): signs in and names the sender, sends nothing (does the mail work now?) */
export type SmtpMail = SendMail & { check: () => Promise<void> };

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
const base64Lines = (s: string | Buffer) => ((typeof s === 'string' ? Buffer.from(s, 'utf8') : s).toString('base64').match(/.{1,76}/g) || []).join('\r\n');

const fileName = (s: string) => {
  const name = s.replace(/[\r\n\0"\\/]+/g, '_');
  return /^[\x20-\x7e]*$/.test(name) ? `filename="${name}"` : `filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`;
};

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
  const multipart = (type: string, parts: string[][]) => {
    const b = `=_${crypto.randomBytes(10).toString('hex')}`;
    return [`Content-Type: multipart/${type}; boundary="${b}"`, '', ...parts.flatMap((p) => [`--${b}`, ...p]), `--${b}--`];
  };
  const body = m.html && m.text ? multipart('alternative', [part('text/plain', m.text), part('text/html', m.html)]) : part(m.html ? 'text/html' : 'text/plain', m.html || m.text || '');
  const files = (m.attachments || []).map((a) => [
    `Content-Type: ${oneLine('attachment', a.type || 'application/octet-stream')}`,
    `Content-Disposition: attachment; ${fileName(a.name)}`,
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(a.content),
  ]);
  return [...head, ...(files.length ? multipart('mixed', [body, ...files]) : body), ''].join('\r\n');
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

/**
 * Sends by SMTP: url smtp(s)://user:password@host:port, from "Name <a@b.c>" (default: the user). It gives up after
 * timeout ms (30 s; with attachments 10 minutes), so that who waits for it isn't left waiting.
 */
export const smtpMail = (url: string, from?: string, o: { timeout?: number } = {}): SmtpMail => {
  const u = new URL(url);
  const secure = u.protocol === 'smtps:';
  if (!secure && u.protocol !== 'smtp:') throw new Error(`The address of the mail server: smtp:// or smtps://, not ${u.protocol}`);
  const host = u.hostname;
  const port = Number(u.port) || (secure ? 465 : 587);
  const user = decodeURIComponent(u.username);
  const pass = decodeURIComponent(u.password);
  const sender = from || user;
  if (!ADDRESS.test(addressOf(sender))) throw new Error("The sender's address is missing (CMS_MAIL_FROM).");
  const local = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  const run = async (m: MailMessage | null) => {
    if (m) checkMessage(m);
    const large = !!m?.attachments?.length;
    let socket: net.Socket = secure ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
    let buffer = '';
    let waiting: ((line: string) => void) | null = null;
    let failure: Error | null = null;
    const lines: string[] = [];
    const listen = (s: net.Socket) => {
      s.setEncoding('utf8');
      s.setTimeout(large ? 120000 : 20000, () => s.destroy(new Error('SMTP: no answer')));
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
    const deadline = setTimeout(() => {
      failure = failure || new Error('SMTP: it took too long');
      socket.destroy();
      waiting?.('');
    }, o.timeout ?? (large ? 600000 : 30000));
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
            t.once('close', () => reject(failure || new Error('SMTP: the server closed the connection')));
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
      if (!m) {
        await send('QUIT', [221]).catch(() => []);
        return;
      }
      for (const to of m.to) await send(`RCPT TO:<${addressOf(to)}>`, [250, 251]);
      await send('DATA', [354]);
      await send(`${mimeOf(m, sender)}\r\n.`, [250]);
      await send('QUIT', [221]).catch(() => []);
    } finally {
      clearTimeout(deadline);
      socket.destroy();
    }
  };
  return Object.assign((m: MailMessage) => run(m), { check: () => run(null) });
};
