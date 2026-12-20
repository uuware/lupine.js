// Alipay (支付宝) as a payment provider of the site: the payer pays on Alipay's page (computer: page pay, phone
// browser: wap pay), Alipay calls back (异步通知). In the api of the app:
//
//   import { useAlipayPayments } from 'lupine.cms/pay-alipay';
//   useAlipayPayments();
//
// .env: CMS_PAYMENT=alipay (or wechat,alipay), ALIPAY_APP_ID, ALIPAY_PRIVATE_KEY (the app's private key, RSA2: PEM or
// the base64 that the key tool gives), ALIPAY_PUBLIC_KEY (Alipay's public key, not the app's), ALIPAY_SANDBOX=1 (the
// sandbox), ALIPAY_PAY=page|wap|auto (auto: wap on phones). Amounts in CNY. Only node's crypto.
import crypto from 'crypto';
import type { ServerRequest } from 'lupine.api';
import { appEnv } from './mail';
import { PayNotice, PaymentProvider, definePaymentProvider, keyOf } from './payments';

export type AlipayOptions = { appId?: string; privateKey?: string; alipayPublicKey?: string; sandbox?: boolean; pay?: 'page' | 'wap' | 'auto'; name?: string; gateway?: string };

/** the text that is signed: the parameters (not sign, not sign_type, not empty) sorted, k=v joined with & */
export const alipaySignText = (params: Record<string, string>, omitSignType = true) =>
  Object.keys(params)
    .filter((k) => k !== 'sign' && (!omitSignType || k !== 'sign_type') && params[k] !== '' && params[k] !== undefined && params[k] !== null)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');

/** the time of Beijing as Alipay wants it: 2026-12-21 08:30:00 */
const beijing = (d = new Date()) => new Date(d.getTime() + 8 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);

export const alipayProvider = (o: AlipayOptions = {}): PaymentProvider => {
  const name = o.name || 'alipay';
  const env = (k: string) => appEnv(k) || '';
  const gateway = () => o.gateway || ((o.sandbox ?? env('ALIPAY_SANDBOX') === '1') ? 'https://openapi-sandbox.dl.alipaydev.com/gateway.do' : 'https://openapi.alipay.com/gateway.do');
  const appId = () => o.appId || env('ALIPAY_APP_ID');
  return {
    name,
    start: async (p, ctx) => {
      if (p.currency !== 'CNY') throw new Error('Alipay: amounts in CNY');
      if (!appId() || !(o.privateKey || env('ALIPAY_PRIVATE_KEY'))) throw new Error('ALIPAY_APP_ID and ALIPAY_PRIVATE_KEY are needed');
      const mode = o.pay || (env('ALIPAY_PAY') as any) || 'auto';
      const wap = mode === 'wap' || (mode === 'auto' && /Mobile|Android|iPhone|iPad/i.test(ctx.userAgent));
      const params: Record<string, string> = {
        app_id: appId(),
        method: wap ? 'alipay.trade.wap.pay' : 'alipay.trade.page.pay',
        format: 'JSON',
        charset: 'utf-8',
        sign_type: 'RSA2',
        timestamp: beijing(),
        version: '1.0',
        notify_url: ctx.notifyUrl,
        return_url: ctx.returnUrl,
        biz_content: JSON.stringify({
          out_trade_no: p.token,
          total_amount: p.amount.toFixed(2),
          subject: (p.title || `Payment ${p.id}`).slice(0, 256),
          product_code: wap ? 'QUICK_WAP_WAY' : 'FAST_INSTANT_TRADE_PAY',
          timeout_express: '60m',
          ...(wap ? { quit_url: ctx.returnUrl } : {}),
        }),
      };
      params.sign = crypto.sign('RSA-SHA256', Buffer.from(alipaySignText(params, false)), keyOf(o.privateKey || env('ALIPAY_PRIVATE_KEY'), 'private')).toString('base64');
      return { url: `${gateway()}?${new URLSearchParams(params)}` };
    },
    // a form: sign over the sorted parameters without sign and sign_type; TRADE_SUCCESS / TRADE_FINISHED: paid
    notify: async (req: ServerRequest): Promise<PayNotice | null> => {
      const params = Object.fromEntries(new URLSearchParams((req.locals.body || Buffer.alloc(0)).toString('utf8')));
      const pub = o.alipayPublicKey || env('ALIPAY_PUBLIC_KEY');
      if (!params.sign || !pub || params.app_id !== appId()) return null;
      let ok = false;
      try {
        ok = crypto.verify('RSA-SHA256', Buffer.from(alipaySignText(params)), keyOf(pub, 'public'), Buffer.from(params.sign, 'base64'));
      } catch {}
      if (!ok) return null;
      const said = { token: params.out_trade_no, ref: params.trade_no, amount: Math.round(Number(params.total_amount) * 100), currency: 'CNY', answer: 'success' };
      if (params.trade_status === 'TRADE_SUCCESS' || params.trade_status === 'TRADE_FINISHED') return { ...said, status: 'paid' };
      if (params.trade_status === 'TRADE_CLOSED') return { token: params.out_trade_no, ref: params.trade_no, status: 'failed', answer: 'success' };
      return { ignore: true, answer: 'success' };
    },
  };
};

export const useAlipayPayments = (o: AlipayOptions = {}) => definePaymentProvider(alipayProvider(o));
