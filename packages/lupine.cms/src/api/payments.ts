// Payments (S22): a flow asks for a payment (the step payment.create: an amount, what it is for, the flow to run when
// it is paid, where the payer comes back to) and gets the address where it is paid; the page opens it. The provider
// (WeChat Pay, Alipay, Stripe … : definePaymentProvider in the app's code) says when it is paid
// (POST /api/cms/pay/notify/<provider>); then the payment is paid, once, and its flow runs as the server (the order is
// marked paid). CMS_PAYMENT of .env names the provider; without it a site in development (NODE_ENV=development) has
// `mock`, a page of the server with Pay, Fail and Cancel, so that the whole way is tried without an account of a
// provider. A site in production without a provider has no payments (the step fails).
import crypto, { randomBytes } from 'crypto';
import { apiCache, getClientIp } from 'lupine.api';
import type { ServerRequest } from 'lupine.api';
import { appEnv } from './mail';
import { originOf } from './route';
import { changed, db, now } from './db';
import { getFlow, runFlow } from './flows';
import { touchLater } from './live';
import { encodeQR } from 'lupine.native.components/qrcode';

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'cancelled';
export interface Payment {
  id: number;
  /** its secret: the address of the payment and the provider's calls name it */
  token: string;
  provider: string;
  amount: number;
  currency: string;
  title: string;
  status: PaymentStatus;
  /** what it pays for: a record */
  collection: string | null;
  record_id: number | null;
  /** run as the server when it is paid: { payment, collection, id } */
  flow: string | null;
  /** a path of the site where the payer comes back to */
  back: string | null;
  member_id: string | null;
  provider_ref: string | null;
  created_at: string;
  paid_at: string | null;
}

/** what a provider is told when a payment starts */
export interface PayContext {
  /** the address of the site (PAY_ORIGIN of .env, else as the payer asked for it) */
  origin: string;
  /** where the payer comes back to: the payment's back, on the site */
  returnUrl: string;
  /** where the provider tells how it went: <origin>/api/cms/pay/notify/<provider> */
  notifyUrl: string;
  /** the payer's address and browser (some providers want them) */
  ip: string;
  userAgent: string;
}

/** what a provider's call says: how a payment went (amount in cents, checked), or a call to answer and forget */
export type PayNotice =
  | { token: string; status: 'paid' | 'failed'; ref?: string; answer?: string; amount?: number; currency?: string }
  | { ignore: true; answer?: string };

export interface PaymentProvider {
  name: string;
  /** where the payer goes to pay (an address of the provider, or a path of this server), and the provider's own id */
  /** qr: a code to scan instead (WeChat Native pay): the server shows it on /api/cms/pay/qr */
  start: (p: Payment, ctx: PayContext) => Promise<{ url: string; ref?: string; qr?: string }>;
  /**
   * POST /api/cms/pay/notify/<name>: the provider says how a payment went (check its signature here: req.locals.body
   * is the body as it came). null: not a call of the provider (refused). answer: the text it wants back ("success").
   */
  notify?: (req: ServerRequest) => Promise<PayNotice | null>;
}

const providers = new Map<string, PaymentProvider>();
/** a provider of payments (the app's code, or lupine.cms/pay-stripe, pay-alipay, pay-wechat); CMS_PAYMENT names those of the site */
export const definePaymentProvider = (p: PaymentProvider) => void providers.set(p.name, p);
/** the names of CMS_PAYMENT (stripe or wechat,alipay: the first is the default); none: mock in development */
const enabled = () => {
  const list = (process.env.CMS_PAYMENT || '').split(',').map((s) => s.trim()).filter(Boolean);
  return list.length ? list : process.env.NODE_ENV === 'development' ? ['mock'] : [];
};
/** a provider of the site (by name, else its first); none: null */
export const paymentProvider = (name?: string): PaymentProvider | null => {
  const names = enabled();
  const pick = name ? (names.includes(name) ? name : '') : names[0];
  return (pick && providers.get(pick)) || null;
};

/** the context of a payment that starts in a request (a flow of a form, a page) */
const payContext = (provider: string, back: string | null): PayContext => {
  let req: any = null;
  try {
    req = apiCache.getAsyncStore().req;
  } catch {}
  const origin = (appEnv('PAY_ORIGIN') || '').replace(/\/+$/, '') || (req ? originOf(req) : '') || 'http://localhost';
  return {
    origin,
    returnUrl: origin + (back || '/'),
    notifyUrl: `${origin}/api/cms/pay/notify/${provider}`,
    ip: req ? getClientIp(req) : '',
    userAgent: String(req?.headers?.['user-agent'] || ''),
  };
};

// the page of the server where a payment of the mock provider is paid (or not)
definePaymentProvider({ name: 'mock', start: async (p) => ({ url: `/api/cms/pay/mock?t=${p.token}` }) });

