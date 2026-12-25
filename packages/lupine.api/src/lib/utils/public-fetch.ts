// A request of the server to an address that a user (or a record) chose: only to the public internet.
//
// The name is looked up once, by the connection itself, and an address of this machine, a private network or the
// metadata of a cloud is refused there: a name that answers differently the second time (DNS rebinding) gets nowhere.
// Redirects are not followed (the answer is the 3xx), the size and the time are limited.
import dns from 'dns';
import http from 'http';
import https from 'https';
import net from 'net';
import zlib from 'zlib';
import { classifyIpAddress } from './safe-path';

export class PublicFetchError extends Error {
  constructor(
    /** bad_url: not http(s), or not on the internet; no_host; too_big; timeout; http: the connection failed */
    public code: 'bad_url' | 'no_host' | 'too_big' | 'timeout' | 'http',
    message: string
  ) {
    super(message);
  }
}

export interface PublicFetchOptions {
  method?: string;
  headers?: { [name: string]: string };
  body?: string | Buffer;
  /** 10000 ms */
  timeout?: number;
  /** of the answer, 1 MB */
  maxBytes?: number;
}
export interface PublicFetchResult {
  status: number;
  ok: boolean;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

const REFUSED = 'Not to this machine or a private network.';
const lookupPublic: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, list) => {
    const done = callback as (err: Error | null, address: string | dns.LookupAddress[], family?: number) => void;
    const addresses = (list || []) as unknown as dns.LookupAddress[];
    if (err || !addresses.length) return done(new PublicFetchError('no_host', `No such host: ${hostname}.`), '', 4);
    if (addresses.some((a) => classifyIpAddress(a.address) !== 'public')) return done(new PublicFetchError('bad_url', REFUSED), '', 4);
    if ((options as dns.LookupAllOptions).all) return done(null, addresses);
    done(null, addresses[0].address, addresses[0].family);
  });
};

/** the address when a request may go to it (its host is looked up later, by the connection), else a PublicFetchError */
export const checkPublicUrl = (address: string | URL): URL => {
  let url: URL;
  try {
    url = new URL(String(address));
  } catch {
    throw new PublicFetchError('bad_url', `Not an address: ${String(address).slice(0, 200)}.`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new PublicFetchError('bad_url', 'http or https only.');
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (!host || host === 'localhost' || /\.(localhost|local|internal)$/.test(host)) throw new PublicFetchError('bad_url', REFUSED);
  if (net.isIP(host) && classifyIpAddress(host) !== 'public') throw new PublicFetchError('bad_url', REFUSED);
  return url;
};

export const fetchPublic = async (address: string | URL, o: PublicFetchOptions = {}): Promise<PublicFetchResult> => {
  const url = checkPublicUrl(address);
  const max = o.maxBytes ?? 1024 * 1024;
  const headers: http.OutgoingHttpHeaders = { accept: '*/*', 'accept-encoding': 'gzip, deflate, br' };
  for (const [name, value] of Object.entries(o.headers || {})) headers[name.toLowerCase()] = value;
  delete headers['transfer-encoding'];
  delete headers['host'];
  if (o.body !== undefined) headers['content-length'] = Buffer.byteLength(o.body);
  return new Promise<PublicFetchResult>((resolve, reject) => {
    let req: http.ClientRequest;
    const fail = (e: any) => {
      clearTimeout(timer);
      req?.destroy();
      reject(e instanceof PublicFetchError ? e : new PublicFetchError('http', String(e?.message || e)));
    };
    const timer = setTimeout(() => fail(new PublicFetchError('timeout', 'It took too long.')), o.timeout ?? 10000);
    try {
      req = (url.protocol === 'https:' ? https : http).request(url, { method: (o.method || 'GET').toUpperCase(), headers, lookup: lookupPublic, agent: false }, (res) => {
        const how = String(res.headers['content-encoding'] || '').toLowerCase();
        const unzip = how === 'gzip' || how === 'x-gzip' ? zlib.createGunzip() : how === 'deflate' ? zlib.createInflate() : how === 'br' ? zlib.createBrotliDecompress() : null;
        const stream: NodeJS.ReadableStream = unzip ? res.pipe(unzip) : res;
        const parts: Buffer[] = [];
        let size = 0;
        res.on('error', fail);
        res.on('aborted', () => fail(new Error('The connection was closed.')));
        stream.on('error', fail);
        stream.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > max) return fail(new PublicFetchError('too_big', `The answer is bigger than ${Math.round(max / 1024)} KB.`));
          parts.push(chunk);
        });
        stream.on('end', () => {
          clearTimeout(timer);
          const status = res.statusCode || 0;
          resolve({ status, ok: status >= 200 && status < 300, headers: res.headers, body: Buffer.concat(parts) });
        });
      });
      req.on('error', fail);
      req.end(o.body);
    } catch (e) {
      fail(e); // a header or a method that can't be sent
    }
  });
};
