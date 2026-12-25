// The functions of lupine.native.core/device.ts in a browser, a part for each part of the api (src/web-parts.web.ts).
import { addView } from './dom-host';
import { write } from './files';
import { addDefaults, emit } from './services';

// the app's own functions stay
const add = (name: string, fn: (...args: any[]) => any) => addDefaults({ [name]: fn });

export const addDeviceInfo = () => {
  add('device.info', () => {
    const tablet = navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) >= 600;
    const version = /(?:Windows NT|Android|OS X|OS) ([\d._]+)/.exec(navigator.userAgent)?.[1].replace(/_/g, '.') || '';
    const clock12 = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12;
    const fontScale = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
    return [version, navigator.platform, navigator.vendor, '', location.host, tablet ? 1 : 0, window.devicePixelRatio, Intl.DateTimeFormat().resolvedOptions().timeZone, clock12 ? 0 : 1, fontScale, matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0].join('\n');
  });
};
export const addVibrate = () => {
  add('device.vibrate', (pattern: string) => void navigator.vibrate?.(pattern.split(',').map(Number)));
};

export const addNetwork = () => {
  add('network.watch', () => {
    const connection = (navigator as any).connection;
    const kind = () => (!navigator.onLine ? 'none' : /^(wifi|cellular|ethernet)$/.test(connection?.type) ? connection.type : 'unknown');
    const update = () => emit('network', kind());
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    connection?.addEventListener?.('change', update);
    return kind();
  });
};

export const addSecure = () => {
  add('secure.get', (key: string) => localStorage.getItem(`lupine.secure.${key}`));
  add('secure.set', (key: string, value: string) => localStorage.setItem(`lupine.secure.${key}`, value));
  add('secure.remove', (key: string) => localStorage.removeItem(`lupine.secure.${key}`));
};

export const addBiometrics = () => {
  add('biometrics.available', () => 'none');
};

// ---- speech

const speaking = new Set<() => void>();
export const addSpeech = () => {
  // Chrome has none at first and tells when they are there
  const list = async (): Promise<SpeechSynthesisVoice[]> => {
    if (!('speechSynthesis' in window)) return [];
    const now = speechSynthesis.getVoices();
    if (now.length) return now;
    await new Promise<void>((done) => {
      speechSynthesis.addEventListener?.('voiceschanged', () => done(), { once: true });
      setTimeout(done, 1000);
    });
    return speechSynthesis.getVoices();
  };
  add('speech.speak', (number: number, text: string, lang: string, rate: number, pitch: number, volume: number, voice: string) => {
    if (!('speechSynthesis' in window)) throw new Error('no speech engine');
    return new Promise<void>((done, fail) => {
      const u = Object.assign(new SpeechSynthesisUtterance(text), { lang, rate, pitch, volume });
      const chosen = voice && speechSynthesis.getVoices().find((v) => v.voiceURI === voice);
      if (chosen) u.voice = chosen;
      speaking.add(done);
      u.onstart = () => emit('speech', String(number));
      u.onboundary = (e) => {
        // Safari has no length: until the word ends
        const length = e.charLength || /^[\p{L}\p{N}'’]*/u.exec(text.slice(e.charIndex))![0].length;
        if (e.name !== 'sentence' && length) emit('speech', [number, e.charIndex, e.charIndex + length].join());
      };
      u.onend = () => (speaking.delete(done), done());
      u.onerror = (e) => (speaking.delete(done), /cancel|interrupt/.test(e.error) ? done() : fail(new Error(e.error)));
      speechSynthesis.speak(u);
    });
  });
  add('speech.voices', async () => (await list()).map((v) => [v.voiceURI, v.name, v.lang.replace('_', '-'), /premium/i.test(v.name) ? 'best' : /enhanced|natural/i.test(v.name) ? 'high' : /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|eSpeak)\b/.test(v.name) ? 'low' : 'normal', v.localService ? 0 : 1].join('\t')).join('\n'));
  add('speech.pause', () => window.speechSynthesis?.pause());
  add('speech.resume', () => window.speechSynthesis?.resume());
  add('speech.stop', () => {
    window.speechSynthesis?.cancel();
    window.speechSynthesis?.resume();
    // not every browser tells those that hadn't started
    speaking.forEach((done) => done());
    speaking.clear();
  });
};

