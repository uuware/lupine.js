// Stripe Checkout as the payment provider of the site: the payer pays on Stripe's page, Stripe calls the webhook.
// In the api of the app:
//
//   import { useStripePayments } from 'lupine.cms/pay-stripe';
//   useStripePayments();
//
// .env: CMS_PAYMENT=stripe, STRIPE_SECRET_KEY (sk_test_… / sk_live_… or a restricted key with Checkout Sessions: write),
// STRIPE_WEBHOOK_SECRET (whsec_… of the endpoint https://<site>/api/cms/pay/notify/stripe with the events
// checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed,
// checkout.session.expired). Only HTTP and node's crypto: no SDK.
import crypto from 'crypto';
import type { ServerRequest } from 'lupine.api';
import { appEnv } from './mail';
import { PayNotice, PaymentProvider, centsOf, minorUnits, definePaymentProvider } from './payments';

// Stripe takes these with two decimals although they have none (https://docs.stripe.com/currencies: 5 UGX is 500)
const TWO_AT_STRIPE = new Set(['UGX', 'ISK']);
export const stripeAmount = (amount: number, currency: string) => (TWO_AT_STRIPE.has(currency) ? Math.round(amount) * 100 : minorUnits(amount, currency));
const stripeCents = (minor: number, currency: string) => (TWO_AT_STRIPE.has(currency) ? minor : centsOf(minor, currency));

export type StripeOptions = { secretKey?: string; webhookSecret?: string; api?: string; name?: string };

/** a form body of Stripe (nested keys: line_items[0][price_data][currency]) */
export const stripeForm = (o: Record<string, unknown>, prefix = '', out = new URLSearchParams()) => {
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') stripeForm(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
};

/** checks the Stripe-Signature header (t=…,v1=…) of a body; tolerance in seconds */
export const stripeSignatureOk = (body: Buffer | string, header: string, secret: string, tolerance = 300, now = Date.now()) => {
  const parts = header.split(',').map((x) => x.trim().split('='));
  const t = parts.find((p) => p[0] === 't')?.[1];
  const sigs = parts.filter((p) => p[0] === 'v1').map((p) => p[1] || '');
  if (!t || !sigs.length || !secret) return false;
  if (Math.abs(now / 1000 - Number(t)) > tolerance) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.`).update(body).digest();
  return sigs.some((s) => {
    const b = Buffer.from(s, 'hex');
    return b.length === expected.length && crypto.timingSafeEqual(b, expected);
  });
};

export const stripeProvider = (o: StripeOptions = {}): PaymentProvider => {
  const name = o.name || 'stripe';
  const api = o.api || 'https://api.stripe.com';
  const key = () => o.secretKey || appEnv('STRIPE_SECRET_KEY') || '';
  return {
    name,
    start: async (p, ctx) => {
      if (!key()) throw new Error('STRIPE_SECRET_KEY is not set');
      const unit = stripeAmount(p.amount, p.currency);
      const back = new URL(ctx.returnUrl);
      const body = stripeForm({
        mode: 'payment',
        client_reference_id: p.token,
        metadata: { token: p.token, payment: p.id },
        payment_intent_data: { metadata: { token: p.token } },
        line_items: { 0: { quantity: 1, price_data: { currency: p.currency.toLowerCase(), unit_amount: unit, product_data: { name: p.title || `Payment ${p.id}` } } } },
        success_url: back.toString(),
        cancel_url: back.toString(),
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      });
      const res = await fetch(`${api}/v1/checkout/sessions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': `lupine-${p.token}` },
        body,
        signal: AbortSignal.timeout(30000),
      });
      const j: any = await res.json().catch(() => ({}));
      if (!res.ok || !j.url) throw new Error(`Stripe: ${res.status} ${j.error?.message || ''}`);
      return { url: j.url, ref: j.id };
    },
    notify: async (req: ServerRequest): Promise<PayNotice | null> => {
      const raw: Buffer = req.locals.body || Buffer.alloc(0);
      const secret = o.webhookSecret || appEnv('STRIPE_WEBHOOK_SECRET') || '';
      if (!stripeSignatureOk(raw, String(req.headers['stripe-signature'] || ''), secret)) return null;
      let event: any;
      try {
        event = JSON.parse(raw.toString('utf8'));
      } catch {
        return null;
      }
      const s = event?.data?.object || {};
      const token = s.client_reference_id || s.metadata?.token;
      if (!token || !String(event.type).startsWith('checkout.session.')) return { ignore: true };
      const currency = String(s.currency || '').toUpperCase();
      const amount = stripeCents(Number(s.amount_total), currency);
      const said = { token, ref: s.payment_intent || s.id, amount, currency };
      if (event.type === 'checkout.session.completed') return s.payment_status === 'paid' || s.payment_status === 'no_payment_required' ? { ...said, status: 'paid' } : { ignore: true };
      if (event.type === 'checkout.session.async_payment_succeeded') return { ...said, status: 'paid' };
      if (event.type === 'checkout.session.async_payment_failed' || event.type === 'checkout.session.expired') return { token, status: 'failed', ref: s.id };
      return { ignore: true };
    },
  };
};

export const useStripePayments = (o: StripeOptions = {}) => definePaymentProvider(stripeProvider(o));