/** a key of PEM, or the bare base64 of one (PKCS#8 / PKCS#1 private key, SPKI public key) */
export const keyOf = (text: string, kind: 'private' | 'public') => {
  const t = text.trim().replace(/\\n/g, '\n');
  if (t.includes('-----BEGIN')) return kind === 'private' ? crypto.createPrivateKey(t) : crypto.createPublicKey(t);
  const der = Buffer.from(t.replace(/\s+/g, ''), 'base64');
  if (kind === 'public') return crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
  try {
    return crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  } catch {
    return crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs1' });
  }
};

/** the cents of an amount (most currencies); JPY, KRW … have no smaller unit */
export const ZERO_DECIMAL = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);

/** currencies with three digits after the point: an amount of ours has two, so its last one is 0 */
export const THREE_DECIMAL = new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']);
/** an amount as a provider counts it, in the smallest unit of the currency, and back (in cents) */
export const minorUnits = (amount: number, currency: string) => (ZERO_DECIMAL.has(currency) ? Math.round(amount) : Math.round(amount * 100) * (THREE_DECIMAL.has(currency) ? 10 : 1));
export const centsOf = (minor: number, currency: string) => (ZERO_DECIMAL.has(currency) ? minor * 100 : THREE_DECIMAL.has(currency) ? minor / 10 : minor);

export class PaymentError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

const rowOf = (r: any): Payment => ({
  ...r,
  id: Number(r.id),
  amount: Number(r.amount) / 100,
  record_id: r.record_id === null || r.record_id === undefined ? null : Number(r.record_id),
});
/** what a page and a flow see of a payment (not its secret) */
export const shownPayment = (p: Payment) => ({
  id: p.id, amount: p.amount, currency: p.currency, title: p.title, status: p.status, collection: p.collection, record_id: p.record_id, paid_at: p.paid_at, created_at: p.created_at,
});

export const getPayment = async (token: string): Promise<Payment | null> => {
  if (!/^[\w-]{16,64}$/.test(token)) return null;
  const rows = await (await db()).select<any>('SELECT * FROM $__cms_payment WHERE token = ?', [token]);
  return rows[0] ? rowOf(rows[0]) : null;
};

/** a text, or one in each language ({ zh, en }): the one of lang, English, the first */
const textIn = (v: unknown, lang?: string): string => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v === undefined || v === null ? '' : String(v);
  const o = v as { [k: string]: unknown };
  const key = (lang && Object.keys(o).find((k) => k.toLowerCase() === lang.toLowerCase())) ?? ('en' in o ? 'en' : Object.keys(o)[0]);
  return key === undefined ? '' : String(o[key] ?? '');
};

/** a path of this site (not an address of another one: /o/12, not //evil.com) */
const sitePath = (v: unknown) =>
  // (a tab or a line break goes away in an address: /<tab>/evil.com would be //evil.com)
  typeof v === 'string' && /^\/(?![/\\])[^\x00-\x1f\x7f\\]*$/.test(v) ? v.slice(0, 500) : null;

/** a new payment, pending; returns it with the address where it is paid */
export const createPayment = async (o: {
  amount: unknown;
  currency?: unknown;
  title?: unknown;
  collection?: unknown;
  id?: unknown;
  flow?: unknown;
  back?: unknown;
  member?: string | null;
  /** the language of a title in each language */
  lang?: unknown;
  /** one of CMS_PAYMENT (wechat or alipay); default its first */
  provider?: unknown;
}): Promise<Payment & { url: string }> => {
  const provider = paymentProvider(o.provider ? String(o.provider) : undefined);
  if (!provider) throw new PaymentError('no_payment', o.provider ? `This site takes no payments with ${o.provider} (CMS_PAYMENT).` : 'This site takes no payments (CMS_PAYMENT).');
  const cents = Math.round(Number(o.amount) * 100);
  if (!Number.isFinite(cents) || cents <= 0 || cents > 1e10) throw new PaymentError('bad_amount', 'The amount: more than 0.');
  const currency = String(o.currency || 'CNY').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new PaymentError('bad_currency', 'The currency: three letters (CNY, USD).');
  const flow = o.flow ? String(o.flow) : null;
  if (flow && !(await getFlow(flow))) throw new PaymentError('no_flow', `No flow ${flow}.`);
  const recordId = o.id === undefined || o.id === null || o.id === '' ? null : Number(o.id);
  const token = randomBytes(18).toString('base64url');
  const at = now();
  const d = await db();
  await d.execute(
    'INSERT INTO $__cms_payment (token, provider, amount, currency, title, status, collection, record_id, flow, back, member_id, provider_ref, created_at, updated_at, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL)',
    [token, provider.name, cents, currency, textIn(o.title, typeof o.lang === 'string' ? o.lang : undefined).slice(0, 200), 'pending', o.collection ? String(o.collection).slice(0, 60) : null, Number.isFinite(recordId) ? recordId : null, flow, sitePath(o.back), o.member || null, at, at],
  );
  const p = (await getPayment(token))!;
  const started = await provider.start(p, payContext(provider.name, p.back));
  // a code to scan is kept as the provider's ref until it is paid (then its id)
  const ref = started.qr ? 'qr:' + started.qr : started.ref;
  if (ref) await d.execute('UPDATE $__cms_payment SET provider_ref = ? WHERE id = ?', [String(ref).slice(0, 120), p.id]);
  return { ...p, provider_ref: ref ?? null, url: started.qr ? `/api/cms/pay/qr?t=${p.token}` : started.url };
};

