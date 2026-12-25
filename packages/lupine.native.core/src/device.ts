// What the device can do. Where a platform can't, the call is rejected: "... is not available on windows".
// The names are those of the native functions (apple/*.mm, Device.kt ..., device.cpp ..., shells/web/device.ts).
import { createSignal, onCleanup } from 'lupine.core';
import { services, storage, withWeb } from './app-services';
import type { MaybeSignal, ViewProps } from './components';
import { VNode, VNODE } from './jsx';
import { Platform, PlatformOS } from './platform';
import type { Handle } from './render';
import * as web from './web-parts';

const call = (name: string, ...args: any[]) => services().call(name, ...args);

// ---- the device

export interface DeviceInfo {
  platform: PlatformOS;
  osVersion: string;
  /** such as iPhone11,8 */
  model: string;
  manufacturer: string;
  appVersion: string;
  appId: string;
  isTablet: boolean;
  /** pixels per dp */
  scale: number;
  /** such as Europe/Berlin */
  timezone: string;
  uses24HourClock: boolean;
  /** the text size that the user has chosen, 1 is normal */
  fontScale: number;
  /** the user wants less motion (reduce motion, animations off): what moves for its looks should stay still */
  reduceMotion: boolean;
}

export const deviceInfo = /* @__PURE__ */ withWeb(web.addDeviceInfo, (): DeviceInfo => {
  const [osVersion, model, manufacturer, appVersion, appId, tablet, scale, timezone, clock24, fontScale, still] = String(services().callSync('device.info')).split('\n');
  return { platform: Platform.OS, osVersion, model, manufacturer, appVersion, appId, isTablet: tablet === '1', scale: Number(scale), timezone, uses24HourClock: clock24 === '1', fontScale: Number(fontScale), reduceMotion: still === '1' };
});

/** ms: how long, or on, off, on ... as navigator.vibrate. 0 stops. Nothing happens on desktops. */
export const vibrate = /* @__PURE__ */ withWeb(web.addVibrate, (pattern: number | number[] = 400) => void call('device.vibrate', [pattern].flat().join()).catch(() => {}));

/** Of the screen, 0 to 1, phones only. On Android it is that of the app's window; null: the system's again. */
export const brightness = {
  get: (): Promise<number> => call('device.brightness'),
  set: (value: number | null): Promise<void> => call('device.setBrightness', value ?? -1),
};
/** Of music, 0 to 1, phones only. */
export const volume = (): Promise<number> => call('device.volume');
/** The page of the app in the settings of the system. */
export const openSettings = (): Promise<void> => call('device.openSettings');
/** Asks for a rating in the App Store (iOS, macOS); the system decides whether it shows. */
export const requestReview = (): Promise<void> => call('device.requestReview');

// ---- network

export interface NetworkState {
  online: boolean;
  kind: 'wifi' | 'cellular' | 'ethernet' | 'none' | 'unknown';
}
let network: (() => NetworkState) | undefined;

/** How the device is connected. Reactive. */
export const networkState = /* @__PURE__ */ withWeb(web.addNetwork, (): NetworkState => {
  if (!network) {
    const toState = (kind: any): NetworkState => ({ online: kind !== 'none', kind });
    const [state, setState] = createSignal(toState('unknown'));
    network = state;
    services().on('network', (kind) => kind !== state().kind && setState(toState(kind)));
    try {
      setState(toState(services().callSync('network.watch')));
    } catch {} // server side rendering
  }
  return network();
});

// ---- secrets

/** Keychain, Android Keystore, Windows data protection. On the web there is nothing like it: it is localStorage, readable by every script of the page. */
export const secureStorage = /* @__PURE__ */ withWeb(web.addSecure, {
  get: async (key: string): Promise<string | null> => (await call('secure.get', key)) ?? null,
  set: (key: string, value: string): Promise<void> => call('secure.set', key, value),
  remove: (key: string): Promise<void> => call('secure.remove', key),
});

/**
 * A secret that an app keeps between its starts, such as the token of a session: its text in secureStorage, and in
 * storage only that there is one, so has() answers at once (the first page of the app). get() reads it (once),
 * now() is what was read or set already ('' before that). A text that an older version of the app kept in storage
 * under the same key moves over by itself. hide and show: for that old text, and for a device whose secureStorage
 * can't keep it (it stays in storage then, as hide makes it).
 */
