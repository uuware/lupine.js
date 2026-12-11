import { common, Want } from '@kit.AbilityKit';
import * as wx from '@tencent/wechat_open_sdk';
import { LupinePlugin } from '../Plugin';

// WeChat OpenSDK for HarmonyOS (ohpm @tencent/wechat_open_sdk). Answers are JSON: { errCode, errStr, code?, state? },
// as on Android. WeChat answers by starting EntryAbility again (onNewWant): PluginHost gives the Want to want().

class Answer {
  errCode: number = 0;
  errStr: string = '';
  code?: string;
  state?: string;
}

function json(code: number, text?: string): string {
  const a = new Answer();
  a.errCode = code;
  a.errStr = text ?? '';
  return JSON.stringify(a);
}

class PayOrder {
  appid?: string;
  partnerid?: string;
  prepayid?: string;
  noncestr?: string;
  timestamp?: string;
  package?: string;
  sign?: string;
}

class Handler implements wx.WXApiEventHandler {
  private got: (r: wx.BaseResp) => void;

  constructor(got: (r: wx.BaseResp) => void) {
    this.got = got;
  }

  onReq(req: wx.BaseReq): void {}

  onResp(resp: wx.BaseResp): void {
    this.got(resp);
  }
}

export class WechatPlugin implements LupinePlugin {
  prefix: string = 'wechat.';
  private context: common.UIAbilityContext;
  private api: wx.WXApi | null = null;
  // auth, pay, share: who waits for the answer
  private waiting: Map<string, (text: string) => void> = new Map();
  private handler: wx.WXApiEventHandler;

  constructor(context: common.UIAbilityContext) {
    this.context = context;
    this.handler = new Handler((r: wx.BaseResp) => {
      if (r instanceof wx.SendAuthResp) {
        const a = new Answer();
        a.errCode = r.errCode;
        a.errStr = r.errStr ?? '';
        a.code = r.code ?? '';
        a.state = r.state ?? '';
        this.answer('auth', JSON.stringify(a));
      } else if (r instanceof wx.PayResp) this.answer('pay', json(r.errCode, r.errStr));
      else this.answer('share', json(r.errCode, r.errStr));
    });
  }

  private answer(kind: string, text: string): void {
    const done = this.waiting.get(kind);
    this.waiting.delete(kind);
    if (done) done(text);
  }

  want(want: Want): boolean {
    try {
      return this.api ? this.api.handleWant(want, this.handler) : false;
    } catch (e) {
      return false;
    }
  }

  async call(name: string, a: (Object | null)[]): Promise<Object | null> {
    const text = (i: number) => (a[i] === null || a[i] === undefined ? '' : String(a[i]));
    switch (name) {
      // (appId, universalLink: iOS)
      case 'wechat.register':
        this.api = wx.WXAPIFactory.createWXAPI(text(0));
        return true;
      case 'wechat.isInstalled':
        return this.api ? this.api.isWXAppInstalled() : false;
      case 'wechat.login': {
        const req = new wx.SendAuthReq();
        req.scope = text(0);
        req.state = text(1);
        req.isOption1 = false;
        req.nonAutomatic = true;
        return this.send('auth', req);
      }
      case 'wechat.pay': {
        const p = JSON.parse(text(0)) as PayOrder;
        const req = new wx.PayReq();
        req.appId = p.appid ?? '';
        req.partnerId = p.partnerid ?? '';
        req.prepayId = p.prepayid ?? '';
        req.nonceStr = p.noncestr ?? '';
        req.timeStamp = p.timestamp ?? '';
        req.packageValue = p.package ?? 'Sign=WXPay';
        req.sign = p.sign ?? '';
        return this.send('pay', req);
      }
      // (url, title, description, thumb: bytes up to 32 KB or null, scene: 0 chat, 1 moments)
      case 'wechat.shareWebpage': {
        const page = new wx.WXWebpageObject();
        page.webpageUrl = text(0);
        const message = new wx.WXMediaMessage();
        message.mediaObject = page;
        message.title = text(1).slice(0, 512);
        message.description = text(2).slice(0, 1024);
        const thumb = a[3];
        if (thumb instanceof ArrayBuffer && thumb.byteLength <= 32 * 1024) message.thumbData = new Uint8Array(thumb);
        const req = new wx.SendMessageToWXReq();
        req.transaction = `webpage${Date.now()}`;
        req.message = message;
        req.scene = a[4] === 1 ? wx.SendMessageToWXReq.WXSceneTimeline : wx.SendMessageToWXReq.WXSceneSession;
        return this.send('share', req);
      }
      case 'wechat.openCustomerService': {
        if (!this.api) return false;
        const req = new wx.OpenCustomerServiceChatReq();
        req.corpId = text(0);
        req.url = text(1);
        return await this.api.sendReq(this.context, req);
      }
      default:
        throw new Error(`${name} is not available on harmony`);
    }
  }

  private async send(kind: string, req: wx.BaseReq): Promise<string> {
    const api = this.api;
    if (!api) throw new Error('WeChat is not registered');
    // an older request of this kind will not be answered any more
    this.answer(kind, json(-2, 'superseded'));
    const answer = new Promise<string>((done) => this.waiting.set(kind, done));
    if (!(await api.sendReq(this.context, req))) {
      this.waiting.delete(kind);
      throw new Error('WeChat did not accept the request');
    }
    return answer;
  }
}
