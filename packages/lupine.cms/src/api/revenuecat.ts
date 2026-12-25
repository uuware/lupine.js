// Purchases in the apps (App Store, Google Play, through RevenueCat): RevenueCat calls the site when a member buys,
// renews, gets a refund or the subscription ends, and the member gets or loses roles (pages, collections and flows
// let roles see more). The app signs the member in to RevenueCat with purchaseId of /api/cms/member/me (m12-…, which
// nobody can guess: whoever knows the id of a member could otherwise buy and refund in their name):
// Purchases.logIn(purchaseId), lupine.native.plugins/purchases. In the api of the app:
//
//   import { useRevenueCat } from 'lupine.cms/revenuecat';
//   useRevenueCat({ roles: { pro: 'pro' } }); // entitlement → role (default: the entitlement's id is the role)
//
// .env: REVENUECAT_WEBHOOK_AUTH (the Authorization header set on the webhook of RevenueCat, its address
// https://<site>/api/cms/hook/revenuecat). REVENUECAT_SECRET_KEY (sk_…): after each event the site asks RevenueCat what the
// member has now and gives and takes the roles by that. Without it they follow the events alone: a change to a smaller
// subscription takes the bigger role only when that has ended, a transfer without entitlements needs `roles`.
import crypto from 'crypto';
import type { ServerRequest } from 'lupine.api';
import { appEnv } from './mail';
import { changeMemberRoles, memberById, memberOfPurchaseId } from './members';
import { defineCmsWebhook } from './webhooks';

export type RevenueCatEvent = {
  type: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  entitlement_ids?: string[] | null;
  entitlement_id?: string | null;
  cancel_reason?: string;
  transferred_from?: string[];
  transferred_to?: string[];
  expiration_at_ms?: number | null;
  environment?: string;
  [k: string]: unknown;
};

export type RevenueCatOptions = {
  /** entitlement → role; default the entitlement's id */
  roles?: Record<string, string>;
  /** the Authorization header of the webhook (REVENUECAT_WEBHOOK_AUTH) */
  auth?: string;
  /** after the roles changed (or for events that change none) */
  onEvent?: (e: RevenueCatEvent, member: number | null) => void | Promise<void>;
  /** purchases of the sandbox (TestFlight, test accounts: nobody pays) count too; default only on a dev server (NODE_ENV=development) */
  sandbox?: boolean;
  /** the secret key of RevenueCat's API (REVENUECAT_SECRET_KEY) */
  secretKey?: string;
  /** false: only purchaseId counts, not the plain m12 that older apps sign in with (default: both) */
  plainIds?: boolean;
  api?: string;
};

const GRANT = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE', 'SUBSCRIPTION_EXTENDED', 'TEMPORARY_ENTITLEMENT_GRANT']);
// roles a purchase never gives unless named in roles
const NEVER = new Set(['admin', 'devadmin', 'editor', 'staff', 'owner']);

/** the member of an app user id: m12-… (purchaseId), or m12, 12 (older apps) */
export const memberIdOf = (ids: (string | undefined)[], plain = true) => {
  for (const id of ids) {
    const known = memberOfPurchaseId(String(id || ''));
    if (known) return known;
  }
  for (const id of plain ? ids : []) {
    const m = /^m?(\d{1,15})$/.exec(String(id || ''));
    if (m) return Number(m[1]);
  }
  return null;
};

/** what a customer has now, by RevenueCat's API: the roles of the entitlements that run, and those that purchases give at all */
export const rolesNow = async (appUserId: string, key: string, o: RevenueCatOptions, sandbox: boolean, now = Date.now()) => {
  const res = await fetch(`${o.api || 'https://api.revenuecat.com'}/v1/subscribers/${encodeURIComponent(appUserId)}`, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`RevenueCat: ${res.status}`);
  const s = ((await res.json()) as any)?.subscriber || {};
  const map = o.roles || {};
  const roleOf = (x: string) => map[x] || (NEVER.has(x) ? '' : x);
  const has: string[] = [];
  const all = new Set(Object.values(map));
  for (const [name, e] of Object.entries<any>(s.entitlements || {})) {
    const role = roleOf(name);
    if (!role) continue;
    all.add(role);
    const bought = s.subscriptions?.[e?.product_identifier] || (s.non_subscriptions?.[e?.product_identifier] || []).at?.(-1);
    if (bought?.is_sandbox && !sandbox) continue;
    const until = Math.max(e?.expires_date ? Date.parse(e.expires_date) : Infinity, e?.grace_period_expires_date ? Date.parse(e.grace_period_expires_date) : 0);
    if (until > now) has.push(role);
  }
  return { has: [...new Set(has)], all: [...all] };
};

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** what an event does to the member's roles: those to add, those to remove */
export const rolesOfEvent = (e: RevenueCatEvent, map: Record<string, string> = {}) => {
  const ents = e.entitlement_ids || (e.entitlement_id ? [e.entitlement_id] : []);
  const roles = ents.map((x) => map[x] || (NEVER.has(x) ? '' : x)).filter(Boolean);
  if (GRANT.has(e.type)) return { add: roles, remove: [] as string[] };
  // the end of a subscription; a refund (cancelled by the store's support) ends it at once
  if (e.type === 'EXPIRATION' || (e.type === 'CANCELLATION' && e.cancel_reason === 'CUSTOMER_SUPPORT')) return { add: [] as string[], remove: roles };
  return { add: [] as string[], remove: [] as string[] };
};

