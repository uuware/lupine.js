import { abilityAccessCtrl, bundleManager, common, Permissions } from '@kit.AbilityKit';
import { asset } from '@kit.AssetStoreKit';
import { BusinessError, deviceInfo } from '@kit.BasicServicesKit';
import { connection } from '@kit.NetworkKit';
import { userAuth } from '@kit.UserAuthenticationKit';
import { webview } from '@kit.ArkWeb';
import { BuilderNode, display, FrameNode, KeyboardAvoidMode, NodeContent, window } from '@kit.ArkUI';
import { image } from '@kit.ImageKit';
import { i18n } from '@kit.LocalizationKit';
import { util } from '@kit.ArkTS';
import { fileUri } from '@kit.CoreFileKit';
import native from 'libentry.so';
import { DeviceServices, Launch } from '../services/Device';
import { PlatformServices } from '../services/Platform';
import { PluginHost } from '../plugins/Plugin';
import { createPlugins } from '../plugins/index';

// window.lupine in a web page. ArkTS adds the proxy (lupineNative) some time after the page has loaded, and the page's
// own scripts may call before that: until it is there the messages wait (it looks every 100 ms, for a minute).
const SHIM = 'if(!window.lupine){var q=[],n=0,f=function(){while(q.length&&window.lupineNative)window.lupineNative.postMessage(q.shift());};' +
  'window.lupine={postMessage:function(t){q.push(String(t));f();},flush:f};' +
  'var i=setInterval(function(){f();if(window.lupineNative||++n>600)clearInterval(i);},100);}';

// its messages go to the C++ side
class WebProxy {
  id: number;
  controller: webview.WebviewController;

  constructor(id: number, controller: webview.WebviewController) {
    this.id = id;
    this.controller = controller;
  }

  // where it comes from, in front (WebView in components.ts): \x01, 1 for the page itself (0: a frame in it), its address \n
  postMessage(text: string): void {
    let from = '';
    try {
      const frame = this.controller.getLastJavascriptProxyCallingFrameUrl();
      from = `\u0001${frame === this.controller.getUrl() ? 1 : 0}${frame}\n`;
    } catch (e) {
      console.warn(`lupine: web ${this.id}: a message of an unknown page`);
    }
    native.webEvent(this.id, 'message', from + (from ? String(text) : String(text).replace(/^\u0001/, '')));
  }
}

// a <WebView> of the app: harmony_host.cpp puts its node in the view and says what to show
class WebPage {
  id: number;
  controller: webview.WebviewController = new webview.WebviewController();
  proxy: WebProxy;
  attached: boolean = false;
  // the Web loads about:blank first: what the app shows comes after it (or that load would replace it)
  ready: boolean = false;
  kind: string = '';
  value: string = '';

  constructor(id: number) {
    this.id = id;
    this.proxy = new WebProxy(id, this.controller);
  }

  load(kind: string, value: string): void {
    this.kind = kind;
    this.value = value;
    console.warn(`lupine: web ${this.id} load ${kind} ${value.length} ready=${this.ready}`);
    if (!this.ready || !value) return;
    try {
      // base64: as text it goes into a data: URL, where a # ends it (and other characters break it)
      if (kind === 'html') {
        const bytes = new util.TextEncoder().encodeInto(`<meta charset="utf-8"><script>${SHIM}</script>${value}`);
        this.controller.loadData(new util.Base64Helper().encodeToStringSync(bytes), 'text/html', 'base64');
      }
      else this.controller.loadUrl(value);
    } catch (e) {
      console.error(`lupine: the web view can't load ${kind}: ${JSON.stringify(e)}`);
    }
  }

  pageEnd(url: string): void {
    console.warn(`lupine: web ${this.id} page end ${url.slice(0, 60)} ready=${this.ready}`);
    if (!this.ready) {
      this.ready = true;
      this.load(this.kind, this.value);
      return;
    }
    this.controller.runJavaScript('window.lupine && window.lupine.flush && window.lupine.flush()').catch(() => {});
    native.webEvent(this.id, 'load', url);
  }
}

@Builder
function webBuilder(page: WebPage) {
  Web({ src: 'about:blank', controller: page.controller })
    .width('100%')
    .height('100%')
    .javaScriptAccess(true)
    .domStorageAccess(true)
    .javaScriptProxy({ object: page.proxy, name: 'lupineNative', methodList: ['postMessage'], controller: page.controller })
    .javaScriptOnDocumentStart([{ script: SHIM, scriptRules: ['*'] }])
    .onControllerAttached(() => {
      page.attached = true;
    })
    .onPageEnd((e) => page.pageEnd(e ? e.url : ''))
}

