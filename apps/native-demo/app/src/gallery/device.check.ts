// What can be checked without somebody who holds the device. With the argument 'camera' also on desktops.
import { biometrics, deviceInfo, geolocation, launchArgs, networkState, notifications, onMotion, openSettings, Platform, requestPermission, secureStorage, setAppearance, speak, stopSpeaking, volume } from 'lupine.native.core';
import { camera, cameraState, movie, photo, seen, setCameraOpen, setCode, setMovie, setPhoto, setSeen } from './device';

interface Tools {
  check: (name: string, actual: unknown, expected?: unknown) => void;
  attempt: (name: string, fn: () => Promise<unknown>, expected?: unknown) => Promise<void>;
  until: (fn: () => unknown, ms?: number) => Promise<unknown>;
  shot: (name: string) => Promise<void>;
}
const or = <T>(p: Promise<T>, ms = 8000) => Promise.race([p.catch((e: Error) => `error: ${e.message}`), new Promise<string>((done) => setTimeout(() => done('no answer'), ms))]);

export const checkDevice = async ({ check, attempt, until, shot }: Tools) => {
  const os = Platform.OS;
  const phone = os === 'ios' || os === 'android';
  const i = deviceInfo();
  console.log(`TEST ${JSON.stringify(i)}`);
  // a mini program: its AppID; a version only after an upload
  check('device: info', !!i.osVersion && !!i.model && (os === 'web' || os === 'weapp' || os === 'douyin' || os === 'minigame' ? os === 'web' || /^(wx|tt)/.test(i.appId) : i.appId.startsWith('com.uuware.lupine') && i.appVersion.length > 2) && i.scale > 0 && !!i.timezone && i.fontScale > 0);
  console.log(`TEST network ${networkState().kind}`);
  check('device: network', networkState().online);
  await attempt('secure storage', async () => {
    await secureStorage.remove('check');
    const none = await secureStorage.get('check');
    await secureStorage.set('check', 'geheim 你 🙂');
    await secureStorage.set('check', 'zweimal 你 🙂');
    const some = await secureStorage.get('check');
    await secureStorage.remove('check');
    return `${none} ${some} ${await secureStorage.get('check')}`;
  }, 'null zweimal 你 🙂 null');
  await attempt('biometrics: answers', async () => /^(none|face|fingerprint|other)$/.test(String(await or(biometrics.available()))));
  await attempt('volume', () => or(volume()), (v: any) => (phone || os === 'harmony' ? v >= 0 && v <= 1 : String(v).includes('not available')));

  if (os === 'macos') console.log('TEST notifications: not without asking the user');
  else {
    // harmony, cloud phones: the script there answers the question of the system (TEST ASK, the log comes late)
    if (os === 'harmony') {
      console.log('TEST ASK notifications');
      console.log(`TEST notifications: permission ${await or(requestPermission('notifications'), 45000)}`);
    }
    const first = await or(notifications.schedule({ id: 'a', title: 'A', after: 3600000 }));
    if (first === 'error: notifications: denied') console.log('TEST notifications: denied');
    else if (/not available/.test(String(first))) console.log(`TEST notifications: ${first}`);
    // harmony, cloud phones: the system refuses even the first reminder ("exceeds the limit" with none of the app)
    else if (/\(1700002\)/.test(String(first))) console.log(`TEST notifications: not checked, the system refuses reminders here: ${first}`);
    else await pending();
  }
  async function pending() {
    await attempt('notifications: pending', async () => {
      await notifications.cancelAll();
      await notifications.schedule({ id: 'a', title: 'A 你', body: 'one', after: 3600000, data: { n: 1 } });
      await notifications.schedule({ id: 'b', title: 'B', at: new Date().setHours(8, 0, 0, 0), repeat: 'day' });
      await notifications.schedule({ id: 'c', title: 'C', after: 7200000 });
      await notifications.cancel('c');
      await notifications.schedule({ id: 'a', title: 'A again 你', body: 'one', after: 1800000 });
      const list = (await notifications.pending()).sort((x, y) => (x.id < y.id ? -1 : 1));
      console.log(`TEST pending ${JSON.stringify(list)}`);
      const soon = Math.abs(list[0].at - Date.now() - 1800000) < 5000;
      const daily = list[1].at > Date.now() && list[1].at - Date.now() <= 86400000 && new Date(list[1].at).getHours() === 8;
      await notifications.cancelAll();
      return `${list.map((n) => `${n.id} ${n.title} ${n.body}`).join()} ${soon} ${daily} ${(await notifications.pending()).length}`;
    }, 'a A again 你 one,b B  true true 0');
  }

  let spoken = '';
  speak('Testing, one, two, three, four, five, six, seven, eight, nine, ten', { lang: 'en-US', volume: 0.1 }).then(() => (spoken = 'done'), (e) => (spoken = e.message));
  await until(() => spoken, 1200);
  check('speech: starts', spoken || 'speaking', (s: string) => s === 'speaking' || (console.log(`TEST speech: ${s}`), /not available|not-allowed|no speech engine/.test(s)));
  stopSpeaking();
  await until(() => spoken, 2000);
  check('speech: stops', spoken, (s: string) => !!s);

  let moved = '';
  const stopMotion = onMotion((m) => (moved = moved || JSON.stringify(m)), { onError: (e) => (moved = e) });
  await until(() => moved, 4000);
  console.log(`TEST motion ${moved}`);
  check('motion', moved, (m: string) => (os === 'android' ? m.startsWith('{') : m.startsWith('{') || /not available|no motion|denied/.test(m)));
  stopMotion();

  if (os === 'macos') console.log('TEST location: not without asking the user');
  else {
    if (os === 'harmony') console.log('TEST ASK location');
    const allowed = await or(requestPermission('location'), os === 'harmony' ? 45000 : 4000);
    const p = allowed === 'granted' ? await or(geolocation.get(), 15000) : allowed;
    console.log(`TEST location ${JSON.stringify(p)}`);
    if (allowed === 'no answer') console.log('TEST location: not checked, nobody has answered the question');
    else check('location', typeof p === 'object' ? Math.abs(p.latitude) <= 90 && p.time > 1e12 : p, (v: unknown) => v === true || (!phone && /not available|denied|error/.test(String(v))));
  }

  if (!phone && !launchArgs().includes('camera')) return shot('20-device');
  setCameraOpen(true);
  const state = await until(() => cameraState(), 10000);
  if (!state) console.log('TEST camera: not checked, nobody has answered the question');
  else check('camera: ready or error', String(state), (s: string) => s === 'ready' || s.startsWith('error'));
  console.log(`TEST camera ${state}`);
  if (state === 'ready') {
    await new Promise((done) => setTimeout(done, 1500));
    await shot('21-camera');
    await attempt('camera: photo', async () => {
      setPhoto(await camera!.takePhoto());
      await until(() => seen().includes('photo'), 8000);
      return /photo [1-9]\d+x[1-9]\d+/.test(seen());
    });
    await attempt('camera: video', async () => {
      await camera!.startVideo();
      await new Promise((done) => setTimeout(done, 2500));
      setMovie(await camera!.stopVideo());
      await until(() => seen().includes('video'), 8000);
      return /video [1-9]\d+x[1-9]\d+/.test(seen());
    });
    console.log(`TEST camera: ${photo()} ${movie()} ${seen()}`);
    await shot('22-camera-results');
  }
  setCameraOpen(false);
  [setPhoto, setMovie, setSeen, setCode].forEach((set) => set(''));
};
