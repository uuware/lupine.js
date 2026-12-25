// WeChat Pay (微信支付, API v3) as a payment provider of the site: on a phone browser the payer goes to WeChat (H5
// pay), on a computer the server shows a QR code to scan (Native pay); WeChat Pay calls back with the result,
// encrypted. In the api of the app:
//
//   import { useWechatPayments } from 'lupine.cms/pay-wechat';
//   useWechatPayments();
//
// .env: CMS_PAYMENT=wechat (or wechat,alipay), WECHAT_PAY_MCH_ID, WECHAT_PAY_APP_ID (the app id bound to the merchant),
// WECHAT_PAY_KEY (the merchant's API private key, apiclient_key.pem), WECHAT_PAY_SERIAL (the serial of its
// certificate), WECHAT_PAY_API_V3_KEY (32 characters), WECHAT_PAY_PUBLIC_KEY (WeChat Pay's public key, or its platform
// certificate: PEM) and WECHAT_PAY_PUBLIC_KEY_ID (its id, PUB_KEY_ID_…; with a platform certificate: its serial),
// WECHAT_PAY_MODE=auto|h5|native (auto: h5 on phones). Amounts in CNY. Only node's crypto.
import crypto from 'crypto';
import type { ServerRequest } from 'lupine.api';
import { appEnv } from './mail';
import { PayNotice, PaymentProvider, definePaymentProvider, keyOf } from './payments';

export type WechatPayOptions = {
  mchId?: string;
  appId?: string;
  privateKey?: string;
  serial?: string;
  apiV3Key?: string;
  publicKey?: string;
  publicKeyId?: string;
  mode?: 'auto' | 'h5' | 'native';
  name?: string;
  api?: string;
};

/** the Authorization header of a request: WECHATPAY2-SHA256-RSA2048 over method, path, time, nonce, body */
export const wechatAuthorization = (o: { method: string; path: string; body: string; mchId: string; serial: string; key: crypto.KeyObject; time?: number; nonce?: string }) => {
  const time = String(o.time ?? Math.floor(Date.now() / 1000));
  const nonce = o.nonce || crypto.randomBytes(16).toString('hex');
  const signature = crypto.sign('RSA-SHA256', Buffer.from(`${o.method}\n${o.path}\n${time}\n${nonce}\n${o.body}\n`), o.key).toString('base64');
  return `WECHATPAY2-SHA256-RSA2048 mchid="${o.mchId}",nonce_str="${nonce}",signature="${signature}",timestamp="${time}",serial_no="${o.serial}"`;
};

/** checks the Wechatpay-Signature of a call (time, nonce, body) with WeChat Pay's public key */
export const wechatSignatureOk = (headers: Record<string, unknown>, body: string, publicKey: crypto.KeyObject, keyId?: string, now = Date.now()) => {
  const h = (k: string) => String(headers[k] || '');
  const time = h('wechatpay-timestamp');
  if (!time || Math.abs(now / 1000 - Number(time)) > 300) return false;
  if (keyId && h('wechatpay-serial') && h('wechatpay-serial') !== keyId) return false;
  // a test of the signature by WeChat Pay (WECHATPAY/SIGNTEST/…) never verifies
  try {
    return crypto.verify('RSA-SHA256', Buffer.from(`${time}\n${h('wechatpay-nonce')}\n${body}\n`), publicKey, Buffer.from(h('wechatpay-signature'), 'base64'));
  } catch {
    return false;
  }
};

/** the resource of a call: AEAD_AES_256_GCM with the API v3 key */
export const wechatDecrypt = (r: { ciphertext: string; nonce: string; associated_data?: string }, apiV3Key: string) => {
  const data = Buffer.from(r.ciphertext, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(apiV3Key, 'utf8'), Buffer.from(r.nonce, 'utf8'));
  decipher.setAuthTag(data.subarray(data.length - 16));
  if (r.associated_data) decipher.setAAD(Buffer.from(r.associated_data, 'utf8'));
  return Buffer.concat([decipher.update(data.subarray(0, data.length - 16)), decipher.final()]).toString('utf8');
};

