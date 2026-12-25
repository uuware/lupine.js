import { isIP } from 'net';

// The address of the client of a request.
// Behind a reverse proxy (nginx) the connection comes from the proxy (127.0.0.1, or the gateway of docker such as
// 172.17.0.1), so every client would have the same address: one header of the proxy is used instead, and only when the
// connection comes from a trusted proxy, so that a client can't choose its address by sending the header itself.
// - CLIENT_IP_HEADER: the header that the proxy sets (default x-real-ip). It must be overwritten by the proxy, as
//   nginx does with `proxy_set_header X-Real-IP $remote_addr;`. x-forwarded-for: its last address is used (nginx's
//   $proxy_add_x_forwarded_for appends the address it sees; what the client sent stays on the left). none: the
//   address of the connection only (the server is not behind a proxy).
// - TRUSTED_PROXY_HOPS: how many proxies add to x-forwarded-for (default 1). A CDN, a load balancer and an ingress
//   each add the address that came to them: client → CDN → balancer → ingress → server is 3, the client being the
//   third address from the right (what is left of it, the client may have sent). More than there are addresses: the
//   address of the connection (the first one is what the client wrote).
// - TRUSTED_PROXY_IPS: the addresses of the proxies, comma separated. Not set: loopback and private networks
//   (127.0.0.0/8, ::1, 10/8, 172.16/12, 192.168/16, fc00::/7, fe80::/10). Set but without a single address (a network
//   as 10.0.0.0/8, a name): no proxy is trusted. In a network whose other machines are not yours, set it.

/** the address without the IPv4-mapped prefix (::ffff:1.2.3.4 -> 1.2.3.4); '' when it is not an address */
export const normalizeIp = (ip: string | undefined | null): string => {
  let value = String(ip || '').trim();
  if (value.startsWith('[') && value.includes(']')) value = value.slice(1, value.indexOf(']'));
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(value)) value = value.slice(7);
  const zone = value.indexOf('%');
  if (zone > 0) value = value.slice(0, zone);
  return isIP(value) ? value.toLowerCase() : '';
};

const isPrivateOrLoopback = (ip: string) => {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  return ip === '::1' || /^f[cd][0-9a-f]{0,2}:/.test(ip) || /^fe[89ab][0-9a-f]?:/.test(ip);
};

// TRUSTED_PROXY_IPS isn't set and a machine of a private network says whose request it is: right behind nginx in docker,
// wrong when clients reach this port themselves (they could say any address). Told once
let warnedPrivate = false;
const warnPrivate = (ip: string, header: string) => {
  if (warnedPrivate || process.env['TRUSTED_PROXY_IPS'] || ip === '::1' || ip.startsWith('127.')) return;
  warnedPrivate = true;
  console.warn(`The address of the clients comes from ${header} of ${ip}. If that is your proxy, set TRUSTED_PROXY_IPS=${ip} (.env); if clients reach this port themselves, set CLIENT_IP_HEADER=none.`);
};
/** for the log at the start: where the address of a client comes from */
export const clientIpPolicy = () => {
  const header = (process.env['CLIENT_IP_HEADER'] || 'x-real-ip').trim().toLowerCase();
  if (header === 'none') return 'the address of the connection';
  return `${header}, when it comes from ${(process.env['TRUSTED_PROXY_IPS'] || '').trim() || 'this machine or a private network (TRUSTED_PROXY_IPS is not set)'}`;
};

let warnedOf = '';
const warnBadProxies = (raw: string, list: string[]) => {
  if (warnedOf === raw || list.every(Boolean)) return;
  warnedOf = raw;
  console.warn(`TRUSTED_PROXY_IPS: only addresses, comma separated; not one: ${raw.split(',').filter((_, i) => !list[i]).map((s) => s.trim()).join(', ')}`);
};

/** a connection from this address may tell the address of the client in CLIENT_IP_HEADER */
export const isTrustedProxyIp = (ip: string): boolean => {
  const value = normalizeIp(ip);
  if (!value) return false;
  const raw = (process.env['TRUSTED_PROXY_IPS'] || '').trim();
  if (!raw) return isPrivateOrLoopback(value);
  const list = raw.split(',').map((s) => normalizeIp(s));
  warnBadProxies(raw, list);
  return list.includes(value);
};

type RequestLike = { socket?: { remoteAddress?: string }; headers?: { [key: string]: string | string[] | undefined } };

/** the address of the client (see above); '' when not known */
export const getClientIp = (req: RequestLike): string => {
  const socketIp = normalizeIp(req.socket?.remoteAddress);
  const headerName = (process.env['CLIENT_IP_HEADER'] || 'x-real-ip').trim().toLowerCase();
  if (headerName === 'none' || !isTrustedProxyIp(socketIp)) return socketIp;
  const raw = req.headers?.[headerName];
  const value = Array.isArray(raw) ? raw[raw.length - 1] : raw;
  if (!value) return socketIp;
  warnPrivate(socketIp, headerName);
  // a list (x-forwarded-for): the one the first trusted proxy added (the last one with one proxy)
  const parts = value.split(',');
  const hops = Math.max(1, Math.floor(Number(process.env['TRUSTED_PROXY_HOPS'] || 1)) || 1);
  return (parts.length >= hops && normalizeIp(parts[parts.length - hops])) || socketIp;
};

/**
 * The key of an address for limits (login failures, sockets per address): an IPv6 address by its /64 network, as one
 * machine usually has a whole /64 and could use a new address for every request.
 */
export const ipLimitKey = (ip: string): string => {
  const value = normalizeIp(ip);
  if (!value) return 'unknown';
  if (isIP(value) !== 6) return value;
  const [head, tail] = value.split('::');
  const left = head ? head.split(':') : [];
  const right = tail !== undefined && tail ? tail.split(':') : [];
  const groups = tail !== undefined ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return groups.slice(0, 4).map((g) => parseInt(g || '0', 16).toString(16)).join(':') + '::/64';
};
