import * as THREE from 'three';
import { createFeeder } from './feed';
import { createHerd, Loop, SHADE } from './herd';
import { createRenderer } from '../../three/view';
import { distance, limit } from '../maths';
import { CHUNK, propKey, TILE } from '../land';
import type { World } from '../sim';
import type { Beast, Happening, Player } from '../types';
import { createAir, createBars, createBeacons, createLens, createMarks, createSlashes, createSparks, MARK } from './effects';
import { createGround, createWater } from './ground';
import type { Body, Look3, Pictures, PlayerBody, SitePart } from './look';
import { createMaps } from './maps';
import { landProbe, probe } from './probe';
import { createShared, packTone, TONES } from './shaders';
import { createSeen } from './seen';
import { createCover } from './cover';
import { Box, createThings } from './things';

// The world in three dimensions: the land, who lives on it, light and effects. It only looks at the state of the rules.

export interface Scene3Options {
  look: Look3;
  pictures: Pictures;
  player?: number;
  /** fewer shakes, flashes and slow moments */
  calm?: () => boolean;
  /** how bright the player wants the picture: 1 is ours */
  bright?: () => number;
  /** 1 for a dark theme: large bright places are held down, all else stays as clear as it is */
  soft?: () => number;
  /** 0 to 2, or nothing: by the time that the pictures take */
  quality?: () => number | undefined;
  /** a foot has come down. far: 1 here, 0 out of earshot; side: -1 left, 1 right; heavy: 0 to 1; own: the player */
  onStep?: (e: { far: number; side: number; heavy: number; speed: number; wet: boolean; x: number; y: number; own: boolean }) => void;
  /** what it begins with (what was found out last time), and what it has found out now */
  grade?: number;
  onGrade?: (grade: number) => void;
  trail?: () => { x: number; y: number } | null;
  /** what the player is looking for, in the world, nearest first: it is lit up, wherever it stands. high, half: metres */
  targets?: () => readonly { key: number; x: number; y: number; high: number; half: number }[];
  /** before each picture: the rules go on. Gives how far the picture is between two steps (0 to 1) */
  before: (seconds: number) => number;
}
interface Actor {
  /** only for those that fight or do something of their own; all others are drawn from their loops */
  body?: Body;
  name: string;
  place: THREE.Object3D;
  /** what is drawn now, and what it comes from */
  row: number;
  before: number;
  left: number;
  loop: Loop;
  phase: number;
  /** how the land leans there: along its body, and across */
  lean: number;
  bank: number;
  /** pushed by a blow, for a moment */
  bx: number;
  bz: number;
  /** seconds since it needed a body */
  calm: number;
  /** gives way to somebody: what it does, since when, how long it takes, how far it goes (metres), and how far away from its place it is drawn */
  jump?: { act: 'startle' | 'shoveL' | 'shoveR'; t: number; long: number; x: number; z: number };
  ox: number;
  oz: number;
  /** the time at which it may give way again */
  again: number;
  wanted?: string;
  /** what it does while standing about, and until when */
  fancy?: Loop;
  until: number;
  parts: string[];
  light: THREE.Vector4;
  turn: number;
  act: string;
  seen: number;
  hit: number;
  was: number;
  alert: number;
  late: number;
  size: number;
  /** seconds of light that are left, and of how many */
  glow?: number;
  bright?: number;
}
/** where the land is moved to so that numbers stay small: always by a whole round of its pictures */
/** tiles: from there on a region's animals are made ready, and up to there they are kept */
const NEXT = 70, LEFT = 110;
const ROUND = 409.6;
/** as long as one piece of the work may take while the view opens (ms) */
const PIECE = 28;