export const wechatProvider = (o: WechatPayOptions = {}): PaymentProvider => {
  const name = o.name || 'wechat';
  const api = o.api || 'https://api.mch.weixin.qq.com';
  const env = (k: string) => appEnv(k) || '';
  const c = () => ({
    mchId: o.mchId || env('WECHAT_PAY_MCH_ID'),
    appId: o.appId || env('WECHAT_PAY_APP_ID'),
    key: o.privateKey || env('WECHAT_PAY_KEY'),
    serial: o.serial || env('WECHAT_PAY_SERIAL'),
    v3: o.apiV3Key || env('WECHAT_PAY_API_V3_KEY'),
    pub: o.publicKey || env('WECHAT_PAY_PUBLIC_KEY'),
    pubId: o.publicKeyId || env('WECHAT_PAY_PUBLIC_KEY_ID'),
  });
  return {
    name,
    start: async (p, ctx) => {
      if (p.currency !== 'CNY') throw new Error('WeChat Pay: amounts in CNY');
      const k = c();
      if (!k.mchId || !k.appId || !k.key || !k.serial) throw new Error('WECHAT_PAY_MCH_ID, WECHAT_PAY_APP_ID, WECHAT_PAY_KEY and WECHAT_PAY_SERIAL are needed');
      const mode = o.mode || (env('WECHAT_PAY_MODE') as any) || 'auto';
      const h5 = mode === 'h5' || (mode === 'auto' && /Mobile|Android|iPhone|iPad/i.test(ctx.userAgent) && !/MicroMessenger/i.test(ctx.userAgent));
      const path = `/v3/pay/transactions/${h5 ? 'h5' : 'native'}`;
      const body = JSON.stringify({
        appid: k.appId,
        mchid: k.mchId,
        description: (p.title || `Payment ${p.id}`).slice(0, 127),
        out_trade_no: p.token,
        time_expire: new Date(Date.now() + 3600 * 1000).toISOString().replace(/\.\d{3}Z$/, '+00:00'),
        notify_url: ctx.notifyUrl,
        amount: { total: Math.round(p.amount * 100), currency: 'CNY' },
        ...(h5 ? { scene_info: { payer_client_ip: ctx.ip || '127.0.0.1', h5_info: { type: 'Wap' } } } : {}),
      });
      const res = await fetch(api + path, {
        method: 'POST',
        headers: { Authorization: wechatAuthorization({ method: 'POST', path, body, mchId: k.mchId, serial: k.serial, key: keyOf(k.key, 'private') as crypto.KeyObject }), 'Content-Type': 'application/json', Accept: 'application/json', ...(k.pubId ? { 'Wechatpay-Serial': k.pubId } : {}) },
        body,
        signal: AbortSignal.timeout(30000),
      });
      const j: any = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`WeChat Pay: ${res.status} ${j.code || ''} ${j.message || ''}`);
      if (h5) {
        // back to the site after paying (WeChat adds nothing: the page asks how it went)
        return { url: `${j.h5_url}&redirect_url=${encodeURIComponent(ctx.returnUrl)}` };
      }
      return { url: '', qr: j.code_url };
    },
    notify: async (req: ServerRequest): Promise<PayNotice | null> => {
      const k = c();
      const raw = (req.locals.body || Buffer.alloc(0)).toString('utf8');
      if (!k.pub || !k.v3) return null;
      if (!wechatSignatureOk(req.headers as any, raw, keyOf(k.pub, 'public') as crypto.KeyObject, k.pubId)) return null;
      const answer = '{"code":"SUCCESS","message":"OK"}';
      let t: any;
      try {
        const body = JSON.parse(raw);
        if (!String(body.event_type || '').startsWith('TRANSACTION.')) return { ignore: true, answer };
        t = JSON.parse(wechatDecrypt(body.resource, k.v3));
      } catch {
        return null;
      }
      if (t.mchid !== k.mchId || (k.appId && t.appid !== k.appId)) return null;
      if (t.trade_state === 'SUCCESS') return { token: t.out_trade_no, status: 'paid', ref: t.transaction_id, amount: Number(t.amount?.total), currency: t.amount?.currency || 'CNY', answer };
      if (t.trade_state === 'CLOSED' || t.trade_state === 'PAYERROR' || t.trade_state === 'REVOKED') return { token: t.out_trade_no, status: 'failed', ref: t.transaction_id, answer };
      return { ignore: true, answer };
    },
  };
};

export const useWechatPayments = (o: WechatPayOptions = {}) => definePaymentProvider(wechatProvider(o));
