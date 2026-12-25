// Purchases in the apps (App Store, Google Play, through RevenueCat): RevenueCat calls the site when a member buys,
// renews, gets a refund or the subscription ends, and the member gets or loses roles (pages, collections and flows
// let roles see more). The app signs the member in to RevenueCat with the member's id (Purchases.logIn('m12'),
// lupine.native.plugins/purchases). In the api of the app:
//
//   import { useRevenueCat } from 'lupine.cms/revenuecat';
//   useRevenueCat({ roles: { pro: 'pro' } }); // entitlement → role (default: the entitlement's id is the role)
//
// .env: REVENUECAT_WEBHOOK_AUTH (the Authorization header set on the webhook of RevenueCat, its address
// https://<site>/api/cms/hook/revenuecat).
import crypto from 'crypto';
import type { ServerRequest } from 'lupine.api';
import { appEnv } from './mail';
import { changeMemberRoles, memberById } from './members';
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
};

const GRANT = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE', 'SUBSCRIPTION_EXTENDED', 'TEMPORARY_ENTITLEMENT_GRANT']);
// roles a purchase never gives unless named in roles
const NEVER = new Set(['admin', 'devadmin', 'editor', 'staff', 'owner']);

/** the member of an app user id: m12 (the CMS id), 12 */
export const memberIdOf = (ids: (string | undefined)[]) => {
  for (const id of ids) {
    const m = /^m?(\d{1,15})$/.exec(String(id || ''));
    if (m) return Number(m[1]);
  }
  return null;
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

export const useRevenueCat = (o: RevenueCatOptions = {}) =>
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
    if (e.environment === 'SANDBOX' && !(o.sandbox ?? process.env.NODE_ENV === 'development')) return { body: { ok: true, ignored: 'sandbox' } };
    // a purchase moved to another member: the old one loses the roles, the new one gets them
    if (e.type === 'TRANSFER') {
      const from = memberIdOf(e.transferred_from || []);
      const to = memberIdOf(e.transferred_to || []);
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
    const member = memberIdOf([e.app_user_id, e.original_app_user_id, ...(e.aliases || [])]);
    const { add, remove } = rolesOfEvent(e, o.roles);
    let roles: string[] | null = null;
    if (member && (add.length || remove.length)) roles = await changeMemberRoles(member, add, remove);
    await o.onEvent?.(e, member);
    // 200 also for a user who is not a member (an anonymous RevenueCat id): RevenueCat would call again and again
    return { body: { ok: true, member: member ? `m${member}` : null, roles } };
  });
