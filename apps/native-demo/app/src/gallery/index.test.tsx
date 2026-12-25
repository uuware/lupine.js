/// <reference path="../../../../../packages/lupine.native.core/src/native-globals.d.ts" />
// Every component, event and service of the framework on the real platform.
import {
  appState, clipboard, createAudioContext, createOffscreen, decodeFile, files, language, loadImage, measureText, native as modules, openURL, paintPng, Platform, storage, windowInfo,
} from 'lupine.native.core';
import { runApp } from 'lupine.native.core/native';
import tone from '../../assets/tone.m4a';
import { checkDesktop } from './desktop.check';
import { checkDevice } from './device.check';
import { checkPlatform } from './platform.check';
import { checkFeatures } from './features.check';
import { checkTouch } from './touch.check';
import { checkCore2 } from './core2.check';
import { graphics } from './graphics';
import { graphicsChecks, pixelChecks } from './graphics-checks';
import { App, loaded, messages, pixels, scrolled, scroller, sender, setGroup, touches, video, web } from './gallery';

const native = globalThis.__lupine;
const mini = Platform.OS === 'weapp' || Platform.OS === 'douyin' || Platform.OS === 'minigame';
const act = (id: string, action: string, arg?: unknown) => native.test!(id, action, arg);
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const until = async (fn: () => unknown, ms = 5000) => {
  for (let t = 0; t < ms && !fn(); t += 50) await sleep(50);
  return fn();
};