/**
 * How a pending payment went (the provider, or the mock page): paid, failed or cancelled, once; when it is paid its
 * flow runs as the server. Again (a provider calls twice): nothing changes, the payment as it is.
 */
export const settlePayment = async (token: string, status: Exclude<PaymentStatus, 'pending'>, ref?: string): Promise<Payment | null> => {
  const d = await db();
  const at = now();
  const r = await d.execute(`UPDATE $__cms_payment SET status = ?, updated_at = ?, paid_at = ?, provider_ref = COALESCE(?, provider_ref) WHERE token = ? AND status = 'pending'`, [
    status, at, status === 'paid' ? at : null, ref ? String(ref).slice(0, 120) : null, token,
  ]);
  const p = await getPayment(token);
  if (!p || !changed(r)) return p;
  touchLater(`payment:${p.id}`);
  if (status === 'paid' && p.flow) {
    const def = await getFlow(p.flow);
    if (def) {
      const run = await runFlow(def, { input: { payment: shownPayment(p), collection: p.collection, id: p.record_id }, who: { user: null, editor: true, server: true }, via: 'payment' });
      if (!run.ok) console.error(`[lupine.cms] the flow ${p.flow} of payment ${p.id} failed: ${run.code} ${run.message || ''}`);
    }
  }
  return p;
};

/** the page with the code to scan (WeChat Native pay): it asks how the payment goes, and goes back when it is paid */
export const qrPage = (p: Payment) => {
  const text = (p.provider_ref || '').replace(/^qr:/, '');
  const q = encodeQR(text, { ecLevel: 'M' });
  const m = 4;
  const n = q.size + m * 2;
  let d = '';
  for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.modules[y * q.size + x]) d += `M${x + m} ${y + m}h1v1h-1z`;
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(p.title) || 'Payment'}</title>
<style>body{font-family:system-ui,sans-serif;max-width:420px;margin:40px auto;padding:0 20px;color:#111;text-align:center}
.amount{font-size:28px;font-weight:700;margin:8px 0}svg{width:240px;height:240px}#status{color:#555}</style></head>
<body><h2>${esc(p.title) || 'Payment'}</h2><div class="amount">${esc(p.currency)} ${p.amount.toFixed(2)}</div>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>
<p id="status">${p.status === 'pending' ? 'Scan with WeChat to pay · 微信扫码支付' : esc(p.status)}</p>
<script>
(function poll() {
  fetch('/api/cms/pay/status?t=${p.token}').then(function (r) { return r.json(); }).then(function (j) {
    if (j.status === 'pending') return setTimeout(poll, 2000);
    document.getElementById('status').textContent = j.status;
    if (j.status === 'paid' && j.back) location.href = j.back;
  }).catch(function () { setTimeout(poll, 5000); });
})();
</script></body></html>`;
};

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** the page of the mock provider: what is paid, and Pay, Fail, Cancel */
export const mockPage = (p: Payment) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Test payment</title>
<style>body{font-family:system-ui,sans-serif;max-width:420px;margin:40px auto;padding:0 20px;color:#111}
.box{border:1px solid #ddd;border-radius:12px;padding:20px}.amount{font-size:32px;font-weight:700;margin:8px 0}
.note{color:#b45309;font-size:13px}button{font-size:16px;padding:12px;border-radius:8px;border:0;margin:6px 0;width:100%;cursor:pointer}
#paid{background:#16a34a;color:#fff}#failed{background:#dc2626;color:#fff}#cancelled{background:#e5e7eb}</style></head>
<body><div class="box"><div class="note">A test payment (mock): no money moves.</div>
<h2>${esc(p.title) || 'Payment'}</h2><div class="amount" id="amount">${esc(p.currency)} ${p.amount.toFixed(2)}</div>
<div id="status">${esc(p.status)}</div>
${p.status === 'pending' ? '<button id="paid">Pay</button><button id="failed">Fail</button><button id="cancelled">Cancel</button>' : ''}
</div>
<script>
document.querySelectorAll('button').forEach(function (b) {
  b.onclick = function () {
    fetch(location.pathname, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: ${JSON.stringify(p.token)}, result: b.id }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j.back) location.href = j.back; else location.reload(); });
  };
});
</script></body></html>`;
