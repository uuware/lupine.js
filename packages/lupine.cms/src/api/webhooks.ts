import type { ServerRequest } from 'lupine.api';

// Calls of other services to the site (POST /api/cms/hook/<name>, before a webhook flow of that name):
// lupine.cms/revenuecat, or the app's own. The handler checks that the call is theirs (a secret, a signature:
// req.locals.body is the body as it came).

export type WebhookAnswer = { status?: number; body?: unknown };
export type WebhookHandler = (req: ServerRequest) => Promise<WebhookAnswer>;

const hooks = new Map<string, WebhookHandler>();
export const defineCmsWebhook = (name: string, handler: WebhookHandler) => {
  if (!/^[a-z][a-z0-9_-]{0,39}$/.test(name)) throw new Error('defineCmsWebhook: a name of a-z, 0-9, _ and -');
  hooks.set(name, handler);
};
export const cmsWebhook = (name: string) => hooks.get(name);