let passed = 0;
let failed = 0;
const check = (name: string, actual: unknown, expected: unknown = true) => {
  const ok = typeof expected === 'function' ? expected(actual) : actual === expected;
  if (ok) passed++;
  else failed++;
  console.log(`TEST ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> ${actual}${typeof expected === 'function' ? '' : `, expected ${expected}`}`}`);
};
const attempt = async (name: string, fn: () => Promise<unknown>, expected: unknown = true) => {
  try {
    check(name, await fn(), expected);
  } catch (e: any) {
    check(name, `error: ${e.message || e}`, expected);
  }
};
const shot = async (name: string) => {
  await sleep(700);
  // harmony: the app sends the picture in its log (the video of a cloud phone comes late)
  if (Platform.OS === 'macos' || Platform.OS === 'windows' || Platform.OS === 'harmony') act('', 'screenshot', `shot-${name}.png`);
  else {
    console.log(`SHOT ${name}`);
    await sleep(2500);
  }
};

runApp(App);

// a mono wav, 0.2 s of 440 Hz
const wav = (rate = 22050) => {
  const n = Math.round(rate * 0.2);
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, 20000 * Math.sin((2 * Math.PI * 440 * i) / rate), true);
  return v.buffer;
};

const texts = async () => {
  setGroup(0);
  await until(() => act('t-plain', 'width') > 0, 10000);
  await sleep(300);
  check('text: spans are measured', act('t-spans', 'height') > 20);
  check('text: line height', Math.abs(act('t-height', 'height') - 56) <= 2);
  check('text: one line', act('t-lines', 'height') < 26);
  // Skyline lays a text out in one line when its column doesn't stretch it (wrapped in a view, runtime.ts)
  check('text: wraps in a centered column', act('t-centered', 'width') <= act('t-column', 'width') + 1 && act('t-centered', 'height') > 26);
  check('window', windowInfo().width > 200 && windowInfo().height > 300);
  check('measureText', Math.abs(measureText('mmmm', '20px sans-serif').width - 2 * measureText('mm', '20px sans-serif').width) < 1);
  await shot('1-text');
  act('b-move', 'click');
  await shot('2-animated');
};

const controls = async () => {
  setGroup(1);
  await until(() => act('c-area', 'width') > 0);
  await sleep(300);
  check('switch', act('c-switch', 'value'), true);
  act('c-switch', 'toggle');
  await sleep(100);
  check('slider', Math.round(act('c-slider', 'value')), 30);
  // the engine asks the system about languages
  check('upper case', 'straße é я ı'.toUpperCase(), 'STRASSE É Я I');
  check('lower case', 'ÀÉÑ ДЖ ΣΑΣ'.toLowerCase(), 'àéñ дж σας');
  check('normalize', ['é'.normalize('NFD').length, 'e\u0301'.normalize('NFC'), 'ﬁ①'.normalize('NFKC')].join(), '2,é,fi1');
  // where é is among the e depends on the language
  check('localeCompare', /^a[eé]{3}fz$/.test(['f', 'é', 'z', 'e', 'É', 'a'].sort((a, b) => a.localeCompare(b)).join('').toLowerCase()), true);
  check('dates', /2026|26/.test(new Date(2026, 11, 1, 13, 5).toLocaleDateString()) && /[01]?[13]\D05/.test(new Date(2026, 11, 1, 13, 5).toLocaleTimeString()), true);
  check('numbers', (1234567.5).toLocaleString('en'), '1,234,567.5');
  act('c-area', 'focus');
  await sleep(300);
  act('c-area', 'type', 'one\ntwo');
  await sleep(100);
  check('values', act('c-values', 'text'), 'off 30 7');
  check('text area', String(act('c-area', 'text')).replace(/\r/g, ''), 'one\ntwo');
  check('image: size', await until(() => loaded().startsWith('2x2')));
  check('image: shown', act('i-contain', 'loaded'), true);
  check('image: error', await until(() => loaded().includes('error'), 15000));
  // the keyboard must not cover the picture
  act('c-area', 'blur');
  await sleep(400);
  await shot('3-controls');
};

const canvas = async () => {
  setGroup(2);
  await until(() => act('canvas', 'width') > 0);
  check('canvas has its size', act('canvas', 'height'), 120);
  const at = (type: string, x: number, y: number) => act('touch', 'touch', `${type},${Date.now()},0|1,${x},${y},${x},${y}`);
  at('start', 40, 40);
  at('move', 70, 50);
  at('move', 100, 60);
  at('end', 100, 60);
  check('pan', touches(), 'pan 60,20');
  at('start', 30, 30);
  at('end', 30, 30);
  await until(() => touches().startsWith('tap'), 1000);
  check('tap', touches(), 'tap 30,30');
  act('press', 'click');
  check('press', touches(), 'press');
  await shot('4-canvas');
};

const media = async () => {
  setGroup(3);
  await until(() => act('row-0', 'width') > 0);
  check('list: only visible rows exist', act('row-500', 'text'), '<missing>');
  scroller.scrollTo({ y: 500 * 30, animated: false });
  await until(() => act('row-500', 'text') !== '<missing>');
  check('list: after scrolling', act('row-500', 'text'), 'row 500 of 1000');
  check('scroll event', scrolled(), '15000');
  check('list: rows out of sight are gone', act('row-0', 'text'), '<missing>');
  act('next', 'click');
  await sleep(600);
  check('pager', act('page', 'text'), 'page 1');
  // a mini program: a web view is a page of its own, and a personal account has none
  if (!mini) {
    const embedded = await until(() => messages().includes('hello'), 40000);
    check('web view: message', embedded || `messages "${messages()}"`);
    // a page of its own: no address, on Android the one that the shell gives it
    check('web view: where a message comes from', sender(), Platform.OS === 'android' ? 'https://localhost true' : 'null true');
    web.command('eval', 'window.lupine.postMessage(String(6 * 7))');
    await until(() => messages().includes('42'));
    check('web view: eval', messages().includes('42'));
  }
  await until(() => video(), 8000);
  check('video', video(), '160x120');
  await shot('5-media');
};

const components = async () => {
  await texts();
  await controls();
  await canvas();
  await media();
  await glChecks();
};

const glChecks = async () => {
  setGroup(5);
  await until(graphics);
  await sleep(300);
  graphicsChecks(check);
  await pixelChecks(check, pixels).catch((e) => check('pixels', `error: ${e.stack}`));
  await shot('6-gl');
};

const services = async () => {
  const dir = `${files.cache}/check`;
  await attempt('files', async () => {
    await files.remove(dir);
    await files.mkdir(`${dir}/sub`);
    await files.write(`${dir}/a.txt`, 'héllo 你好 🙂');
    await files.append(`${dir}/a.txt`, '!');
    await files.write(`${dir}/b.bin`, new Uint8Array([1, 2, 255]));
    await files.copy(`${dir}/a.txt`, `${dir}/sub/c.txt`);
    await files.move(`${dir}/b.bin`, `${dir}/d.bin`);
    const list = (await files.list(dir)).sort().join();
    const size = (await files.stat(`${dir}/d.bin`))?.size;
    return `${await files.readText(`${dir}/sub/c.txt`)} ${list} ${size} ${(await files.read(`${dir}/d.bin`)).join()} ${await files.exists(`${dir}/b.bin`)}`;
  }, 'héllo 你好 🙂! a.txt,d.bin,sub 3 1,2,255 false');
  await attempt('missing file', () => files.readText(`${dir}/none`).then(() => 'read', () => 'error'), 'error');
  storage.set('check', 'x 你');
  check('storage', storage.get('check'), 'x 你');
  storage.set('check', null);
  check('storage: removed', storage.get('check'), null);
  check('language', language().length >= 2);
  check('app state', appState(), 'active');
  // HarmonyOS: reading needs ohos.permission.READ_PASTEBOARD (restricted: AppGallery Connect grants it) or the paste button
  const pasted = (v: unknown) => v === 'copied 你好' || (Platform.OS === 'harmony' && /READ_PASTEBOARD/.test(String(v)));
  await attempt('clipboard', async () => (await clipboard.set('copied 你好'), clipboard.get()), pasted);
  await attempt('fetch', async () => {
    const r = await fetch('https://example.com/');
    return `${r.status} ${/text\/html/.test(r.headers.get('content-type') || '')} ${(await r.text()).includes('Example Domain')}`;
  }, '200 true true');
  await attempt('fetch: failure', () => fetch('https://example.invalid/').then(() => 'answer', () => 'error'), 'error');
  await attempt('canvas to png to picture', async () => {
    const png = await paintPng(30, 20, 2, (ctx) => {
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, 30, 20);
      ctx.fillText('x', 5, 10);
    });
    await files.write(`${dir}/p.png`, png);
    const image = await loadImage(`${dir}/p.png`);
    const off = createOffscreen(10, 10);
    off.context.drawImage(image as any, 0, 0);
    return `${image.width}x${image.height} ${png[1] === 0x50}`;
  }, '60x40 true');
  await attempt('a picture file that has changed', async () => {
    for (const width of [20, 50]) {
      await files.write(`${dir}/changes.png`, await paintPng(width, 20, 1, (ctx) => ctx.fillRect(0, 0, width, 20)));
      if ((await loadImage(`${dir}/changes.png`)).width !== width) return `not ${width}`;
    }
    return 'both';
  }, 'both');
  await attempt('a picture nobody has any more is let go', async () => {
    if (Platform.OS === 'weapp' || Platform.OS === 'douyin' || Platform.OS === 'minigame') return 'let go'; // the platform does that
    await files.write(`${dir}/large.png`, await paintPng(1000, 1000, 1, (ctx) => ctx.fillRect(0, 0, 1000, 1000)));
    const load = async () => ((await loadImage(`${dir}/large.png`)) as any).id as number;
    const first = await load();
    for (let i = 0; i < 400; i++) {
      await load();
      if (i % 20 < 19) continue;
      await new Promise((done) => setTimeout(done, 20));
      try { modules.callSync('image.pixels', first); } catch { return 'let go'; }
    }
    return 'kept';
  }, 'let go');
  await attempt('picture from data', async () => ((i) => `${i.width}x${i.height}`)(await loadImage(pixels)), '2x2');
  await attempt('unknown function', () => modules.call('no.such').then(() => 'answer', () => 'error'), 'error');
  check('URL, TextDecoder, atob', `${new URL('/b?c=1', 'https://a.example/x').href} ${new TextDecoder().decode(new TextEncoder().encode('你'))} ${atob(btoa('ab'))}`, 'https://a.example/b?c=1 你 ab');
  await attempt('frames', () => new Promise((done) => {
    let n = 0;
    const start = performance.now();
    requestAnimationFrame(function step() {
      if (++n < 30) requestAnimationFrame(step);
      else done(Math.round(30000 / (performance.now() - start)));
    });
  }), (fps: number) => (console.log(`TEST ${fps} frames per second`), fps > 20));

  await attempt('crypto: random numbers', async () => {
    const [a, b] = [0, 0].map(() => [...crypto.getRandomValues(new Uint8Array(32))].join());
    return `${a !== b} ${new Set(a.split(',')).size > 16} ${/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(crypto.randomUUID())}`;
  }, 'true true true');
  if (!mini) await attempt('sha256 of bytes', () => modules.call('pack.sha256', new TextEncoder().encode('abc').buffer), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  await attempt('openURL: a script is not opened', () => openURL('javascript:alert(1)'), false);

  const ctx = createAudioContext();
  if (!ctx) return console.log('TEST no sound device');
  const t0 = ctx.currentTime;
  await sleep(400);
  check('audio: time runs', ctx.currentTime - t0, (d: number) => d > 0.2 && d < 1);
  await attempt('audio: decode', async () => {
    const b = await ctx.decodeAudioData(wav());
    const data = b.getChannelData(0);
    return `${b.numberOfChannels} ${Math.abs(b.duration - 0.2) < 0.01} ${Math.max(...data) > 0.5}`;
  }, '1 true true');
  // files that say of themselves what can't be: an error, not all of the memory
  for (const rate of [1, 384000000]) {
    await attempt(`audio: a sound of ${rate} Hz`, async () => {
      const data = wav();
      new DataView(data).setUint32(24, rate, true);
      const start = performance.now();
      const result = await ctx.decodeAudioData(data).then((b: any) => `decoded ${b.length}`, () => 'refused');
      return `${result} ${performance.now() - start < 3000}`;
    }, mini ? () => true : 'refused true');
  }
  await attempt('audio: aac, decoded by the platform', async () => {
    const b = await decodeFile(ctx, tone);
    return Math.abs(b.duration - 0.5) < 0.1 && Math.max(...b.getChannelData(0)) > 0.3;
  });
  await attempt('base64', async () => {
    await files.writeBase64(`${dir}/b64`, 'aGVsbG8=');
    return `${await files.readText(`${dir}/b64`)} ${await files.readBase64(`${dir}/b64`)}`;
  }, 'hello aGVsbG8=');
  await attempt('audio: a graph plays to its end', async () => {
    const b = await ctx.decodeAudioData(wav());
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const pan = ctx.createStereoPanner();
    source.buffer = b;
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 0.05);
    source.connect(gain);
    gain.connect(filter);
    filter.connect(pan);
    pan.connect(ctx.destination);
    let ended = false;
    source.onended = () => (ended = true);
    source.start();
    return until(() => ended, 2000);
  });
  // values under 0 (WeChat refuses them in setValueAtTime and the ramps: shells/weapp/src/parts.ts makes curves)
  await attempt('audio: params under 0', async () => {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    filter.type = 'peaking';
    o.detune.setValueAtTime(-5, t);
    filter.gain.setTargetAtTime(-3, t, 0.02);
    gain.gain.setValueAtTime(0.01, t);
    gain.gain.linearRampToValueAtTime(-0.01, t + 0.1);
    o.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    o.start();
    await sleep(400);
    o.stop();
    const near = (v: number, want: number, by: number) => Math.abs(v - want) < by;
    return `${near(o.detune.value, -5, 0.01)} ${near(filter.gain.value, -3, 0.1)} ${near(gain.gain.value, -0.01, 0.001)}`;
  }, 'true true true');
  // the web and mini programs: the audio of the browser, which does not tell
  if (Platform.OS !== 'web' && !mini)
    await attempt('audio: the device sleeps without sound and wakes with it', async () => {
      const t = ctx.currentTime;
      const since = performance.now();
      modules.callSync('audio.idle', 0.3);
      if (!(await until(() => modules.callSync('audio.idle') === true, 5000))) return 'awake';
      await sleep(700);
      const drift = ctx.currentTime - t - (performance.now() - since) / 1000;
      const last = ctx.currentTime;
      modules.callSync('audio.peak');
      const o = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.02;
      o.connect(gain);
      gain.connect(ctx.destination);
      let ended = false;
      o.onended = () => (ended = true);
      o.start();
      o.stop(ctx.currentTime + 0.3);
      const sounded = await until(() => ended, 3000);
      modules.callSync('audio.idle', 20);
      return `${Math.abs(drift) < 0.3} ${ctx.currentTime > last} ${sounded} ${Number(modules.callSync('audio.peak')) > 0.01} ${modules.callSync('audio.idle')}`;
    }, 'true true true true false');
};

// --define=PART=text,controls: only these groups (text controls canvas media gl services device features touch new; new: core2.tsx)
declare const PART: string;
const part = typeof PART === 'undefined' ? '' : PART;

(async () => {
  // harmony, cloud phones: the input method asks for consent the first time that a field has the focus, a screen in
  // front of the app (the script there says yes). Before the checks, so that it doesn't cover them.
  if (Platform.OS === 'harmony') {
    setGroup(1);
    await until(() => act('c-area', 'width') > 0);
    act('c-area', 'focus');
    await sleep(1500);
    await until(() => act('', 'windowActive') === true, 90000);
    // the keyboard (again: after the consent screen the field may have lost the focus): in the insets, and the page is
    // not pushed up by the system
    act('c-area', 'blur');
    await sleep(500);
    // the tabs, above the scroll view (in it the field may be scrolled up, above the keyboard)
    const y = act('group-text', 'screenY');
    act('c-area', 'focus');
    const covered = await until(() => windowInfo().insets.bottom > 150, 4000);
    console.log(`TEST keyboard: insets ${JSON.stringify(windowInfo().insets)}, tabs at ${act('group-text', 'screenY')} (were ${y})`);
    if (covered) check('keyboard: the page stays', Math.abs(act('group-text', 'screenY') - y) < 2, true);
    act('c-area', 'blur');
    await sleep(500);
    check('keyboard: gone from the insets', await until(() => windowInfo().insets.bottom < 150, 4000), true);
    setGroup(0);
  }
  // PART=text,controls: those groups only
  const device = async () => {
    act('group-device', 'click');
    await until(() => act('d-info', 'width') > 0);
    await checkDevice({ check, attempt, until, shot });
    await checkPlatform({ check, attempt, until });
  };
  const features = async () => {
    setGroup(6);
    await checkFeatures({ check, attempt, until, shot });
  };
  const touch = async () => {
    act('group-touch', 'click');
    await checkTouch({ check, until, shot });
  };
  const core2 = async () => {
    act('group-new', 'click');
    await checkCore2({ check, until, shot });
  };
  const groupChecks: Record<string, () => Promise<void>> = { text: texts, controls, canvas, media, services, device, features, touch, gl: glChecks, new: core2 };
  if (part && part.split(',').every((p) => groupChecks[p])) {
    for (const p of part.split(',')) await groupChecks[p]();
    console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${passed} ok, ${failed} failed`);
    return;
  }
  await components();
  await services();
  await device();
  await features();
  await touch();
  await checkDesktop(attempt);
  await core2();
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${passed} ok, ${failed} failed`);
})().catch((e) => console.log(`TEST RESULT FAILED ${e && e.stack}`));
