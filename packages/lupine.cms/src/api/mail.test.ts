// The mail of a site: the message (UTF-8 headers, base64 parts), the SMTP client against a small server here (EHLO, AUTH
// PLAIN or LOGIN, the envelope, the data, an error of the server), the outbox of development, CMS_MAIL:<app>.
import test from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { apiCache } from 'lupine.api';
import { appEnv, checkMessage, checkSiteMail, MailError, mimeOf, outboxMail, sendNow, setSiteMail, siteMail, smtpMail } from './mail';

const part = (mime: string, type: string) => {
  const at = mime.indexOf(`Content-Type: ${type}`);
  const body = mime.slice(mime.indexOf('\r\n\r\n', at) + 4).split(/\r\n(--|\r\n)/)[0];
  return Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8');
};

test('mail: the message', () => {
  const m = mimeOf({ to: ['a@example.com', 'b@example.com'], subject: '123456 是你的验证码', text: 'Hi\n.\nthe end', replyTo: 'c@example.com' }, '小店 <shop@example.com>', new Date('2026-12-18T10:00:00Z'));
  assert.match(m, /^From: =\?UTF-8\?B\?5bCP5bqX\?= <shop@example\.com>\r\n/);
  assert.match(m, /\r\nTo: a@example\.com, b@example\.com\r\n/);
  assert.match(m, /\r\nReply-To: c@example\.com\r\n/);
  assert.match(m, /\r\nSubject: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=\r\n/);
  assert.match(m, /\r\nDate: Fri, 18 Dec 2026 10:00:00 \+0000\r\n/);
  assert.match(m, /\r\nMessage-ID: <[0-9a-f]+@example\.com>\r\n/);
  assert.strictEqual(part(m, 'text/plain'), 'Hi\n.\nthe end');
  // no line starts with a dot (SMTP would take it for the end)
  assert.ok(!m.split('\r\n').some((l) => l.startsWith('.')));
  const both = mimeOf({ to: ['a@example.com'], subject: 'Plain', text: 'text', html: '<b>html</b>' }, 'shop@example.com');
  assert.match(both, /Content-Type: multipart\/alternative; boundary="=_[0-9a-f]+"/);
  assert.match(both, /\r\nSubject: Plain\r\n/);
  assert.strictEqual(part(both, 'text/plain'), 'text');
  assert.strictEqual(part(both, 'text/html'), '<b>html</b>');
});

