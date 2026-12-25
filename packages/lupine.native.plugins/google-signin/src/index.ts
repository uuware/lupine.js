import { native, onURL, openURL, Platform } from 'lupine.native.core';

/** e.message if the user has cancelled */
export const CANCELLED = 'cancelled';

export interface BrowserSignIn {
  /** a web client */
  clientId: string;
  /** https page that is registered for it; it has to open `<scheme>://...?id_token=&state=` with what it gets after the # */
  redirect: string;
  /** option `scheme` of the plugin */
  scheme: string;
  /** what the page recognizes, in front of `_<nonce>` */
  state: string;
  /** a random text of your server for this sign-in: the token has it, so the server can refuse one made for another (default: a random one) */
  nonce?: string;
}

const random = () => Array.from({ length: 4 }, () => Math.random().toString(36).slice(2)).join('');
let stop = () => {};

// until a link of the app comes back, or the next call
const browse = (url: string, scheme: string) =>
  new Promise<string>((resolve, reject) => {
    stop();
    const off = onURL((back) => {
      if (!back.startsWith(`${scheme}:`)) return;
      off();
      resolve(back);
    });
    stop = () => {
      off();
      reject(new Error(CANCELLED));
    };
    openURL(url).catch(reject);
  });

export const GoogleSignIn = {
  available: () => Platform.OS === 'ios' || Platform.OS === 'macos' || Platform.OS === 'android',
  /** -> the id token, for the server. Its audience is the web client on Android and the iOS client on Apple. */
  signIn: (p: { webClientId: string; iosClientId?: string }): Promise<string> => native.call('google.signIn', p.webClientId, p.iosClientId || ''),
  /** With a web client, in a sheet of the browser on Apple and in the browser on Android (without Google services too). */
  signInWithBrowser: async (p: BrowserSignIn): Promise<string> => {
    const nonce = random();
    const query = { response_type: 'id_token', client_id: p.clientId, scope: 'openid email profile', redirect_uri: p.redirect, state: `${p.state}_${nonce}`, nonce: p.nonce || random() };
    const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + Object.entries(query).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    const back: string = Platform.OS === 'android' ? await browse(url, p.scheme) : await native.call('google.browser', url, p.scheme);
    const answer = new URLSearchParams(back.replace(/^[^?#]*[?#]/, ''));
    if (answer.get('state') !== query.state) throw new Error('wrong state');
    const token = answer.get('id_token');
    if (!token) throw new Error(answer.get('error') || 'no token');
    return token;
  },
  signOut: (): Promise<void> => native.call('google.signOut'),
};
