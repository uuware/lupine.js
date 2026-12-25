import { bundleManager, common, Want } from '@kit.AbilityKit';
import { commentManager, productViewManager } from '@kit.AppGalleryKit';
import { uniformTypeDescriptor } from '@kit.ArkData';
import { window } from '@kit.ArkUI';
import { audio } from '@kit.AudioKit';
import { BusinessError, deviceInfo, print, settings } from '@kit.BasicServicesKit';
import { camera, cameraPicker } from '@kit.CameraKit';
import { fileIo as fs, fileUri, picker } from '@kit.CoreFileKit';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { vibrator } from '@kit.SensorServiceKit';
import { systemShare } from '@kit.ShareKit';
import { userAuth } from '@kit.UserAuthenticationKit';
import native from 'libentry.so';
import { PluginHost } from '../plugins/Plugin';
import { WebSockets } from './WebSockets';

// The calls of the platform that need ArkTS (the window, pickers, sharing, the stores of the system) for
// harmony_host.cpp, and those of the plugins of the app: handle() is true when one of them has the call; the answer
// goes back with native.reply() (text, a number, a boolean, an ArrayBuffer or null).

function message(e: Object): string {
  const b = e as BusinessError;
  if (!b || !b.message) return String(e);
  return b.code === undefined ? b.message : `${b.message} (${b.code})`;
}

function text(args: (Object | null)[], i: number): string {
  const v = args[i];
  return v === null || v === undefined ? '' : String(v);
}

// the file names of a type as the pickers want them: ".mxl", "audio/*" and "image/png" alike
const GROUPS: Record<string, string[]> = {
  'image/*': ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.heic', '.heif'],
  'audio/*': ['.mp3', '.m4a', '.aac', '.wav', '.flac', '.ogg', '.opus', '.amr', '.mid', '.midi'],
  'video/*': ['.mp4', '.mov', '.m4v', '.mkv', '.webm', '.3gp'],
  'text/*': ['.txt', '.csv', '.md', '.html', '.xml', '.json'],
};

function suffixesOf(types: string): string[] {
  const out: string[] = [];
  for (const raw of types.split(',')) {
    const t = raw.trim().toLowerCase();
    if (!t || t === '*/*') return [];
    if (t.startsWith('.')) out.push(t);
    else if (GROUPS[t]) out.push(...GROUPS[t]);
    else {
      try {
        const id = uniformTypeDescriptor.getUniformDataTypeByMIMEType(t);
        out.push(...uniformTypeDescriptor.getTypeDescriptor(id).filenameExtensions);
      } catch (e) {
        // a type that the system doesn't know
      }
    }
  }
  return Array.from(new Set(out));
}