export const keptSecret = (key: string, o: { hide?: (text: string) => string; show?: (kept: string) => string } = {}) => {
  const KEPT = '(in secureStorage)';
  const hide = o.hide || ((s: string) => s);
  const show = o.show || ((s: string) => s);
  let value: string | undefined;
  let reading: Promise<string> | undefined;
  // one write after the other: a sign-out right after a sign-in
  let writing: Promise<unknown> = Promise.resolve();
  const set = (text: string | null | undefined): Promise<void> => {
    const next = text || '';
    value = next;
    if (!next) storage.set(key, null);
    const done = writing.then(async () => {
      let kept = false;
      try {
        if (next) await secureStorage.set(key, next);
        else await secureStorage.remove(key);
        kept = true;
      } catch {} // a device without, or locked
      if (!next) return;
      if (value === next) storage.set(key, kept ? KEPT : hide(next));
    });
    writing = done;
    return done;
  };
  const read = async (): Promise<string> => {
    const text = storage.get(key);
    if (!text) return '';
    if (text !== KEPT) {
      const old = show(text);
      await set(old);
      return old;
    }
    const kept = await secureStorage.get(key);
    // (a backup put back on another phone has the mark, not the secret)
    if (!kept && value === undefined) storage.set(key, null);
    return kept || '';
  };
  return {
    has: () => (value === undefined ? !!storage.get(key) : !!value),
    now: () => value || '',
    /** '' : none, or the device can't give it now (asked again the next time) */
    get: async (): Promise<string> => {
      if (value !== undefined) return value;
      reading ??= read();
      try {
        const text = await reading;
        // (set meanwhile: that one)
        value ??= text;
        return value;
      } catch {
        return value ?? '';
      } finally {
        reading = undefined;
      }
    },
    /** null or '': none */
    set,
  };
};

/** Face, fingerprint, Windows Hello. Android: permission 'biometrics'. */
export const biometrics = /* @__PURE__ */ withWeb(web.addBiometrics, {
  available: (): Promise<'face' | 'fingerprint' | 'other' | 'none'> => call('biometrics.available'),
  /** false: cancelled or not recognized. reason: what it is for, shown to the user */
  authenticate: (reason: string): Promise<boolean> => call('biometrics.authenticate', reason),
});

// ---- speech

export interface SpeakOptions {
  /** such as en-US; without it the language of the device */
  lang?: string;
  /** the id of one of voices(); one that isn't there (any more) is as none: the voice of the language */
  voice?: string;
  /** how many times as fast as normal, 0.5 to about 3 */
  rate?: number;
  pitch?: number;
  volume?: number;
  /** it begins to sound (others may have been waiting before it) */
  onStart?: () => void;
  /** text.slice(start, end) comes now, about a word. Not from every voice, and not on HarmonyOS. */
  onRange?: (start: number, end: number) => void;
}
export interface Voice {
  id: string;
  name: string;
  /** such as zh-CN */
  lang: string;
  quality: 'low' | 'normal' | 'high' | 'best';
  /** the text goes to a server to be spoken */
  network: boolean;
}

let utterance = 0;
const listening = new Map<number, SpeakOptions>();
let listens = false;
/** "number" when one begins, "number,start,end" for a part of it */
const onSpeech = (text: string) => {
  const [n, start, end] = text.split(',').map(Number);
  const o = listening.get(n);
  if (end === undefined) o?.onStart?.();
  else o?.onRange?.(start, end);
};
/**
 * Done when it has been spoken or stopped; another one waits for its turn (give the next sentence before this one ends
 * and there is no gap). rate, pitch and volume: 1 is normal.
 */
export const speak = /* @__PURE__ */ withWeb(web.addSpeech, async (text: string, p: SpeakOptions = {}): Promise<void> => {
  const n = ++utterance;
  if (p.onStart || p.onRange) {
    if (!listens) services().on('speech', onSpeech);
    listens = true;
    listening.set(n, p);
  }
  try {
    await call('speech.speak', n, text, p.lang || '', p.rate ?? 1, p.pitch ?? 1, p.volume ?? 1, p.voice || '');
  } finally {
    listening.delete(n);
  }
});
/** What is spoken and what waits is gone; their promises are done. */
export const stopSpeaking = /* @__PURE__ */ withWeb(web.addSpeech, () => void services().callSync('speech.stop', utterance));
/**
 * Between two words (Android and HarmonyOS begin again with the word or sentence they were at). What is given to speak()
 * meanwhile waits too; stopSpeaking() ends the pause as well.
 */
