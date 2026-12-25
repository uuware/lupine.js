import assert from 'node:assert';
import { describe, it } from 'node:test';
import { boxesTouch, discsTouch, discTouchesBox, loadAll, wayOut } from '../logic';
import { Direct, Frames, inOrder, Node, nodeAt, Panel, Pen, place, Shader, Sprite, updateTree } from './nodes';
import { createRenderer, shadeFragment } from './renderer';
import { createShelves, premultiplied, sheetFrames } from './textures';

const texture = (width: number, height: number) => ({ width, height, page: { gl: null, size: { w: 100, h: 100 } }, x: 0, y: 0, w: width, h: height });
const all = (n: Node) => {
  for (const c of n.children) {
    place(c, n.world);
    all(c);
  }
};
const near = (a: { x: number; y: number }, x: number, y: number) => assert.ok(Math.abs(a.x - x) < 1e-6 && Math.abs(a.y - y) < 1e-6, `${a.x}, ${a.y} is not ${x}, ${y}`);

describe('nodes', () => {
  it('place, size and turn of the parents count', () => {
    const root = new Node();
    const group = root.add(new Node({ x: 100, y: 50, scale: 2, rotation: Math.PI / 2 }));
    const child = group.add(new Node({ x: 10, y: 0 }));
    all(root);
    near(child.toStage(0, 0), 100, 70);
    near(child.toStage(5, 0), 100, 80);
    near(child.toLocal(100, 80), 5, 0);
  });
  it('touches: the front one, its parents, clips', () => {
    const root = new Node();
    const heard: string[] = [];
    const button = root.add(new Node({ x: 50, y: 50, name: 'button', onTouch: () => heard.push('button') }));
    const back = button.add(new Sprite(texture(40, 20)));
    const front = root.add(new Sprite(texture(20, 20), { x: 60, y: 50, name: 'front', onTouch: () => heard.push('front') }));
    const deaf = root.add(new Sprite(texture(100, 100), { x: 50, y: 50 }));
    all(root);
    assert.strictEqual(nodeAt(root, 35, 50), back);
    assert.strictEqual(nodeAt(root, 60, 50), front);
    front.z = -1;
    assert.strictEqual(nodeAt(root, 60, 50), back);
    assert.deepStrictEqual(inOrder(root), [front, button, deaf]);
    button.visible = false;
    assert.strictEqual(nodeAt(root, 35, 50), null);
    front.hit = { radius: 3 };
    assert.strictEqual(nodeAt(root, 65, 50), null);
    front.hit = { points: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 0, y: 30 }] };
    assert.strictEqual(nodeAt(root, 80, 55), front);
    assert.strictEqual(nodeAt(root, 85, 75), null);
    front.clip = { x: 0, y: 0, w: 10, h: 10 };
    assert.strictEqual(nodeAt(root, 80, 55), null);
  });
  it('the order is kept, and found again when something moves', () => {
    const root = new Node();
    const [a, b, c] = [1, 0, 0.5].map((z) => root.add(new Node({ z })));
    assert.deepStrictEqual(inOrder(root), [b, c, a]);
    assert.strictEqual(inOrder(root), inOrder(root));
    // equal ones as they were added
    c.z = 1;
    assert.deepStrictEqual(inOrder(root), [b, a, c]);
    const d = root.add(new Node({ z: 0.2 }));
    assert.deepStrictEqual(inOrder(root), [b, d, a, c]);
    b.remove();
    assert.deepStrictEqual(inOrder(root), [d, a, c]);
    root.sortByY = true;
    [a.y, c.y, d.y] = [3, 2, 1];
    assert.deepStrictEqual(inOrder(root), [d, c, a]);
  });
  it('a tree that changes while it is updated; removing', () => {
    const root = new Node();
    const log: string[] = [];
    const a = root.add(new Node({ onUpdate: () => (log.push('a'), b.remove()) }));
    const b = root.add(new Node({ onUpdate: () => log.push('b') }));
    b.onRemove = () => log.push('b gone');
    b.add(new Node()).onRemove = () => log.push('child gone');
    updateTree(root, 0.1);
    assert.deepStrictEqual(log, ['a', 'b gone', 'child gone']);
    const other = new Node();
    a.onRemove = () => log.push('a gone');
    other.add(a);
    assert.ok(a.parent === other && !root.children.length && !log.includes('a gone'));
    other.clear();
    assert.ok(log.includes('a gone') && a.parent === null);
  });
  it('frames', () => {
    const list = [texture(1, 1), texture(2, 1), texture(3, 1)];
    let ends = 0;
    const f = new Frames(list, 10, { loop: false, onEnd: () => ends++ });
    updateTree(f, 0.15);
    assert.strictEqual(f.texture, list[1]);
    updateTree(f, 1);
    updateTree(f, 1);
    assert.deepStrictEqual([f.texture, ends, f.playing], [list[2], 1, false]);
    const loop = new Frames(list, 10);
    updateTree(loop, 0.45);
    assert.strictEqual(loop.frame, 1);
  });
  it('a panel covers its size without gaps', () => {
    const quads: number[][] = [];
    const pen = { quad: (_t: any, _m: any, x: number, y: number, w: number, h: number) => quads.push([x, y, w, h]) } as unknown as Pen;
    new Panel(texture(30, 30), 10, 100, 60).draw(pen, 1);
    assert.strictEqual(quads.length, 9);
    assert.strictEqual(quads.reduce((sum, q) => sum + q[2] * q[3], 0), 6000);
    quads.length = 0;
    new Panel(texture(30, 30), 10, 12, 60).draw(pen, 1);
    assert.ok(Math.abs(quads.reduce((sum, q) => sum + q[2] * q[3], 0) - 720) < 1e-6);
  });
});

