import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { installServices, services } from './app-services';
import { createEffect, flush } from 'lupine.core';
import { Camera, CameraHandle, deviceInfo, DeviceMotion, geolocation, keptSecret, networkState, notifications, onMotion, onNotification } from './index';
import { createRenderer } from './render';
import { createTestHost, TestNode } from './test-host';

describe('device', () => {
  let calls: any[][] = [];
  const listeners = new Map<string, (p: any) => void>();
  let answer: (name: string, args: any[]) => any = () => undefined;
  beforeEach(() => {
    calls = [];
    answer = () => undefined;
    installServices({
      ...services(),
      call: async (name, ...args) => (calls.push([name, ...args]), answer(name, args)),
      callSync: (name, ...args) => (calls.push([name, ...args]), answer(name, args)),
      on: (event, fn) => (listeners.set(event, fn), () => void listeners.delete(event)),
    });
  });
  const tick = () => new Promise((done) => setTimeout(done));

  it('info', () => {
    answer = () => '18.2\niPhone11,8\nApple\n1.0\na.b\n1\n3\nAsia/Tokyo\n0\n1.25';
    const i = deviceInfo();
    assert.equal(`${i.osVersion} ${i.model} ${i.isTablet} ${i.scale} ${i.timezone} ${i.uses24HourClock} ${i.fontScale}`, '18.2 iPhone11,8 true 3 Asia/Tokyo false 1.25');
  });

  it('keptSecret: known at once, its text in the secrets of the device; an old one moves; a device without', async () => {
    const plain = new Map<string, string>();
    const secrets = new Map<string, string>();
    let broken = false;
    answer = (name, [key, value]) => {
      if (!name.startsWith('secure.')) return undefined;
      if (broken) throw new Error('no keys');
      if (name === 'secure.get') return secrets.get(key) ?? null;
      if (name === 'secure.set') return void secrets.set(key, value);
      return void secrets.delete(key);
    };
    installServices({ ...services(), getItem: (key) => plain.get(key) ?? null, setItem: (key, value) => void (value === null ? plain.delete(key) : plain.set(key, value)) });
    const a = keptSecret('s');
    assert.deepEqual([a.has(), a.now(), await a.get()], [false, '', '']);
    const done = a.set('token-1');
    assert.deepEqual([a.has(), a.now()], [true, 'token-1']);
    await done;
    assert.equal(secrets.get('s'), 'token-1');
    assert.ok(!JSON.stringify([...plain]).includes('token-1'));
    // the next start
    const b = keptSecret('s');
    assert.deepEqual([b.has(), b.now(), await b.get(), b.now()], [true, '', 'token-1', 'token-1']);
    // signed out right after another sign-in: nothing stays
    void b.set('token-2');
    await b.set(null);
    assert.deepEqual([b.has(), plain.size, secrets.size], [false, 0, 0]);
    // kept by an older version of the app
    plain.set('s', 'x-old');
    const c = keptSecret('s', { show: (t) => t.slice(2), hide: (t) => 'x-' + t });
    assert.deepEqual([c.has(), await c.get()], [true, 'old']);
    assert.deepEqual([secrets.get('s'), JSON.stringify([...plain]).includes('old')], ['old', false]);
    // a backup on another phone: the mark, no secret
    secrets.clear();
    const d = keptSecret('s');
    assert.deepEqual([d.has(), await d.get(), d.has(), plain.size], [true, '', false, 0]);
    // no secrets on this device: hidden in storage
    broken = true;
    const e = keptSecret('s', { hide: (t) => 'x-' + t, show: (t) => t.slice(2) });
    await e.set('token-3');
    assert.equal([...plain.values()][0], 'x-token-3');
    assert.equal(await keptSecret('s', { hide: (t) => 'x-' + t, show: (t) => t.slice(2) }).get(), 'token-3');
  });

  it('the network state is a signal; it is watched once', () => {
    answer = () => 'wifi';
    const seen: string[] = [];
    createEffect(() => void seen.push(`${networkState().kind} ${networkState().online}`));
    flush();
    listeners.get('network')!('wifi');
    flush();
    listeners.get('network')!('none');
    flush();
    assert.deepEqual(seen, ['wifi true', 'none false']);
    assert.equal(calls.filter((c) => c[0] === 'network.watch').length, 1);
  });

  it('notifications', async () => {
    await notifications.schedule({ id: 'a', title: 'A', at: new Date(5000), repeat: 'day', data: { n: 1 } });
    assert.deepEqual(calls, [['notifications.schedule', 'a', 'A', '', 5000, 'day', '{"n":1}']]);
    answer = () => 'a\u001fA\u001fbody\n2\u001f5000\u001eb\u001fB\u001f\u001f6000';
    assert.deepEqual(await notifications.pending(), [{ id: 'a', title: 'A', body: 'body\n2', at: 5000 }, { id: 'b', title: 'B', body: '', at: 6000 }]);
    answer = () => '';
    assert.deepEqual(await notifications.pending(), []);
    const tapped: any[] = [];
    onNotification((n) => tapped.push(n));
    listeners.get('notification')!('a\n{"n":1}');
    listeners.get('notification')!('b\n');
    assert.deepEqual(tapped, [{ id: 'a', data: { n: 1 }, source: 'unknown' }, { id: 'b', data: undefined, source: 'unknown' }]);
    tapped.length = 0;
    listeners.get('notification')!('\u0001local\na\n{"n":1}');
    listeners.get('notification')!('\u0001push\npush\n{}');
    // of another app: what is not JSON doesn't throw
    listeners.get('notification')!('\u0001unknown\nlocal\n{no');
    listeners.get('notification')!('x');
    assert.deepEqual(tapped, [
      { id: 'a', data: { n: 1 }, source: 'local' },
      { id: 'push', data: {}, source: 'push' },
      { id: 'local', data: undefined, source: 'unknown' },
      { id: 'x', data: undefined, source: 'unknown' },
    ]);
  });

  it('location: one watch for all, the most exact one', async () => {
    const seen: string[] = [];
    const low = geolocation.watch((p) => seen.push(`low ${p.latitude} ${p.altitude}`), { accuracy: 'low' });
    const high = geolocation.watch((p) => seen.push(`high ${p.longitude} ${p.time}`));
    geolocation.watch(() => {})();
    listeners.get('geolocation')!('1.5,2.5,10,,,,99');
    low();
    low();
    listeners.get('geolocation')!('1,3,10,7,,,100');
    high();
    await tick();
    assert.deepEqual(seen, ['low 1.5 null', 'high 2.5 99', 'high 3 100']);
    assert.deepEqual(calls, [['geolocation.start', false], ['geolocation.start', true], ['geolocation.stop']]);
    answer = () => {
      throw new Error('location: denied');
    };
    let error = '';
    geolocation.watch(() => {}, { onError: (e) => (error = e) })();
    await tick();
    assert.equal(error, '');
    const stop = geolocation.watch(() => {}, { onError: (e) => (error = e) });
    await tick();
    assert.equal(error, 'location: denied');
    stop();
  });

  it('motion: the orientation of a rotation matrix', async () => {
    let m: DeviceMotion | undefined;
    const stop = onMotion((x) => (m = x), { interval: 20 });
    const of = (...R: number[]) => {
      listeners.get('motion')!([1, 2, 3, 4, 5, 6, 7, 8, 9, ...R].join());
      const o = m!.orientation;
      return [o.alpha, o.beta, o.gamma].map((v) => Math.round(v) + 0).join();
    };
    assert.equal(of(1, 0, 0, 0, 1, 0, 0, 0, 1), '0,0,0');
    assert.deepEqual([m!.acceleration.x, m!.accelerationIncludingGravity.y, m!.rotationRate.z], [1, 5, 9]);
    assert.equal(of(0, 1, 0, -1, 0, 0, 0, 0, 1), '270,0,0'); // turned clockwise on a table
    assert.equal(of(1, 0, 0, 0, 0, -1, 0, 1, 0), '0,90,0'); // upright
    const [c, s] = [0.5, Math.sqrt(0.75)];
    assert.equal(of(c, 0, s, 0, 1, 0, -s, 0, c), '0,0,60'); // tilted to the right
    assert.equal(of(1, 0, 0, 0, -c, -s, 0, s, -c), '0,120,0'); // leaning forward
    assert.equal(of(1, 0, 0, 0, -1, 0, 0, 0, -1).split(',')[1], '-180'); // on its face
    stop();
    await tick();
    assert.deepEqual(calls, [['motion.start', 20], ['motion.stop']]);
  });

  it('camera: answers find their calls', async () => {
    const t = createTestHost();
    const commands: string[][] = [];
    t.host.command = (_n, name, value) => void commands.push([name, String(value)]);
    let camera!: CameraHandle;
    let code = '';
    const stop = createRenderer<TestNode>(t.host).render(<Camera facing='front' onBarcode={(b) => (code = `${b.format}: ${b.text}`)} ref={(c) => (camera = c)} />, t.root);
    const view = t.root.children[0];
    assert.deepEqual([view.type, view.props.facing], ['camera.view', 'front']);
    const photo = camera.takePhoto();
    const start = camera.startVideo();
    assert.deepEqual(commands, [['photo', '1'], ['startVideo', '2']]);
    view.events.answer('2\n0\nno microphone\nat all');
    view.events.answer('1\n1\n/a/b.jpg');
    view.events.answer('1\n1\nagain');
    assert.equal(await photo, '/a/b.jpg');
    await assert.rejects(start, /no microphone\nat all/);
    view.events.barcode('qr\nline 1\nline 2');
    assert.equal(code, 'qr: line 1\nline 2');
    const never = camera.stopVideo();
    stop();
    await assert.rejects(never, /closed/);
  });
});
