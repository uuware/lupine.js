/// <reference path="../../../../../packages/lupine.native.core/src/native-globals.d.ts" />
import { appState, clipboard, deviceInfo, files, flush, loadFont, loadImage, measureText, native, Platform, windowInfo } from 'lupine.native.core';
import { backs, early, font, keys, labels, over, setKeys, widths, loadBlocks, painted, paintings, pictures, probed, setProbe, pressed, refreshed, refreshing, checkSocket, checkUrl, setPictures, setPressed, setSession, textBox } from './features';

interface Tools {
  check: (name: string, actual: unknown, expected?: unknown) => void;
  attempt: (name: string, fn: () => Promise<unknown>, expected?: unknown) => Promise<void>;
  until: (fn: () => unknown, ms?: number) => Promise<unknown>;
  shot: (name: string) => Promise<void>;
}
const act = (id: string, action: string, arg?: unknown) => globalThis.__lupine.test!(id, action, arg);
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** What happens on a connection, until it is closed. */
const talk = (url: string, protocols: string[], start: (socket: WebSocket) => void, next?: (socket: WebSocket, log: string[]) => void) =>
  new Promise<string>((done) => {
    const log: string[] = [];
    const socket = new WebSocket(url, protocols);
    socket.binaryType = 'arraybuffer';
    const timer = setTimeout(() => finish('timeout'), 12000);
    const finish = (last: string) => {
      clearTimeout(timer);
      done([...log, last].join('|'));
    };
    socket.onopen = () => {
      log.push(`open ${socket.protocol} ${socket.readyState}`);
      start(socket);
    };
    socket.addEventListener('message', (e) => {
      log.push(typeof e.data === 'string' ? e.data : `${e.data.byteLength} bytes ${new Uint8Array(e.data)[1]}`);
      next?.(socket, log);
    });
    socket.onerror = () => void log.push('error');
    socket.onclose = (e) => finish(`close ${e.code} ${e.wasClean} ${e.reason} ${socket.readyState}`);
  });

const sockets = async ({ check, attempt }: Tools) => {
  const url = checkSocket();
  await attempt('websocket: text and bytes', () =>
    talk(url, ['other', 'echo'], (s) => {
      s.send('héllo 你 🙂');
      s.send(new Uint8Array([1, 2, 3]));
      s.send(new Uint8Array([9, 8, 7, 6]).buffer);
    }, (s, log) => log.length === 4 && s.close(3000, 'enough 你')), 'open echo 1|héllo 你 🙂|3 bytes 2|4 bytes 8|close 3000 true enough 你 3');
  await attempt('websocket: large messages', () =>
    talk(url, [], (s) => {
      s.send('x'.repeat(200000));
      s.send(new Uint8Array(70000).fill(5));
    }, (s, log) => log.length === 3 && s.close()).then((t) => t.replace(/x+/, (x) => `x${x.length}`)), 'open  1|x200000|70000 bytes 5|close 1000 true  3');
  await attempt('websocket: the server closes', () => talk(url, [], (s) => s.send('bye')), 'open  1|close 4001 true done 你 3');
  await attempt('websocket: nothing is lost before a close', () => talk(url, [], (s) => s.send('burst')), `open  1|${Array.from({ length: 50 }, (_, i) => i).join('|')}|close 1000 true  3`);
  await attempt('websocket: fragments', () => talk(url, [], (s) => s.send('frag'), (s) => s.close()), 'open  1|a b|close 1000 true  3');
  await attempt('websocket: ping', () => talk(url, [], (s) => s.send('ping0'), (s) => s.close()), 'open  1|pong |close 1000 true  3');
  // Wine: a ping with content breaks the connection
  await attempt('websocket: pings with content, between fragments', () => talk(url, [], (s) => (s.send('parts'), s.send('ping')), (s, log) => log.filter((l) => l !== 'pong q').length === 3 && s.close()).then((t) => t.replace('|pong q', '')), 'open  1|one two three|pong p|close 1000 true  3');
  await attempt('websocket: connection lost', () => talk(url, [], (s) => s.send('cut')), 'open  1|error|close 1006 false  3');
  await attempt('websocket: nobody there', () => talk('ws://127.0.0.1:9/', [], () => {}), 'error|close 1006 false  3');
  let error = '';
  try {
    new WebSocket('http//x');
  } catch (e: any) {
    error = e.name;
  }
  check('websocket: bad address', error, 'SyntaxError');
  error = '';
  try {
    new WebSocket('ws://localhost', ['a\r\nX: 1']);
  } catch (e: any) {
    error = e.name;
  }
  check('websocket: bad protocol', error, 'SyntaxError');
  // a server that says a frame has 2^63 bytes: the connection ends, the app goes on
  await attempt('websocket: a frame that is too large', () => talk(url, [], (s) => s.send('huge')), (t: string) => /1006|1009|1002/.test(t) || (Platform.OS === 'harmony' && /timeout/.test(t))); // (the system waits for the rest there)
};