export const pauseSpeaking = /* @__PURE__ */ withWeb(web.addSpeech, () => void services().callSync('speech.pause'));
export const resumeSpeaking = /* @__PURE__ */ withWeb(web.addSpeech, () => void services().callSync('speech.resume'));
/** The voices of the device, without those that are a joke (Bells). The user gets more in the settings of the system. */
export const voices = /* @__PURE__ */ withWeb(web.addSpeech, async (): Promise<Voice[]> =>
  String((await call('speech.voices')) || '').split('\n').filter(Boolean).map((line) => {
    const [id, name, lang, quality, network] = line.split('\t');
    return { id, name, lang, quality: quality as Voice['quality'], network: network === '1' };
  }));

// ---- what plays, on the lock screen

export interface NowPlaying {
  title: string;
  /** below it: the artist, the author */
  subtitle?: string;
  /** a third line, where there is one: the album, the book */
  album?: string;
  playing: boolean;
  /** seconds; without a duration there is no bar */
  duration?: number;
  position?: number;
  /** a path of a file or asset:/ */
  artwork?: string;
  /** buttons beside play and pause; 'next' and 'previous' without it. Which ones are shown is up to the system (often 2). */
  actions?: ('next' | 'previous' | 'forward' | 'backward' | 'seek')[];
}
export type MediaAction = 'play' | 'pause' | 'toggle' | 'next' | 'previous' | 'forward' | 'backward' | 'stop' | 'seek';

/**
 * The controls of the system for what the app plays or speaks: the lock screen, the notification of Android, the keys of
 * a headset. While something plays, the app goes on in the background. It needs 'backgroundAudio' in
 * lupineNative.permissions (UIBackgroundModes audio; a foreground service on Android; a long task on HarmonyOS). Not on
 * Windows; on the web only what the browser shows for a page with sound.
 *
 * The app does what on() says, plays or pauses, and tells it with set(). on() also brings 'pause' when a call comes, another
 * app plays or the headphones are pulled out.
 */
export const mediaControls = /* @__PURE__ */ withWeb(web.addMediaControls, {
  /** what plays now, again when it changes; null: nothing any more */
  set: (p: NowPlaying | null): Promise<void> =>
    p ? call('playback.set', p.title, p.subtitle || '', p.album || '', p.artwork || '', (p.actions || ['next', 'previous']).join(), p.playing, p.duration || 0, p.position || 0) : call('playback.clear'),
  /** value: seconds, with 'seek' */
  on: (fn: (action: MediaAction, value: number) => void): (() => void) =>
    services().on('playback', (text: string) => {
      const [action, value] = text.split(',');
      fn(action as MediaAction, Number(value) || 0);
    }),
});

// ---- notifications

export interface LocalNotification {
  /** one with the same id is replaced */
  id: string;
  title: string;
  body?: string;
  /** when: a date, or ms from now */
  at?: Date | number;
  after?: number;
  /** again every day or week at this time */
  repeat?: 'day' | 'week';
  /** comes back when it is tapped; JSON */
  data?: any;
}

/**
 * Notifications from the app itself; they need requestPermission, and on Android 'notifications' in
 * lupineNative.permissions. They come within a few minutes of their time there, and on Windows and the web only while
 * the app runs.
 */
export const notifications = /* @__PURE__ */ withWeb(web.addNotifications, {
  requestPermission: (): Promise<'granted' | 'denied'> => call('notifications.permission'),
  schedule: (n: LocalNotification): Promise<void> =>
    call('notifications.schedule', n.id, n.title, n.body || '', n.at === undefined ? Date.now() + (n.after || 0) : Number(n.at), n.repeat || '', n.data === undefined ? '' : JSON.stringify(n.data)),
  cancel: (id: string): Promise<void> => call('notifications.cancel', id),
  cancelAll: (): Promise<void> => call('notifications.cancelAll'),
  /** those that are still to come; at: the next time, ms */
  pending: async (): Promise<{ id: string; title: string; body: string; at: number }[]> =>
    ((await call('notifications.pending')) || '').split('\u001e').filter(Boolean).map((line: string) => {
      const [id, title, body, at] = line.split('\u001f');
      return { id, title, body, at: Number(at) };
    }),
  /** The number on the icon of the app (iOS, macOS, installed web apps); 0 removes it. */
  setBadge: (count: number): Promise<void> => call('notifications.setBadge', count),
});

