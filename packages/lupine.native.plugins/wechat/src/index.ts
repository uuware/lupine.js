import { native, Platform } from 'lupine.native.core';

/**
 * errCode: 0 ok, -2 cancelled (also by a newer request), -4 denied (login), WX_NO_ANSWER: the user came back without
 * an answer of WeChat (whether a payment was made is known to the server only).
 */
export interface WechatAnswer {
  errCode: number;
  errStr?: string;
  code?: string;
  state?: string;
}
export const WX_NO_ANSWER = -99;

/** What WeChat answers, or WX_NO_ANSWER when the app has been in front again for graceMs. */
const ask = (graceMs: number, name: string, ...args: any[]) =>
  new Promise<WechatAnswer>((done, fail) => {
    let timer: any;
    let left = false;
    const finish = () => {
      clearTimeout(timer);
      off();
    };
    const off = native.on('appState', (state) => {
      clearTimeout(timer);
      if (state !== 'active') left = true;
      else if (left) {
        timer = setTimeout(() => {
          finish();
          done({ errCode: WX_NO_ANSWER, errStr: 'no answer from WeChat' });
        }, graceMs);
      }
    });
    native.call(`wechat.${name}`, ...args).then(
      (text) => {
        finish();
        done(JSON.parse(text));
      },
      (e) => {
        finish();
        fail(e);
      }
    );
  });

let registered: Promise<boolean> | null = null;

export const Wechat = {
  /** is the SDK part of this platform? */
  available: () => Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'harmony',
  /** Before everything else; only the first call counts. */
  register: (appId: string, universalLink = ''): Promise<boolean> =>
    (registered =
      registered ||
      native.call('wechat.register', appId, universalLink).catch(() => {
        registered = null;
        return false;
      })),
  isInstalled: (): Promise<boolean> => native.call('wechat.isInstalled').catch(() => false),
  /** -> code, which the server exchanges */
  login: (state: string, scope = 'snsapi_userinfo') => ask(4000, 'login', scope, state),
  /** what the server has signed: appid partnerid prepayid noncestr timestamp package sign */
  pay: (p: { [name: string]: string }) => ask(4000, 'pay', JSON.stringify(p)),
  shareWebpage: (p: { url: string; title: string; description?: string; thumb?: Uint8Array; timeline?: boolean }) =>
    ask(1500, 'shareWebpage', p.url, p.title, p.description || '', p.thumb ? p.thumb.buffer.slice(p.thumb.byteOffset, p.thumb.byteOffset + p.thumb.byteLength) : null, p.timeline ? 1 : 0),
  openCustomerService: (corpId: string, url: string): Promise<boolean> => native.call('wechat.openCustomerService', corpId, url),
};