describe('pages, sheets, loading, overlap', () => {
  it('colors times alpha', () => {
    const pixels = [10, 20, 30, 255, 200, 100, 50, 128, 255, 255, 255, 1, 9, 9, 9, 0];
    const expected = pixels.map((v, i) => (i % 4 === 3 ? v : Math.floor((v * pixels[i - (i % 4) + 3] + 127) / 255)));
    assert.deepStrictEqual([...premultiplied(new Uint8Array(pixels))], expected);
    // a part of a larger buffer that doesn't begin at a whole pixel
    assert.deepStrictEqual([...premultiplied(new Uint8Array([7, ...pixels]).subarray(1))], expected);
  });
  it('pictures on a page never overlap', () => {
    const put = createShelves(256, 256);
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (let i = 0; i < 200; i++) {
      const [w, h] = [8 + ((i * 37) % 40), 8 + ((i * 23) % 30)];
      const at = put(w, h);
      if (!at) continue;
      const box = { ...at, w: w + 1, h: h + 1 };
      assert.ok(at.x > 0 && at.y > 0 && at.x + w < 256 && at.y + h < 256);
      assert.ok(placed.every((p) => !boxesTouch(p, box)));
      placed.push(box);
    }
    assert.ok(placed.length > 50);
    assert.strictEqual(createShelves(64, 64)(100, 10), null);
  });
  it('TexturePacker', () => {
    const frame = { x: 1, y: 2, w: 3, h: 4 };
    assert.deepStrictEqual(sheetFrames({ frames: { a: { frame } } }), { a: frame });
    assert.deepStrictEqual(sheetFrames({ frames: [{ filename: 'a', frame }] }), { a: frame });
    assert.throws(() => sheetFrames({ frames: { a: { frame, rotated: true } } }), /rotation/);
  });
  it('loads with progress, tries again', async () => {
    const parts: number[] = [];
    let n = 0;
    const got = await loadAll({ a: async () => 1, b: () => 'x', c: async () => (n++ ? 3 : Promise.reject(new Error('net'))) }, { onProgress: (p) => parts.push(p) });
    assert.deepStrictEqual(got, { a: 1, b: 'x', c: 3 });
    assert.strictEqual(parts[2], 1);
    await assert.rejects(loadAll({ a: async () => Promise.reject(new Error('gone')) }), /gone/);
    assert.deepStrictEqual(await loadAll({}), {});
  });
  it('overlap', () => {
    const b = { x: 0, y: 0, w: 10, h: 10 };
    assert.ok(boxesTouch(b, { x: 9, y: 9, w: 5, h: 5 }) && !boxesTouch(b, { x: 10, y: 0, w: 5, h: 5 }));
    assert.ok(discsTouch({ x: 0, y: 0, r: 5 }, { x: 9, y: 0, r: 5 }) && !discsTouch({ x: 0, y: 0, r: 5 }, { x: 10, y: 0, r: 5 }));
    assert.ok(discTouchesBox({ x: 12, y: 5, r: 3 }, b) && !discTouchesBox({ x: 13, y: 13, r: 4 }, b));
    assert.deepStrictEqual(wayOut({ x: 8, y: 2, w: 5, h: 5 }, b), { x: 2, y: 0 });
    assert.strictEqual(wayOut({ x: 20, y: 2, w: 5, h: 5 }, b), null);
  });
});