export interface TappedNotification {
  id: string;
  data: any;
  /**
   * local: the app has made it. push: it came as a push. unknown: a push that the system has shown on Android or
   * HarmonyOS, or another app that pretends to be one: only go to a page of the app with it, never pay, delete or send.
   */
  source: 'local' | 'push' | 'unknown';
}
/** A notification was tapped, also one that has started the app: so register it when the app starts. */
export const onNotification = (fn: (n: TappedNotification) => void) =>
  services().on('notification', (sent: string) => {
    // \x01 source \n id \n data
    const from = /^\u0001(local|push|unknown)\n/.exec(sent);
    const text = from ? sent.slice(from[0].length) : sent;
    const at = text.indexOf('\n');
    let data: any;
    try {
      if (at >= 0 && at + 1 < text.length) data = JSON.parse(text.slice(at + 1));
    } catch {
      console.warn('onNotification: data that is not JSON');
    }
    fn({ id: at < 0 ? text : text.slice(0, at), data, source: from ? (from[1] as TappedNotification['source']) : 'unknown' });
  });

// ---- where it is

export interface Position {
  latitude: number;
  longitude: number;
  /** m */
  accuracy: number;
  altitude: number | null;
  /** degrees from north */
  heading: number | null;
  /** m/s */
  speed: number | null;
  /** ms */
  time: number;
}
const toPosition = (text: string): Position => {
  const [latitude, longitude, accuracy, altitude, heading, speed, time] = text.split(',').map((v) => (v === '' ? null : Number(v)));
  return { latitude, longitude, accuracy, altitude, heading, speed, time } as Position;
};
interface Watcher {
  fn: (p: Position) => void;
  onError?: (message: string) => void;
}
const watchers = new Set<Watcher>();
let watching = '';
let heard = false;

/** Needs the permission 'location' in lupineNative.permissions; it is asked for here. accuracy 'high' is GPS. */
export const geolocation = /* @__PURE__ */ withWeb(web.addGeolocation, {
  get: async (p: { accuracy?: 'high' | 'low' } = {}): Promise<Position> => toPosition(await call('geolocation.get', p.accuracy !== 'low')),
  /** Until the owner is gone or the result is called. */
  watch: (fn: (p: Position) => void, p: { accuracy?: 'high' | 'low'; onError?: (message: string) => void } = {}): (() => void) => {
    if (!heard) {
      heard = true;
      services().on('geolocation', (text: string) => [...watchers].forEach((w) => w.fn(toPosition(text))));
    }
    const watcher = { fn, onError: p.onError };
    const accuracy = p.accuracy || 'high';
    watchers.add(watcher);
    if (watching !== 'high' && watching !== accuracy) {
      watching = accuracy;
      call('geolocation.start', accuracy === 'high').catch((e) => {
        watching = '';
        [...watchers].forEach((w) => w.onError?.(e.message));
      });
    }
    const stop = () => {
      if (!watchers.delete(watcher) || watchers.size || !watching) return;
      watching = '';
      call('geolocation.stop').catch(() => {});
    };
    onCleanup(stop);
    return stop;
  },
});

// ---- how it moves

interface Vector {
  x: number;
  y: number;
  z: number;
}
/** As DeviceMotionEvent and DeviceOrientationEvent: x to the right, y up, z out of the screen of a phone that is upright. */
export interface DeviceMotion {
  /** m/s² */
  acceleration: Vector;
  /** z is 9.8 on a table */
  accelerationIncludingGravity: Vector;
  /** degrees per second, around the axes */
  rotationRate: Vector;
  /** degrees: alpha 0 to 360 around z, beta -180 to 180 around x, gamma -90 to 90 around y */
  orientation: { alpha: number; beta: number; gamma: number };
}

// R: 3 x 3, by rows, from the device to the earth
const toOrientation = (R: number[]) => {
  const s = R[8] < 0 || (R[8] === 0 && R[6] < 0) ? -1 : 1; // the sign of cos(beta)
  const locked = R[8] === 0 && R[6] === 0;
  const beta = locked ? (R[7] > 0 ? 90 : -90) : deg(s * Math.asin(Math.max(-1, Math.min(1, R[7]))));
  return {
    alpha: ((locked ? deg(Math.atan2(R[3], R[0])) : deg(Math.atan2(-s * R[1], s * R[4]))) + 360) % 360,
    beta: s < 0 && !locked ? beta + (beta >= 0 ? -180 : 180) : beta,
    gamma: locked ? 0 : deg(Math.atan2(-s * R[6], s * R[8])),
  };
};
const deg = (rad: number) => (rad * 180) / Math.PI;

