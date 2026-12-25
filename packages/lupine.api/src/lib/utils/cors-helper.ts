import { ServerResponse } from 'http';
import { ServerRequest } from '../../models/locals-props';

/**
 * Extracts the hostname (with port if non-default) from an Origin or Referer header.
 * Returns undefined if the header is missing or cannot be parsed.
 *
 * Examples:
 *   "https://example.com"       → "example.com"
 *   "http://localhost:8080"     → "localhost:8080"
 *   "https://sub.example.com"   → "sub.example.com"
 */
export const extractHostFromOrigin = (origin: string | undefined | null): string | undefined => {
    if (!origin || origin === 'null') return undefined;
    try {
        const url = new URL(origin);
        return url.host; // hostname:port (port only included if non-default)
    } catch {
        return undefined;
    }
};

/**
 * True when a host is one of the list: the name itself. Its subdomains only when the list says so ('*.example.com'):
 * another program on a subdomain is another site, often of someone else.
 */
export const matchesHost = (host: string, entry: string): boolean => {
    // 'uuware.com/s' (an app at a path of a host, DOMAINS:<app>=uuware.com/s): its host
    const trusted = entry.trim().toLowerCase().split('/')[0];
    if (!trusted || trusted === '*') return false;
    const name = host.toLowerCase();
    if (trusted.startsWith('*.')) return name.length > trusted.length - 1 && name.endsWith(trusted.slice(1));
    return name === trusted;
};

/** as isHostExplicitlyTrusted, and '*' in the list is every host */
export const isHostTrusted = (host: string, trustedHosts: string[]): boolean =>
    trustedHosts.some((h) => h.trim() === '*' || matchesHost(host, h));

export const isHostExplicitlyTrusted = (host: string, trustedHosts: string[]): boolean =>
    trustedHosts.some((h) => matchesHost(host, h));

/** the hosts of the app of a request (DOMAINS), and those whose pages may call it (CORS_HOSTS) */
export const trustedHostsOf = (hostPath?: { hosts?: string[]; corsHosts?: string[] }): string[] => [
    ...(hostPath?.hosts || []),
    ...(hostPath?.corsHosts || []),
];

/**
 * True when a request comes from a page of the site itself, or not from a page at all: no Origin (apps, programs), the
 * Origin is the host of the request, the browser says same-origin (a proxy may have changed Host), or it is a host of
 * the app (DOMAINS; with corsHosts also CORS_HOSTS). For what changes something with the cookies of the browser.
 */
export const isOwnOrigin = (
    req: { headers: { [key: string]: string | string[] | undefined }; locals?: { hostPath?: { hosts?: string[]; corsHosts?: string[] } } },
    opts: { corsHosts?: boolean } = {}
): boolean => {
    const origin = req.headers.origin;
    if (!origin) return true;
    if (req.headers['sec-fetch-site'] === 'same-origin') return true;
    const originHost = extractHostFromOrigin(String(origin))?.toLowerCase();
    if (!originHost) return false; // Origin: null
    if (originHost === String(req.headers.host || '').trim().toLowerCase()) return true;
    const hostPath = req.locals?.hostPath;
    const hosts = opts.corsHosts ? trustedHostsOf(hostPath) : hostPath?.hosts || [];
    const name = originHost.replace(/:\d+$/, '');
    return hosts.some((h) => matchesHost(originHost, h) || matchesHost(name, h));
};

/** the admin's calls are for its own pages: no other site gets their answers */
export const isAdminPath = (url: string | undefined) => /^\/api\/(?:[^/?#]+\/)*admin(?:[/?#]|$)/i.test(url || '');

/**
 * Validates the Origin header against the configured trusted hosts for the
 * current request's application, and sets safe CORS headers on the response.
 *
 * - If the Origin matches an explicitly trusted host: reflects it back with optional credentials.
 * - If only wildcard '*' is configured: returns `*` without credentials (never reflects arbitrary Origin + Credentials).
 * - If no Origin header is present: falls back to `*` (for uncredentialed public access).
 * - If the Origin is untrusted: no CORS allow-origin header is set (browser blocks the response).
 *
 * @param req The incoming server request (must have locals.hostPath populated)
 * @param res The server response to set headers on
 * @param allowCredentials Whether to allow credentials (default: true for SSR/API pages)
 * @returns The validated origin string if explicitly trusted, or null otherwise
 */
export const setSafeCorsHeaders = (
    req: ServerRequest,
    res: ServerResponse,
    allowCredentials: boolean = true
): string | null => {
    const origin = req.headers.origin;
    const originHost = extractHostFromOrigin(origin);

    if (origin && isAdminPath(req.locals?.urlWithoutQuery)) {
        res.setHeader('Vary', 'Origin');
        return null;
    }

    // Get the trusted hosts from the app configuration for this request
    const trustedHosts = trustedHostsOf(req.locals.hostPath);

    if (originHost && isHostExplicitlyTrusted(originHost, trustedHosts)) {
        // Explicitly trusted origin: reflect it and allow credentials
        res.setHeader('Access-Control-Allow-Origin', origin as string);
        res.setHeader('Vary', 'Origin');
        if (allowCredentials) {
            res.setHeader('Access-Control-Allow-Credentials', 'true');
        }
        return origin as string;
    }

    // Wildcard '*' configured without explicit domain match -> public uncredentialed '*' only
    if (originHost && trustedHosts.some((h) => h.trim() === '*')) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Vary', 'Origin');
        return null;
    }

    // No Origin header or untrusted origin
    if (!origin || origin === 'null') {
        // No origin: allow public uncredentialed access (no credentials with '*')
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Vary', 'Origin');
        return null;
    }

    // Untrusted origin: do NOT set CORS headers — browser will block the response
    res.setHeader('Vary', 'Origin');
    return null;
};