// what only ArkTS can do, for the C++ side
class Bridge {
  exit: () => void = () => {};
  webCreate: (id: number) => FrameNode | null = () => null;
  webLoad: (id: number, kind: string, value: string) => void = () => {};
  webEval: (id: number, script: string) => void = () => {};
  webDestroy: (id: number) => void = () => {};
  permission: (call: number, kind: string) => void = () => {};
  deviceInfo: () => string = () => '';
  networkWatch: () => string = () => 'unknown';
  secure: (call: number, op: string, key: string, value: string) => void = () => {};
  biometrics: (call: number) => void = () => {};
  windowShot: (name: string, scale: number) => boolean = () => false;
  registerFont: (family: string, file: string) => void = () => {};
  device: (call: number, name: string, args: string) => void = () => {};
  deviceSync: (name: string, args: string) => void = () => {};
  platform: (call: number, name: string, args: (Object | null)[]) => boolean = () => false;
}

// networkState(): how the device is connected now
function networkKind(): string {
  try {
    const net = connection.getDefaultNetSync();
    if (!net || net.netId === 0) return 'none';
    const types = connection.getNetCapabilitiesSync(net).bearerTypes;
    if (types.includes(connection.NetBearType.BEARER_WIFI)) return 'wifi';
    if (types.includes(connection.NetBearType.BEARER_CELLULAR)) return 'cellular';
    if (types.includes(connection.NetBearType.BEARER_ETHERNET)) return 'ethernet';
    return 'unknown';
  } catch (e) {
    return 'unknown';
  }
}

// secureStorage: the Asset store of the system (encrypted, only for this app)
const utf8 = new util.TextEncoder();
function assetKey(key: string): asset.AssetMap {
  const m: asset.AssetMap = new Map();
  m.set(asset.Tag.ALIAS, utf8.encodeInto(key));
  return m;
}
async function secureOp(op: string, key: string, value: string): Promise<string | null> {
  if (op === 'get') {
    const query = assetKey(key);
    query.set(asset.Tag.RETURN_TYPE, asset.ReturnType.ALL);
    try {
      const found = await asset.query(query);
      const secret = found.length ? found[0].get(asset.Tag.SECRET) as Uint8Array : undefined;
      return secret ? util.TextDecoder.create('utf-8').decodeToString(secret) : null;
    } catch (e) {
      if ((e as BusinessError).code === asset.ErrorCode.NOT_FOUND) return null;
      throw e as Error;
    }
  }
  try {
    await asset.remove(assetKey(key));
  } catch (e) {
    if ((e as BusinessError).code !== asset.ErrorCode.NOT_FOUND) throw e as Error;
  }
  if (op === 'set') {
    const item = assetKey(key);
    item.set(asset.Tag.SECRET, utf8.encodeInto(value));
    item.set(asset.Tag.ACCESSIBILITY, asset.Accessibility.DEVICE_FIRST_UNLOCKED);
    await asset.add(item);
  }
  return null;
}

// requestPermission: what the user is asked for (module.json5 has them, with the reasons)
function permissionsOf(kind: string): Permissions[] {
  if (kind === 'microphone') return ['ohos.permission.MICROPHONE'];
  if (kind === 'camera') return ['ohos.permission.CAMERA'];
  if (kind === 'location') return ['ohos.permission.APPROXIMATELY_LOCATION', 'ohos.permission.LOCATION'];
  return [];
}

// The page only holds a slot: harmony_host.cpp makes the nodes of the app in it.
@Entry
@Component
struct Index {
  private content: NodeContent = new NodeContent();
  private pages: Map<number, WebPage> = new Map();
  private webNodes: Map<number, BuilderNode<[WebPage]>> = new Map();