function extensionOf(path: string): string {
  const name = path.split('/').pop() || '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export class PlatformServices {
  private context: common.UIAbilityContext;
  private sockets: WebSockets = new WebSockets();

  constructor(context: common.UIAbilityContext) {
    this.context = context;
  }

  // true: it answers with native.reply()
  handle(call: number, name: string, args: (Object | null)[]): boolean {
    const plugin = PluginHost.find(name);
    let work: Promise<Object | null> | null = null;
    try {
      work = plugin ? plugin.call(name, args) : this.run(name, args);
    } catch (e) {
      native.reply(call, false, message(e));
      return true;
    }
    if (!work) return false;
    work.then((r) => native.reply(call, true, r)).catch((e: Object) => native.reply(call, false, message(e)));
    return true;
  }

  private run(name: string, a: (Object | null)[]): Promise<Object | null> | null {
    switch (name) {
      case 'ws.open':
        this.sockets.open(Number(a[0]), text(a, 1), text(a, 2));
        return Promise.resolve(null);
      case 'ws.send':
        return this.sockets.send(Number(a[0]), a[1] instanceof ArrayBuffer ? a[1] as ArrayBuffer : text(a, 1));
      case 'ws.close':
        return this.sockets.close(Number(a[0]), Number(a[1]), text(a, 2));
      case 'link.open':
        return this.open(text(a, 0));
      case 'link.canOpen':
        return Promise.resolve(this.canOpen(text(a, 0)));
      case 'share':
        return this.share(text(a, 0), text(a, 1), text(a, 2), text(a, 3));
      case 'haptics':
        return this.haptics(text(a, 0));
      case 'device.vibrate':
        return this.vibrate(text(a, 0).split(',').map(Number).filter((n) => n >= 0));
      case 'keepAwake':
        return this.withWindow((w) => w.setWindowKeepScreenOn(a[0] === true));
      case 'statusBar':
        // light: white text, for a dark page
        return this.withWindow((w) => w.setWindowSystemBarProperties({ statusBarContentColor: text(a, 0) === 'light' ? '#FFFFFF' : '#000000' }));
      case 'orientation': {
        const o = text(a, 0);
        const value = o === 'portrait' ? window.Orientation.AUTO_ROTATION_PORTRAIT : o === 'landscape' ? window.Orientation.AUTO_ROTATION_LANDSCAPE : window.Orientation.UNSPECIFIED;
        return this.withWindow((w) => w.setPreferredOrientation(value));
      }
      case 'device.brightness':
        return this.brightness();
      case 'device.setBrightness': {
        // -1 (null): as the system has it
        const v = Number(a[0]);
        return this.withWindow((w) => w.setWindowBrightness(v < 0 ? -1 : Math.min(1, v)));
      }
      case 'device.volume':
        return this.volume();
      case 'device.openSettings':
        return this.openSettings();
      case 'device.requestReview':
        return this.review();
      case 'biometrics.authenticate':
        return this.authenticate(text(a, 0));
      case 'pick.image':
        return a[0] === true ? this.photo() : this.pickImages(a[1] === true);
      case 'pick.file':
        return this.pickFiles(text(a, 0), a[1] === true);
      case 'save.image':
        return this.saveImage(text(a, 0));
      case 'print':
        return print.print([fileUri.getUriFromPath(text(a, 0))], this.context).then(() => null);
      default:
        return null;
    }
  }

  private async withWindow(work: (w: window.Window) => Promise<void>): Promise<null> {
    await work(await window.getLastWindow(this.context));
    return null;
  }

  // ---- links

  private async open(url: string): Promise<null> {
    try {
      // a page in the browser, or the app that has the link
      await this.context.openLink(url, { appLinkingOnly: false });
    } catch (e) {
      const want: Want = { action: 'ohos.want.action.viewData', entities: ['entity.system.browsable'], uri: url };
      await this.context.startAbility(want);
    }
    return null;
  }

  // other schemes than web pages only when module.json5 lists them (querySchemes: lupineNative.harmony.querySchemes)
  private canOpen(url: string): boolean {
    if (/^https?:/i.test(url)) return true;
    try {
      return bundleManager.canOpenLink(url);
    } catch (e) {
      return false;
    }
  }

  // ---- sharing: text and a link together, or a file

  private async share(words: string, url: string, file: string, title: string): Promise<null> {
    const records: systemShare.SharedRecord[] = [];
    if (file) {
      let utd = 'general.file';
      try {
        utd = uniformTypeDescriptor.getUniformDataTypeByFilenameExtension(`.${extensionOf(file)}`);
      } catch (e) {
        // as any file
      }
      records.push({ utd: utd, uri: fileUri.getUriFromPath(file), title: title || undefined });
    }
    const all = [words, url].filter((t) => t.length > 0).join('\n');
    if (url && !words && !file) records.push({ utd: 'general.hyperlink', content: url, title: title || undefined });
    else if (all) records.push({ utd: 'general.text', content: all, title: title || undefined });
    if (records.length === 0) throw new Error('share: nothing to share');
    const data = new systemShare.SharedData(records[0]);
    for (let i = 1; i < records.length; i++) data.addRecord(records[i]);
    await new systemShare.ShareController(data).show(this.context, { previewMode: systemShare.SharePreviewMode.DETAIL, selectionMode: systemShare.SelectionMode.SINGLE });
    return null;
  }

  // ---- what the hand feels

  private async haptics(kind: string): Promise<null> {
    const effect = kind === 'success' ? 'haptic.notice.success' : kind === 'error' ? 'haptic.notice.fail' : kind === 'warning' ? 'haptic.notice.warning'
      : kind === 'heavy' ? 'haptic.effect.sharp' : kind === 'medium' ? 'haptic.effect.hard' : kind === 'selection' ? 'haptic.clock.timer' : 'haptic.effect.soft';
    let supported = false;
    try {
      supported = vibrator.isSupportEffectSync(effect);
    } catch (e) {
      // older systems
    }
    try {
      if (supported) await vibrator.startVibration({ type: 'preset', effectId: effect, count: 1 }, { usage: 'touch' });
      else await vibrator.startVibration({ type: 'time', duration: kind === 'heavy' ? 40 : kind === 'medium' ? 25 : 12 }, { usage: 'touch' });
    } catch (e) {
      // refused when the user has turned it off
    }
    return null;
  }

  // on, off, on ... (ms)
  private async vibrate(pattern: number[]): Promise<null> {
    if (pattern.length === 0) pattern = [400];
    let at = 0;
    for (let i = 0; i < pattern.length; i += 2) {
      const duration = pattern[i];
      if (duration > 0) setTimeout(() => {
        vibrator.startVibration({ type: 'time', duration: duration }, { usage: 'notification' }).catch(() => {});
      }, at);
      at += duration + (pattern[i + 1] ?? 0);
    }
    return null;
  }

  // ---- the screen and the sound

  // 0 to 1: what the app has set, else that of the system
  private async brightness(): Promise<number> {
    const w = await window.getLastWindow(this.context);
    const own = w.getWindowProperties().brightness;
    if (own >= 0) return own;
    const system = Number(settings.getValueSync(this.context, settings.display.SCREEN_BRIGHTNESS_STATUS, '-1'));
    if (!(system >= 0)) throw new Error('brightness: not available');
    return Math.min(1, system / 255);
  }

  // that of music, 0 to 1
  private async volume(): Promise<number> {
    const group = await audio.getAudioManager().getVolumeManager().getVolumeGroupManager(audio.DEFAULT_VOLUME_GROUP_ID);
    const type = audio.AudioVolumeType.MEDIA;
    const now = await group.getVolume(type);
    const min = await group.getMinVolume(type);
    const max = await group.getMaxVolume(type);
    return max > min ? (now - min) / (max - min) : 0;
  }

  // ---- the system and the store

  // the page of this app in Settings (permissions, notifications)
  private async openSettings(): Promise<null> {
    const want: Want = {
      bundleName: 'com.huawei.hmos.settings',
      abilityName: 'com.huawei.hmos.settings.MainAbility',
      uri: 'application_info_entry',
      parameters: { pushParams: this.context.abilityInfo.bundleName },
    };
    await this.context.startAbility(want);
    return null;
  }

  // the review dialog of AppGallery (API 20), else the page of the app there
  private async review(): Promise<null> {
    if (deviceInfo.sdkApiVersion >= 20) {
      await commentManager.showCommentDialog(this.context);
      return null;
    }
    const want: Want = { parameters: { bundleName: this.context.abilityInfo.bundleName } };
    productViewManager.loadProduct(this.context, want, { onError: (e: BusinessError) => console.warn(`lupine: review: ${e.message}`) });
    return null;
  }

  private authenticate(reason: string): Promise<boolean> {
    return new Promise<boolean>((done, fail) => {
      const challenge = cryptoFramework.createRandom().generateRandomSync(32).data;
      const auth = userAuth.getUserAuthInstance(
        { challenge: challenge, authType: [userAuth.UserAuthType.FACE, userAuth.UserAuthType.FINGERPRINT, userAuth.UserAuthType.PIN], authTrustLevel: userAuth.AuthTrustLevel.ATL3 },
        { title: reason || ' ' });
      auth.on('result', {
        onResult: (r: userAuth.UserAuthResult) => {
          if (r.result === userAuth.UserAuthResultCode.SUCCESS) done(true);
          else if (r.result === userAuth.UserAuthResultCode.CANCELED || r.result === userAuth.UserAuthResultCode.FAIL) done(false);
          else fail(new Error(`biometrics: ${r.result}`));
        },
      });
      auth.start();
    });
  }

  // ---- pictures and files: copies in the cache folder (cache/picked/<time>/<name>), as on Android

  private copy(uri: string): string {
    const dir = `${this.context.cacheDir}/picked/${Date.now()}${Math.floor(Math.random() * 1000)}`;
    fs.mkdirSync(dir, true);
    let name = decodeURIComponent(uri.split('/').pop() || 'file').replace(/[\\/:]/g, '_');
    if (!name) name = 'file';
    const from = fs.openSync(uri, fs.OpenMode.READ_ONLY);
    try {
      fs.copyFileSync(from.fd, `${dir}/${name}`);
    } finally {
      fs.closeSync(from);
    }
    return `${dir}/${name}`;
  }

  private async pickImages(multiple: boolean): Promise<string> {
    const options = new photoAccessHelper.PhotoSelectOptions();
    options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
    options.maxSelectNumber = multiple ? 50 : 1;
    const result = await new photoAccessHelper.PhotoViewPicker().select(options);
    return result.photoUris.map((u) => this.copy(u)).join('\n');
  }

  private async photo(): Promise<string> {
    const dir = `${this.context.cacheDir}/picked`;
    fs.mkdirSync(dir, true);
    const path = `${dir}/${Date.now()}.jpg`;
    fs.closeSync(fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE));
    const result = await cameraPicker.pick(this.context, [cameraPicker.PickerMediaType.PHOTO],
      { cameraPosition: camera.CameraPosition.CAMERA_POSITION_BACK, saveUri: fileUri.getUriFromPath(path) });
    if (result.resultCode !== 0 || fs.statSync(path).size === 0) {
      fs.unlinkSync(path);
      return '';
    }
    return path;
  }

  private async pickFiles(types: string, multiple: boolean): Promise<string> {
    const options = new picker.DocumentSelectOptions();
    options.maxSelectNumber = multiple ? 50 : 1;
    const suffixes = suffixesOf(types);
    if (suffixes.length > 0) options.fileSuffixFilters = [suffixes.join(',')];
    const uris = await new picker.DocumentViewPicker(this.context).select(options);
    return uris.map((u) => this.copy(u)).join('\n');
  }

  // into the gallery: the system asks the user (no permission needed)
  private async saveImage(path: string): Promise<null> {
    const ext = extensionOf(path) || 'jpg';
    const name = (path.split('/').pop() || 'picture').replace(/\.[^.]*$/, '');
    const helper = photoAccessHelper.getPhotoAccessHelper(this.context);
    const targets = await helper.showAssetsCreationDialog([fileUri.getUriFromPath(path)],
      [{ title: name, fileNameExtension: ext, photoType: photoAccessHelper.PhotoType.IMAGE }]);
    if (!targets || targets.length === 0) throw new Error('saveImage: cancelled');
    const to = fs.openSync(targets[0], fs.OpenMode.WRITE_ONLY);
    try {
      fs.copyFileSync(path, to.fd);
    } finally {
      fs.closeSync(to);
    }
    return null;
  }
}
