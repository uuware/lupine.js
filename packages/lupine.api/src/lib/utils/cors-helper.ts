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
 * Returns true if the given host matches any of the trusted hosts.
 * Supports wildcard subdomain matching: a trusted host "example.com"
 * will also match "sub.example.com", "api.sub.example.com", etc.
 */
export const isHostTrusted = (host: string, trustedHosts: string[]): boolean => {
    if (trustedHosts.length === 0) return false;
    for (const trusted of trustedHosts) {
        if (trusted === '*') return true;
        if (host === trusted || host.endsWith('.' + trusted)) {
            return true;
        }
    }
    return false;
};

export const isHostExplicitlyTrusted = (host: string, trustedHosts: string[]): boolean => {
    if (trustedHosts.length === 0) return false;
    const normalizedHost = host.toLowerCase();
    for (const rawTrusted of trustedHosts) {
        // 'uuware.com/s' (an app at a path of a host, DOMAINS:<app>=uuware.com/s): its host
        const trusted = rawTrusted.trim().toLowerCase().split('/')[0];
        if (!trusted || trusted === '*') continue;
        if (normalizedHost === trusted || normalizedHost.endsWith('.' + trusted)) {
            return true;
        }
    }
    return false;
};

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

    // Get the trusted hosts from the app configuration for this request
    const trustedHosts = req.locals.hostPath?.hosts || [];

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
