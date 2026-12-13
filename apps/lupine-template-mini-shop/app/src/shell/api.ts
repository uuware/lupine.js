import { Platform, webEnv } from 'lupine.native.core';

// The server of the shop (api/ of this template), if there is one: orders and bookings go to it, the shop sees them in
// its admin pages (/admin) and changes their status, the app reads the status back. Without a server the app keeps
// everything on the device, as a demo or for a shop that takes orders at the counter.
//
// The address: in the browser the page comes from the server ('' = the same address). A native app or a mini program
// needs WEB.API_BASE_URL of the env file (.env.mobile for releases; a mini program also needs the address in the
// request domains of its admin page, with https). Without it there is no server.

export interface Answer {
  status: string;
  code?: string;
  message?: string;
  offline?: boolean;
  [key: string]: any;
}

const native = Platform.OS !== 'web';
let base: string | null = native ? webEnv('API_BASE_URL', '').replace(/\/+$/, '') || null : '';

/** there is a server to send to */
export const hasServer = () => base !== null;
/** another server, or none (null): the tests */
export const setServer = (address: string | null) => {
  base = address === null ? null : address.replace(/\/+$/, '');
};

export const call = async (path: string, body?: object): Promise<Answer> => {
  if (base === null) return { status: 'error', offline: true, message: 'no server' };
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 15000);
  try {
    const headers: { [name: string]: string } = { Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined, signal: abort.signal });
    const json = JSON.parse(await response.text());
    return json && typeof json.status === 'string' ? json : { status: 'error', message: `HTTP ${response.status}` };
  } catch {
    return { status: 'error', offline: true, message: 'offline' };
  } finally {
    clearTimeout(timer);
  }
};
