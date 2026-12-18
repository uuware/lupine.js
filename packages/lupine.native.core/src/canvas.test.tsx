import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installServices, services } from './app-services';
import { op, parseFont, RecordedContext, RecordedPath } from './canvas';
import { parseColor } from './color';
import { gesture, parseTouch, TouchEvent } from './gestures';

describe('color', () => {
  it('formats', () => {
    assert.deepEqual(parseColor('#1677ff'), [0x1677ff, 1]);
    assert.deepEqual(parseColor('#f00'), [0xff0000, 1]);
    assert.deepEqual(parseColor('#ff000080')[0], 0xff0000);
    assert.deepEqual(parseColor('rgba(1, 2, 3, 0.5)'), [0x010203, 0.5]);
    assert.deepEqual(parseColor('rgb(0 128 0 / 50%)'), [0x008000, 0.5]);
    assert.deepEqual(parseColor('hsl(120, 100%, 25%)'), [0x008000, 1]);
    assert.equal(parseColor('transparent')[1], 0);
  });
});

describe('recorded canvas', () => {
  it('fills and strokes with the state of the moment', () => {
    const c = new RecordedContext(100, 100);
    c.globalAlpha = 0.5;
    c.fillStyle = '#ff0000';
    c.fillRect(1, 2, 3, 4);
    assert.deepEqual(c.commands, [op.fill, 0xff0000, 0.5, 0, 13, 0, 1, 2, 1, 4, 2, 1, 4, 6, 1, 1, 6, 3]);
    c.commands.length = 0;
    c.globalAlpha = 1;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(5, 5);
    c.setLineDash([1, 2]);
    c.lineWidth = 2;
    c.stroke();
    assert.deepEqual(c.commands, [op.stroke, 0, 1, 2, 0, 0, 10, 2, 1, 2, 6, 0, 0, 0, 1, 5, 5]);
  });
  it('save and restore', () => {
    const c = new RecordedContext(1, 1);
    c.save();
    c.fillStyle = 'red';
    c.restore();
    assert.equal(c.fillStyle, '#000000');
    c.save();
    assert.deepEqual([...new Float32Array(c.finish().data)], [op.save, op.restore, op.save, op.restore]);
  });
  it('setTransform', () => {
    const c = new RecordedContext(100, 100);
    c.scale(2, 2);
    c.translate(10, 5);
    assert.deepEqual(c.getTransform(), { a: 2, b: 0, c: 0, d: 2, e: 20, f: 10 });
    c.save();
    c.setTransform(1, 0, 0, 1, 3, 4);
    assert.deepEqual(c.commands.slice(-7), [op.transform, 0.5, 0, 0, 0.5, -8.5, -3]);
    c.restore();
    assert.equal(c.getTransform().e, 20);
  });
  it('what is painted over is dropped', () => {
    const c = new RecordedContext(100, 100);
    c.scale(2, 2);
    c.fillRect(0, 0, 10, 10);
    c.save();
    c.translate(5, 5);
    c.clearRect(-5, -5, 50, 50);
    assert.deepEqual(c.commands, [op.transform, 2, 0, 0, 2, 0, 0, op.save, op.transform, 1, 0, 0, 1, 5, 5]);
    c.restore();
    c.fillRect(1, 0, 50, 50); // not everything
    assert.equal(c.commands.length > 20, true);
  });
  it('pixels', () => {
    const before = services();
    const calls: any[] = [];
    (globalThis as any).__lupine = { handle: (id: number) => ({ id }) };
    installServices({
      ...before,
      callSync: (name, ...a) => {
        calls.push([name, ...a]);
        return name === 'image.create' ? 7 : new Uint8Array(3 * 2 * 4).map((_, i) => i).buffer;
      },
    });
    const c = new RecordedContext(3, 2);
    c.fillRect(0, 0, 1, 1);
    assert.deepEqual([...c.getImageData(1, 1, 3, 1).data], [16, 17, 18, 19, 20, 21, 22, 23, 0, 0, 0, 0]);
    const image = c.getImageData(0, 0, 3, 2);
    c.translate(1, 0);
    c.putImageData(image, 0, 0);
    assert.deepEqual(c.commands.slice(0, 15).map((v) => v + 0), [op.transform, 1, 0, 0, 1, 1, 0, op.save, op.transform, 1, 0, 0, 1, -1, 0]);
    assert.deepEqual(c.commands.slice(-13), [op.image, 7, 0, 0, 3, 2, 0, 0, 3, 2, 1, 0, op.restore]);
    assert.equal(calls.at(-1)[0], 'image.create');
    assert.equal(c.pictures.length, 1);
    // a canvas that was put together from pixels is painted as a picture
    const d = new RecordedContext(10, 10);
    d.drawImage({ width: 3, height: 2, context: c }, 1, 1);
    assert.equal(d.commands[0], op.image);
    delete (globalThis as any).__lupine;
    installServices(before);
  });
  it('a full circle is four curves and ends where it starts', () => {
    const p = new RecordedPath();
    p.arc(0, 0, 10, 0, Math.PI * 2);
    assert.equal(p.data.filter((_, i) => i > 2 && (i - 3) % 7 === 0 && p.data[i] === 2).length, 4);
    assert.ok(Math.abs(p.data[p.data.length - 2] - 10) < 1e-9);
  });
  it('a path from svg', () => {
    assert.deepEqual(new RecordedPath('M1 2h3z').data, [0, 1, 2, 1, 4, 2, 3]);
  });
  it('text, fonts', () => {
    assert.deepEqual(parseFont('italic 600 14px "Roboto", serif'), { size: 14, weight: 600, italic: true, family: 'Roboto' });
    assert.equal(parseFont('bold 12.5px sans-serif').weight, 700);
    const c = new RecordedContext(1, 1);
    c.font = '20px A';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('hi', 3, 4);
    assert.deepEqual(c.commands, [op.text, 0, 1, 1, 3, 4, 20, 400, 0, 1, 2, 0, 1]);
    assert.equal(c.finish().texts, 'hi\u001fA');
  });
  it('drawing a recording renumbers its texts', () => {
    const inner = new RecordedContext(10, 10);
    inner.fillText('b', 0, 0);
    inner.fillRect(0, 0, 1, 1);
    const c = new RecordedContext(10, 10);
    c.fillText('a', 0, 0);
    c.drawImage({ width: 10, height: 10, context: inner }, 5, 5);
    const { texts } = c.finish();
    assert.equal(texts, 'a\u001fsans-serif\u001fb');
    const at = c.commands.lastIndexOf(op.text);
    assert.deepEqual(c.commands.slice(at + 11, at + 13), [2, 1]);
  });
  it('gradients', () => {
    const c = new RecordedContext(1, 1);
    const g = c.createLinearGradient(0, 0, 0, 10);
    g.addColorStop(0, '#fff');
    g.addColorStop(1, '#000');
    c.fillStyle = g;
    c.fillRect(0, 0, 1, 1);
    assert.deepEqual(c.commands.slice(0, 17), [op.fillGradient, 0, 0, 0, 0, 10, 0, 0, 2, 0, 0xffffff, 1, 1, 0, 1, 0, 13]);
  });
  it('a line in a gradient: the gradient, the line, the path; and copied whole', () => {
    const c = new RecordedContext(10, 10);
    const g = c.createLinearGradient(0, 0, 10, 0);
    g.addColorStop(0, '#ff0000');
    g.addColorStop(1, '#0000ff');
    c.strokeStyle = g;
    c.globalAlpha = 0.5;
    c.lineWidth = 3;
    c.lineCap = 'round';
    c.setLineDash([2, 1]);
    c.beginPath();
    c.moveTo(0, 5);
    c.lineTo(10, 5);
    c.stroke();
    assert.deepEqual(c.commands, [op.strokeGradient, 0, 0, 0, 10, 0, 0, 0, 2, 0, 0xff0000, 0.5, 1, 0x0000ff, 0.5, 3, 1, 0, 10, 2, 2, 1, 6, 0, 0, 5, 1, 10, 5]);
    const outer = new RecordedContext(10, 10);
    outer.drawImage({ width: 10, height: 10, context: c }, 0, 0);
    outer.fillRect(0, 0, 1, 1);
    // all of it is there, and what comes after it too
    assert.ok(outer.commands.includes(op.strokeGradient));
    assert.equal(outer.commands[outer.commands.length - 18], op.fill);
  });
});