const movers = new Map<(m: DeviceMotion) => void, number>();
let moving = false;
/** what the sensors run at, ms; 0: off */
let sensing = 0;
let started: Promise<unknown> = Promise.resolve();
let resting: any;
// Switching sensors on and off takes the system long (Android: 4 sensors, 5 to 25 ms each). An effect that runs again stops and
// starts within the same moment, a game listens in every other turn: they rest a second later, and what is on stays on.
const updateMotion = (): Promise<unknown> => {
  clearTimeout(resting);
  if (!movers.size) {
    resting = setTimeout(() => {
      sensing = 0;
      call('motion.stop').catch(() => {});
    }, 1000);
    return started;
  }
  const interval = Math.min(...movers.values());
  if (interval === sensing) return started;
  sensing = interval;
  started = call('motion.start', interval);
  started.catch(() => (sensing = 0));
  return started;
};

/** Until the owner is gone or the result is called. interval: ms. Phones only; onError if there are no sensors. */
export const onMotion = /* @__PURE__ */ withWeb(web.addMotion, (fn: (m: DeviceMotion) => void, p: { interval?: number; onError?: (message: string) => void } = {}): (() => void) => {
  if (!moving) {
    moving = true;
    services().on('motion', (text: string) => {
      const n = text.split(',').map(Number);
      const v = (i: number) => ({ x: n[i], y: n[i + 1], z: n[i + 2] });
      const orientation = n.length === 18 ? toOrientation(n.slice(9)) : { alpha: n[9], beta: n[10], gamma: n[11] };
      const m = { acceleration: v(0), accelerationIncludingGravity: v(3), rotationRate: v(6), orientation };
      [...movers.keys()].forEach((f) => f(m));
    });
  }
  movers.set(fn, p.interval ?? 50);
  updateMotion().catch((e) => p.onError?.(e.message));
  const stop = () => {
    if (movers.delete(fn)) updateMotion().catch(() => {});
  };
  onCleanup(stop);
  return stop;
});

// ---- camera

export interface CameraHandle {
  /** the path of a JPEG file in the cache folder */
  takePhoto(): Promise<string>;
  /** with sound, if the microphone may be used */
  startVideo(): Promise<void>;
  /** the path of the file (mp4, mov on Apple, webm in most browsers) */
  stopVideo(): Promise<string>;
}
export interface CameraProps extends Pick<ViewProps, 'style' | 'testID' | 'onLayout'> {
  /** without such a camera, the one that is there; 'back' by default */
  facing?: MaybeSignal<'back' | 'front'>;
  torch?: MaybeSignal<boolean>;
  onReady?: () => void;
  onError?: (message: string) => void;
  /** qr, ean13, ean8, upca, upce, code128, code39, itf, pdf417, aztec, datamatrix; again and again while it is in the picture */
  onBarcode?: (p: { format: string; text: string }) => void;
  ref?: (camera: CameraHandle) => void;
}
/** What the camera sees fills the view. It asks for the permission, which has to be in lupineNative.permissions. */
export const Camera = /* @__PURE__ */ withWeb(web.addCamera, ({ ref, onBarcode, ...props }: CameraProps): VNode => {
  const waiting = new Map<string, [(path: string) => void, (e: Error) => void]>();
  let next = 0;
  let view: Handle;
  const ask = (name: string) =>
    new Promise<string>((done, fail) => {
      const id = String(++next);
      waiting.set(id, [done, fail]);
      view.command(name, id);
    });
  onCleanup(() => waiting.forEach(([, fail]) => fail(new Error('the camera is closed'))));
  return {
    type: 'camera.view',
    native: true, $$typeof: VNODE,
    props: {
      ...props,
      // "id \n ok \n path or error"
      onAnswer: (text: string) => {
        const [id, ok, ...value] = text.split('\n');
        const [done, fail] = waiting.get(id) || [];
        waiting.delete(id);
        if (ok === '1') done?.(value.join('\n'));
        else fail?.(new Error(value.join('\n')));
      },
      onBarcode: onBarcode && ((text: string) => onBarcode({ format: text.slice(0, text.indexOf('\n')), text: text.slice(text.indexOf('\n') + 1) })),
      ref: (h: Handle) => {
        view = h;
        ref?.({ takePhoto: () => ask('photo'), startVideo: async () => void (await ask('startVideo')), stopVideo: () => ask('stopVideo') });
      },
    },
  };
});