describe('a program of the game', () => {
  it('is built once and gets its numbers', () => {
    const calls: [string, ...any[]][] = [];
    const active = [{ name: 'time', type: 1, size: 1 }, { name: 'levels[0]', type: 3, size: 2 }, { name: 'page', type: 9, size: 1 }];
    const gl: any = new Proxy({ FLOAT: 1, FLOAT_VEC2: 2, FLOAT_VEC3: 3, FLOAT_VEC4: 4, ACTIVE_UNIFORMS: 'n', drawingBufferWidth: 100, drawingBufferHeight: 100 } as any, {
      get: (own, name: string) =>
        name in own ? own[name] : name === 'getProgramParameter' ? (_: any, what: any) => (what === 'n' ? active.length : true) : name === 'getActiveUniform' ? (_: any, i: number) => active[i] : name === 'getUniformLocation' ? (_: any, n: string) => n
          : (...a: any[]) => (calls.push([name, ...a.map((v) => (v instanceof Float32Array ? [...v] : v))]), /^getShader/.test(name) || /^create/.test(name) ? {} : undefined),
    });
    const root = new Node();
    const s = root.add(new Shader('uniform float time; uniform vec3 levels[2]; vec4 shade(vec2 uv) { return vec4(1.); }', 40, 20, { x: 50, y: 50, uniforms: { time: 2, levels: [1, 2, 3, 4, 5, 6], nobody: 7 } }));
    assert.deepStrictEqual(s.bounds(), { x: -20, y: -10, w: 40, h: 20 });
    const r = createRenderer(gl);
    const before = calls.filter(([n]) => n === 'linkProgram').length;
    assert.deepStrictEqual(r.render(root, 100, 100, [0, 0, 0, 0]), { calls: 1, quads: 0 });
    s.uniforms.time = 3;
    r.render(root, 100, 100, [0, 0, 0, 0]);
    assert.strictEqual(calls.filter(([n]) => n === 'linkProgram').length, before + 1);
    assert.deepStrictEqual(calls.filter(([n, at]) => n === 'uniform1fv' && at === 'time').map((c) => c[2]), [[2], [3]]);
    assert.deepStrictEqual(calls.find(([n]) => n === 'uniform3fv'), ['uniform3fv', 'levels[0]', [1, 2, 3, 4, 5, 6]]);
    assert.ok(shadeFragment(s.source).includes('uniform vec3 levels[2]'));
    // what the game draws itself: in its place, and the stage goes on as before
    const seen: any[] = [];
    const d = root.add(new Direct((at) => seen.push([at.world.tx, at.world.a, at.alpha, at.width, at.ratio]), { x: 30, y: 7, scale: 2, alpha: 0.5 }));
    root.add(new Shader(s.source, 40, 20, { uniforms: { time: 9 } }));
    calls.length = 0;
    assert.deepStrictEqual(r.render(root, 50, 100, [0, 0, 0, 0]), { calls: 3, quads: 0 });
    assert.deepStrictEqual(seen, [[30, 2, 0.5, 50, 2]]);
    assert.strictEqual(calls.filter(([n]) => n === 'useProgram').length, 2);
    assert.ok(d.bounds() === null);
  });
});
