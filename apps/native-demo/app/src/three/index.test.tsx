/// <reference path="../../../../../packages/lupine.native.core/src/native-globals.d.ts" />
import { createOffscreen, flush, Platform } from 'lupine.native.core';
import { runApp } from 'lupine.native.core/native';
import { App, context, current, failure, page, picked, setPage, setPaused, setPicked, stats } from './app';
import { rawChecks } from './checks';

const native = globalThis.__lupine;
const mini = Platform.OS === 'weapp' || Platform.OS === 'douyin' || Platform.OS === 'minigame';
const act = (id: string, action: string, arg?: unknown) => native.test!(id, action, arg);
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const until = async (fn: () => unknown, ms = 20000) => {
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
const shot = async (name: string) => {
  await sleep(700);
  if (Platform.OS === 'macos' || Platform.OS === 'windows') act('', 'screenshot', `shot-${name}.png`);
  else {
    console.log(`SHOT ${name}`);
    await sleep(2500);
  }
};

runApp(App);

/** what a call costs */
const speed = (gl: any) => {
  // the best of many rounds: the machine may be busy with something else
  const measure = (name: string, fn: () => void) => {
    let best = Infinity;
    for (let round = 0; round < 50; round++) {
      const start = performance.now();
      for (let i = 0; i < 1000; i++) fn();
      best = Math.min(best, performance.now() - start);
    }
    console.log(`TEST cost ${name}: ${Math.round(best * 1000)} ns`);
  };
  const m = new Float32Array(16);
  const empty = () => {};
  measure('empty JS function', () => empty());
  // a mini program has no host functions (its __lupine is JS)
  if (!mini) measure('host function with a vector of values (callSync)', () => native.callSync('image.free', 0));
  measure('depthFunc (1 number)', () => gl.depthFunc(513));
  measure('uniform4f (5 numbers)', () => gl.uniform4f(null, 1, 2, 3, 4));
  measure('uniformMatrix4fv (typed array)', () => gl.uniformMatrix4fv(null, false, m));
  measure('bindTexture (object)', () => gl.bindTexture(3553, null));
  measure('getError', () => gl.getError());
  measure('constant (gl.TRIANGLES)', () => gl.TRIANGLES);
};

(async () => {
  await until(() => act('gl', 'width') > 0);
  setPage('raw');
  flush();
  const gl: any = await until(() => failure() || (page() === 'raw' && context()));
  check('context', failure(), '');
  if (failure()) throw new Error(failure());
  console.log(`TEST ${gl.getParameter(gl.RENDERER)} / ${gl.getParameter(gl.VENDOR)}: ${gl.getSupportedExtensions().join(' ')}`);
  // the WebGL of Skyline (a WeChat mini program on a phone): no multisampling, no getUniform, no errors of shaders and of
  // too few bytes, no getIndexedParameter; what is shown stays in the canvas
  const skyline = Platform.OS === 'weapp' ? ['attributes', 'samples', 'antialias', 'uniform value', 'shader error', 'its message', 'too few bytes', 'indexed parameter', 'empty after it was shown'] : [];
  rawChecks(gl, check, skyline);
  await shot('1-raw');
  const left = new Uint8Array(4);
  gl.readPixels(5, 5, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, left);
  if (!skyline.includes('empty after it was shown')) check('empty after it was shown', left.join(), '0,0,0,255');
  check('no error', gl.getError(), 0);
  speed(gl);
  check('size of the view', `${Math.round(gl.canvas.clientWidth)},${Math.round(gl.canvas.clientHeight)}`, '200,150');
  gl.canvas.width = 64;
  check('own size', `${gl.drawingBufferWidth} ${gl.getParameter(gl.VIEWPORT)[2] > 64}`, '64 true');
  gl.clearColor(1, 0, 1, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.readPixels(60, 5, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, left);
  check('drawn in its own size', left.join(), '255,0,255,255');

  setPage('alpha');
  await until(() => context() && context() !== gl);
  await shot('2-alpha');
  gl.clear(gl.COLOR_BUFFER_BIT); // the view is gone: nothing happens
  check('a call after the view is gone', true);

  // ---- three.js
  setPage('scene');
  await until(() => current && context());
  await until(() => stats().calls > 0);
  await sleep(1500);
  await shot('3-scene');
  const g: any = context();
  check('three.js: no error', g.getError(), 0);
  check('three.js: calls', stats().calls, (n: number) => n > 10);
  // the middle: the box
  const tap = (x: number, y: number) => {
    const [px, py] = [x * act('gl', 'width'), y * act('gl', 'height')];
    for (const type of ['start', 'end']) act('gl', 'touch', `${type},${Date.now()},0|1,${px},${py},${px},${py}`);
  };
  setPicked('');
  tap(0.5, 0.5);
  await until(() => picked(), 3000);
  check('ray', picked(), 'box');
  tap(0.5, 0.02);
  await until(() => picked() !== 'box', 1500);
  check('ray into the sky', picked() === '' || picked() === 'floor');
  // what is drawn, read at once
  setPaused(true);
  current!.render(1000);
  const dpr = g.canvas.width / g.canvas.clientWidth;
  const at = (x: number, y: number) => {
    const p = new Uint8Array(4);
    g.readPixels(Math.round(x * g.canvas.width), Math.round(y * g.canvas.height), 1, 1, g.RGBA, g.UNSIGNED_BYTE, p);
    return [...p];
  };
  const sky = at(0.5, 0.98);
  check('sky', sky, (p: number[]) => p[2] > p[0] && p[2] > 150);
  const ground = at(0.5, 0.08);
  check('ground', ground, (p: number[]) => p[1] > p[0] && p[1] > p[2]);
  check('opaque', ground[3], 255);
  check('pixel ratio', Math.abs(current!.renderer.getPixelRatio() - dpr) < 0.02, true);
  await shot('4-picked');
  setPaused(false);
  act('size', 'click');
  await sleep(1500);
  check('resized', `${Math.round(g.canvas.clientWidth)} ${Math.abs(g.canvas.width - g.canvas.clientWidth * current!.renderer.getPixelRatio()) < 2}`, `${Math.round(act('gl', 'width'))} true`);
  await shot('5-small');
  act('size', 'click');
  const t = createOffscreen(4, 4) as any;
  t.getContext('2d').fillRect(0, 0, 4, 4);

  setPage('crowd');
  await until(() => page() === 'crowd' && stats().calls > 150, 60000);
  for (let i = 0; i < 3; i++) {
    await sleep(2200);
    console.log(`TEST 300 meshes: ${stats().fps} frames per second, ${stats().ms} ms of JS per frame, ${stats().calls} draw calls (without those of the shadow map), ${context()!.canvas.width} x ${context()!.canvas.height}`);
  }
  await shot('6-crowd');
  // without the display
  setPaused(true);
  const rounds = stats().fps > 5 ? 20 : 2;
  let [best, all] = [Infinity, Infinity];
  for (let i = 0; i < rounds; i++) {
    const start = performance.now();
    current!.render(i * 16);
    best = Math.min(best, performance.now() - start);
    context()!.finish();
    all = Math.min(all, performance.now() - start);
  }
  console.log(`TEST 300 meshes, the best frame: ${best.toFixed(1)} ms of JS, ${all.toFixed(1)} ms with the GPU`);
  check('crowd: no error', context()!.getError(), 0);
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${passed} ok, ${failed} failed`);
})().catch((e) => console.log(`TEST RESULT FAILED ${e && e.stack}`));
