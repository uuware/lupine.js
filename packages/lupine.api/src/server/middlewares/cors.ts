import { ServerRequest } from '../../models';
import { ServerResponse } from 'http';
import { extractHostFromOrigin, isAdminPath, isHostExplicitlyTrusted, trustedHostsOf } from '../../lib/utils/cors-helper';

let accessControlAllowHosts: string[] = [];
/**
 * More hosts whose pages may call every app of the server with cookies (an exact name, or '*.example.com'), beside those of
 * the app itself (DOMAINS:<app>, CORS_HOSTS:<app>).
 */
export const setAccessControlAllowHost = (allowHosts: string[]) => {
  accessControlAllowHosts = allowHosts;
};

/**
 * CORS Middleware securely checks Origin against allowlist and negotiates Preflight OPTIONS calls.
 */
export const corsMiddleware = async (req: ServerRequest, res: ServerResponse, next: () => Promise<void>): Promise<void> => {
  const origin = req.headers.origin;
  const originHost = extractHostFromOrigin(origin);

  // the hosts of this app: never those of the other apps of the server
  const trustedHosts = [...trustedHostsOf(req.locals?.hostPath), ...accessControlAllowHosts];

  const isExplicitlyTrusted = originHost ? isHostExplicitlyTrusted(originHost, trustedHosts) : false;
  const hasWildcard = trustedHosts.some((h) => h.trim() === '*');

  if (origin && isAdminPath(req.locals?.urlWithoutQuery)) {
    // the admin: only its own pages (the same host needs no CORS)
    res.setHeader('Vary', 'Origin');
  } else if (origin && isExplicitlyTrusted) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  } else if (!origin || hasWildcard) {
    // Never reflect arbitrary Origin with Allow-Credentials: true for wildcard '*'
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Vary', 'Origin');
  } else {
    res.setHeader('Vary', 'Origin');
  }

  // Handle OPTIONS Preflight
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, PUT, PATCH, POST, DELETE, OPTIONS');

    const reqHeaders = req.headers['access-control-request-headers'];
    if (typeof reqHeaders === 'string' && /^[a-zA-Z0-9_,\s-]+$/.test(reqHeaders)) {
      res.setHeader('Access-Control-Allow-Headers', reqHeaders);
    }

    // Cache preflight response for 24 hours to reduce latency
    res.setHeader('Access-Control-Max-Age', '86400');

    res.writeHead(204);
    res.end();
    return; // Short-circuit, no further processing needed
  }

  await next();
};