export const addMediaControls = () => {
  const names: { [action: string]: string } = { play: 'play', pause: 'pause', stop: 'stop', nexttrack: 'next', previoustrack: 'previous', seekforward: 'forward', seekbackward: 'backward', seekto: 'seek' };
  add('playback.set', (title: string, artist: string, album: string, artwork: string, actions: string, playing: boolean, duration: number, position: number) => {
    const session = navigator.mediaSession;
    if (!session) return;
    session.metadata = new MediaMetadata({ title, artist, album, artwork: artwork && !artwork.startsWith('/files/') ? [{ src: artwork }] : [] });
    session.playbackState = playing ? 'playing' : 'paused';
    const wanted = ['play', 'pause', 'stop', ...actions.split(',')];
    for (const action in names)
      try {
        session.setActionHandler(action as MediaSessionAction, wanted.includes(names[action]) ? (e) => emit('playback', action === 'seekto' ? `seek,${e.seekTime}` : names[action]) : null);
      } catch {} // one that this browser doesn't know
    if (duration > 0) session.setPositionState?.({ duration, position: Math.min(position, duration) });
  });
  add('playback.clear', () => {
    if (!navigator.mediaSession) return;
    navigator.mediaSession.metadata = null;
    navigator.mediaSession.playbackState = 'none';
  });
};

// ---- notifications, while the page is open

interface Pending {
  title: string;
  body: string;
  at: number;
  repeat: string;
  data: string;
  timer?: any;
}
const pending = new Map<string, Pending>();
const cancel = (id: string) => {
  clearTimeout(pending.get(id)?.timer);
  pending.delete(id);
};
const arrange = (id: string, n: Pending) => {
  const next = new Date(n.at);
  while (n.repeat && +next <= Date.now()) next.setDate(next.getDate() + (n.repeat === 'week' ? 7 : 1));
  n.at = +next;
  // a timer can't wait longer than 24 days
  const wait = () => {
    if (n.at > Date.now()) return void (n.timer = setTimeout(wait, Math.min(n.at - Date.now(), 1e9)));
    const shown = new Notification(n.title, { body: n.body, tag: id });
    shown.onclick = () => {
      window.focus();
      shown.close();
      emit('notification', `${id}\n${n.data}`);
    };
    if (n.repeat) arrange(id, n);
    else pending.delete(id);
  };
  pending.set(id, n);
  wait();
};
export const addNotifications = () => {
  add('notifications.permission', async () => ('Notification' in window && (await Notification.requestPermission()) === 'granted' ? 'granted' : 'denied'));
  add('notifications.schedule', (id: string, title: string, body: string, at: number, repeat: string, data: string) => {
    if (!('Notification' in window) || Notification.permission !== 'granted') throw new Error('notifications: denied');
    cancel(id);
    arrange(id, { title, body, at, repeat, data });
  });
  add('notifications.cancel', cancel);
  add('notifications.cancelAll', () => [...pending.keys()].forEach(cancel));
  add('notifications.pending', () => [...pending].map(([id, n]) => [id, n.title, n.body, n.at].join('\u001f')).join('\u001e'));
  add('notifications.setBadge', (count: number) => {
    const n = navigator as any;
    if (!n.setAppBadge) throw new Error('notifications.setBadge is not available in this browser');
    return count ? n.setAppBadge(count) : n.clearAppBadge();
  });
};

// ---- location

const toText = ({ coords: c, timestamp }: GeolocationPosition) => [c.latitude, c.longitude, c.accuracy, c.altitude, c.heading, c.speed, timestamp].map((v) => (v === null || Number.isNaN(v) ? '' : v)).join();
const locate = (enableHighAccuracy: boolean) =>
  new Promise<GeolocationPosition>((done, fail) => {
    const failed = (e: GeolocationPositionError) => fail(new Error(e.code === 1 ? 'location: denied' : e.message || 'no location'));
    navigator.geolocation.getCurrentPosition(done, failed, { enableHighAccuracy, timeout: 20000 });
  });
let watch = 0;
const stopWatch = () => navigator.geolocation.clearWatch(watch);
export const addGeolocation = () => {
  add('geolocation.permission', async () => {
    const state = (await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null))?.state;
    if (state === 'granted' || state === 'denied') return state;
    return locate(false).then(() => 'granted', (e) => (e.message === 'location: denied' ? 'denied' : 'granted'));
  });
  add('geolocation.get', async (high: boolean) => toText(await locate(high)));
  add('geolocation.start', async (high: boolean) => {
    await locate(high);
    stopWatch();
    watch = navigator.geolocation.watchPosition((p) => emit('geolocation', toText(p)), () => {}, { enableHighAccuracy: high });
  });
  add('geolocation.stop', stopWatch);
};

// ---- motion

