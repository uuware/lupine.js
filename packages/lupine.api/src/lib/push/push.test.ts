import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import crypto from 'crypto';
import http from 'http';
import http2 from 'http2';
import { apnsSender, fcmSender, harmonyPushSender } from './index';

const parts = (jwt: string) => {
  const [h, p, s] = jwt.split('.');
  return { header: JSON.parse(Buffer.from(h, 'base64url').toString()), payload: JSON.parse(Buffer.from(p, 'base64url').toString()), text: `${h}.${p}`, sig: Buffer.from(s, 'base64url') };
};

const listen = async (server: http.Server | http2.Http2Server) => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return `http://127.0.0.1:${(server.address() as any).port}`;
};

describe('push', () => {
  it('APNs: HTTP/2, a token signed with the .p8 key (ES256), gone tokens', async () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const seen: any[] = [];
    const server = http2.createServer();
    server.on('stream', (stream, headers) => {
      let body = '';
      stream.on('data', (c) => (body += c));
      stream.on('end', () => {
        seen.push({ headers, body: JSON.parse(body) });
        const gone = String(headers[':path']).endsWith('/gone-token-0000000000');
        stream.respond({ ':status': gone ? 410 : 200, 'content-type': 'application/json' });
        stream.end(gone ? JSON.stringify({ reason: 'Unregistered' }) : '');
      });
    });
    const host = await listen(server);
    const apns = apnsSender({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), keyId: 'KEY1234567', teamId: 'TEAM123456', topic: 'com.example.app', host });
    try {
      assert.deepEqual(await apns.send('a'.repeat(64), { title: 'Paid', body: 'Order A1', data: { link: '/o/A1' }, badge: 2 }), { ok: true });
      const r = seen[0];
      assert.equal(r.headers[':path'], '/3/device/' + 'a'.repeat(64));
      assert.equal(r.headers['apns-topic'], 'com.example.app');
      assert.equal(r.headers['apns-push-type'], 'alert');
      assert.deepEqual(r.body, { aps: { alert: { title: 'Paid', body: 'Order A1' }, sound: 'default', badge: 2 }, link: '/o/A1', lupine: '{"link":"/o/A1"}' });
      const t = parts(String(r.headers.authorization).replace(/^bearer /, ''));
      assert.deepEqual([t.header.alg, t.header.kid, t.payload.iss], ['ES256', 'KEY1234567', 'TEAM123456']);
      assert.ok(crypto.verify('sha256', Buffer.from(t.text), { key: publicKey, dsaEncoding: 'ieee-p1363' }, t.sig));
      // the same session, the same token
      const r2 = await apns.send('gone-token-0000000000', { title: 'x' });
      assert.deepEqual([r2.ok, r2.gone], [false, true]);
      assert.equal(seen[1].headers.authorization, seen[0].headers.authorization);
    } finally {
      apns.close?.();
      server.close();
    }
  });

  it('FCM: a service account gives the access token (RS256 assertion), unregistered tokens', async () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const seen: any[] = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        seen.push({ url: req.url, headers: req.headers, body });
        res.setHeader('content-type', 'application/json');
        if (req.url === '/token') {
          const a = parts(new URLSearchParams(body).get('assertion')!);
          const ok = crypto.verify('RSA-SHA256', Buffer.from(a.text), publicKey, a.sig) && a.payload.scope === 'https://www.googleapis.com/auth/firebase.messaging';
          res.statusCode = ok ? 200 : 400;
          return res.end(JSON.stringify(ok ? { access_token: 'ya29.test', expires_in: 3600 } : { error: 'invalid_grant' }));
        }
        const msg = JSON.parse(body).message;
        if (msg.token === 'old') {
          res.statusCode = 404;
          return res.end(JSON.stringify({ error: { status: 'NOT_FOUND', message: 'Requested entity was not found.', details: [{ errorCode: 'UNREGISTERED' }] } }));
        }
        res.end(JSON.stringify({ name: 'projects/p1/messages/1' }));
      });
    });
    const base = await listen(server);
    const sa = JSON.stringify({ project_id: 'p1', client_email: 'push@p1.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() });
    const fcm = fcmSender({ serviceAccount: sa, tokenUrl: base + '/token', api: base });
    try {
      assert.deepEqual(await fcm.send('tok-1', { title: 'Hi', data: { link: '/a', n: 2 } }), { ok: true });
      const sent = seen.find((x) => x.url === '/v1/projects/p1/messages:send');
      assert.equal(sent.headers.authorization, 'Bearer ya29.test');
      const m = JSON.parse(sent.body).message;
      assert.deepEqual([m.token, m.notification, m.data], ['tok-1', { title: 'Hi' }, { link: '/a', n: '2', 'lupine.notification': 'push\n{"link":"/a","n":2}' }]);
      const r = await fcm.send('old', { title: 'Hi' });
      assert.deepEqual([r.ok, r.gone], [false, true]);
      assert.equal(seen.filter((x) => x.url === '/token').length, 1, 'the access token is kept');
    } finally {
      server.close();
    }
  });

  it('HarmonyOS Push Kit: the JWT of the service account (PS256) is the key, invalid tokens', async () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const seen: any[] = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        seen.push({ url: req.url, headers: req.headers, body: JSON.parse(body) });
        res.setHeader('content-type', 'application/json');
        const bad = JSON.parse(body).target.token[0] === 'old';
        res.end(JSON.stringify(bad ? { code: '80300007', msg: 'All the tokens are invalid' } : { code: '80000000', msg: 'Success', requestId: '1' }));
      });
    });
    const api = await listen(server);
    const sa = JSON.stringify({ project_id: '101', key_id: 'kid-1', sub_account: '1000001', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() });
    const hm = harmonyPushSender({ serviceAccount: sa, api, test: true });
    try {
      assert.deepEqual(await hm.send('tok-h', { title: 'Hi', body: 'There', data: { link: '/x' } }), { ok: true });
      const r = seen[0];
      assert.equal(r.url, '/v3/101/messages:send');
      assert.equal(r.headers['push-type'], '0');
      const t = parts(String(r.headers.authorization).replace(/^Bearer /, ''));
      assert.deepEqual([t.header.alg, t.header.kid, t.payload.iss, t.payload.exp - t.payload.iat], ['PS256', 'kid-1', '1000001', 3600]);
      assert.ok(crypto.verify('sha256', Buffer.from(t.text), { key: publicKey, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, t.sig));
      assert.deepEqual(r.body.target, { token: ['tok-h'] });
      assert.deepEqual(r.body.pushOptions, { testMessage: true });
      assert.deepEqual(r.body.payload.notification.clickAction, { actionType: 0, data: { link: '/x', lupineNotification: 'push', lupineData: '{"link":"/x"}' } });
      const r2 = await hm.send('old', { title: 'x' });
      assert.deepEqual([r2.ok, r2.gone], [false, true]);
    } finally {
      server.close();
    }
  });
});
