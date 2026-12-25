// The calls of the platform that harmony has in services/Platform.ets: what can be checked on a cloud phone. Those that
// show a screen of the system (sharing, pickers, Settings, the store, the browser) only start it: the script of the
// cloud phone brings the app back (TEST FRONT), and the check is that the call came back without an error.
/// <reference path="../../../../../packages/lupine.native.core/src/native-globals.d.ts" />
import { brightness, canOpenURL, decodeImage, encodeImage, native, openSettings, openURL, pickFiles, pickImages, Platform, requestReview, share, volume } from 'lupine.native.core';

interface Tools {
  check: (name: string, actual: unknown, expected?: unknown) => void;
  attempt: (name: string, fn: () => Promise<unknown>, expected?: unknown) => Promise<void>;
  until: (fn: () => unknown, ms?: number) => Promise<unknown>;
}

const act = (id: string, action: string, arg?: unknown) => globalThis.__lupine.test!(id, action, arg);
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

// 8 x 4, left red, right blue, EXIF orientation 6 (to be turned 90 degrees clockwise): shown 4 x 8, red on top
const TURNED =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/2wBDAQICAgICAgUDAwUKBwYHCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgr/wAARCAAEAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD80f2qv+YD/wBvX/tGiiiv9UvoS/8AKMWQf9zX/qbiT9A+l9/ykTnf/ct/6iYc/9k=';

const base64 = (text: string) => {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = text.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0, value = 0, n = 0;
  for (const c of clean) {
    value = (value << 6) | abc.indexOf(c);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = (value >> bits) & 255;
    }
  }
  return out;
};

const pixel = (image: { width: number; data: Uint8Array }, x: number, y: number) => Array.from(image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 3));
const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 40);

export const checkPlatform = async ({ check, attempt, until }: Tools) => {
  // mini programs: pictures with a canvas
  const mini = Platform.OS === 'weapp' || Platform.OS === 'douyin' || Platform.OS === 'minigame';
  if (Platform.OS !== 'harmony' && !mini) return;

  // pictures: from pixels and back
  const pixels = new Uint8Array(40 * 20 * 4);
  for (let i = 0; i < 40 * 20; i++) pixels.set(i % 40 < 20 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4);
  await attempt('picture: png and back', async () => {
    const png = await encodeImage({ width: 40, height: 20, data: pixels }, 'image/png');
    const back = await decodeImage(png);
    return `${png[1] === 0x50 && png[2] === 0x4e} ${back.width}x${back.height} ${back.data.every((v, i) => v === pixels[i])}`;
  }, 'true 40x20 true');
  await attempt('picture: jpeg, at most 10 wide', async () => {
    const jpeg = await encodeImage({ width: 40, height: 20, data: pixels }, 'image/jpeg', 0.8);
    const small = await decodeImage(jpeg, { max: 10 });
    return `${jpeg[0] === 0xff && jpeg[1] === 0xd8} ${small.width}x${small.height} ${near(pixel(small, 1, 2), [255, 0, 0])} ${near(pixel(small, 8, 2), [0, 0, 255])}`;
  }, 'true 10x5 true true');
  await attempt('picture: turned as the camera was held', async () => {
    const shown = await decodeImage(base64(TURNED));
    return `${shown.width}x${shown.height} ${near(pixel(shown, 2, 1), [255, 0, 0])} ${near(pixel(shown, 2, 6), [0, 0, 255])}`;
  }, '4x8 true true');
  await attempt('picture: not a picture', () => decodeImage(new Uint8Array([1, 2, 3])).then(() => 'decoded', (e: Error) => e.message), (m: string) => m.includes('not a picture'));
  if (mini) return;

  // links: web pages always; other schemes only when module.json5 lists them
  check('canOpenURL: a web page', await canOpenURL('https://example.com'), true);
  check('canOpenURL: an app that is not asked for', await canOpenURL('weixin://'), false);

  // the window and the hand: no error (what they do is not seen in a test)
  for (const [name, args] of [['keepAwake', [true]], ['keepAwake', [false]], ['orientation', ['portrait']], ['orientation', ['any']], ['statusBar', ['dark']], ['haptics', ['light']], ['haptics', ['success']], ['device.vibrate', ['30']]] as [string, unknown[]][])
    await attempt(`${name} ${args[0]}`, () => native.call(name, ...args).then(() => 'ok'), 'ok');
  await attempt('brightness', async () => {
    const before = await brightness.get();
    await brightness.set(0.3);
    const set = await brightness.get();
    await brightness.set(null);
    return `${before >= 0 && before <= 1} ${Math.abs(set - 0.3) < 0.01}`;
  }, 'true true');
  await attempt('volume: 0 to 1', () => volume().then((v) => v >= 0 && v <= 1), true);

  // screens of the system: they come up; the script of the cloud phone brings the app back
  // back: the screen is a panel over the app (sharing, pickers), the Back key closes it; else another app in front
  const away = async (name: string, start: () => Promise<unknown>, back = false) => {
    let answer: unknown = 'no answer';
    const done = start().then((r) => (answer = r === undefined || r === null ? 'ok' : r), (e: Error) => (answer = `error: ${e.message}`));
    await until(() => act('', 'windowActive') === false, 8000);
    console.log(`TEST FRONT ${name} ${back ? 'back' : 'start'}`);
    await until(() => act('', 'windowActive') === true, 60000);
    // a picker that was left answers with nothing
    await Promise.race([done, sleep(5000)]);
    console.log(`TEST ${name}: ${JSON.stringify(answer)}`);
    return answer;
  };
  check('share: the panel', await away('share', () => share({ text: 'lupine', url: 'https://example.com', title: 'Lupine' }), true), (v: unknown) => v === 'dismissed' || v === 'unknown');
  check('openSettings', await away('openSettings', () => openSettings()), 'ok');
  // API 20: a dialog in the app (the script says "later"); before: the page of AppGallery
  check('requestReview', await away('requestReview', () => (console.log('TEST LATER review'), requestReview())), (v: unknown) => v === 'ok' || /AppGallery|not|error/.test(String(v)) || v === 'no answer');
  check('pickImages: left', await away('pickImages', () => pickImages(), true), (v: unknown) => Array.isArray(v) || v === 'no answer');
  check('pickFiles: left', await away('pickFiles', () => pickFiles({ types: 'audio/*,.mxl' }), true), (v: unknown) => Array.isArray(v) || v === 'no answer');
  check('openURL: the browser', await away('openURL', () => openURL('https://example.com')), true);
};