const keyboard = async ({ check, until }: Tools) => {
  act('k-hover', 'hover', true);
  act('k-hover', 'hover', false);
  // the codes of the platform for: left, s, S
  const codes = ({ macos: [0xf702, 115, 83], windows: [37, 83, 83], android: [21, 47, 47] } as { [os: string]: number[] })[Platform.OS];
  if (!codes) return check('no mouse on a phone', over(), '');
  if (Platform.OS !== 'android') check('mouse: comes and goes', over(), '+-');
  const [left, s, capital] = codes;
  const press = async (what: string) => {
    setKeys([]);
    act('', 'key', what);
    await until(() => keys().length, 1000);
    return keys().join(' ');
  };
  check('key', await press(`${left},`), 'ArrowLeft,');
  check('key: a letter', await press(`${s},`), 's,');
  check('key: with shift', await press(`${capital},s`), 'S,s');
  check('key: a shortcut', await press(`${s},${Platform.OS === 'macos' ? 'm' : 'c'}`), Platform.OS === 'macos' ? 's,m' : 's,c');
  act('a-input', 'focus');
  await sleep(400);
  check('key: not what is typed into a field', await press(`${left},`), '');
  check('key: a shortcut in a field', await press(`${s},${Platform.OS === 'macos' ? 'm' : 'c'}`), Platform.OS === 'macos' ? 's,m' : 's,c');
  await press(`${left},`); // no modifier stays down
  act('a-dark', 'focus');
  act('', 'key', '0,');
  if (Platform.OS === 'android') return;

  const states: string[] = [];
  const stop = native.on('appState', (state) => states.push(state));
  act('', 'deactivate');
  await sleep(600);
  check('app state: a window without the focus is active', `${states.join()} ${appState()}`, ' active');
  act('', 'minimize', true);
  await until(() => appState() === 'background', 4000);
  check('app state: minimized', appState(), 'background');
  act('', 'minimize', false);
  await until(() => appState() === 'active', 4000);
  check('app state: back', appState(), 'active');
  stop();
};