  aboutToAppear(): void {
    // the keyboard is in the insets of the window (EntryAbility): ArkUI must not push the page up as well
    this.getUIContext().setKeyboardAvoidMode(KeyboardAvoidMode.NONE);
    const context = getContext(this) as common.UIAbilityContext;
    const bridge = new Bridge();
    bridge.exit = () => {
      context.terminateSelf();
    };
    bridge.webCreate = (id: number) => {
      const page = new WebPage(id);
      const node = new BuilderNode<[WebPage]>(this.getUIContext());
      node.build(wrapBuilder<[WebPage]>(webBuilder), page);
      this.pages.set(id, page);
      this.webNodes.set(id, node);
      return node.getFrameNode();
    };
    bridge.webLoad = (id: number, kind: string, value: string) => {
      this.pages.get(id)?.load(kind, value);
    };
    bridge.webEval = (id: number, script: string) => {
      const page = this.pages.get(id);
      if (page && page.attached) page.controller.runJavaScript(script).catch(() => {});
    };
    bridge.webDestroy = (id: number) => {
      this.webNodes.get(id)?.dispose();
      this.webNodes.delete(id);
      this.pages.delete(id);
    };
    bridge.permission = (call: number, kind: string) => {
      const list = permissionsOf(kind);
      if (list.length === 0) {
        native.reply(call, true, 'granted');
        return;
      }
      abilityAccessCtrl.createAtManager().requestPermissionsFromUser(context, list)
        .then((r) => native.reply(call, true, r.authResults.every((x) => x === 0) ? 'granted' : 'denied'))
        .catch((e: BusinessError) => native.reply(call, false, `permission: ${e.message}`));
    };
    bridge.deviceInfo = () => {
      const bundle = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT);
      const config = context.config;
      return [deviceInfo.distributionOSVersion || deviceInfo.osFullName, deviceInfo.marketName || deviceInfo.productModel, deviceInfo.manufacture,
        bundle.versionName, bundle.name, deviceInfo.deviceType === 'tablet' ? '1' : '0', String(display.getDefaultDisplaySync().densityPixels),
        i18n.getTimeZone().getID(), i18n.System.is24HourClock() ? '1' : '0', String(config.fontSizeScale ?? 1), '0'].join('\n');
    };
    bridge.networkWatch = () => {
      // the changes as events of the app (node 0)
      const watch = connection.createNetConnection();
      const send = () => native.webEvent(0, 'network', networkKind());
      watch.on('netAvailable', send);
      watch.on('netLost', send);
      watch.on('netUnavailable', send);
      watch.on('netCapabilitiesChange', send);
      watch.register(() => {});
      return networkKind();
    };
    bridge.secure = (call: number, op: string, key: string, value: string) => {
      secureOp(op, key, value)
        .then((r) => native.reply(call, true, r))
        .catch((e: BusinessError) => native.reply(call, false, `secureStorage: ${e.message} (${e.code})`));
    };
    bridge.biometrics = (call: number) => {
      // what the device has and the user has set up (without ohos.permission.ACCESS_BIOMETRIC: none)
      const has = (type: userAuth.UserAuthType) => {
        try {
          userAuth.getAvailableStatus(type, userAuth.AuthTrustLevel.ATL3);
          return true;
        } catch (e) {
          return false;
        }
      };
      native.reply(call, true, has(userAuth.UserAuthType.FACE) ? 'face' : has(userAuth.UserAuthType.FINGERPRINT) ? 'fingerprint' : 'none');
    };
    // the test's screenshot: the whole window, as JPEG (picture(name, null, why): it failed)
    bridge.windowShot = (name: string, scale: number) => {
      window.getLastWindow(context)
        .then((w) => w.snapshot())
        .then(async (pixels) => {
          await pixels.scale(scale, scale);
          const jpeg = await image.createImagePacker().packToData(pixels, { format: 'image/jpeg', quality: 75 });
          pixels.release();
          native.picture(name, jpeg);
        })
        .catch((e: BusinessError) => native.picture(name, null, `${e.message} (${e.code})`));
      return true;
    };
    // font.load: buttons and fields are drawn by ArkUI, which has its own fonts
    bridge.registerFont = (family: string, file: string) => {
      try {
        this.getUIContext().getFont().registerFont({ familyName: family, familySrc: fileUri.getUriFromPath(file) });
      } catch (e) {
        console.error(`lupine: registerFont ${family}: ${JSON.stringify(e)}`);
      }
    };
    // notifications, speech, motion, where it is (arguments separated by U+001F)
    const device = new DeviceServices(context);
    bridge.device = (call: number, name: string, args: string) => device.call(call, name, args.split('\u001f'));
    bridge.deviceSync = (name: string, args: string) => device.callSync(name, args.split('\u001f'));
    // the window, pickers, sharing, the store (services/Platform.ets) and the plugins of the app (plugins/)
    PluginHost.start(createPlugins(context));
    const platform = new PlatformServices(context);
    bridge.platform = (call: number, name: string, args: (Object | null)[]) => platform.handle(call, name, args);
    native.start(this.content, context.resourceManager, context.filesDir, context.cacheDir, i18n.System.getSystemLocale(),
      display.getDefaultDisplaySync().densityPixels, bridge);
    // a notification that has started the app
    if (Launch.notification) {
      native.webEvent(0, 'notification', Launch.notification);
      Launch.notification = '';
    }
  }

  onBackPress(): boolean {
    return native.back();
  }

  build() {
    Stack() {
      ContentSlot(this.content)
    }.width('100%').height('100%')
  }
}
