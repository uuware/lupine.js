// Push notifications to apps: Apple (APNs, HTTP/2 with a .p8 key), Android (Firebase Cloud Messaging, HTTP v1 with a
// service account) and HarmonyOS (Push Kit, REST v3 with a service account). Only node's http2 and crypto: no SDK.
// Import it from 'lupine.api/push': a server that doesn't push doesn't bundle it.
//
//   const apns = apnsSender({ key: fs.readFileSync('AuthKey_ABC123.p8', 'utf8'), keyId: 'ABC123', teamId: 'TEAM123456', topic: 'com.example.app' });
//   const r = await apns.send(deviceToken, { title: 'Order paid', body: 'Order A1B2', data: { link: '/o/A1B2' } });
//   if (r.gone) forgetTheToken();

import crypto from 'crypto';
import http2 from 'http2';
import * as fs from 'fs';

// A tapped notification reaches the app's onNotification (lupine.native.core) as { id: 'push', data } on each platform:
// the data goes, as JSON, where lupine native reads that of its own notifications (APNs: userInfo.lupine, FCM: the
// extra lupine.notification, Push Kit: the parameters lupineNotification and lupineData of the Want).
const tapText = (data?: Record<string, unknown>) => JSON.stringify(data || {});

export type PushMessage = {
  title: string;
  body?: string;
  /** small values the app gets when the notification is tapped (onNotification: data) */
  data?: Record<string, string | number | boolean>;
  /** the number on the app's icon (iOS, HarmonyOS) */
  badge?: number;
  /** collapses older ones of the same key (APNs apns-collapse-id, FCM collapse_key) */
  collapse?: string;
};

/** ok; gone: the token is no longer the app's (uninstalled, signed out): forget it */
export type PushResult = { ok: boolean; gone?: boolean; error?: string };

export interface PushSender {
  platform: 'ios' | 'android' | 'harmony';
  send(token: string, m: PushMessage): Promise<PushResult>;
  close?(): void;
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');
/** a JSON Web Token signed by sign(the text) */
const jwt = (header: object, payload: object, sign: (text: Buffer) => Buffer) => {
  const text = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  return `${text}.${b64url(sign(Buffer.from(text)))}`;
};

/** a key or a JSON given as its text or as the path of its file */
const textOrFile = (v: string) => (/^\s*[{-]/.test(v) ? v : fs.readFileSync(v, 'utf8'));

// ---- Apple: APNs

export type ApnsOptions = {
  /** the .p8 key (its text or its path) */
  key: string;
  keyId: string;
  teamId: string;
  /** the bundle id of the app */
  topic: string;
  /** builds of Xcode and TestFlight … : sandbox for those run from Xcode */
  sandbox?: boolean;
  /** another server (tests) */
  host?: string;
};

export const apnsSender = (o: ApnsOptions): PushSender => {
  const key = crypto.createPrivateKey(textOrFile(o.key));
  const host = o.host || (o.sandbox ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com');
  let token = '';
  let tokenAt = 0;
  let session: http2.ClientHttp2Session | null = null;
  // a token of 20 to 60 minutes: Apple refuses new ones more often than every 20 minutes
  const bearer = () => {
    if (!token || Date.now() - tokenAt > 40 * 60 * 1000) {
      tokenAt = Date.now();
      token = jwt({ alg: 'ES256', kid: o.keyId }, { iss: o.teamId, iat: Math.floor(tokenAt / 1000) }, (t) => crypto.sign('sha256', t, { key, dsaEncoding: 'ieee-p1363' }));
    }
    return token;
  };
  const connect = () => {
    if (session && !session.closed && !session.destroyed) return session;
    session = http2.connect(host);
    session.on('error', () => (session = null));
    session.on('goaway', () => (session = null));
    session.setTimeout(5 * 60 * 1000, () => session?.close());
    session.unref();
    return session;
  };
  return {
    platform: 'ios',
    send: (deviceToken, m) =>
      new Promise<PushResult>((resolve) => {
        const body = JSON.stringify({
          aps: { alert: { title: m.title, ...(m.body ? { body: m.body } : {}) }, sound: 'default', ...(m.badge !== undefined ? { badge: m.badge } : {}) },
          ...(m.data || {}),
          lupine: tapText(m.data),
        });
        let req: http2.ClientHttp2Stream;
        try {
          req = connect().request({
            ':method': 'POST',
            ':path': `/3/device/${encodeURIComponent(deviceToken)}`,
            authorization: `bearer ${bearer()}`,
            'apns-topic': o.topic,
            'apns-push-type': 'alert',
            'apns-priority': '10',
            ...(m.collapse ? { 'apns-collapse-id': m.collapse.slice(0, 64) } : {}),
            'content-type': 'application/json',
          });
        } catch (e: any) {
          session = null;
          return resolve({ ok: false, error: e?.message || String(e) });
        }
        let status = 0;
        let text = '';
        req.setTimeout(30000, () => req.close(http2.constants.NGHTTP2_CANCEL));
        req.on('response', (h) => (status = Number(h[':status'])));
        req.on('data', (c) => (text += c));
        req.on('error', (e) => resolve({ ok: false, error: e.message }));
        req.on('close', () => {
          if (status === 200) return resolve({ ok: true });
          let reason = '';
          try {
            reason = JSON.parse(text).reason || '';
          } catch {}
          if (reason === 'ExpiredProviderToken') token = '';
          resolve({ ok: false, gone: status === 410 || reason === 'BadDeviceToken' || reason === 'Unregistered' || reason === 'DeviceTokenNotForTopic', error: `${status || 'no answer'} ${reason}`.trim() });
        });
        req.end(body);
      }),
    close: () => session?.close(),
  };
};

// ---- Android: Firebase Cloud Messaging (HTTP v1)

export type FcmOptions = {
  /** the service account of the Firebase project (its JSON or its path): project_id, client_email, private_key */
  serviceAccount: string;
  /** other servers (tests) */
  tokenUrl?: string;
  api?: string;
};

/** an access token of a Google service account (a signed JWT for one), kept until shortly before it ends */
const googleAccess = (sa: { client_email: string; private_key: string }, scope: string, tokenUrl: string) => {
  let access = '';
  let until = 0;
  return async () => {
    if (access && Date.now() < until) return access;
    const now = Math.floor(Date.now() / 1000);
    const assertion = jwt({ alg: 'RS256', typ: 'JWT' }, { iss: sa.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }, (t) => crypto.sign('RSA-SHA256', t, sa.private_key));
    const res = await fetch(tokenUrl, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(30000) });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok || !j.access_token) throw new Error(`Google token: ${res.status} ${j.error_description || j.error || ''}`);
    access = j.access_token;
    until = Date.now() + (Number(j.expires_in) || 3600) * 1000 - 300000;
    return access;
  };
};

export const fcmSender = (o: FcmOptions): PushSender => {
  const sa = JSON.parse(textOrFile(o.serviceAccount));
  const access = googleAccess(sa, 'https://www.googleapis.com/auth/firebase.messaging', o.tokenUrl || 'https://oauth2.googleapis.com/token');
  const url = `${o.api || 'https://fcm.googleapis.com'}/v1/projects/${sa.project_id}/messages:send`;
  return {
    platform: 'android',
    send: async (deviceToken, m) => {
      try {
        const data: Record<string, string> = { ...Object.fromEntries(Object.entries(m.data || {}).map(([k, v]) => [k, String(v)])), 'lupine.notification': `push\n${tapText(m.data)}` };
        const res = await fetch(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${await access()}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: {
              token: deviceToken,
              notification: { title: m.title, ...(m.body ? { body: m.body } : {}) },
              data,
              android: { priority: 'high', ...(m.collapse ? { collapse_key: m.collapse } : {}), notification: { sound: 'default', ...(m.badge !== undefined ? { notification_count: m.badge } : {}) } },
            },
          }),
          signal: AbortSignal.timeout(30000),
        });
        if (res.ok) {
          await res.arrayBuffer();
          return { ok: true };
        }
        const j: any = await res.json().catch(() => ({}));
        const code = (j.error?.details || []).map((d: any) => d.errorCode).find(Boolean) || j.error?.status || '';
        return { ok: false, gone: res.status === 404 || code === 'UNREGISTERED', error: `${res.status} ${code} ${j.error?.message || ''}`.trim() };
      } catch (e: any) {
        return { ok: false, error: e?.message || String(e) };
      }
    },
  };
};