export const createScene3 = (gl: any, w: World, o: Scene3Options) => {
  const { look, pictures } = o;
  const s = w.state;
  const land = w.land;
  const M = 1 / look.metre;
  const me = () => s.players[o.player ?? 0];
  const renderer = createRenderer(gl, { shadows: true });
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', TONES);
  renderer.toneMapping = THREE.CustomToneMapping;
  const slow = !renderer.shadowMap.enabled;
  // plain shapes throw the shadows of the animals: only the sun sees them
  const shadows = renderer.shadowMap;
  const drawShadows = shadows.render;
  shadows.render = (lights: any, of: any, by: any) => { by.layers.enable(SHADE); drawShadows.call(shadows, lights, of, by); by.layers.disable(SHADE); };
  const scene = new THREE.Scene();
  // whoever moves something brings its matrix up to date: going through all of them costs more than the rules
  scene.matrixWorldAutoUpdate = false;
  const camera = new THREE.PerspectiveCamera(34, 1, 1, 400);
  const maps = createMaps(land, look);
  if (Math.abs((maps.M * 256) - ROUND) > 0.01) throw new Error('view3: ROUND');
  const u = createShared(maps.M, look.layers);
  u.heights.value = maps.heightMap;
  u.tiles.value = maps.tileMap;
  const layers = (data: Uint8Array) => {
    const t = new THREE.DataArrayTexture(data, pictures.size, pictures.size, look.layers);
    Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: slow ? 1 : 2, needsUpdate: true });
    return t;
  };
  const sheet = (image: any, srgb: boolean) => {
    const t = new THREE.Texture(image);
    Object.assign(t, { flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: slow ? 1 : 2, needsUpdate: true, premultiplyAlpha: false });
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  u.groundColor.value = Object.assign(layers(pictures.color), { colorSpace: THREE.SRGBColorSpace });
  u.groundDetail.value = layers(pictures.detail);
  u.leavesColor.value = sheet(pictures.leavesColor, true);
  u.leavesDetail.value = sheet(pictures.leavesDetail, false);
  const effects = sheet(pictures.effects, false);
  const tint = new THREE.Color();
  land.plan.grounds.forEach((g, i) => {
    const l = look.grounds[g.id];
    tint.setHex(l.tint, THREE.LinearSRGBColorSpace);
    u.looks.value[i].set(tint.r * 2, tint.g * 2, tint.b * 2, 1 / (l.size ?? 4));
    u.looks2.value[i].set(l.layer, l.rough ?? 0.92, 0, 0);
  });

  const STEP = maps.M / 2;
  const ground = createGround(u, 132, STEP, pictures.size);
  const water = createWater(u);
  const things = createThings(u, land, maps, look);
  const cover = createCover(u, look, maps, look.metre);
  const sparks = createSparks(u, effects, look.cells);
  const marks = createMarks(u, effects, look.cells);
  const slashes = createSlashes(u);
  const air = createAir(u, effects);
  const bars = createBars(u);
  const lens = createLens(u);
  const beacons = createBeacons(u);
  Object.entries({ ground: ground.mesh, water: water.mesh, things: things.root, cover: cover.mesh, marks: marks.mesh, slashes: slashes.mesh, sparks: sparks.mesh, air: air.mesh, lens: lens.mesh, bars: bars.mesh }).forEach(([k, m]) => (m.name = k));
  // the name goes into the key of the shader: what is made too late can be told
  for (const m of [marks.mesh, slashes.mesh, sparks.mesh, air.mesh, bars.mesh, lens.mesh, beacons.mesh]) (m.material as THREE.Material).customProgramCacheKey = () => (m.material as THREE.Material).name;
  scene.add(ground.mesh, water.mesh, things.root, cover.mesh, marks.mesh, slashes.mesh, sparks.mesh, air.mesh, bars.mesh, lens.mesh, beacons.mesh);

  // ---- light
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  renderer.shadowMap.autoUpdate = false;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  sun.shadow.intensity = 0.92;
  const rim = new THREE.DirectionalLight(0xffffff, 1);
  const sky = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  const fire = new THREE.PointLight(0xff8a3a, 0, 14, 1.6);
  const flashLight = new THREE.PointLight(0xffffff, 0, 16, 1.5);
  scene.add(sun, sun.target, rim, rim.target, sky, fire, flashLight);
  scene.fog = new THREE.Fog(0x88a0a0, 40, 120);
  const fog = scene.fog as THREE.Fog;
  scene.background = fog.color;
  const from = new THREE.Vector3(-0.55, 1, 0.35).normalize();
  const mood = { night: -1, z: -1, wet: 0 };
  const haze = new THREE.Color();
  /** how far the picture has gone to the one for a dark theme */
  let soft = -1;
  /** how bright the picture is made at the end */
  let gain = 1.3;
  const cA = new THREE.Color(), cB = new THREE.Color();
  const mix = (a: number, b: number, f: number, to: THREE.Color) => to.setHex(a).lerp(cB.setHex(b), f);
  const light = (seconds: number) => {
    const p = me();
    const z = Math.max(0, w.zoneAt(p.x, p.y));
    const l = look.zones[z];
    const night = w.dark();
    const f = mood.z < 0 ? 1 : 1 - Math.exp(-seconds * 1.4);
    const ease = (now: THREE.Color, day: number, dark: number) => now.lerp(mix(day, dark, night, cA), f);
    const to = (now: number, v: number) => now + (v - now) * f;
    const wet = w.rain();
    mood.wet = to(mood.wet, wet);
    ease(sun.color, l.sun, l.night.sun);
    sun.intensity = to(sun.intensity, (l.power * (1 - night) + l.night.power * night) * (1 - wet * 0.45));
    ease(sky.color, l.sky, l.night.sky);
    ease(sky.groundColor, l.bounce, l.night.bounce);
    sky.intensity = to(sky.intensity, (l.air ?? 2.6) * (1 - night) + (l.night.air ?? 2.6) * night + wet * 0.5);
    ease(rim.color, l.rim, l.night.rim);
    rim.intensity = to(rim.intensity, 1.5 + night * 0.4);
    ease(haze, l.fog, l.night.fog);
    const lum = haze.r * 0.25 + haze.g * 0.65 + haze.b * 0.1, over = Math.max(0, lum - 0.09 - night * 0.05);
    fog.color.copy(haze).multiplyScalar(1 - soft * (1 - (lum - over + over / (1 + over * (3.4 - 0.8 * night))) / Math.max(0.001, lum)));
    gain = to(gain, (l.gain ?? 1.3) * (1 - night) + (l.night.gain ?? l.gain ?? 1.3) * night);
    tint.setHex(l.cliff.tint, THREE.LinearSRGBColorSpace);
    u.cliff.value.set(tint.r * 2, tint.g * 2, tint.b * 2, l.cliff.layer);
    u.night.value = night;
    u.wet.value = mood.wet;
    u.clouds.value = 0.34 * (1 - night * 0.7) * (1 - wet * 0.5);
    u.wind.value.z = 0.3 + wet * 0.5;
    ease(water.look.shallow.value, l.water.shallow, l.water.shallow);
    ease(water.look.deep.value, l.water.deep, l.water.deep);
    water.look.sky.value.copy(sky.color).multiplyScalar(0.8 - night * 0.3);
    water.look.sun.value.copy(sun.color).multiplyScalar(sun.intensity * 0.6);
    water.look.glow.value = l.water.glow ?? 0;
    water.look.shine.value = l.water.shine;
    water.look.fogColor.value.copy(fog.color);
    from.set(...(l.from ?? [-0.55, 1, 0.35])).normalize();
    water.look.sunFrom.value.copy(from);
    lens.own.ray.value.copy(sun.color).multiplyScalar(0.2 * (1 - night * 0.75) * (1 - wet));
    lens.own.side.value = Math.sign(-from.x) || 1;
    const m = l.motes;
    if (wet > 0.25) {
      air.own.cell.value = look.cells.drop;
      air.own.size.value = 0.022;
      air.own.far.value = 14;
      air.own.speed.value.set(1.6, -17, 0.6);
      air.own.tone.value.setHex(0x9fc0d8, THREE.LinearSRGBColorSpace);
      air.own.glow.value = 0.6;
      air.own.alpha.value = 0.5 * wet;
      air.count(220 * LEVELS[level].air);
    } else if (m && (m.night === undefined || night > 0.4 || m.night < 0.5)) {
      air.own.cell.value = look.cells[m.cell];
      air.own.size.value = m.size;
      air.own.far.value = 0;
      air.own.speed.value.set(...m.speed);
      air.own.tone.value.setHex(m.color, THREE.LinearSRGBColorSpace);
      air.own.glow.value = m.glow;
      air.own.alpha.value = 0.5 + night * 0.5;
      air.count(m.n * LEVELS[level].air);
    } else air.count(0);
    mood.z = z;
  };

  // ---- the eye
  const origin = new THREE.Vector2();
  const eye = { x: 0, z: 0, y: 0, far: 34, zoom: 1, aspect: 0.5, width: 1, height: 1, auto: 1 };
  const PITCH = 0.84;
  let shake = 0;
  let kick = 0;
  let clock = 0;
  let frame = 0;
  let touched = -99;
  let slowUntil = 0;
  let dim = 0;
  /** metres from the eye to the middle, so that about `across` metres are seen from the left to the right */
  const farFor = (across: number) => across / 2 / (Math.tan((camera.fov * Math.PI) / 360) * Math.min(1.2, eye.aspect));
  /** from a high place one sees far for a moment */
  let lookout = -9;
  /** the eye goes to a giant that has just woken up, until then */
  let glance = -9;
  const wantFar = () => limit((clock < lookout ? 2.6 : 1) * farFor(eye.aspect < 0.8 ? 11.2 : 11.2 + (Math.min(1.5, eye.aspect) - 0.8) * 13) * eye.auto * eye.zoom, 8, 80);
  const heightAt = (x: number, y: number) => maps.height(x, y);
  const spot3 = new THREE.Vector3();
  /** from the rules to the picture */
  const X = (x: number) => x * M - origin.x;
  const Z = (y: number) => y * M - origin.y;
  const follow = (seconds: number, x: number, y: number) => {
    const p = me();
    const boss = s.fight ? w.beastOf(s.fight.beast) : undefined;
    let gx = x, gy = y, auto = 1;
    if (boss && boss.act !== 'die') {
      const [f, g] = clock < glance ? [0.85, 900] : [0.4, 110];
      gx += limit((boss.x - x) * f, -g, g);
      gy += limit((boss.y - y) * f, -g, g);
      auto = 1.12 + Math.min(0.4, w.kinds[boss.kind].long * boss.size * 0.0014);
    } else {
      const foe = foeOf();
      if (foe) (gx += limit((foe.x - x) * 0.3, -60, 60)), (gy += limit((foe.y - y) * 0.3, -60, 60)), (auto = 1 + Math.min(0.2, w.kinds[foe.kind].long * foe.size * 0.001));
      else (gx += p.hx * 26), (gy += p.hy * 26);
    }
    // whoever has just zoomed knows better
    if (clock - touched < 12) auto = eye.auto;
    const f = 1 - Math.exp(-seconds * (clock < glance + 0.9 ? 3 : 5));
    const [wx, wz] = [eye.x, eye.z];
    eye.x += (gx * M - eye.x) * f;
    eye.z += (gy * M - eye.z) * f;
    if (seconds > 0) going.x += ((eye.x - wx) / seconds - going.x) * Math.min(1, seconds * 3), (going.y += ((eye.z - wz) / seconds - going.y) * Math.min(1, seconds * 3));
    eye.y += (heightAt(x, y) - eye.y) * (1 - Math.exp(-seconds * 3));
    eye.auto += (auto - eye.auto) * (1 - Math.exp(-seconds * 1.6));
    eye.far += (wantFar() - eye.far) * (1 - Math.exp(-seconds * (clock < lookout + 2 ? 2.2 : 9)));
  };
  /** where it goes, metres in a second */
  const going = new THREE.Vector2();
  /** the eye goes a little with a blow, metres */
  const push = new THREE.Vector2();
  const seen = createSeen();
  const aim = () => {
    const calm = o.calm?.() ?? false;
    const sh = calm ? 0 : shake;
    const far = eye.far * (1 - kick * 0.02);
    const x = eye.x - origin.x + Math.sin(clock * 71) * sh * 0.05 + (calm ? 0 : push.x), z = eye.z - origin.y - far * 0.055 + Math.cos(clock * 57) * sh * 0.05 + (calm ? 0 : push.y);
    // closer: lower, so that one looks at the animals and not on them
    const pitch = PITCH - limit((26 - far) / 26, 0, 1) * 0.3 + limit((far - 45) / 60, 0, 1) * 0.12;
    camera.position.set(x, eye.y + 0.9 + Math.sin(pitch) * far, z + Math.cos(pitch) * far);
    camera.lookAt(x, eye.y + 0.9, z);
    camera.rotation.z += Math.sin(clock * 47) * sh * 0.0012;
    camera.near = Math.max(0.5, far * 0.2);
    camera.far = far * 3 + 60;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const tall = Math.tan((camera.fov * Math.PI) / 360);
    seen.set(x, eye.y + 0.9 + Math.sin(pitch) * far, z + Math.cos(pitch) * far, pitch, tall, tall * eye.aspect);
    fog.near = far * 1.15;
    fog.far = far * 2.6 + 25;
    water.look.fog.value.set(fog.near, fog.far);
    // the ground is a net on the samples of its heights
    const wide = far > 44 ? 2 : 1;
    const G = STEP * wide;
    const snap = (v: number, o2: number) => Math.round((v + o2) / G) * G - o2 + STEP / 2 * 0;
    ground.move(snap(x, origin.x) + STEP, snap(z - far * 0.16, origin.y) + STEP, wide);
    ground.cut(seen, eye.y);
    water.mesh.position.set(x, 0, z);
    air.own.box.value.set(x, eye.y - 1, z + 4, Math.max(18, far * 0.9));
    // the sun's shadow covers what one sees, in whole steps, else it trembles
    const r = limit(far * 0.62, 12, 46);
    if (Math.abs(sun.shadow.camera.right - r) > r * 0.12 || sun.shadow.camera.right === 5) {
      Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: r * 2 + 60 });
      sun.shadow.camera.updateProjectionMatrix();
    }
    const R = sun.shadow.camera.right;
    const t = (R * 2) / sun.shadow.mapSize.x;
    const sx = Math.round(x / t / 8) * t * 8, sz = Math.round((z - far * 0.12) / t / 8) * t * 8;
    sun.target.position.set(sx, eye.y, sz);
    sun.position.set(sx, eye.y, sz).addScaledVector(from, R + 40);
    rim.target.position.set(x, eye.y, z);
    rim.position.set(x + from.x * -14, eye.y + 13, z - 26);
    for (const l of [sun.target, rim.target]) l.updateMatrixWorld();
  };

  // ---- who lives here
  const actors = new Map<number, Actor>();
  const herd = createHerd(look.hit);
  scene.add(herd.root);
  scene.onAfterRender = () => { drawn = performance.now() - endAt; busy += (drawn + spent[0] + spent[1] + spent[2] + spent[3] + spent[4] - busy) * 0.02; };
  const movers = [ground.mesh, water.mesh, cover.mesh, sun, sun.target, rim, rim.target, sky, fire, flashLight];
  scene.updateMatrixWorld(true);

  // ---- as much as the device can do
  const full = renderer.getPixelRatio();
  const LEVELS = [
    { ratio: Math.min(1, full), shadow: 1024, every: 3, fine: 3, air: 0.35, lens: false },
    { ratio: Math.min(1.5, full), shadow: 1536, every: 2, fine: 8, air: 0.7, lens: true },
    { ratio: full, shadow: 1536, every: 1, fine: 16, air: 1, lens: true },
  ];
  // from the finest to the plainest: before anything is left out, the picture gets a little coarser (what lies over it stays sharp)
  const GRADES: readonly (readonly [number, number])[] = [[2, full], [2, Math.min(1.7, full)], [1, 1.5], [1, 1.32], [1, 1.16], [0, 1.12], [0, 1.12], [0, 1], [0, 0.8], [0, 0.64]]; // from the sixth on with thinner woods
  /** for each of them: what part of the grass grows (the same everywhere, wherever the player goes), how far from the player it moves (metres), what part of the small things is left out */
  const DETAILS: readonly (readonly [number, number, number])[] = [[0.36, 40, 0], [0.3, 30, 0], [0.25, 20, 0], [0.21, 16, 0], [0.17, 14, 0], [0.11, 10, 0.3], [0.08, 9, 0.5], [0.065, 9, 0.6], [0.05, 8, 0.6], [0.04, 7, 0.7]];
  /** what part is left out now: it goes there slowly, so that nobody sees a jump */
  let thin = -1;
  let grade = -1;
  let level = slow ? 0 : -1;
  /** ms of the last pictures, with three.js: only who has much time left gets more to do */
  let busy = 9;
  const setLevel = (n: number, ratio = LEVELS[n].ratio) => {
    if (slow) return;
    // the same size again would clear the picture for nothing
    if (Math.abs(renderer.getPixelRatio() - Math.min(ratio, full)) > 0.01) renderer.setPixelRatio(Math.min(ratio, full)), doing.push('size');
    if (n === level) return;
    level = n;
    const l = LEVELS[n];
    if (sun.shadow.mapSize.x !== l.shadow) {
      sun.shadow.mapSize.set(l.shadow, l.shadow);
      sun.shadow.map?.dispose();
      sun.shadow.map = null as any;
    }
    doing.push('level');
    lens.mesh.visible = l.lens;
    mood.z = -1;
  };
  const setGrade = (g: number) => {
    grade = limit(Math.round(g), 0, GRADES.length - 1);
    setLevel(...GRADES[grade]);
    o.onGrade?.(grade);
  };
  /** the times between pictures, some at once: one that is slow for a moment doesn't count */
  const gaps = new Float32Array(90);
  let gapped = 0;
  let young = true;
  let seenAt = 0;
  /** at the lowest grade, where pictures come irregularly all the same: 30 in a second, in an even beat. rough: how often that was seen; try: how many good times before it is left */
  const beat = { on: false, last: 0, rough: 0, calm: 0, want: 12 };
  /** good times one after the other, and how many each grade wants before it is tried (again): longer each time that it was too much */
  let settled = 0;
  const wants = GRADES.map(() => 8);
  /** pictures since the last change */
  let sinceUp = 1e9;
  /** a smaller picture that didn't help (the phone is slow at something else): how long it isn't tried again, and how late the pictures were before it */
  let useless = 0;
  let before = 0;
  /** for tests: pictures that came late. parts: rules, land, things, bodies, rest; draw: three.js; after: from our end to the next beginning, with the drawing */
  let slowest: { ms: number; parts: string; draw: number; after: number; new: boolean; note: string }[] | undefined;
  /** for tests: tells what the last picture was busy with */
  let watch: ((late: boolean) => string) | undefined;
  let endAt = 0;
  /** for tests: what was new in this picture */
  const doing: string[] = [];
  let drawn = 0;
  let programs = 0;
  /** a shader that was made once stays: the next animal of its sort would have to wait for it again */
  const pinned = new Set<object>();
  const madeLate: string[] = [];
  const pin = () => {
    for (const q of renderer.info.programs ?? []) if (!pinned.has(q)) {
      pinned.add(q);
      (q as any).usedTimes++;
      if (ready && opening <= 0 && clock > 1) madeLate.push(`${(q as any).name} ${String((q as any).cacheKey).split(',').filter((k) => k.length < 40).join()}`);
    }
  };
  const measure = () => {
    const t = performance.now();
    const d = t - seenAt;
    const note = watch?.(d > 34);
    // what the slow ones were busy with
    if (d > 34 && slowest && seenAt) slowest.push({ ms: d, parts: spent.map(Math.round).join('/'), draw: Math.round(drawn), after: Math.round(t - endAt), new: renderer.info.programs?.length !== programs, note: [[...doing, ...herd.news].join(' '), note].filter(Boolean).join('; ') });
    doing.length = herd.news.length = 0;
    if (renderer.info.programs?.length !== programs) pin();
    programs = renderer.info.programs?.length ?? 0;
    seenAt = t;
    const wanted = o.quality?.();
    if (wanted !== undefined) return (grade = -1), (beat.on = false), setLevel(wanted);
    if (grade < 0) setGrade(o.grade ?? 2);
    if (d > 250) return;
    gaps[gapped++] = d;
    // down when pictures come late (a phone gets warm, too); two steps when they are very late, and to where less is computed when that is what takes so long
    const down = (much: boolean) => {
      if (grade >= GRADES.length - 1) return;
      if (sinceUp < 6) wants[grade] = Math.min(240, wants[grade] * 2);
      let next = grade + (much ? 2 : 1);
      if (busy > 13) while (next < GRADES.length - 1 && GRADES[next][0] === level && level > 0) next++;
      const smaller = () => GRADES[next][0] === level && GRADES[next][1] < GRADES[grade][1];
      if (useless > 0) while (next < GRADES.length && smaller()) next++;
      if (next >= GRADES.length) return;
      const small = smaller();
      before = small ? gaps.slice(0, gapped || gaps.length).sort()[Math.floor((gapped || gaps.length) * 0.5)] : 0;
      settled = 0;
      sinceUp = 1e9;
      setGrade(next);
    };
    // a phone that is clearly too slow shows it within a second: it doesn't play the first ones at half the speed
    if (young && gapped === 40 && clock > 1.5) {
      young = clock < 9;
      if (gaps.slice(0, 40).sort()[28] > 24) return (gapped = 0), down(true);
    }
    if (gapped < gaps.length) return;
    gapped = 0;
    sinceUp++;
    const m = gaps.slice().sort()[Math.floor(gaps.length * 0.7)];
    useless--;
    if (beat.on) {
      // back to all pictures when there is much time left, and never in a fight
      if (m > 36 || busy > 9 || s.fight || foeOf()) beat.calm = 0;
      else if (++beat.calm >= beat.want) Object.assign(beat, { on: false, rough: 0, calm: 0, want: Math.min(240, beat.want * 2) });
      return;
    }
    beat.rough = grade === GRADES.length - 1 && m > 19.5 ? beat.rough + 1 : 0;
    if (beat.rough > 1) return void Object.assign(beat, { on: true, calm: 0 });
    if (before) {
      const helped = gaps.slice().sort()[Math.floor(gaps.length * 0.5)] < before * 0.95;
      before = 0;
      if (!helped && grade > 0) {
        // then less has to be computed; or, where that is done already, the larger picture back
        const less = GRADES.findIndex((q) => q[0] < level);
        useless = 60;
        settled = 0;
        return setGrade(less > 0 ? less : grade - 1);
      }
    }
    if (m > 19.5) down(m > 27);
    // up only after a long good time, and never in a fight: a change may cost a picture
    else if (m >= 17.6) settled = 0;
    else if (++settled >= wants[Math.max(0, grade - 1)] && grade > 0 && busy < 10 && !s.fight && !foeOf()) (settled = 0), (sinceUp = 0), setGrade(grade - 1);
  };
  setGrade(o.grade ?? 2);
  const FANCY: Loop[] = ['sniff', 'look', 'shake'];
  const newActor = (name: string, turn: number, size: number, odd: number): Actor => ({ name, place: new THREE.Object3D(), row: 0, before: 0, left: 0, loop: 'idle', lean: 0, bank: 0, bx: 0, bz: 0, phase: (odd * 0.618) % 1, calm: 9, ox: 0, oz: 0, again: 0, until: 0, parts: [], light: new THREE.Vector4(), turn, act: '', seen: clock, hit: 9, was: 1, alert: 9, late: 0, size });
  const people = s.players.map((_, i): Actor & { body: PlayerBody; worn: string; ghost: number } => ({ ...newActor('player', 0, 1, i), body: look.player(), worn: '', ghost: 0 }));
  /** a bright edge for a moment */
  const flash = (a: Actor, color: THREE.Color, seconds = 0.08) => { a.light.set(color.r, color.g, color.b, 0.6); a.bright = a.glow = seconds; };
  /** bodies that nobody uses now */
  const spare = new Map<string, Body[]>();
  const nameOf = (b: Beast) => `${b.kind} ${b.boss} ${b.elder ? 1 : 0}`;
  let making = 0;
  /** how many move by themselves in this picture */
  let lives = 0;
  /** the nearest ones have their fine shapes: how many there are, and how far that goes (metres) */
  let fines = 0;
  let fineTo = 15;
  /** for tests: what is left out */
  const tune: { plain: boolean; animals: boolean; people: boolean; shadows: boolean; finish: boolean; grass: number; tall: number; range: number; thin: number } = { grass: 1, tall: 1, range: 0, thin: -1, plain: false, animals: true, people: true, shadows: true, finish: false };
  const learn = (kind: string) => {
    const k = w.kinds[kind];
    herd.learn(`${kind} 0 0`, () => look.body(kind, 0, false), { walk: k.walk * RATE * M, run: k.run * RATE * M }, look.prepare && (() => look.prepare!(kind)));
  };
  const feeder = look.hides && !slow ? createFeeder(renderer, look.hides) : undefined;
  /** animals of regions that are far away give their memory back; those of the next region come before one is there */
  const tidy = (tx: number, ty: number) => {
    if (s.rules.mode === 'arena' || !look.free) return;
    const keep = new Set<string>();
    const near = (r: number, f: (kind: string) => void) => {
      for (const [i, j] of [[0, 0], [-r, 0], [r, 0], [0, -r], [0, r]]) { const z = w.zoneAt((tx + i) * TILE, (ty + j) * TILE); if (z >= 0) for (const h of w.theme.herds[z]) f(h.beast); }
    };
    near(NEXT, (k) => { keep.add(k); if (!herd.ready(`${k} 0 0`)) learn(k); });
    near(LEFT, (k) => keep.add(k));
    for (const b of s.beasts) keep.add(b.kind);
    for (const [id, a] of actors) { const kind = a.name.split(' ')[0]; if (!keep.has(kind)) release(a), actors.delete(id); }
    let some = false;
    for (const name of new Set([...herd.names(), ...spare.keys()])) {
      const kind = name.replace('? ', '').split(' ')[0];
      if (kind === 'player' || keep.has(kind)) continue;
      some = true;
      for (const b of spare.get(name) ?? []) herd.drop(b), b.dispose();
      spare.delete(name);
      herd.forget(name);
    }
    if (some) look.free([...keep]), feeder?.sweep();
  };
  const actorOf = (b: Beast): Actor => {
    let a = actors.get(b.id);
    if (!a) actors.set(b.id, (a = newActor(nameOf(b), Math.atan2(b.hx, b.hy), b.size, b.id)));
    return a;
  };
  const bodyOf = (a: Actor, b: Beast) => {
    if (a.body) return a.body;
    const old = spare.get(a.name)?.pop();
    // one new body a picture at most: they take a moment
    if (!herd.room() || (!old && making++ > 0)) return undefined;
    a.body = old ?? (doing.push('body'), look.body(b.kind, b.boss, !!b.elder));
    for (const p of a.parts) a.body.breakPart(p);
    a.act = '';
    if (a.row) (a.before = a.row), (a.left = 1);
    return a.body;
  };
  const release = (a: Actor) => {
    if (!a.body) return;
    herd.drop(a.body);
    const list = spare.get(a.name) ?? spare.set(a.name, []).get(a.name)!;
    // broken ones aren't used again
    if (list.length < 4 && !a.act.startsWith('fall') && !a.parts.length) list.push(a.body);
    else a.body.dispose();
    a.body = undefined;
    (a.before = a.row), (a.left = 1);
  };
  const near = (a: number, b: number) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  const RATE = 30;
  /** walks, trots or runs: it changes a little later than where it changes back */
  const gaitOf = (a: Actor, k: World['kinds'][string], speed: number): Loop => {
    const q = herd.pace(a.name);
    const walk = q?.walk ?? k.walk * RATE * M, run = q?.run ?? k.run * RATE * M, trot = q?.trot;
    const stay = (l: Loop) => (a.loop === l ? 1.1 : 1);
    const first = Math.sqrt(walk * (trot ?? run)) * (a.loop === 'walk' ? 1.1 : 0.95);
    if (speed < first) return 'walk';
    if (trot && speed < Math.sqrt(trot * run) * stay('trot')) return 'trot';
    return 'run';
  };
  /** a foot comes down: dust, a sound, and the ground shakes below a heavy one. long: metres of its body */
  const footfall = (x: number, z: number, long: number, speed: number, b?: Beast) => {
    const ux = (x + origin.x) / M, uy = (z + origin.y) / M;
    const p = me();
    const away = distance(ux - p.x, uy - p.y) * M;
    const heavy = limit((long - 2.5) / 7, 0, 1);
    const far = 1 - away / (14 + heavy * 22);
    if (far <= 0 && b) return;
    const wet = heightAt(ux, uy) < -0.24;
    if (long > 2.2 || speed > 4.5 || wet) {
      const size = 0.16 + heavy * 0.55 + limit((speed - 3) * 0.03, 0, 0.12);
      const n = 1 + Math.round(heavy * 3);
      for (let i = 0; i < n; i++) sparks.spark(wet ? 'soft' : `puff${(i + frame) % 4}`, { x: x + (Math.random() - 0.5) * size, y: heightAt(ux, uy) + 0.08, z: z + (Math.random() - 0.5) * size, vx: (Math.random() - 0.5) * size * 3, vz: (Math.random() - 0.5) * size * 3, vy: 0.25 + size, drag: 2.4, size: size * 0.7, end: size * 2.4, turn: Math.random() * 6, time: 0.45 + heavy * 0.5, color: wet ? 0xa8c4cc : 0xa8967c, alpha: wet ? 0.3 : 0.26 + heavy * 0.12, glow: wet ? 0.3 : 0 });
    }
    if (heavy > 0.25) jolt(heavy * far * (b?.boss ? 3.4 : 2.2));
    o.onStep?.({ far: Math.max(0, far), side: limit(((ux - p.x) * M) / 12, -1, 1), heavy, speed, wet, x: ux, y: uy, own: !b });
  };
  /** somebody comes too close: it starts back; somebody walks into it: it is pushed aside a little. Only to be seen, the rules know nothing of it */
  const giveWay = (a: Actor, b: Beast, k: (typeof w.kinds)[string], free: boolean, speed: number, seconds: number) => {
    const j = a.jump;
    if (j) {
      const part = (t: number) => { const f = j.act === 'startle' ? limit((t / j.long - 0.15) / 0.45, 0, 1) : limit((t / j.long - 0.1) / 0.4, 0, 1); return f * f * (3 - 2 * f); };
      const f = part(j.t + seconds) - part(j.t);
      j.t += seconds;
      (a.ox += j.x * f), (a.oz += j.z * f);
      if (!free || speed > 1.5 || j.t >= j.long) a.jump = undefined;
    } else if (a.ox || a.oz) {
      // back to where it really is, while it walks
      const f = Math.exp(-seconds * (0.2 + speed * 1.4 + (free ? 0 : 4)));
      (a.ox *= f), (a.oz *= f);
      if (Math.abs(a.ox) + Math.abs(a.oz) < 0.01) a.ox = a.oz = 0;
    }
    if (a.jump || !free || b.boss || b.owner || speed > 1 || clock < a.again) return;
    const p = me();
    if (p.act === 'down' || p.dead > 0) return;
    const dx = p.x - b.x, dy = p.y - b.y, d = distance(dx, dy) || 1;
    const skin = d - k.r * b.size - 9;
    if (skin > 60) return;
    const long = (act: string) => a.body?.lasts?.(act) || (herd.ready(a.name) && herd.clip(a.name, act as Loop)?.seconds) || 0;
    const hips = k.long * b.size * M * 0.28;
    const st = Math.sin(a.turn), ct = Math.cos(a.turn);
    const pushes = skin < 5 && ((p.x - p.px) * dx + (p.y - p.py) * dy) < -0.6 * d;
    if (pushes) {
      const side = dx * ct - dy * st > 0 ? -1 : 1;
      const act = side > 0 ? 'shoveL' : 'shoveR';
      const t = long(act);
      // a heavy one hardly moves
      const far = hips * 0.4 * Math.min(1, 1.6 / Math.max(0.5, hips));
      if (t) (a.jump = { act, t: 0, long: t, x: ct * side * far, z: -st * side * far }), (a.again = clock + t + 0.7);
    } else if (b.want === 'watch' && a.wanted !== 'watch') {
      const t = long('startle');
      const far = Math.min(1.1, hips * 0.5);
      if (t) (a.jump = { act: 'startle', t: 0, long: t, x: -st * far, z: -ct * far }), (a.again = clock + t + 1.5);
    }
    a.wanted = b.want;
  };
  const drawBeast = (b: Beast, between: number, seconds: number) => {
    const x = b.px + (b.x - b.px) * (b.freeze > 0 ? 1 : between), y = b.py + (b.y - b.py) * (b.freeze > 0 ? 1 : between);
    const known0 = actors.get(b.id);
    const px = X(x) + (known0?.ox ?? 0), pz = Z(y) + (known0?.oz ?? 0);
    const k = w.kinds[b.kind];
    const reach = k.long * b.size * M;
    if (!seen.ball(px, eye.y + reach * 0.3, pz, reach + 1.5)) return;
    const a = actorOf(b);
    a.seen = clock;
    a.hit += seconds;
    a.alert += seconds;
    const blow = (b.act === 'wind' || b.act === 'hit' || b.act === 'rest') ? w.blowsOf(b)[b.blow] : undefined;
    let hx = b.hx, hy = b.hy;
    let spin = 0;
    if (blow?.dir === 'round' && b.act === 'hit') spin = ((b.t + between) / Math.max(1, blow.hit)) * 6.283;
    const want = Math.atan2(hx, hy) + spin;
    const d = near(a.turn, want);
    const rate = blow ? 11 : 6;
    const step = spin ? d : d * (1 - Math.exp(-seconds * rate));
    a.turn += step;
    const speed = (distance(b.x - b.px, b.y - b.py) * RATE * M);
    let act = 'idle';
    if (b.act === 'die') act = 'fall';
    else if (blow) act = blow.shape === 'call' ? 'roar' : look.attack(blow.shape, blow.dir ?? 'front');
    else if (b.act === 'hurt') act = 'hurt';
    else if (b.act === 'down') act = 'down';
    else if (speed > 0.12) act = gaitOf(a, k, speed);
    else if (b.want === 'eat' || b.want === 'drink' || b.want === 'sleep') act = b.want;
    else if (b.want === 'watch' || (b.want === 'fight' && b.cool > 12)) act = 'warn';
    const free = !blow && b.act !== 'die' && b.act !== 'hurt' && b.act !== 'down';
    giveWay(a, b, k, free, speed, seconds);
    if (a.jump) act = a.jump.act;
    const key = blow ? `${act}${b.blow}` : act;
    // who needs a body of its own, and who is drawn from the loops of its kind
    const special = !!b.boss || !!b.elder;
    // at night the moon draws an edge around them, and the lantern reaches those who are near
    const lifted = u.night.value * 0.34 + limit(1 - Math.hypot(px - u.lantern.value.x, pz - u.lantern.value.y) / u.lantern.value.z, 0, 1) * u.lantern.value.w * 0.8;
    const own = special || !!b.owner || a.parts.length > 0 || b === marked;
    a.calm = own ? 0 : a.calm + seconds;
    if (!special) learn(b.kind);
    const known = !special && herd.ready(a.name);
    const body = own || (!known && lives < 6) ? (lives++, bodyOf(a, b)) : a.calm > 0.7 ? release(a) : a.body;
    if (body && key !== a.act) {
      // the blow lands in the middle of its movement
      const time = blow ? blow.wind / 0.45 / RATE : act === 'fall' ? 1 : act === 'hurt' ? 0.4 : act === 'down' ? 0.7 : a.jump ? a.jump.long : undefined;
      body.play((act === 'down' ? 'hurt' : act) as string, time ? { seconds: time } : { speed: 1 });
      a.act = key;
    }
    const obj = a.place;
    const lift = blow?.shape === 'leap' && b.act === 'hit' ? Math.sin(((b.t + between) / blow.hit) * Math.PI) * 2.2 : 0;
    const tremble = b.freeze > 0 ? Math.sin(clock * 95) * 0.05 : 0;
    const h = heightAt(x, y);
    // it leans with the land; those farther away find out now and then
    const off = Math.abs(px - eye.x + origin.x) + Math.abs(pz - eye.z + origin.y) > fineTo;
    if (!off) fines++;
    if (!off || (frame + b.id) % 6 === 0) {
      const e = Math.max(0.6, reach * 0.3);
      const sx = (Math.sin(a.turn) * e) / M, sz = (Math.cos(a.turn) * e) / M;
      const lean = limit(Math.atan2(heightAt(x - sx, y - sz) - heightAt(x + sx, y + sz), e * 2), -0.4, 0.4);
      const bank = limit(Math.atan2(heightAt(x + sz * 0.5, y - sx * 0.5) - heightAt(x - sz * 0.5, y + sx * 0.5), e), -0.35, 0.35) * 0.7;
      const f = off ? 1 : 1 - Math.exp(-seconds * 9);
      (a.lean += (lean - a.lean) * f), (a.bank += (bank - a.bank) * f);
    }
    obj.position.set(px + tremble, h + lift - (b.act === 'die' ? Math.max(0, b.t / RATE - 1.6) * 0.8 : 0), pz);
    // it gives way to a blow, and comes back
    if (b.freeze <= 0) { const f = Math.exp(-seconds * 8); (a.bx *= f), (a.bz *= f); }
    const st = Math.sin(a.turn), ct = Math.cos(a.turn);
    const pitch = a.lean + a.bx * st + a.bz * ct;
    const roll = a.bank - (a.bx * ct - a.bz * st) + (b.act === 'down' ? Math.min(1, (b.t + between) / 6) * 0.42 : 0);
    if (body) obj.rotation.set(pitch, a.turn, roll, 'YXZ');
    if (a.glow) (a.glow = Math.max(0, a.glow - seconds)), (a.light.w = (0.6 * a.glow) / a.bright!);
    a.left = Math.max(0, a.left - seconds * 5.5);
    if (body) {
      body.object.position.copy(obj.position), body.object.quaternion.copy(obj.quaternion);
      body.limp?.(b.hp < b.most * 0.3 && !b.boss ? 0.8 : 0);
      body.update(b.freeze > 0 ? seconds * 0.12 : seconds, step / Math.max(0.001, seconds), speed);
      a.row = herd.putLive(a.name, body, obj, a.before, a.left, a.light, true, lifted);
      const { landed } = body;
      if (landed) for (let i = 0; i < landed.n; i++) footfall(landed.at[i].x, landed.at[i].z, reach, speed, b);
    } else if (known) {
      let loop: Loop = act === 'drink' ? 'eat' : act === 'down' ? 'hurt' : (act as Loop);
      // one that stands about sniffs, looks around, shakes itself
      if (loop !== 'idle') a.fancy = undefined, (a.until = clock + 1 + Math.random() * 4);
      else if (clock > a.until) (a.fancy = a.fancy ? undefined : FANCY[Math.floor(Math.random() * 3)]), (a.until = clock + (a.fancy ? 2 : 3 + Math.random() * 5));
      if (a.fancy) loop = a.fancy;
      const steps = (l: string) => l === 'walk' || l === 'run' || l === 'trot';
      if (loop !== a.loop || (key !== a.act && !!blow)) {
        if (!steps(loop) || !steps(a.loop)) a.phase = (b.id * 0.618) % 1;
        (a.before = a.row), (a.left = 1), (a.loop = loop);
      }
      const c = herd.clip(a.name, loop)!;
      a.act = key;
      const time = blow ? blow.wind / 0.45 : act === 'fall' ? 30 : act === 'hurt' ? 12 : act === 'down' ? 21 : 0;
      if (a.jump) a.phase = Math.min(1, a.jump.t / a.jump.long);
      else if (a.fancy) a.phase = limit(1 - (a.until - clock) / 2, 0, 1);
      else if (time) a.phase = Math.min(1, ((blow && b.act !== 'wind' ? blow.wind + (b.act === 'hit' ? b.t : blow.hit + b.t) : b.t) + between) / time);
      else if (c.speed > 0) {
        // as far as it has gone, not as long as it took: so no foot slides
        const old = a.phase, now = old + (speed * (b.freeze > 0 ? 0 : seconds)) / c.metres;
        a.phase = now % 1;
        if (!off) for (const q of c.steps) if ((q.at > old && q.at <= now) || q.at + 1 <= now) footfall(px + q.x * ct + q.z * st, pz - q.x * st + q.z * ct, reach, speed, b);
      } else {
        const old = a.phase, now = old + seconds / c.seconds;
        a.phase = now % 1;
        if (!off) for (const q of c.steps) if ((q.at > old && q.at <= now) || q.at + 1 <= now) footfall(px + q.x * ct + q.z * st, pz - q.x * st + q.z * ct, reach, speed, b);
      }
      a.row = herd.put(a.name, obj.position.x, obj.position.y, pz, a.turn, pitch, roll, loop, a.phase, a.before, a.left, off || tune.plain, a.light, lifted);
    }
    const heads = obj.position.y + k.long * b.size * M * 0.42 + 0.9;
    a.was += (b.hp / b.most - a.was) * (a.hit > 0.35 ? 1 - Math.exp(-seconds * 5) : 0);
    if (!b.boss && b.act !== 'die' && ((b.hp < b.most && (a.hit < 5 || b.anger > 0.4)) || b.owner)) bars.put(px, heads, pz, 44 + Math.min(52, k.long * b.size * 0.3), b.elder ? 9 : 7, b.hp / b.most, a.was, b.owner ? look.own : b.elder ? 0xe8992a : 0xc8372a, b === marked || b.elder ? 1 : 0);
    if (a.alert < 1) sparkAlert(a, px, heads + 0.5, pz);
    for (const id in b.states) if (look.states[id] && frame % 5 === 0) sparks.spark('puff1', { x: px + (Math.random() - 0.5) * reach * 0.5, y: obj.position.y + 0.8 + Math.random(), z: pz, vy: 1.2, size: 0.25, end: 0.7, time: 0.8, color: look.states[id], glow: 0.8, alpha: 0.6 });
  };
  const sparkAlert = (a: Actor, x: number, y: number, z: number) => {
    if (a.alert - 1 / 30 > 0.05 || a.alert < 0) return;
    a.alert = 0.06;
    sparks.spark('n!', { x, y, z, size: 0.55 * scaleOf(), time: 0.8, color: look.threat, glow: 0.3, pop: true });
  };
  const scaleOf = () => limit(eye.far / 34, 0.55, 1.6);
  const drawPlayer = (p: Player, i: number, between: number, seconds: number) => {
    const a = people[i];
    const obj = a.place;
    const ride = p.mount ? w.beastOf(p.mount) : undefined;
    const f = p.freeze > 0 ? 1 : between;
    let x = p.px + (p.x - p.px) * f, y = p.py + (p.y - p.py) * f;
    if (p.dead) return;
    const [armour, weapon] = look.dress(p.belt[p.hand], JSON.stringify(p.wear));
    if (a.worn !== armour + weapon) a.body.wear(armour, weapon), (a.worn = armour + weapon);
    const busy = p.act === 'wind' || p.act === 'hit' || p.act === 'rest' || p.act === 'hold';
    const want = Math.atan2(busy ? p.ax : p.hx, busy ? p.ay : p.hy);
    const step = near(a.turn, want) * (1 - Math.exp(-seconds * (busy ? 30 : 14)));
    a.turn += step;
    const speed = distance(p.x - p.px, p.y - p.py) * RATE * M;
    const c = w.classes[w.items[p.belt[p.hand]]?.cls ?? ''];
    const m = c ? (p.move < 0 ? c.heavy : c.moves[p.move % c.moves.length]) : null;
    const act = p.act === 'down' ? 'fall' : p.act === 'hurt' ? 'hurt' : p.act === 'gather' ? 'gather' : p.act === 'hold' ? 'warn' : busy ? (p.move < 0 || p.move % 2 ? 'attack2' : 'attack') : p.act === 'roll' ? 'roll' : speed > 1.2 ? 'run' : speed > 0.1 ? 'walk' : 'idle';
    const key = busy && p.act !== 'hold' ? `${act}${p.move}` : act;
    if (key !== a.act || (busy && p.act === 'wind' && p.t === 0 && a.ghost !== s.step)) {
      if (p.act === 'wind') a.ghost = s.step;
      const time = busy && m && p.act !== 'hold' ? Math.max(0.2, (m.wind * 2 + m.hit) / RATE) : act === 'hurt' ? 0.33 : act === 'fall' ? 0.7 : act === 'roll' ? 0.42 : undefined;
      a.body.play(act, time ? { seconds: time } : { speed: 1 });
      a.act = key;
    }
    const h = heightAt(x, y);
    if (ride) {
      const seat = actors.get(ride.id);
      if (seat?.body) {
        const q = seat.body.at('back');
        obj.position.set(q.x, q.y - 0.75, q.z);
        a.turn = seat.turn;
      }
    } else obj.position.set(X(x), h, Z(y));
    obj.rotation.set(0, a.turn, 0, 'YXZ');
    a.body.object.position.copy(obj.position), a.body.object.quaternion.copy(obj.quaternion);
    a.body.update(p.freeze > 0 ? seconds * 0.1 : seconds, step / Math.max(0.001, seconds), ride ? 0 : speed);
    if (a.glow) (a.glow = Math.max(0, a.glow - seconds)), (a.light.w = (0.6 * a.glow) / a.bright!);
    herd.putLive('player', a.body, obj, 0, 0, a.light, true, 1.15);
    const { landed } = a.body;
    if (landed && !ride) for (let j = 0; j < landed.n; j++) footfall(landed.at[j].x, landed.at[j].z, 1.6, speed, undefined);
    if (p.act === 'hold' && c) {
      const full = limit((p.t + between) / c.charge, 0, 1);
      const g = c.heavy;
      const l = weaponOf(p);
      const far = g.shot ? g.shot.speed * g.shot.life * (0.7 + 0.3 * full) : g.reach;
      marks.put(g.shot ? MARK.way : MARK.cone, X(p.x), Z(p.y), p.ax, p.ay, (g.shot ? 9 : far) * M, g.shot ? far * M : g.arc, full, full >= 1 ? l.core : l.color, 0.4 + full * 0.35);
      if (frame % 2 === 0) {
        const q = a.body.at('handR');
        const g2 = Math.random() * 6.283;
        sparks.spark(full >= 1 ? 'flare' : 'soft', { x: q.x + Math.cos(g2) * 0.7, y: q.y + (Math.random() - 0.3) * 0.7, z: q.z + Math.sin(g2) * 0.7, vx: -Math.cos(g2) * 2.4, vz: -Math.sin(g2) * 2.4, size: full >= 1 ? 0.22 : 0.1, end: 0.02, time: 0.26, color: l.color });
      }
    }
  };
  const weaponOf = (p: Player) => {
    const item = p.belt[p.hand];
    return look.weapons[item] ?? look.weapons[w.items[item]?.cls ?? ''] ?? look.weapons.other;
  };

  // ---- the animal that is being fought
  let struck = -1;
  let struckAt = -99;
  let marked: Beast | undefined;
  const foeOf = (): Beast | undefined => {
    const last = clock - struckAt < 5 ? w.beastOf(struck) : undefined;
    if (last && last.act !== 'die' && !last.owner) return last;
    const p = me();
    let best: Beast | undefined;
    let most = 260;
    for (const b of s.beasts) {
      if (b.owner || b.act === 'die' || b.foe !== -1 - p.id || (b.want !== 'fight' && b.act !== 'wind' && b.act !== 'hit')) continue;
      const d = distance(b.x - p.x, b.y - p.y);
      if (d < most) (most = d), (best = b);
    }
    return best;
  };

  // ---- what has happened
  const jolt = (v: number) => void (shake = Math.min(14, Math.max(shake, v)));
  const lamp = (x: number, y: number, z: number, color: number, power: number) => {
    if (power < flashLight.intensity) return;
    flashLight.position.set(x, y, z);
    flashLight.color.setHex(color);
    flashLight.intensity = power;
  };
  const dust = (x: number, y: number, n: number, r: number, big = 1) => {
    const h = heightAt(x, y);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * 6.283 + Math.random();
      sparks.spark(`puff${i % 4}`, { x: X(x) + Math.cos(g) * r * 0.4, y: h + 0.2, z: Z(y) + Math.sin(g) * r * 0.4, vx: Math.cos(g) * r * 2.2, vz: Math.sin(g) * r * 2.2, vy: 0.5 + Math.random() * 0.8, drag: 2.6, size: 0.3 * big, end: 1.1 * big * (0.7 + Math.random() * 0.6), turn: Math.random() * 6, spin: 0.6, time: 0.7 + Math.random() * 0.5, color: 0xa8967c, alpha: 0.42, glow: 0 });
    }
  };
  const chips = (cell: string, n: number, x: number, y: number, h: number, o2: { color: number; speed: number; hx?: number; hy?: number; size?: number; up?: number; glow?: number; time?: number; fall?: number; long?: number; drag?: number }) => {
    const floor = heightAt(x, y) + 0.05;
    for (let i = 0; i < n; i++) {
      const g = o2.hx === undefined ? Math.random() * 6.283 : Math.atan2(o2.hy!, o2.hx) + (Math.random() - 0.5) * 1.9;
      const v = o2.speed * (0.35 + Math.random() * 0.75);
      const q = cell === 'chip' ? `chip${i % 3}` : cell;
      sparks.spark(q, { x: X(x), y: floor + h, z: Z(y), vx: Math.cos(g) * v, vz: Math.sin(g) * v, vy: (o2.up ?? 3) * (0.4 + Math.random() * 0.8), fall: o2.fall ?? 11, drag: o2.drag ?? 0.6, size: (o2.size ?? 0.1) * (0.6 + Math.random() * 0.8), end: (o2.size ?? 0.1) * 0.5, turn: Math.random() * 6, spin: (Math.random() - 0.5) * 16, time: (o2.time ?? 0.8) * (0.7 + Math.random() * 0.6), color: o2.color, glow: o2.glow ?? 0, long: o2.long, floor });
    }
  };
  const number = (n: number, x: number, y: number, h: number, color: number, size: number, glow = 0.12) => {
    const t = String(Math.max(0, Math.round(n)));
    const k = size * scaleOf();
    const side = (Math.random() - 0.5) * 1.1;
    const time = 0.62 + size * 0.4;
    for (let i = 0; i < t.length; i++) sparks.spark(`n${t[i]}`, { x: X(x) + side, y: heightAt(x, y) + h, z: Z(y), vy: 2.6, drag: 2.4, aside: (i - (t.length - 1) / 2) * k * 0.86, size: k, time, color, glow, pop: true });
  };
  const slow_ = (seconds: number) => { if (!(o.calm?.() ?? false)) slowUntil = Math.max(slowUntil, clock + seconds); };
  const cracks: { x: number; y: number; r: number; t: number; turn: number; color: number }[] = [];
  const waves: { x: number; y: number; r: number; t: number; time: number; color: number }[] = [];
  const wave = (x: number, y: number, r: number, color: number, time = 0.45) => void waves.push({ x, y, r, t: 0, time, color });
  const hot = (kind?: string) => (kind && look.states[kind]) || look.threat;
  const tell = (e: Happening) => {
    const p = me();
    const close = distance(e.x - p.x, e.y - p.y) < 800;
    if (!close) return;
    const actor = e.id === undefined ? undefined : actors.get(e.id);
    const h = heightAt(e.x, e.y);
    const x = X(e.x), z = Z(e.y);
    if (e.k === 'blow') {
      const weak = e.b === 'weak';
      const l = weaponOf(p);
      if (actor) {
        // away from the blow: small ones more
        const give = 0.3 * (30 / (30 + (w.kinds[actor.name.split(' ')[0]]?.r ?? 20))) * (weak ? 1.5 : 1);
        (actor.bx = (e.hx ?? 0) * give), (actor.bz = (e.hy ?? 0) * give);
      }
      (push.x = (e.hx ?? 0) * (weak ? 0.34 : 0.18)), (push.y = (e.hy ?? 0) * (weak ? 0.34 : 0.18));
      if (actor) (actor.hit = 0), flash(actor, e.b === 'hard' ? tint.set(0x39424e) : new THREE.Color(l.color).lerp(tint.set(0xffffff), 0.5).multiplyScalar(weak ? 2 : 1.3), weak ? 0.09 : 0.08);
      const y = h + Math.min(1.6, 0.6 + w.kinds[s.beasts.find((b) => b.id === e.id)?.kind ?? '']?.long * M * 0.16 || 1);
      number(e.n ?? 0, e.x, e.y, y - h + 0.9, weak ? 0xffc53d : e.b === 'hard' ? 0x9aa3ad : 0xffffff, weak ? 0.46 : e.b === 'hard' ? 0.24 : 0.32);
      sparks.spark('flare', { x, y, z, size: weak ? 1.9 : 1.15, end: 0.2, turn: Math.random() * 6, time: 0.14, color: l.core });
      chips('soft', weak ? 12 : 6, e.x, e.y, y - h, { color: l.color, speed: 4, up: 3, size: 0.16, glow: 1, time: 0.7, fall: 2, drag: 2 });
      sparks.spark('burst', { x, y, z, size: weak ? 1.3 : 0.9, end: weak ? 2.6 : 1.7, turn: Math.random() * 6, time: 0.16, color: l.color });
      sparks.spark('soft', { x, y, z, size: weak ? 2.4 : 1.4, time: 0.16, color: l.color, alpha: 0.5 });
      if (e.b === 'hard') chips('spark', 7, e.x, e.y, y - h, { color: 0xffe9b0, speed: 7, size: 0.13, glow: 1, time: 0.35, long: 1.4, hx: -(e.hx ?? 0), hy: -(e.hy ?? 0) });
      else {
        chips('spark', weak ? 16 : 8, e.x, e.y, y - h, { color: l.color, speed: weak ? 11 : 8, size: 0.14, glow: 1, time: 0.4, long: 1.6, hx: e.hx, hy: e.hy });
        chips('chip', weak ? 9 : 4, e.x, e.y, y - h, { color: 0x7d705c, speed: 5, size: 0.075, hx: e.hx, hy: e.hy });
        sparks.spark(`puff${Math.floor(Math.random() * 4)}`, { x, y, z, vx: (e.hx ?? 0) * 1.6, vz: (e.hy ?? 0) * 1.6, vy: 0.4, size: 0.3, end: 1.1, time: 0.5, color: 0xb7a78c, alpha: 0.35, glow: 0, drag: 2 });
      }
      lamp(x, y + 0.5, z, l.color, weak ? 40 : 22);
      kick = weak ? 1.6 : 0.8;
      if (weak) jolt(3.5);
      if (e.id !== undefined) (struck = e.id), (struckAt = clock);
    } else if (e.k === 'break') {
      if (actor) actor.parts.push(e.a ?? ''), actor.body?.breakPart(e.a ?? '');
      const y = 1.5;
      chips('chip', 26, e.x, e.y, y, { color: 0xb9a988, speed: 7, up: 7, size: 0.16, time: 1.7 });
      chips('spark', 24, e.x, e.y, y, { color: 0xffc04a, speed: 12, up: 5, size: 0.17, glow: 1, time: 0.55, long: 1.8 });
      sparks.spark('flare', { x, y: h + y, z, size: 4.2, end: 0.5, time: 0.28, color: 0xffe6b0 });
      sparks.spark('ring', { x, y: h + y, z, size: 0.4, end: 3.6, time: 0.34, color: 0xffb53a });
      wave(e.x, e.y, 3.4, 0xffb53a);
      lamp(x, h + 2, z, 0xffc266, 60);
      jolt(8);
      slow_(0.32);
      dim = 1;
    } else if (e.k === 'fall') {
      jolt(5);
      dust(e.x, e.y, 10, 1.6, 1.5);
      wave(e.x, e.y, 3, 0xd8c39a);
    } else if (e.k === 'die') {
      dust(e.x, e.y, 9, 1.8, 1.4);
      const boss = s.beasts.find((b) => b.id === e.id)?.boss;
      for (let i = 0; i < (boss ? 40 : 12); i++) sparks.spark('soft', { x: x + (Math.random() - 0.5) * 3, y: h + 0.4 + Math.random() * 1.4, z: z + (Math.random() - 0.5) * 3, vy: 0.8 + Math.random() * 1.6, size: 0.09, end: 0.02, time: 1.2 + Math.random(), wait: Math.random() * 0.5, color: 0xffd98a });
      if (boss) (slow_(1.1), (dim = 1), jolt(12), wave(e.x, e.y, 12, 0xffd06a, 0.9), lamp(x, h + 3, z, 0xffd06a, 120));
    } else if (e.k === 'land') {
      const r = Math.min(7, (e.n ?? 40) * M);
      if (e.a === 'stomp' || e.a === 'leap' || e.a === 'sweep') {
        const big = e.a === 'stomp';
        dust(e.x, e.y, big ? 16 : 8, r * 0.6, big ? 1.7 : 1.1);
        jolt(big ? 8 : 3);
        if (big || e.a === 'leap') {
          cracks.push({ x: e.x, y: e.y, r: r * 0.85, t: 0, turn: Math.random() * 6, color: 0xd08a4a });
          wave(e.x, e.y, r * 1.3, look.threat);
          chips('chip', 14, e.x, e.y, 0.2, { color: 0x6f6350, speed: 6, up: 6, size: 0.13, time: 1.2 });
          lamp(x, h + 1, z, look.threat, 30);
        }
      }
    } else if (e.k === 'hurt') {
      const q = people[s.players.findIndex((v) => v.id === e.id)];
      if (q) flash(q, new THREE.Color(0xff3020), 0.09);
      number(e.n ?? 0, e.x, e.y, 2.3, 0xff5540, 0.38);
      sparks.spark('burst', { x, y: h + 1.1, z, size: 0.8, end: 1.6, time: 0.18, color: 0xff6a4a, turn: Math.random() * 6 });
      chips('spark', 9, e.x, e.y, 1.1, { color: 0xff8a5a, speed: 7, size: 0.12, glow: 1, time: 0.4, long: 1.4 });
      jolt(7);
    } else if (e.k === 'tick') number(e.n ?? 0, e.x, e.y, 2, look.states[e.a ?? ''] ?? 0xffffff, 0.22);
    else if (e.k === 'dodge') {
      sparks.spark('ring', { x, y: h + 0.9, z, size: 0.4, end: 2.2, time: 0.4, color: 0x8fdcff });
      chips('spark', 12, e.x, e.y, 0.8, { color: 0xa8e4ff, speed: 6, size: 0.13, glow: 1, time: 0.4, long: 1.4, fall: 0 });
      slow_(0.22);
      dim = Math.max(dim, 0.5);
    } else if (e.k === 'swing') {
      const q = s.players.find((v) => v.id === e.id) ?? p;
      const l = weaponOf(q);
      const heavy = e.n === 9;
      const c = w.classes[e.a ?? ''];
      const m = c ? (heavy ? c.heavy : c.moves[(e.n ?? 0) % c.moves.length]) : null;
      const r = Math.max(1.5, (m?.reach ?? 60) * M);
      const hx = e.hx ?? 1, hy = e.hy ?? 0;
      const y = h + 1.05;
      const flip = (e.n ?? 0) % 2 === 1 ? -1 : 1;
      if (l.way === 'thrust') {
        slashes.thrust(x, y, z, hx, hy, { from: 0.3, to: r * 1.05, wide: heavy ? 0.95 : 0.5, time: heavy ? 0.3 : 0.2, color: l.color, core: l.core });
        sparks.spark('flare', { x: x + hx * r * 0.9, y, z: z + hy * r * 0.9, size: heavy ? 1.2 : 0.6, end: 0.1, time: 0.16, color: l.core });
      } else if (l.way === 'draw' || l.way === 'throw') sparks.spark('flare', { x: x + hx * 0.7, y: y + 0.25, z: z + hy * 0.7, size: 0.7, end: 0.1, time: 0.14, color: l.core });
      else {
        const wide = l.way === 'chop' ? 1.9 : l.way === 'punch' ? 1 : 1.5;
        const span = heavy ? 2.9 : l.way === 'punch' ? 0.9 : 1.7;
        slashes.slash(x, y, z, hx, hy, { r, wide: wide * (heavy ? 1.3 : 1), from: -span * flip * 0.62, to: span * flip * 0.62, tilt: l.way === 'chop' ? 0.42 * flip : 0.16 * flip, time: heavy ? 0.42 : 0.3, color: l.color, core: l.core });
        if (l.way === 'slash') slashes.slash(x, y + 0.18, z, hx, hy, { r: r * 0.86, wide: wide * 0.8, from: span * flip * 0.6, to: -span * flip * 0.6, tilt: -0.3 * flip, time: 0.3, color: l.color, core: l.core, wait: 0.06, alpha: 0.8 });
      }
      if (heavy) {
        lamp(x + hx * r * 0.6, y, z + hy * r * 0.6, l.color, 22);
        if (l.way === 'chop') cracks.push({ x: e.x + hx * r * 0.7 / M, y: e.y + hy * r * 0.7 / M, r: 1.6, t: 0, turn: Math.random() * 6, color: l.color }), chips('chip', 8, e.x + hx * r * 0.7 / M, e.y + hy * r * 0.7 / M, 0.1, { color: 0x6f6350, speed: 4, up: 5, size: 0.1 });
      }
    } else if (e.k === 'boom') {
      const c = look.states[e.a ?? ''] ?? 0xff9a3a;
      const r = (e.n ?? 60) * M;
      sparks.spark('soft', { x, y: h + 0.7, z, size: r * 1.7, end: r * 0.8, time: 0.3, color: c });
      sparks.spark('flare', { x, y: h + 0.9, z, size: r * 1.6, end: 0.3, time: 0.22, color: 0xffffff });
      for (let i = 0; i < 9; i++) sparks.spark(`puff${i % 4}`, { x: x + (Math.random() - 0.5) * r, y: h + 0.4, z: z + (Math.random() - 0.5) * r, vx: (Math.random() - 0.5) * 3, vz: (Math.random() - 0.5) * 3, vy: 1.4 + Math.random() * 1.6, drag: 1.6, size: 0.5, end: 1.7, turn: Math.random() * 6, spin: 0.8, time: 0.7 + Math.random() * 0.4, color: i % 2 ? c : 0x4a4038, alpha: 0.6, glow: i % 2 ? 0.8 : 0 });
      chips('spark', 20, e.x, e.y, 0.6, { color: c, speed: 11, up: 5, size: 0.16, glow: 1, time: 0.55, long: 1.8 });
      wave(e.x, e.y, r * 1.2, c);
      cracks.push({ x: e.x, y: e.y, r: r * 0.7, t: 0, turn: Math.random() * 6, color: c });
      lamp(x, h + 1.4, z, c, 60);
      jolt(7);
    } else if (e.k === 'chop' || e.k === 'taken') {
      const l = look.props[e.a ?? ''];
      const key = e.n ?? 0;
      if (e.k === 'taken' && l?.shade) things.fell(key, e.x > p.x ? 1 : -1);
      else things.shake(key);
      chips('chip', e.k === 'taken' ? 9 : 5, e.x, e.y, 0.9, { color: l?.chips ?? 0x9a7c55, speed: 4, up: 4, size: 0.085 });
      if (l?.leaves) for (let i = 0; i < (e.k === 'taken' ? 22 : 7); i++) sparks.spark('leaf', { x: x + (Math.random() - 0.5) * (l.shade ? 3 : 1), y: h + (l.shade ? 2.5 + Math.random() * 1.5 : 0.7), z: z + (Math.random() - 0.5) * (l.shade ? 3 : 1), vx: (Math.random() - 0.5) * 2, vz: (Math.random() - 0.5) * 2, vy: Math.random(), fall: 2.2, drag: 1.2, size: 0.11, turn: Math.random() * 6, spin: (Math.random() - 0.5) * 9, time: 1.6 + Math.random(), color: l.leaves, glow: 0, floor: h + 0.05 });
      if (l && !l.leaves) chips('spark', 5, e.x, e.y, 0.6, { color: 0xffd890, speed: 5, size: 0.1, glow: 1, time: 0.3, long: 1.2 });
    } else if (e.k === 'alert' && actor) actor.alert = 0;
    else if (e.k === 'fed' || e.k === 'tamed') for (let i = 0; i < (e.k === 'tamed' ? 26 : 9); i++) sparks.spark('soft', { x: x + (Math.random() - 0.5) * 1.6, y: h + 1 + Math.random(), z: z + (Math.random() - 0.5) * 1.6, vy: 1 + Math.random(), size: 0.12, end: 0.02, time: 1 + Math.random() * 0.6, color: 0x8dff9a });
    else if (e.k === 'roll') dust(e.x, e.y, 5, 0.5, 0.7);
    else if (e.k === 'call') {
      const big = !!s.beasts.find((b) => b.id === e.id)?.boss;
      const y = h + (big ? 3 : 1.4);
      for (let i = 0; i < 3; i++) sparks.spark('ring', { x, y, z, size: 0.5, end: big ? 8 : 4, time: 0.7, wait: i * 0.14, color: 0xffe8c8, alpha: 0.5 });
      wave(e.x, e.y, big ? 10 : 5, 0xffe0b0, 0.7);
      jolt(big ? 10 : 3);
    } else if (e.k === 'ram' || e.k === 'thud') jolt(e.k === 'ram' ? 7 : 2), chips('chip', e.k === 'ram' ? 18 : 5, e.x, e.y, 0.8, { color: 0x877b68, speed: 7, up: 5, size: 0.14, time: 1.3 }), dust(e.x, e.y, 6, 1);
    else if (e.k === 'tower') lookout = clock + 3.2;
    else if (e.k === 'camp' || e.k === 'lit' || e.k === 'gate' || e.k === 'build' || e.k === 'up') {
      wave(e.x, e.y, 9, 0xffc86a, 0.9);
      for (let i = 0; i < 30; i++) { const g = Math.random() * 6.283; sparks.spark('soft', { x: x + Math.cos(g) * 1.4, y: h + 0.2, z: z + Math.sin(g) * 1.4, vy: 2 + Math.random() * 3, drag: 1, size: 0.1, end: 0.02, time: 1 + Math.random() * 0.6, color: 0xffcf72, long: 1 }); }
      lamp(x, h + 2, z, 0xffc266, 50);
      if (e.k === 'gate' || e.k === 'up') jolt(6);
    } else if (e.k === 'eat' || e.k === 'use' || e.k === 'make' || e.k === 'wear') for (let i = 0; i < 12; i++) { const g = (i / 12) * 6.283; sparks.spark('soft', { x: x + Math.cos(g) * 0.7, y: h + 0.3, z: z + Math.sin(g) * 0.7, vy: 1.4 + Math.random(), size: 0.09, end: 0.01, time: 0.8, color: e.k === 'eat' ? 0x7dff8a : 0xffcf72 }); }
    else if (e.k === 'boss' || e.k === 'stage') {
      if (e.k === 'boss' && !o.calm?.()) glance = clock + 1.5;
      jolt(12);
      wave(e.x, e.y, 13, look.threat, 1);
      lamp(x, h + 4, z, look.threat, 70);
      dim = 1;
    } else if (e.k === 'bite' && actor) actor.hit = 0;
    else if (e.k === 'shot') sparks.spark('flare', { x, y: h + 1.2, z, size: 0.6, end: 0.1, time: 0.15, color: weaponOf(p).core });
    else if (e.k === 'spit') sparks.spark('soft', { x, y: h + 1.6, z, size: 1, end: 0.2, time: 0.2, color: hot(e.a) });
  };

  // ---- camps, places, gates
  const siteRoot = new THREE.Group();
  scene.add(siteRoot);
  const sites = new Map<string, { state: string; group: THREE.Group; fires: { x: number; y: number; z: number; color: number; size: number }[] }>();
  const putSite = (id: string, state: string, parts: () => readonly SitePart[], x: number, y: number) => {
    const old = sites.get(id);
    if (old?.state === state) return old;
    if (old) siteRoot.remove(old.group);
    const group = new THREE.Group();
    const fires: { x: number; y: number; z: number; color: number; size: number }[] = [];
    const wx = x * M, wz = y * M;
    const shapes: { shape: string; x: number; y: number; z: number; size: number; turn: number; tint: number }[] = [];
    for (const q of parts()) {
      const h = heightAt(x + q.x / M, y + q.z / M) + (q.y ?? 0);
      let mesh: THREE.Object3D | null = null;
      if (q.mesh) mesh = q.mesh();
      else if (q.shape) shapes.push({ shape: q.shape, x: wx + q.x, y: h, z: wz + q.z, size: q.size ?? 1, turn: q.turn ?? 0, tint: q.tint ?? 0xa0a0a0 });
      if (mesh) {
        mesh.position.set(wx + q.x, h, wz + q.z);
        if (q.mesh) (mesh.rotation.y = q.turn ?? 0), mesh.scale.setScalar(q.size ?? 1);
        group.add(mesh);
      }
      if (q.fire) fires.push({ x: wx + q.x, y: h + q.fire.high, z: wz + q.z, color: q.fire.color, size: q.fire.size });
    }
    things.fix(id, shapes);
    group.position.set(-origin.x, 0, -origin.y);
    group.visible = false;
    siteRoot.add(group);
    group.updateMatrixWorld(true);
    const v = { state, group, fires };
    sites.set(id, v);
    return v;
  };
  const around: { state: string; group: THREE.Group; fires: { x: number; y: number; z: number; color: number; size: number }[] }[] = [];
  let lookAgain = true;
  const drawSites = (seconds: number) => {
    let best = 1e9;
    let on: { x: number; y: number; z: number; color: number; size: number } | null = null;
    const show = (v: { group: THREE.Group; fires: { x: number; y: number; z: number; color: number; size: number }[] }) => {
      v.group.visible = true;
      if (v.group.position.x !== -origin.x || v.group.position.z !== -origin.y) v.group.position.set(-origin.x, 0, -origin.y), v.group.updateMatrixWorld(true);
      for (const f of v.fires) {
        const d = distance(f.x - eye.x, f.z - eye.z);
        if (d < best) (best = d), (on = f);
        const x = f.x - origin.x, z = f.z - origin.y;
        if (Math.random() < seconds * 26) sparks.spark('flame', { x: x + (Math.random() - 0.5) * 0.3 * f.size, y: f.y + 0.1, z: z + (Math.random() - 0.5) * 0.3 * f.size, vy: 1.1 * f.size, size: 0.38 * f.size, end: 0.1, time: 0.55, color: f.color, spin: (Math.random() - 0.5) * 0.6 });
        if (Math.random() < seconds * 9) sparks.spark('soft', { x, y: f.y + 0.3, z, vx: (Math.random() - 0.5) * 0.6, vz: (Math.random() - 0.5) * 0.6, vy: 1.6 + Math.random(), size: 0.045, end: 0.01, time: 1.5, color: 0xffb060, drag: 0.4 });
        if (Math.random() < seconds * 4) sparks.spark(`puff${Math.floor(Math.random() * 4)}`, { x, y: f.y + 0.7 * f.size, z, vy: 1, vx: 0.3, size: 0.3 * f.size, end: 1.2 * f.size, time: 2.2, color: 0x55504a, alpha: 0.2, glow: 0, turn: Math.random() * 6 });
      }
    };
    // what is near is looked for five times a second, or when the land has moved
    if (frame % 12 === 0 || lookAgain) {
      lookAgain = false;
      for (const v of around) v.group.visible = false;
      around.length = 0;
      const ex = eye.x / M, ey = eye.z / M;
      const far = Math.max(eye.far * 0.8, seen.half(eye.y - 4, seen.far(eye.y - 4))) / M + 14 / M;
      for (const q of land.places) {
        const x = (q.x + 0.5) * TILE, y = (q.y + 0.5) * TILE;
        if (Math.abs(x - ex) > far || Math.abs(y - ey) > far || !maps.ready(q.x, q.y)) continue;
        const lit = q.kind === 'camp' && s.camps.includes(q.zone);
        const found = q.kind === 'lair' ? s.beaten.includes(q.zone) : s.found.includes(`${q.id}:${q.zone}`);
        around.push(putSite(`${q.id}${q.zone}`, `${lit}${found}${q.kind === 'camp' ? JSON.stringify(s.build) : ''}`, () => look.site(q.kind, { zone: q.zone, found, build: s.build, lit }), x, y));
      }
      land.gates.forEach((g, i) => {
        if (s.rules.mode !== 'story' || s.gates.includes(i) || Math.abs(g.x * TILE - ex) > far || Math.abs(g.y * TILE - ey) > far || !maps.ready(g.x, g.y)) return;
        around.push(putSite(`gate${i}`, '', () => look.gate.map((q) => (g.flat ? q : { ...q, x: q.z, z: q.x, turn: (q.turn ?? 0) + Math.PI / 2 })), g.x * TILE, g.y * TILE));
      });
    }
    for (const v of around) show(v);
    const f = on as { x: number; y: number; z: number; color: number; size: number } | null;
    if (f && best < eye.far) (fire.position.set(f.x - origin.x, f.y + 0.7, f.z - origin.y), fire.color.setHex(f.color), (fire.intensity = f.size * (9 + 20 * u.night.value) * (1 + Math.sin(clock * 11) * 0.08 + Math.sin(clock * 23) * 0.05)));
    else fire.intensity = 0;
  };

  // ---- drops, shots, what lies there
  const lit = new Map<number, { x: number; y: number; high: number; half: number; on: number }>();
  const lying = new Map<number, { x: number; y: number; item: string; to: number; seen: number; t: number }>();
  const drawRest = (between: number, seconds: number) => {
    for (const d of s.drops) {
      const t = (d.t + between) / RATE;
      const l = look.drop(d.item);
      const x = X(d.x), z = Z(d.y);
      const h = heightAt(d.x, d.y);
      const old = lying.get(d.id);
      if (!old && l.beam) sparks.spark('beam', { x, y: h + 1.7, z, size: 1.7, time: 0.8, color: l.color, alpha: 0.7 });
      lying.set(d.id, { x: d.x, y: d.y, item: d.item, to: d.to, seen: frame, t: 0 });
      const y = h + (t < 0.5 ? Math.sin((t / 0.5) * 3.14) * 1.6 : 0.28 + Math.sin(clock * 4 + d.id) * 0.07);
      if (frame % 3 === 0) sparks.spark('soft', { x, y, z, size: 0.26, end: 0.2, time: 0.12, color: l.color, alpha: 0.9 }), sparks.spark('flare', { x, y, z, size: 0.4, turn: clock * 2, time: 0.1, color: 0xffffff, alpha: 0.7 });
      marks.put(MARK.ring, x, z, 1, 0, 0.42, 0, 1, l.color, 0.8);
    }
    for (const [id, d] of lying) {
      if (d.seen === frame) continue;
      const p = s.players[d.to];
      d.t += seconds / 0.34;
      if (d.t >= 1 || !p) {
        lying.delete(id);
        if (p) sparks.spark('flare', { x: X(p.x), y: heightAt(p.x, p.y) + 1.1, z: Z(p.y), size: 0.9, end: 0.1, time: 0.2, color: look.drop(d.item).color });
        continue;
      }
      const f = d.t * d.t;
      const x = d.x + (p.x - d.x) * f, y = d.y + (p.y - d.y) * f;
      sparks.spark('soft', { x: X(x), y: heightAt(x, y) + 0.4 + f * 0.8 + Math.sin(d.t * 3.14) * 1.5, z: Z(y), size: 0.24, end: 0.03, time: 0.24, color: look.drop(d.item).color });
    }
    for (const q of s.shots) {
      const x = q.px + (q.x - q.px) * between, y = q.py + (q.y - q.py) * between;
      const l = look.shots[q.item] ?? look.shots[q.state] ?? look.shots[w.items[q.item]?.cls ?? ''] ?? look.shots.other;
      const done = 1 - q.left / Math.max(1, q.whole);
      const h = heightAt(x, y) + (q.lob ? 1.1 + Math.sin(done * 3.14) * 3 : 1.1);
      const dx = q.vx * RATE * M, dz = q.vy * RATE * M;
      sparks.spark(l.cell ?? 'spark', { x: X(x), y: h, z: Z(y), vx: dx, vz: dz, size: l.size, time: 0.05, color: l.color, long: l.cell ? 0 : 2 });
      sparks.spark(l.tail ?? 'soft', { x: X(x), y: h, z: Z(y), size: l.size * 0.7, end: 0.02, time: 0.24, color: l.color, alpha: 0.7 });
      if (q.r > 20) marks.put(MARK.ring, X(x), Z(y), 1, 0, q.r * M, 0, 1, l.color, 0.5);
    }
    for (const m of s.marks) {
      const l = look.marks[m.kind] ?? {};
      const x = X(m.x), z = Z(m.y);
      if (l.cloud) {
        marks.put(MARK.cloud, x, z, 1, 0, m.r * M * Math.min(1, (m.whole - m.left) / 12 + 0.2), 0, 1, l.color ?? 0xffffff, Math.min(0.9, m.left / 30));
        if (frame % 7 === 0) sparks.spark(`puff${frame % 4}`, { x: x + (Math.random() - 0.5) * m.r * M, y: heightAt(m.x, m.y) + 0.2, z: z + (Math.random() - 0.5) * m.r * M, vy: 0.7, size: 0.4, end: 1.2, time: 1.2, color: l.color ?? 0xffffff, alpha: 0.35, glow: 0.7 });
      } else if (l.color) {
        marks.put(MARK.ring, x, z, 1, 0, 0.8, 0, 1, l.color, 0.8);
        if (frame % 20 === 0) sparks.spark('beam', { x, y: heightAt(m.x, m.y) + 1.8, z, size: 1.8, time: 0.7, color: l.color, alpha: 0.35 });
      }
    }
  };

  // ---- each picture
  const last = { step: 0 }, fwd = new THREE.Vector3();
  let ready = false;
  const rebase = () => {
    const x = me().x * M, y = me().y * M;
    if (ready && Math.abs(x - origin.x) < ROUND * 0.75 && Math.abs(y - origin.y) < ROUND * 0.75) return;
    const nx = Math.round(x / ROUND) * ROUND, ny = Math.round(y / ROUND) * ROUND;
    sparks.shift(origin.x - nx, origin.y - ny);
    origin.set(nx, ny);
    u.origin.value.set(nx, ny);
    lookAgain = true;
  };
  /** the tiles that are in the picture, with some metres around them and more on the side to which the player goes */
  const around2 = (more: number): Box => {
    const top = seen.far(eye.y - 4), end = seen.near(eye.y + 4), half = seen.half(eye.y - 4, top);
    const [ax, az] = more ? [limit(going.x * 1.8, -22, 22), limit(going.y * 1.8, -22, 22)] : [0, 0];
    const x = seen.x() + origin.x, z = origin.y;
    return { x0: Math.floor((x - half - more + Math.min(0, ax)) / maps.M), x1: Math.ceil((x + half + more + Math.max(0, ax)) / maps.M), y0: Math.floor((top + z - more + Math.min(0, az)) / maps.M), y1: Math.ceil((end + z + more + Math.max(0, az)) / maps.M) };
  };
  const load = (seconds = 0) => {
    const p = me();
    const tx = p.x / TILE, ty = p.y / TILE;
    // some thousandths of a second in each picture, more where pictures are rare: one runs as far in a second there
    const rare = Math.min(2.5, Math.max(1, seconds * 60));
    const close = around2(5);
    const until = performance.now() + (things.whole(close) ? 1.6 : things.whole(around2(1.5)) ? 5 : 8) * rare;
    const more = () => performance.now() < until;
    // what is seen soon has its land, its map and its plants before anything is done for the land behind it
    for (const b of [close, around2(10 + eye.far * 0.1)]) {
      const mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2;
      const r = Math.ceil(Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2);
      if (land.prepare(mx, my, r + 18, more) || maps.near(mx, my, r, renderer, more) || things.near(b, more)) return;
    }
    land.prepare(tx, ty, 64, more);
  };
  const version = () => { let n = 0; for (const _ in s.gone) n++; return `${n}`; };
  let ver = '';
  /** those one wants to see: what stands before them gets see-through */
  const watched = [{ x: 0, y: 0, z: 0, h: 0.9 }];
  /** all grass is there at once: a new place */
  let growing = true;
  /** for tests and films: how many seconds each picture takes, whatever the clock says */
  let pace: number | undefined;
  /** milliseconds of the last picture: rules, new land, things, bodies, effects and the rest */
  const spent = [0, 0, 0, 0, 0];
  const frameOne = (real: number) => {
    measure();
    let t0 = performance.now();
    const lap = (i: number) => { const t = performance.now(); (spent[i] = t - t0), (t0 = t); };
    real = pace ?? real;
    const calm = o.calm?.() ?? false;
    const slowly = clock < slowUntil && !calm ? 0.28 : 1;
    const seconds = real * slowly;
    const between = o.before(seconds);
    lap(0);
    clock += seconds;
    frame++;
    making = 0;
    u.clock.value = clock;
    const p = me();
    const px = p.px + (p.x - p.px) * between, py = p.py + (p.y - p.py) * between;
    rebase();
    follow(real, px, py);
    shake *= Math.exp(-real * 8);
    kick *= Math.exp(-real * 13);
    push.multiplyScalar(Math.exp(-real * 9));
    dim *= Math.exp(-real * 3.2);
    flashLight.intensity *= Math.exp(-real * 11);
    if (flashLight.intensity < 0.05) flashLight.intensity = 0;
    const softTo = o.soft?.() ?? 0;
    soft = soft < 0 || pace === 0 ? softTo : soft + Math.sign(softTo - soft) * Math.min(Math.abs(softTo - soft), real * 1.7);
    renderer.toneMappingExposure = packTone(gain * (o.bright?.() ?? 1) * (1 - (calm ? 0 : dim * 0.3)), u.night.value, soft);
    lens.own.dark.value = 0.34 + (calm ? 0 : dim * 0.3);
    lens.own.shape.value = eye.aspect;
    light(real);
    aim();
    lap(4);
    load(real);
    lap(1);
    if (frame % 10 === 0) ver = version();
    things.move(seconds);
    const [grass, range, bare] = DETAILS[grade < 0 ? [6, 3, 0][level] : grade];
    const thinTo = tune.thin < 0 ? bare : tune.thin;
    if (thin < 0 || opening > 0) thin = thinTo;
    else if (frame % 12 === 0 && thin !== thinTo) thin = Math.abs(thin - thinTo) < 0.04 ? thinTo : thin + (thinTo > thin ? 0.03 : -0.004); // what comes back does so unseen
    if (things.gather(seen, eye.y, level > 0 ? 4 : 0, origin.x, origin.y, s.gone, ver, thin)) doing.push('plants');
    // a wide view shows much more land at once, with everything smaller
    const wideness = Math.pow(Math.pow(Math.max(1, eye.zoom), 1.6) * (camera.aspect > 1 ? 1.7 : 1), -0.7);
    for (let i = growing ? 0 : 2; i < 3; i++) if (cover.gather(seen, X(px), Z(py), eye.y, origin.x, origin.y, grass * tune.grass, wideness, tune.range || range, growing ? -1 : real, maps.pieces(), tune.tall)) doing.push('grass');
    growing = false;
    watched[0].x = X(px), watched[0].y = heightAt(px, py) + 0.9, watched[0].z = Z(py);
    const foe = foeOf();
    watched.length = foe ? 2 : 1;
    if (foe) watched[1] = { x: X(foe.x), y: heightAt(foe.x, foe.y) + 0.6, z: Z(foe.y), h: 0.5 };
    things.reveal(camera.position.x, camera.position.y, camera.position.z, watched, real);
    lap(2);
    marks.begin();
    bars.begin();
    marked = foeOf();
    if (marked) {
      const k = w.kinds[marked.kind];
      marks.put(MARK.chosen, X(marked.px + (marked.x - marked.px) * between), Z(marked.py + (marked.y - marked.py) * between), 1, 0, (Math.max(k.r * 1.2, k.long * 0.4) * marked.size + 6) * M, 0, 1, 0xd8d2c4, 0.32);
    }
    marks.put(MARK.ring, X(px), Z(py), 1, 0, 0.62, 0, 1, 0xffe9bd, p.dead ? 0 : 0.42);
    u.lantern.value.set(X(px), Z(py), 8.5, p.dead ? 0 : u.night.value * (0.8 + Math.sin(clock * 9) * 0.02 + Math.sin(clock * 21) * 0.015));
    for (const b of s.beasts) {
      if (b.act !== 'wind' && !(b.act === 'hit' && (b.t < 4 || w.blowsOf(b)[b.blow]?.shape === 'leap'))) continue;
      const blow = w.blowsOf(b)[b.blow];
      if (!blow || blow.power <= 0) continue;
      const q = w.blowShape(b, blow);
      if (q.kind === 'none') continue;
      const f = b.act === 'hit' ? 1 : limit((b.t + between) / blow.wind, 0, 1);
      // what can't reach the player is only hinted at
      const reach = (q.kind === 'line' ? q.long : q.r) + 70;
      const mine = !b.owner && distance(q.x - px, q.y - py) < reach ? 1 : 0.35;
      marks.put(MARK[q.kind as 'disc'], X(q.x), Z(q.y), q.hx, q.hy, q.r * M, q.kind === 'line' ? q.long * M : q.arc, f, b.owner ? look.own : look.threat, (b.act === 'hit' ? 1.1 : 0.6 + f * 0.5) * mine);
    }
    const sunny = opening > 0 || (tune.shadows && frame % LEVELS[level].every === 0);
    herd.begin(sunny);
    lives = 0;
    fineTo = limit(fineTo * (fines > LEVELS[level].fine ? 0.93 : 1.03), 3, 15);
    fines = 0;
    if (tune.animals) for (const b of s.beasts) drawBeast(b, between, seconds);
    if (tune.people) s.players.forEach((q, i) => drawPlayer(q, i, between, seconds));
    if (opening) openWith();
    herd.end();
    // who comes nearer is known before he is seen
    if (frame % 20 === 0) for (const b of s.beasts) if (!b.boss && !b.elder) learn(b.kind);
    if (!feeder?.work()) herd.work(1.5) && doing.push('kinds');
    else { doing.push('hide'); if (frame % 2) herd.work(1.5); }
    lap(3);
    // who bends the grass
    let n = 0;
    const feet = u.feet.value;
    feet[n++].set(X(px), Z(py), 0.75, 0);
    for (const [, a] of actors) if (n < 8 && a.seen === clock) feet[n++].set(a.place.position.x, a.place.position.z, 1.1 + a.size * 0.5, 0);
    while (n < 8) feet[n++].z = 0;
    for (let i = cracks.length - 1; i >= 0; i--) {
      const c = cracks[i];
      c.t += seconds;
      if (c.t > 3) { cracks.splice(i, 1); continue; }
      marks.put(MARK.crack, X(c.x), Z(c.y), Math.cos(c.turn), Math.sin(c.turn), c.r * Math.min(1, 0.6 + c.t * 5), 0, c.t < 0.35 ? 1 - c.t * 1.4 : 0.5 * Math.min(1, (3 - c.t) / 1.5), c.color, Math.min(1, 3 - c.t), 0.5);
    }
    for (let i = waves.length - 1; i >= 0; i--) {
      const c = waves[i];
      c.t += seconds;
      if (c.t > c.time) { waves.splice(i, 1); continue; }
      const f = c.t / c.time;
      marks.put(MARK.blast, X(c.x), Z(c.y), 1, 0, c.r, 0, 1 - (1 - f) * (1 - f), c.color, 0.9);
    }
    const trail = o.trail?.();
    if (trail) {
      const dx = trail.x - px, dy = trail.y - py;
      const d = distance(dx, dy);
      if (d > 120) marks.put(MARK.way, X(px + (dx / d) * 34), Z(py + (dy / d) * 34), dx, dy, 0.24, Math.min(4.5, d * M * 0.5), 1, 0xffd68a, 0.42);
    }
    // what is asked for: the nearest one shines most, they come and go softly
    const wished = o.targets?.() ?? [];
    for (const [k, q] of lit) if ((q.on = Math.max(0, q.on - seconds * 3)) <= 0) lit.delete(k);
    wished.slice(0, 8).forEach((q, i) => {
      const l = lit.get(q.key) ?? { ...q, on: 0 };
      Object.assign(l, q, { on: Math.min(i ? 0.5 : 1, l.on + seconds * 6) });
      lit.set(q.key, l);
    });
    beacons.begin();
    const sign = limit(eye.far / 34, 0.6, 2) * 0.42;
    for (const [k, q] of lit) beacons.put(X(q.x), heightAt(q.x, q.y), Z(q.y), q.high, q.half, q.on, sign, k % 7);
    beacons.send();
    drawSites(seconds);
    drawRest(between, seconds);
    marks.send();
    bars.send();
    sparks.send();
    if (frame % 60 === 0) {
      for (const [id, a] of actors) if (clock - a.seen > 2.5) release(a), actors.delete(id);
      things.forget(eye.x, eye.z, 190);
      if (frame % 300 === 0) tidy(p.x / TILE, p.y / TILE);
    }
    for (const m of movers) m.updateMatrixWorld();
    if (sunny) (renderer.shadowMap.needsUpdate = true), doing.push('shadow');
    // while loading every kind of drawing is on once, or its shader would be made in the middle of a fight
    if (shown) {
      for (const [m, on] of shown) m.visible = on;
      shown = null;
    }
    if (opened !== opening) {
      opened = opening;
      shown = [slashes.mesh, air.mesh, lens.mesh, water.mesh, cover.mesh].map((m) => [m, m.visible] as [THREE.Object3D, boolean]);
      for (const [m] of shown) m.visible = true;
    }
    last.step = s.step;
    const more = spent[4];
    lap(4);
    spent[4] += more;
    endAt = performance.now();
  };
  let warm = false, gone = false, jumps = 0;
  const opened3: { [part: string]: number } = {}, slow3: string[] = [];
  // the first pictures, still behind the curtain, show one of everything: shaders and buffers are made then and not in a fight
  let opening = 0, opened = 0;
  let shown: [THREE.Object3D, boolean][] | null = null;
  const sorts: string[] = [];
  const models: THREE.Mesh[] = [];
  const openWith = () => {
    const p = me();
    const at = new THREE.Object3D();
    at.position.set(X(p.x), heightAt(p.x, p.y), Z(p.y));
    at.updateMatrixWorld();
    for (const name of sorts) { const b = spare.get(name)?.[0]; if (b && herd.room()) herd.putLive(name, b, at, 0, 0, new THREE.Vector4(), true); }
    for (const m of models) {
      if (opening === 3) (m.castShadow = m.receiveShadow = true), m.position.copy(at.position), scene.add(m), m.updateMatrixWorld();
      if (opening === 1) scene.remove(m);
    }
    marks.put(MARK.disc, at.position.x, at.position.z, 1, 0, 0.5, 0, 0, 0, 0.01);
    bars.put(at.position.x, at.position.y, at.position.z, 1, 1, 1, 1, 0, 0);
    lit.set(-1, { x: p.x, y: p.y, high: 0.1, half: 0.1, on: 0.02 });
    if (opening === 1) for (const name of sorts) { const b = spare.get(name)?.[0]; if (b) herd.drop(b); }
    opening--;
  };
  let newest: Promise<boolean> = Promise.resolve(false);
  const open = async (told?: (done: number) => void): Promise<boolean> => {
    const mine = ++jumps;
    /** another one has taken its place: whoever waits for this one waits for that one */
    const over = () => (gone ? false : newest);
    const p = me();
    let from = performance.now(), since = from;
    for (const k in opened3) delete opened3[k];
    /** the shares of the parts, about as long as they take on a phone */
    const shares = { land: 0.22, plants: 0.06, animals: 0.12, shaders: 0.25, things: 0.25, hides: 0.04, picture: 0.06 };
    let base = 0;
    const say = (name: keyof typeof shares, part: number) => told?.(base + shares[name] * limit(part, 0, 1));
    const part = (name: keyof typeof shares) => {
      const t = performance.now();
      opened3[name] = Math.round(t - from);
      from = t;
      base += shares[name];
      told?.(base);
    };
    const rest = async (always = false) => {
      if (!always && performance.now() - since < PIECE) return;
      const long = performance.now() - since;
      opened3.longest = Math.max(opened3.longest ?? 0, Math.round(long));
      // (after a long piece a picture has to come in between, or the bar stands still for two of them)
      await new Promise<void>((next) => setTimeout(next, long > 60 ? 20 : 0));
      const now = performance.now();
      opened3.waits = Math.round((opened3.waits ?? 0) + now - since - long);
      since = now;
      // the hides come meanwhile
      feeder?.push(8);
    };
    const more = () => performance.now() - since < PIECE;
    const off = () => gone || mine !== jumps;
    ready = false;
    rebase();
    eye.x = p.x * M;
    eye.z = p.y * M;
    mood.z = -1;
    eye.y = heightAt(p.x, p.y);
    going.set(0, 0);
    aim();
    // the land that is in the picture; what lies around it comes in the first seconds
    const box = around2(5 + eye.far * 0.1);
    const mx = (box.x0 + box.x1) / 2, my = (box.y0 + box.y1) / 2;
    const r = Math.ceil(Math.max(box.x1 - box.x0, box.y1 - box.y0) / 2);
    const [cx, cy, n] = [Math.floor(mx / 16), Math.floor(my / 16), Math.ceil(r / 16)];
    /** how much of it isn't there yet */
    const missing = (has: (x: number, y: number) => boolean) => { let k = 0; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (!has(cx + i, cy + j)) k++; return k; };
    const lack = () => missing(land.ready) + missing((x, y) => maps.ready(x * 16, y * 16));
    const all = Math.max(1, lack());
    while (land.prepare(mx, my, r, more) || maps.near(mx, my, r, null, more)) {
      say('land', 1 - lack() / all);
      await rest(true);
      if (off()) return over();
    }
    maps.send();
    part('land');
    const count = things.lacking(box) || 1;
    while (things.near(box, more)) {
      say('plants', 1 - things.lacking(box) / count);
      await rest(true);
      if (off()) return over();
    }
    growing = true;
    part('plants');
    // bodies: of those that live here, and one of each other sort that wants a shader of its own
    const z = Math.max(0, w.zoneAt(p.x, p.y));
    const kinds = [...new Set(w.theme.herds[z].map((h) => h.beast))];
    const first = !warm;
    const extra = first ? look.sorts ?? [] : [];
    let k = 0;
    for (const kind of new Set([...kinds, ...extra])) {
      const name = `${kind} 0 0`;
      if (!herd.ready(name) && !spare.get(name)?.length) {
        // what is thought over in pieces elsewhere is done in pieces here too
        const job = look.prepare?.(kind);
        if (job) for (;;) { if (job.next().done) break; await rest(); if (off()) return over(); }
        spare.set(name, [look.body(kind, 0, false)]);
      }
      say('animals', ++k / (kinds.length + extra.length));
      await rest();
      if (off()) return over();
    }
    if (first) {
      for (const kind of extra) sorts.push(`${kind} 0 0`);
      // what stands in camps and at places
      const seen = new Set<string>();
      for (const make of look.warm ?? []) make().traverse((q) => {
        const m = (q as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m && !seen.has(`${m.side} ${m.vertexColors}`)) seen.add(`${m.side} ${m.vertexColors}`), models.push(new THREE.Mesh((q as THREE.Mesh).geometry, m));
      });
    }
    part('animals');
    // shaders take a moment, on some devices a long one: now, one after the other, and not when the first animal comes
    frameOne(0);
    await rest();
    if (off()) return over();
    const todo: THREE.Object3D[] = [];
    for (const kind of kinds) { const body = spare.get(`${kind} 0 0`)?.[0]; const mesh = body && !herd.ready(`${kind} 0 0`) && herd.warm(`${kind} 0 0`, body); if (mesh) todo.push(mesh); }
    if (first) {
      const known = new Set<unknown>();
      scene.traverse((q) => { const m = (q as THREE.Mesh).material; if (m && !known.has(m)) known.add(m), todo.push(q); });
    }
    k = 0;
    for (const q of todo) {
      // (only itself, not what hangs on it)
      const { children } = q;
      q.children = [];
      try {
        renderer.compile(q, camera, scene);
        // the card may put it off until the answer is needed
        for (const m of [(q as THREE.Mesh).material].flat()) (renderer.properties.get(m) as any).currentProgram?.getUniforms();
      } finally { q.children = children; }
      say('shaders', ++k / todo.length);
      await rest();
      if (off()) return over();
    }
    part('shaders');
    opened3.made = renderer.info.programs!.length;
    // the first pictures, still behind the curtain, show one of everything
    eye.y = heightAt(p.x, p.y);
    if (first) opening = 3;
    warm = ready = true;
    // one thing after the other: each brings its shaders for the picture and for its shadow, and all at once would be a long halt
    const single = async () => {
      const leaves: THREE.Object3D[] = [];
      scene.traverseVisible((q) => { if ((q as THREE.Mesh).material) leaves.push(q); });
      const shapes3 = leaves.filter((q) => (q as THREE.Mesh).geometry);
      for (const q of shapes3) q.visible = false;
      for (const [i, q] of shapes3.entries()) {
        q.visible = true;
        const t = performance.now();
        renderer.shadowMap.needsUpdate = true;
        renderer.render(scene, camera);
        q.visible = false;
        if (performance.now() - t > 40) slow3.push(`${q.name || (q as any).type}/${((q as THREE.Mesh).material as THREE.Material).name || ((q as THREE.Mesh).material as THREE.Material).type} ${Math.round(performance.now() - t)}`);
        say('things', (i + 1) / shapes3.length);
        await rest();
        if (off()) break;
      }
      for (const q of shapes3) q.visible = true;
    };
    if (first) frameOne(1 / 60), await single();
    if (off()) return over();
    part('things');
    // the hides have come meanwhile, or nearly
    await feeder?.all((v) => say('hides', v), off);
    since = performance.now();
    if (off()) return over();
    part('hides');
    const pictures3 = first ? 3 : 1;
    for (let i = 0; i < pictures3; i++) {
      frameOne(1 / 60);
      // the shadow is drawn at least once with the new land
      renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
      say('picture', (i + 1) / pictures3);
      await rest(true);
      if (off()) return over();
    }
    part('picture');
    opened3.programs = renderer.info.programs!.length;
    return true;
  };
  const api = {
    renderer, scene, camera, sparks, marks,
    resize: (width: number, height: number) => {
      eye.width = width;
      eye.height = height;
      eye.aspect = camera.aspect = width / height;
      renderer.setSize(width, height, false);
      eye.far = wantFar();
    },
    frame: frameOne, spent,
    /** a fixed time for each picture (0: it stands still); nothing: the real time */
    pace: (seconds?: number) => void (pace = seconds),
    shake: jolt,
    level: () => level,
    /** 0 (the finest) to 8: what it has come to by the time that pictures take */
    grade: () => grade,
    /** is it one of the pictures that are left out for an even beat? */
    rest: (now: number) => {
      if (beat.on && now - beat.last < 1000 / 30 - 5) return true;
      beat.last = now;
      return false;
    },
    even: () => beat.on,
    setGrade,
    look,
    /** for tests: is the land itself drawn as it should be */
    landProbe: () => {
      const was = scene.children.map((q) => [q, q.visible] as const);
      const p = me();
      return landProbe(renderer, () => {
        for (const [q] of was) q.visible = q === ground.mesh || (q as THREE.Light).isLight;
        renderer.shadowMap.needsUpdate = false;
        renderer.render(scene, camera);
        for (const [q, v] of was) q.visible = v;
      }, api.toView, p.x, p.y, TILE, eye.width, eye.height);
    },
    /** for tests: how bright this picture is, and how well one sees hunter and animals in it */
    probe: () => {
      const was = pace;
      pace = 0;
      const all = probe(renderer, (without) => {
        tune.people = without !== 'hunter';
        tune.animals = without !== 'animals';
        frameOne(0);
        // a body's shadow isn't the body
        renderer.shadowMap.needsUpdate = false;
        renderer.render(scene, camera);
      });
      pace = was;
      return all;
    },
    tune,
    watch: (f?: typeof watch) => void (watch = f),
    /** starts to note late pictures, and gives those since then */
    /** shaders that were made in the middle of the game: there should be none */
    madeLate, pinned,
    late: () => { const l = slowest ?? []; slowest = []; return l; },
    /** closer (above 1) or farther, by fingers or a wheel */
    zoom: (by: number) => {
      eye.zoom = limit(eye.zoom / by, 0.26, 2.6);
      touched = clock;
    },
    zoomed: () => eye.zoom,
    setZoom: (v: number) => void ((eye.zoom = limit(v, 0.26, 2.6)), (eye.far = wantFar())),
    /** a point of the land in the picture's own coordinates (metres) */
    toWorld: (x: number, y: number) => ({ x: X(x), y: heightAt(x, y), z: Z(y) }),
    /** where a point of the land is in the view, z: metres above it */
    toView: (x: number, y: number, z = 0) => {
      const q = spot3.set(X(x), heightAt(x, y) + z, Z(y)).project(camera);
      return { x: (q.x * 0.5 + 0.5) * eye.width, y: (0.5 - q.y * 0.5) * eye.height };
    },
    /**
     * Makes everything around the player and draws the first pictures, in pieces of some hundredths of a second: between them a page can
     * move its bar. told: how much of it is done, 0 to 1, it only grows. False: the view has gone meanwhile, or jumps somewhere else.
     * No picture of the view is needed until then (running of ThreeView).
     */
    jump: (told?: (done: number) => void): Promise<boolean> => (newest = open(told)),
    /** how long the parts of the last jump took, and the longest piece (ms) */
    opened: opened3, openedLate: slow3,
    tick: (events: readonly Happening[]) => {
      for (const e of events) tell(e);
      for (const p of s.players) {
        const moved = distance(p.x - p.px, p.y - p.py);
        if (p.act === 'roll' && p.t % 2 === 0) sparks.spark('soft', { x: X(p.x), y: heightAt(p.x, p.y) + 0.8, z: Z(p.y), size: 0.7, end: 0.3, time: 0.26, color: 0x7fd0ff, alpha: 0.35 });
        if (!people[0].body.landed && moved > 2 && s.step % 8 === 0) sparks.spark(`puff${s.step % 4}`, { x: X(p.x), y: heightAt(p.x, p.y) + 0.1, z: Z(p.y), vy: 0.3, size: 0.12, end: 0.45, time: 0.5, color: 0xa8967c, alpha: 0.28, glow: 0 });
      }
    },
    /** numbers for tests */
    herd, spare,
    /** MB on the graphics card, about: pictures of the land and plants, hides, loops, shadow and the picture itself */
    memory: () => {
      const { width, height } = renderer.domElement as { width: number; height: number };
      const flat = (t: any) => { const { width: a = 0, height: b = 0, depth = 1 } = t?.image ?? {}; return (a * b * Math.max(1, depth) * 16) / 3; };
      const land = [u.groundColor, u.groundDetail, u.leavesColor, u.leavesDetail].reduce((n, q) => n + flat(q.value), flat(effects));
      const list = [land, feeder?.bytes() ?? 0, herd.bytes(), sun.shadow.mapSize.x ** 2 * 4, width * height * 4 * 9];
      return { all: Math.round(list.reduce((a, b) => a + b, 0) / 1048576), parts: list.map((v) => Math.round(v / 1048576)).join('/') };
    },
    count: () => ({ things: things.count(), bodies: herd.count(), kinds: herd.batches(), live: [...actors.values()].filter((a) => a.body).length }),
    load, maps, cover,
    /** all grass at once as it should be, and not little by little */
    regrow: () => void ((growing = true), (thin = -1)),
    /** for tests: what is in the picture and isn't drawn: pieces of land, things, places without their grass */
    lacks: () => [...things.lacks(seen, eye.y, origin.x, origin.y, s.gone), cover.lacks(seen, eye.y, origin.x, origin.y)] as [number, number, number],
    settle: () => { eye.far = wantFar(); },
    dispose: () => {
      gone = true;
      // shapes and materials that are shared by all views would keep this one alive: three.js notes on them who has to be told
      const free = (o: THREE.Object3D) => o.traverse((q: any) => {
        q.geometry?.dispose();
        for (const m of [q.material, q.customDepthMaterial].flat()) if (m) { for (const k in m) if (m[k]?.isTexture) m[k].dispose(); m.dispose(); }
      });
      for (const a of actors.values()) if (a.body) free(a.body.object);
      for (const l of spare.values()) for (const b of l) free(b.object);
      for (const a of people) free(a.body.object);
      for (const m of models) free(m);
      free(scene);
      for (const a of actors.values()) a.body?.dispose();
      for (const l of spare.values()) for (const b of l) b.dispose();
      for (const a of people) a.body.dispose();
      herd.dispose();
      feeder?.dispose();
      things.dispose();
      maps.dispose();
      for (const t of [u.groundColor.value, u.groundDetail.value, u.leavesColor.value, u.leavesDetail.value, effects]) t?.dispose();
    },
  };
  return api;
};
export type Scene3 = ReturnType<typeof createScene3>;
void CHUNK;
void propKey;