describe('gestures', () => {
  const e = (type: string, time: number, ...pts: [number, number, number][]): TouchEvent => parseTouch(`${type},${time},0|` + pts.map(([id, x, y]) => `${id},${x},${y},${x + 100},${y + 100}`).join(';'));
  it('parses', () => {
    const t = e('start', 5, [1, 2, 3]);
    assert.deepEqual(t, { type: 'start', time: 5, point: { id: 1, x: 2, y: 3, pageX: 102, pageY: 103 }, touches: [{ id: 1, x: 2, y: 3, pageX: 102, pageY: 103 }] });
    assert.equal(e('end', 1, [1, 2, 3]).touches.length, 0);
  });
  it('tap, double tap, pan with velocity', () => {
    const log: string[] = [];
    const g = gesture({ onTap: () => log.push('tap'), onDoubleTap: () => log.push('double'), onPan: (p) => log.push(`pan ${p.dx}`), onEnd: (p) => log.push(`end ${Math.round(p.vx)}`) });
    g(e('start', 1000, [1, 0, 0]));
    g(e('end', 1050, [1, 1, 1]));
    g(e('start', 1100, [1, 0, 0]));
    g(e('end', 1150, [1, 0, 0]));
    g(e('start', 2000, [1, 0, 0]));
    g(e('move', 2010, [1, 2, 0]));
    g(e('move', 2020, [1, 10, 0]));
    g(e('end', 2020, [1, 10, 0]));
    assert.deepEqual(log, ['tap', 'end 20', 'double', 'end 0', 'pan 10', 'end 500']);
  });
  it('pinch', () => {
    const log: number[] = [];
    const g = gesture({ onPinch: (p) => log.push(p.scale) });
    g(e('start', 0, [1, 0, 0]));
    g(e('start', 10, [1, 0, 0], [2, 10, 0]));
    g(e('move', 20, [1, 0, 0], [2, 20, 0]));
    assert.deepEqual(log, [2]);
  });
  it('a pinch of a trackpad or a wheel: start, the scale since then, end; two fingers have the same calls', () => {
    const log: string[] = [];
    const g = gesture({ onPinchStart: (p) => log.push(`start ${p.x},${p.y}`), onPinch: (p) => log.push(`${p.scale.toFixed(2)} at ${p.x},${p.y}`), onPinchEnd: () => log.push('end') });
    const z = (type: string, scale: number) => parseTouch(`${type},0,0,${scale}|0,40,30,140,130`);
    assert.equal(z('zoom', 1.5).scale, 1.5);
    g(z('zoom', 1.5));
    g(z('zoom', 2));
    g(z('zoomend', 1));
    g(e('start', 0, [1, 0, 0]));
    g(e('start', 10, [1, 0, 0], [2, 10, 0]));
    g(e('move', 20, [1, 0, 0], [2, 20, 0]));
    g(e('end', 30, [2, 20, 0]));
    assert.deepEqual(log, ['start 40,30', '1.50 at 40,30', '3.00 at 40,30', 'end', 'start 5,0', '2.00 at 5,0', 'end']);
  });
  it('a right click is a long press where it is: no tap, nothing while a button is down', () => {
    const log: string[] = [];
    const g = gesture({ onTap: () => log.push('tap'), onLongPress: (p) => log.push(`long ${p.x},${p.y}`), onEnd: () => log.push('end') });
    const right = parseTouch('secondary,0,0|0,40,30,140,130');
    assert.deepEqual(right.touches, []);
    g(right);
    g(e('start', 10, [1, 0, 0]));
    g(right);
    g(e('end', 20, [1, 0, 0]));
    assert.deepEqual(log, ['long 40,30', 'tap', 'end']);
  });
  it('a pinch of a trackpad ends by itself when it rests', async () => {
    const log: string[] = [];
    const g = gesture({ onPinch: () => log.push('pinch'), onPinchEnd: () => log.push('end') });
    g(parseTouch('zoom,0,0,1.1|0,1,1,1,1'));
    await new Promise((r) => setTimeout(r, 350));
    assert.deepEqual(log, ['pinch', 'end']);
    // without onPinch a zoom is nothing
    const none = gesture({ onTap: () => log.push('tap') });
    none(parseTouch('zoom,0,0,1.1|0,1,1,1,1'));
    assert.equal(log.length, 2);
  });
});

