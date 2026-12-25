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
  /**
   * A random text of your server for this sign-in. The token has 's256.' and its SHA-256 (hex) as nonce: send the nonce
   * with the token, and the server compares. On Android the token comes back through a link that another app could catch;
   * without the nonce, which only this app has, it is of no use there (the members of lupine.cms do this).
   */
  nonce?: string;
}

const random = () => crypto.randomUUID().replace(/-/g, '');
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
  signIn: (p: { webClientId: string; iosClientId?: string; /** a random text of your server for this sign-in: the token has it */ nonce?: string }): Promise<string> =>
    native.call('google.signIn', p.webClientId, p.iosClientId || '', p.nonce || ''),
  /** With a web client, in a sheet of the browser on Apple and in the browser on Android (without Google services too). */
  signInWithBrowser: async (p: BrowserSignIn): Promise<string> => {
    const nonce = random();
    const hashed = p.nonce ? 's256.' + (await native.call('pack.sha256', new TextEncoder().encode(p.nonce).buffer)) : random();
    const query = { response_type: 'id_token', client_id: p.clientId, scope: 'openid email profile', redirect_uri: p.redirect, state: `${p.state}_${nonce}`, nonce: hashed };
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