let stopMotion = () => {};
export const addMotion = () => {
  add('motion.start', async (interval: number) => {
    stopMotion();
    const ask = (window as any).DeviceMotionEvent?.requestPermission;
    // after a touch
    if (ask && (await ask.call(DeviceMotionEvent)) !== 'granted') throw new Error('motion: denied');
    // iOS measures the other way round
    const sign = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? -1 : 1;
    let turned = [0, 0, 0];
    let last = 0;
    const onTurn = (e: DeviceOrientationEvent) => (turned = [e.alpha || 0, e.beta || 0, e.gamma || 0]);
    return new Promise<void>((done, fail) => {
      const onMove = (e: DeviceMotionEvent) => {
        const [a, g, r] = [e.acceleration, e.accelerationIncludingGravity, e.rotationRate];
        // a desktop sends one without values
        if (!g || g.x === null || e.timeStamp - last < interval * 0.8) return;
        last = e.timeStamp;
        done();
        emit('motion', [...[a?.x, a?.y, a?.z, g.x, g.y, g.z].map((v) => sign * (v || 0)), r?.alpha || 0, r?.beta || 0, r?.gamma || 0, ...turned].join());
      };
      window.addEventListener('devicemotion', onMove);
      window.addEventListener('deviceorientation', onTurn);
      stopMotion = () => {
        window.removeEventListener('devicemotion', onMove);
        window.removeEventListener('deviceorientation', onTurn);
      };
      setTimeout(() => fail(new Error('no motion sensors')), 1500);
    });
  });
  add('motion.stop', () => stopMotion());
};

// ---- camera

const formats: { [name: string]: string } = { qr_code: 'qr', ean_13: 'ean13', ean_8: 'ean8', upc_a: 'upca', upc_e: 'upce', code_128: 'code128', code_39: 'code39', itf: 'itf', pdf417: 'pdf417', aztec: 'aztec', data_matrix: 'datamatrix' };

export const addCamera = () =>
  addView('camera.view', (emit) => {
    const el = document.createElement('div');
    const video = document.createElement('video');
    Object.assign(video, { muted: true, playsInline: true });
    Object.assign(video.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover' });
    el.append(video);
    let facing = 'back';
    let torch = false;
    let stream: MediaStream | undefined;
    let recorder: MediaRecorder | undefined;
    let ready = false;
    let gone = false;
    let attempt = 0;

    const stop = (s?: MediaStream) => s?.getTracks().forEach((t) => t.stop());
    const light = () => void stream?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch } as any] }).catch(() => {});
    const open = async () => {
      const mine = ++attempt;
      stop(stream);
      try {
        if (!navigator.mediaDevices) throw new Error('no camera');
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing === 'front' ? 'user' : 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (gone || mine !== attempt) return stop(s);
        stream = video.srcObject = s;
        video.style.transform = s.getVideoTracks()[0].getSettings().facingMode === 'user' || facing === 'front' ? 'scaleX(-1)' : '';
        await video.play();
        if (torch) light();
        if (!ready) emit('ready');
        ready = true;
      } catch (e: any) {
        if (!gone && mine === attempt) emit('error', e.name === 'NotAllowedError' ? 'camera: denied' : e.name === 'NotFoundError' ? 'no camera' : e.message);
      }
    };
    // with all properties
    queueMicrotask(() => gone || open());

    const scan = async () => {
      const Detector = (window as any).BarcodeDetector;
      if (!Detector) return emit('error', 'barcodes are not available in this browser');
      const detector = new Detector();
      while (!gone) {
        const found = ready ? await detector.detect(video).catch(() => []) : [];
        for (const b of found) if (formats[b.format] && !gone) emit('barcode', `${formats[b.format]}\n${b.rawValue}`);
        await new Promise((done) => setTimeout(done, 150));
      }
    };

    const save = async (blob: Blob) => {
      const path = `/files/cache/camera-${Date.now()}.${blob.type.replace(/;.*|.*\//g, '').replace('jpeg', 'jpg')}`;
      await write(path, await blob.arrayBuffer());
      return path;
    };
    const commands: { [name: string]: () => Promise<string> } = {
      photo: async () => {
        if (!ready) throw new Error("the camera isn't ready");
        const canvas = document.createElement('canvas');
        Object.assign(canvas, { width: video.videoWidth, height: video.videoHeight });
        canvas.getContext('2d')!.drawImage(video, 0, 0);
        return save((await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9)))!);
      },
      startVideo: async () => {
        if (!ready) throw new Error("the camera isn't ready");
        if (recorder) throw new Error('already recording');
        const sound = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => undefined);
        const mimeType = ['video/mp4', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
        recorder = new MediaRecorder(new MediaStream([...stream!.getVideoTracks(), ...(sound?.getTracks() || [])]), { mimeType });
        recorder.start();
        recorder.addEventListener('stop', () => stop(sound));
        return '';
      },
      stopVideo: () =>
        new Promise((done, fail) => {
          const r = recorder;
          recorder = undefined;
          if (!r) return fail(new Error('not recording'));
          r.ondataavailable = (e) => save(e.data).then(done, fail);
          r.stop();
        }),
    };

    return {
      el,
      setProp: (name, value) => {
        if (name === 'torch') {
          torch = !!value;
          light();
        } else if (name === 'facing' && value !== facing) {
          facing = value;
          if (ready) open();
        }
      },
      listen: (event) => void (event === 'barcode' && scan()),
      command: (name, id) => commands[name]().then((path) => emit('answer', `${id}\n1\n${path}`), (e) => emit('answer', `${id}\n0\n${e.message}`)),
      removed: () => {
        gone = true;
        stop(stream);
      },
    };
  });