/** an SMTP server that takes what it is sent (auth: PLAIN or LOGIN; fail: an answer to RCPT TO) */
const fakeSmtp = async (o: { auth: 'PLAIN' | 'LOGIN'; failRcpt?: boolean }) => {
  const got: { lines: string[]; data: string; user?: string; pass?: string }[] = [];
  const server = net.createServer((s) => {
    const one = { lines: [] as string[], data: '', user: undefined as string | undefined, pass: undefined as string | undefined };
    got.push(one);
    let buf = '';
    let inData = false;
    let login = 0;
    s.write('220 fake ESMTP\r\n');
    s.on('data', (d) => {
      buf += d.toString('utf8');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            s.write('250 queued\r\n');
          } else one.data += line + '\r\n';
          continue;
        }
        one.lines.push(line);
        if (login === 1) {
          one.user = Buffer.from(line, 'base64').toString();
          login = 2;
          s.write('334 UGFzc3dvcmQ6\r\n');
        } else if (login === 2) {
          one.pass = Buffer.from(line, 'base64').toString();
          login = 0;
          s.write('235 ok\r\n');
        } else if (/^EHLO /.test(line)) s.write(`250-fake\r\n250-AUTH ${o.auth}\r\n250 8BITMIME\r\n`);
        else if (/^AUTH PLAIN /.test(line)) {
          const [, u, p] = Buffer.from(line.slice(11), 'base64').toString().split('\0');
          Object.assign(one, { user: u, pass: p });
          s.write('235 ok\r\n');
        } else if (line === 'AUTH LOGIN') {
          login = 1;
          s.write('334 VXNlcm5hbWU6\r\n');
        } else if (/^MAIL FROM:/.test(line)) s.write('250 ok\r\n');
        else if (/^RCPT TO:/.test(line)) s.write(o.failRcpt ? '550 no such user\r\n' : '250 ok\r\n');
        else if (line === 'DATA') {
          inData = true;
          s.write('354 go on\r\n');
        } else if (line === 'QUIT') {
          s.write('221 bye\r\n');
          s.end();
        } else s.write('502 what\r\n');
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { got, port: (server.address() as net.AddressInfo).port, close: () => new Promise((r) => server.close(r)) };
};

test('mail: a line break in a header is refused (no headers of a form\'s value)', () => {
  const evil = 'x\r\nBcc: spam@example.net <ok@example.com>';
  assert.throws(() => checkMessage({ to: ['a@example.com'], subject: 's', text: 't', replyTo: evil }), /Reply-To: a line break/);
  assert.throws(() => checkMessage({ to: [evil], subject: 's', text: 't' }), /To: a line break/);
  assert.throws(() => mimeOf({ to: ['a@example.com'], subject: 's', text: 't', replyTo: evil }, 'shop@example.com'), /line break/);
  assert.throws(() => mimeOf({ to: ['a@example.com'], subject: 's', text: 't' }, 'shop@example.com\r\nBcc: spam@example.net'), /From: a line break/);
  checkMessage({ to: ['Ann <a@example.com>'], subject: 'line\nbreak in the subject is made one line', text: 't', replyTo: 'b@example.com' });
});

test('mail: attachments', () => {
  const content = Buffer.from(Array.from({ length: 300 }, (_, i) => i % 256));
  const m = mimeOf({ to: ['a@example.com'], subject: 'S', text: 'text', html: '<b>html</b>', attachments: [{ name: 'a "b".gz', content, type: 'application/gzip' }, { name: '备份.txt', content: Buffer.from('x') }] }, 'shop@example.com');
  assert.match(m, /Content-Type: multipart\/mixed; boundary=/);
  assert.match(m, /Content-Type: multipart\/alternative; boundary=/);
  assert.match(m, /Content-Disposition: attachment; filename="a _b_\.gz"/);
  assert.match(m, /filename\*=UTF-8''%E5%A4%87%E4%BB%BD\.txt/);
  assert.strictEqual(part(m, 'text/html'), '<b>html</b>');
  const at = m.indexOf('Content-Type: application/gzip');
  assert.deepStrictEqual(Buffer.from(m.slice(m.indexOf('\r\n\r\n', at) + 4).split('\r\n--')[0], 'base64'), content);
  assert.throws(() => mimeOf({ to: ['a@example.com'], subject: 'S', attachments: [{ name: 'a', content, type: 'x/y\r\nBcc: b@example.com' }] }, 'shop@example.com'), /line break/);
});

test('mail: now or an error at once: a server that says nothing, too many at the same time, the check', async () => {
  // a server that never answers
  const dead = net.createServer(() => {});
  await new Promise<void>((r) => dead.listen(0, '127.0.0.1', r));
  const port = (dead.address() as net.AddressInfo).port;
  const t = Date.now();
  await assert.rejects(smtpMail(`smtp://127.0.0.1:${port}`, 'shop@example.com', { timeout: 200 })({ to: ['a@example.com'], subject: 'S' }), /too long/);
  assert.ok(Date.now() - t < 2000);
  dead.close();

  let go = () => {};
  const wait = new Promise<void>((r) => (go = r));
  const m = { to: ['a@example.com'], subject: 'S' };
  const slow = Array.from({ length: 20 }, () => sendNow(() => wait, m));
  await assert.rejects(sendNow(async () => {}, m), (e: any) => e instanceof MailError && e.code === 'mail_failed' && /already/.test(e.detail));
  go();
  await Promise.all(slow);
  await sendNow(async () => {}, m);

  // the check signs in and sends nothing
  const s = await fakeSmtp({ auth: 'PLAIN' });
  try {
    await smtpMail(`smtp://u:p@127.0.0.1:${s.port}`, 'shop@example.com').check();
    assert.deepStrictEqual(s.got[0].lines.map((l) => l.split(' ')[0]), ['EHLO', 'AUTH', 'MAIL', 'QUIT']);
  } finally {
    await s.close();
  }
  process.env.CMS_MAIL = 'smtp://127.0.0.1:9';
  process.env.CMS_MAIL_FROM = 'shop@example.com';
  try {
    await assert.rejects(checkSiteMail(), (e: any) => e.code === 'mail_failed');
    await assert.rejects(siteMail()!(m), (e: any) => e.code === 'mail_failed' && !/127/.test(e.message) && /127/.test(e.detail));
  } finally {
    delete process.env.CMS_MAIL;
    delete process.env.CMS_MAIL_FROM;
  }
  await checkSiteMail();
});

test('mail: SMTP', async () => {
  for (const auth of ['PLAIN', 'LOGIN'] as const) {
    const s = await fakeSmtp({ auth });
    try {
      // a password with @ and : in it
      await smtpMail(`smtp://shop%40example.com:p%40ss%3Aword@127.0.0.1:${s.port}`, 'Shop <shop@example.com>')({ to: ['Ann <ann@example.com>', 'bo@example.com'], subject: 'Hello', text: 'Line 1\n.\nLine 3' });
      const c = s.got[0];
      assert.strictEqual(c.user, 'shop@example.com');
      assert.strictEqual(c.pass, 'p@ss:word');
      assert.deepStrictEqual(c.lines.filter((l) => /^(MAIL|RCPT|DATA|QUIT)/.test(l)), ['MAIL FROM:<shop@example.com>', 'RCPT TO:<ann@example.com>', 'RCPT TO:<bo@example.com>', 'DATA', 'QUIT']);
      assert.match(c.data, /\r\nSubject: Hello\r\n/);
      assert.strictEqual(part(c.data, 'text/plain'), 'Line 1\n.\nLine 3');
    } finally {
      await s.close();
    }
  }
  // the server says no: the error has its answer
  const bad = await fakeSmtp({ auth: 'PLAIN', failRcpt: true });
  try {
    await assert.rejects(smtpMail(`smtp://127.0.0.1:${bad.port}`, 'shop@example.com')({ to: ['x@example.com'], subject: 'S', text: 't' }), /550 no such user/);
  } finally {
    await bad.close();
  }
  // nothing there
  await assert.rejects(smtpMail('smtp://127.0.0.1:9', 'shop@example.com')({ to: ['x@example.com'], subject: 'S', text: 't' }));
  // not addresses; no sender
  await assert.rejects(smtpMail('smtp://127.0.0.1:9', 'shop@example.com')({ to: ['not an address'], subject: 'S' }), /Not mail addresses/);
  assert.throws(() => smtpMail('smtp://127.0.0.1:9'), /CMS_MAIL_FROM/);
  assert.throws(() => smtpMail('http://example.com'), /smtp:\/\/ or smtps:\/\//);
});

test('mail: the outbox, CMS_MAIL of an app', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-mail-'));
  const before = { ...process.env };
  t.after(async () => {
    for (const k of ['CMS_MAIL', 'CMS_MAIL:shop', 'CMS_MAIL:other']) if (before[k] === undefined) delete process.env[k];
    apiCache.set(apiCache.KEYS.APP_DATA, undefined as any);
    setSiteMail(undefined);
    await fs.rm(dir, { recursive: true, force: true });
  });
  apiCache.set(apiCache.KEYS.APP_DATA, { appName: 'shop', dataPath: dir } as any);
  delete process.env.CMS_MAIL;
  assert.strictEqual(siteMail(), undefined);
  process.env['CMS_MAIL:other'] = 'smtp://127.0.0.1:9';
  assert.strictEqual(siteMail(), undefined);
  process.env['CMS_MAIL:shop'] = 'outbox';
  assert.strictEqual(appEnv('CMS_MAIL'), 'outbox');
  await siteMail()!({ to: ['ann@example.com'], subject: 'Your code', text: '123456' });
  const files = await fs.readdir(path.join(dir, 'cms-outbox'));
  assert.strictEqual(files.length, 1);
  const m = JSON.parse(await fs.readFile(path.join(dir, 'cms-outbox', files[0]), 'utf8'));
  assert.deepStrictEqual([m.to, m.subject, m.text], [['ann@example.com'], 'Your code', '123456']);
  // the app's own comes first
  let own = 0;
  setSiteMail(async () => void own++);
  await siteMail()!({ to: ['ann@example.com'], subject: 'S' });
  assert.strictEqual(own, 1);
  await outboxMail(path.join(dir, 'other'))({ to: ['bo@example.com'], subject: 'S' });
  assert.strictEqual((await fs.readdir(path.join(dir, 'other'))).length, 1);
});
