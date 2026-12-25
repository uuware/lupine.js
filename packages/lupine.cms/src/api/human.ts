// Is it a person? A check of a service (Cloudflare Turnstile, hCaptcha, Geetest …) before what costs money or fills the
// site: a new account, a code by SMS or mail, what a visitor who isn't signed in sends with a form or a flow. The site
// has none until the app defines one:
//
//   import { defineHumanCheck, turnstile } from 'lupine.cms/api';
//   defineHumanCheck(turnstile(process.env.TURNSTILE_SECRET!));
//
// The page gets a token of the service and gives it to the CMS: window.cmsHuman = async (action) => token (a code module
// or the head of the site); it goes along as the header X-Human. Native apps have no such page: leave the actions out
// that they need ({ actions: [...] }), or show the check in a WebView.

import { getClientIp, ServerRequest } from 'lupine.api';

export type HumanAction = 'register' | 'phone' | 'forgot' | 'form';
export type HumanCheck = (token: string, o: { ip: string; action: HumanAction }) => boolean | Promise<boolean>;

let check: HumanCheck | null = null;
let actions = new Set<HumanAction>();
/** the check of the site (null: none); actions: where (default: all) */
export const defineHumanCheck = (fn: HumanCheck | null, o: { actions?: HumanAction[] } = {}) => {
  check = fn;
  actions = new Set(o.actions || ['register', 'phone', 'forgot', 'form']);
};

/** true: goes on (a person, or no check here). A service that doesn't answer lets nobody in */
export const isHuman = async (req: ServerRequest, action: HumanAction): Promise<boolean> => {
  if (!check || !actions.has(action)) return true;
  const token = String(req.headers['x-human'] || '');
  if (!token || token.length > 4096) return false;
  try {
    return (await check(token, { ip: getClientIp(req as any), action })) === true;
  } catch (e: any) {
    console.error(`cms human check: ${e?.message || e}`);
    return false;
  }
};

/** Cloudflare Turnstile (https://developers.cloudflare.com/turnstile): the secret of the widget */
export const turnstile =
  (secret: string): HumanCheck =>
  async (token, o) => {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, response: token, ...(o.ip ? { remoteip: o.ip } : {}) }),
      signal: AbortSignal.timeout(10000),
    });
    return ((await res.json()) as { success?: boolean })?.success === true;
  };