export const useRevenueCat = (o: RevenueCatOptions = {}) => {
  const apiKey = () => o.secretKey || appEnv('REVENUECAT_SECRET_KEY') || '';
  if (!apiKey()) console.log('[lupine.cms] RevenueCat: without REVENUECAT_SECRET_KEY the roles follow the events alone (see lupine.cms/revenuecat).');
  defineCmsWebhook('revenuecat', async (req: ServerRequest) => {
    const auth = o.auth || appEnv('REVENUECAT_WEBHOOK_AUTH') || '';
    if (!auth || !same(String(req.headers['authorization'] || ''), auth)) return { status: 401, body: { error: 'unauthorized' } };
    let e: RevenueCatEvent;
    try {
      e = JSON.parse((req.locals.body || Buffer.alloc(0)).toString('utf8')).event;
    } catch {
      return { status: 400, body: { error: 'bad_json' } };
    }
    if (!e?.type) return { status: 400, body: { error: 'no_event' } };
    const sandbox = o.sandbox ?? process.env.NODE_ENV === 'development';
    const plain = o.plainIds !== false;
    if (e.environment === 'SANDBOX' && !sandbox) return { body: { ok: true, ignored: 'sandbox' } };
    // what the member (a transfer: both) has now, asked: the order of events and what they leave out don't matter
    const key = apiKey();
    if (key) {
      const own = [e.app_user_id, e.original_app_user_id, ...(e.aliases || [])];
      let last: { member: number; roles: string[] | null } | null = null;
      for (const ids of e.type === 'TRANSFER' ? [e.transferred_from || [], e.transferred_to || []] : [own]) {
        const member = memberIdOf(ids, plain);
        const id = ids.find((x) => x && memberIdOf([x], plain) === member);
        if (!member || !id) continue;
        // (no answer: an error, RevenueCat calls again later)
        const { has, all } = await rolesNow(id, key, o, sandbox);
        last = { member, roles: await changeMemberRoles(member, has, all.filter((x) => !has.includes(x))) };
      }
      await o.onEvent?.(e, last?.member ?? null);
      return { body: { ok: true, member: last ? `m${last.member}` : null, roles: last?.roles ?? null } };
    }
    // a purchase moved to another member: the old one loses the roles, the new one gets them
    if (e.type === 'TRANSFER') {
      const from = memberIdOf(e.transferred_from || [], plain);
      const to = memberIdOf(e.transferred_to || [], plain);
      let { add } = rolesOfEvent({ ...e, type: 'INITIAL_PURCHASE' }, o.roles);
      // (the event names no entitlements: then all roles that purchases give here and the old member has)
      if (!add.length && from && o.roles) {
        const had = (await memberById(from))?.roles || [];
        add = [...new Set(Object.values(o.roles))].filter((r) => had.includes(r));
      }
      if (from) await changeMemberRoles(from, [], add);
      if (to) await changeMemberRoles(to, add);
      await o.onEvent?.(e, to);
      return { body: { ok: true } };
    }
    const member = memberIdOf([e.app_user_id, e.original_app_user_id, ...(e.aliases || [])], plain);
    const { add, remove } = rolesOfEvent(e, o.roles);
    let roles: string[] | null = null;
    if (member && (add.length || remove.length)) roles = await changeMemberRoles(member, add, remove);
    await o.onEvent?.(e, member);
    // 200 also for a user who is not a member (an anonymous RevenueCat id): RevenueCat would call again and again
    return { body: { ok: true, member: member ? `m${member}` : null, roles } };
  });
};