// ---- HarmonyOS: Push Kit (REST v3)

export type HarmonyPushOptions = {
  /** the service account of AppGallery Connect (its JSON or its path): project_id, key_id, private_key, sub_account */
  serviceAccount: string;
  /** the project id, if not that of the service account */
  projectId?: string;
  /** test messages (they don't count against the limits) */
  test?: boolean;
  /** the kind of message (a category your app is allowed; default MARKETING, which has daily limits) */
  category?: string;
  api?: string;
};

export const harmonyPushSender = (o: HarmonyPushOptions): PushSender => {
  const sa = JSON.parse(textOrFile(o.serviceAccount));
  const project = o.projectId || sa.project_id;
  const url = `${o.api || 'https://push-api.cloud.huawei.com'}/v3/${project}/messages:send`;
  let token = '';
  let tokenAt = 0;
  // the JWT itself is the key (PS256), for an hour
  const bearer = () => {
    if (!token || Date.now() - tokenAt > 50 * 60 * 1000) {
      tokenAt = Date.now();
      const iat = Math.floor(tokenAt / 1000);
      token = jwt(
        { kid: sa.key_id, typ: 'JWT', alg: 'PS256' },
        { aud: 'https://oauth-login.cloud.huawei.com/oauth2/v3/token', iss: sa.sub_account, iat, exp: iat + 3600 },
        (t) => crypto.sign('sha256', t, { key: sa.private_key, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }),
      );
    }
    return token;
  };
  return {
    platform: 'harmony',
    send: async (deviceToken, m) => {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${bearer()}`, 'Content-Type': 'application/json', 'push-type': '0' },
          body: JSON.stringify({
            payload: {
              notification: {
                category: o.category || 'MARKETING',
                title: m.title,
                body: m.body || m.title,
                ...(m.badge !== undefined ? { badge: { setNum: m.badge } } : {}),
                clickAction: { actionType: 0, data: { ...(m.data || {}), lupineNotification: 'push', lupineData: tapText(m.data) } },
              },
            },
            target: { token: [deviceToken] },
            ...(o.test ? { pushOptions: { testMessage: true } } : {}),
          }),
          signal: AbortSignal.timeout(30000),
        });
        const j: any = await res.json().catch(() => ({}));
        if (res.ok && j.code === '80000000') return { ok: true };
        // 80300007: no token of the request is valid
        return { ok: false, gone: j.code === '80300007', error: `${res.status} ${j.code || ''} ${j.msg || ''}`.trim() };
      } catch (e: any) {
        return { ok: false, error: e?.message || String(e) };
      }
    },
  };
};