describe('polyfills', () => {
  let g: any;
  beforeEach(async () => {
    g = {};
  });
  it('url and search params', async () => {
    const saved = { URL: globalThis.URL, URLSearchParams: globalThis.URLSearchParams, TextDecoder: globalThis.TextDecoder, TextEncoder: globalThis.TextEncoder, fetch: globalThis.fetch, Headers: globalThis.Headers, btoa: globalThis.btoa, atob: globalThis.atob };
    for (const k of Object.keys(saved)) delete (globalThis as any)[k];
    await import('./polyfills');
    Object.assign(g, { URL: globalThis.URL, URLSearchParams: globalThis.URLSearchParams, TextDecoder: globalThis.TextDecoder, TextEncoder: globalThis.TextEncoder, fetch: globalThis.fetch, btoa: globalThis.btoa, atob: globalThis.atob });
    Object.assign(globalThis, saved);
    const u = new g.URL('../b?x=1#h', 'https://a.com:8080/c/d/e');
    assert.equal(u.href, 'https://a.com:8080/c/b?x=1#h');
    assert.equal(u.hostname, 'a.com');
    u.searchParams.set('y', 'a b');
    assert.equal(u.search, '?x=1&y=a+b');
    assert.equal(new g.URLSearchParams({ a: '1', b: '中' }).toString(), 'a=1&b=%E4%B8%AD');
    assert.equal(new g.TextDecoder().decode(new g.TextEncoder().encode('aé中😀')), 'aé中😀');
    assert.equal(g.atob(g.btoa('hello')), 'hello');

    const before = services();
    let sent: any[] = [];
    installServices({
      ...before,
      call: async (...args: any[]) => {
        sent = args;
        const head = new g.TextEncoder().encode('200\nhttps://x/y\nContent-Type: application/json\nSet-Cookie: a=1');
        const body = new g.TextEncoder().encode('{"ok":true}');
        const all = new Uint8Array(4 + head.length + body.length);
        new DataView(all.buffer).setUint32(0, head.length, true);
        all.set(head, 4);
        all.set(body, 4 + head.length);
        return all.buffer;
      },
    });
    const res = await g.fetch('https://x/', { method: 'post', headers: { A: 'b' }, body: JSON.stringify({ q: 1 }) });
    installServices(before);
    assert.deepEqual(sent.slice(0, 4), ['http.fetch', 'POST', 'https://x/', 'a: b\ncontent-type: text/plain;charset=UTF-8']);
    assert.equal(res.ok, true);
    assert.equal(res.headers.get('set-cookie'), 'a=1');
    assert.deepEqual(await res.json(), { ok: true });
  });
});