export const checkFeatures = async (tools: Tools) => {
  const { check, attempt, until, shot } = tools;
  await until(() => act('f-text', 'width') > 0);
  await sleep(300);

  const before = act('f-text', 'width');
  const button = act('f-button', 'width');
  measureText('abcd', `20px "${font}"`);
  const paintedBefore = painted();
  await attempt('font: not a font', () => loadFont('No', `${files.cache}/none.ttf`).then(() => 'loaded', () => 'error'), 'error');
  await attempt('font: loads', () => loadBlocks().then(() => 'loaded'), 'loaded');
  check('font: measured again', Math.round(measureText('abcd', `20px "${font}"`).width), 80);
  await sleep(300);
  // 7 characters, one em each
  check('font: a text is laid out again', `${before !== act('f-text', 'width')} ${Math.abs(act('f-text', 'width') - 140) <= 2}`, 'true true');
  check('font: a button, too', act('f-button', 'width') !== button);
  check('font: canvases are painted again', `${paintedBefore !== painted()} ${painted()}`, 'true 80');

  // x, and three characters of one em
  check('part of a text: another font', Math.round(act('n-family', 'width') - 60), (rest: number) => rest > 3 && rest < 20 && act('n-family', 'width') !== act('n-plain', 'width'));
  check('text with a padding: one line', labels.filter((l) => act(l.id, 'height') > l.size * 2.2 || !act(l.id, 'fits')).map((l) => l.id).join(), '');
  if (Platform.OS === 'android') check('text: as many lines as it was measured for', widths.filter((w) => Math.round(act(`w-${w}`, 'height') / 18) !== act(`w-${w}`, 'lines')).join(), '');
  await keyboard(tools);

  check('text: onLayout', textBox(), `${Math.round(act('p-text', 'width'))}x${Math.round(act('p-text', 'height'))}`);
  const tap = (want: string) => {
    setPressed('');
    const [w, h] = [act('p-text', 'width'), act('p-text', 'height')];
    for (let y = 10; y < h; y += 8) for (let x = 2; x < w; x += 6) if (act('p-text', 'tapText', `${x},${y}`) && pressed().startsWith(want)) return pressed();
    return 'nothing';
  };
  check('part of a text: not here', act('p-text', 'tapText', '3,10'), false);
  check('part of a text: press', tap('terms'), 'terms');
  check('part of a text: press, with a signal', tap('privacy'), 'privacy 1');
  await sleep(50);
  check('part of a text: after a change', act('p-text', 'text'), (t: string) => t.includes('(1)'));

  if (Platform.OS === 'windows') {
    act('p-selectable', 'drag', '60,0');
    check('selectable text: marked', act('p-selectable', 'marked') > 2);
    act('p-selectable', 'copy');
    await attempt('selectable text: copied', () => clipboard.get(), (t: any) => t.length > 2 && 'This text can be selected, 你好 🙂, and copied.'.includes(t));
    act('p-around', 'drag', '2,0');
    check('selectable text: a click elsewhere', act('p-selectable', 'marked'), 0);
  }

  const place = () => ((m) => `${Math.round(m.width)} ${Math.round(m.height)} ${Math.round(m.x)} ${Math.round(m.pageX)} ${Math.round(m.pageY)}`)(probed.measure());
  setProbe(123);
  flush();
  const [first, now] = [early, place()];
  await sleep(500);
  const later = place();
  // a mini program lays out in another thread: what measure gives is from after the next render
  const elsewhere = Platform.OS === 'weapp' || Platform.OS === 'douyin';
  if (!elsewhere) check('measure: directly after the mount', `${first} | ${now}`, `${later} | ${later}`);
  check('measure: size and place', later, (t: string) => t.startsWith('123 45 5 ') && Number(t.split(' ')[3]) > 25 && Number(t.split(' ')[4]) > 45);
  setProbe(77);
  flush();
  if (!elsewhere) check('measure: directly after a change', place().split(' ')[0], '77');

  if (Platform.OS === 'windows') {
    const [width, before] = [windowInfo().width, paintings];
    // (as many as it has now, and half as many more)
    const dpi = Math.round(deviceInfo().scale * 96);
    act('', 'dpi', dpi * 1.5);
    await until(() => windowInfo().width < width * 0.8, 2000);
    await sleep(300);
    check('another scale: the window', Math.abs(windowInfo().width * 1.5 - width) < 2);
    check('another scale: canvases are painted again', paintings > before);
    await shot('5-scale');
    act('', 'dpi', dpi);
    await until(() => Math.abs(windowInfo().width - width) < 1, 2000);
    check('another scale: and back', Math.abs(windowInfo().width - width) < 1);
  }

  if (Platform.OS === 'macos' || Platform.OS === 'windows') {
    act('r-scroll', 'wheel', 60);
    act('r-scroll', 'wheel', 60);
    act('r-scroll', 'wheel', 60);
    act('r-scroll', 'wheel', 60);
    await until(() => refreshed(), 2000);
    check('pull to refresh', `${refreshed()} ${refreshing()}`, '1 true');
    await shot('6-refresh');
    await until(() => !refreshing(), 3000);
  }

  const at = (type: string, x: number) => act('s-edge', 'touch', `${type},${Date.now()},0|1,${x},20,${x},20`);
  const swipe = async (to: number) => {
    at('start', 5);
    for (let x = 5; x <= to; x += 10) {
      at('move', x);
      await sleep(16);
    }
    const x = act('s-page', 'screenX');
    await sleep(120);
    at('end', to);
    await sleep(400);
    return x;
  };
  const rest = act('s-page', 'screenX');
  const moved = (await swipe(75)) - rest;
  check('swipe back: the page follows', moved, (d: number) => d > 50 && d < 90);
  check('swipe back: cancelled', `${backs()} ${Math.round(act('s-page', 'screenX') - rest)}`, '0 0');
  await swipe(205);
  check('swipe back: done', backs(), 1);

  // controls that exist follow
  act('a-dark', 'toggle');
  await sleep(300);
  await shot('7-dark');
  await sleep(Platform.OS === 'android' ? 4000 : 0); // a slow emulator still takes the picture
  act('a-dark', 'toggle');
  await sleep(300);
  await shot('8-light');

  const missing = await fetch(checkUrl('/blocks.ttf')).then((r) => (r.ok ? '' : `${r.status}`), (e) => e.message);
  if (missing) return console.log(`TEST not checked: WebSocket, pictures with headers. Start the server of this app, npm run dev (${checkUrl('')}): ${missing}`);
  await attempt('image: with headers', async () => (await until(() => pictures().includes('loaded 2x2') && pictures().includes('none'), 8000), pictures()), (t: string) => t.includes('loaded 2x2') && t.includes('none') && !t.includes('refused'));
  if (Platform.OS !== 'windows' || (await until(() => /video \d/.test(pictures()), 3000))) await attempt('video: with headers', async () => (await until(() => pictures().includes('video'), 8000), pictures()), (t: string) => t.includes('video 160x120'));
  setPictures('');
  setSession('other');
  await attempt('image: other headers', async () => (await until(() => pictures(), 8000), pictures()), 'refused');
  await attempt('canvas picture with headers', async () => ((i) => `${i.width}x${i.height}`)(await loadImage(checkUrl('/picture.png'), { headers: { 'x-session': 'lupine' } })), '2x2');
  await attempt('canvas picture without', () => loadImage(checkUrl('/picture.png?2')).then(() => 'loaded', () => 'error'), 'error');
  await attempt('font from a server', async () => {
    await loadFont('Served', checkUrl('/blocks.ttf'));
    return Math.round(measureText('ab', '30px Served').width);
  }, 60);
  // the app follows redirects itself (src/polyfills.ts), what the platform sends on its own would lose or give away headers
  const session = { cookie: 'a=1', authorization: 'Bearer b' };
  const seen = { cookie: 'a=1', authorization: 'Bearer b', method: 'GET' };
  await attempt('fetch: a redirect is seen', async () => ((r) => `${r.status} ${r.headers.get('location')}`)(await fetch(checkUrl('/hop'), { redirect: 'manual' })), '302 /api/check/seen');
  await attempt('fetch: a redirect is followed', async () => ((r) => r.text())(await fetch(checkUrl('/hop'), { headers: session })), JSON.stringify(seen));
  await attempt('fetch: a post is sent on as a get', async () => (await (await fetch(checkUrl('/hop'), { method: 'POST', body: 'x' })).json()).method, 'GET');
  await attempt('fetch: an answer that is too large', () => fetch(checkUrl('/blocks.ttf'), { maxBytes: 100 }).then(() => 'loaded', () => 'error'), 'error');
  await attempt('files.download', async () => {
    const to = `${files.cache}/download/blocks.ttf`;
    await files.remove(to);
    const size = await files.download(checkUrl('/blocks.ttf'), to);
    const whole = (await (await fetch(checkUrl('/blocks.ttf'))).arrayBuffer()).byteLength;
    const none = `${files.cache}/download/none`;
    const missing = await files.download(checkUrl('/none'), none).then(() => 'loaded', () => 'error');
    return `${size === whole} ${(await files.read(to)).length === whole} ${missing} ${await files.exists(none)}`;
  }, 'true true error false');
  await sockets(tools);
  // somebody else's server: only a note
  console.log(`TEST wss: ${await talk('wss://ws.postman-echo.com/raw', [], (s) => s.send('secure 你'), (s) => s.close())}`);
  setSession('lupine');
  await shot('9-features');
};
