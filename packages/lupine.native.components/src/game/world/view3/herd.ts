import * as THREE from 'three';
import type { Body } from './look';
import { patch } from './shaders';

// Bodies with bones, many at once. All of a kind are one call, whatever each of them does: the graphics card reads the bones from
// a picture. Two sorts of poses are in there: of the few that fight, move by move as their body makes them (`live`), and of
// all the others taken from loops that were recorded once from the same body (`clips`): those cost some numbers a picture.

/** three texels a bone (the rows of its matrix), each pose is a row of the picture */
const BONES = 64;
const B = 12;
const ROWS = 24;
/** matrix, pose, the pose before, light of a hit */
const F = 24;
const STEP = 1 / 20;
/** the layer of what only throws shadows */
export const SHADE = 5;
export interface Clip {
  /** first row, how many, how long */
  from: number;
  n: number;
  seconds: number;
  /** metres a second over the ground; below 0: it is done once, phase 0 to 1 */
  speed: number;
  /** metres over the ground in one turn */
  metres: number;
  /** when a foot comes down (0 to 1), and where: to the side and ahead, in metres */
  steps: { at: number; x: number; z: number }[];
}
export type Loop = 'idle' | 'walk' | 'trot' | 'run' | 'eat' | 'sleep' | 'warn' | 'attack' | 'attack2' | 'roar' | 'hurt' | 'fall' | 'sniff' | 'look' | 'shake' | 'startle' | 'shoveL' | 'shoveR';
const LOOPS: Loop[] = ['idle', 'walk', 'run', 'warn', 'eat', 'sleep'];
/** those that are done once: phase 0 to 1 */
const ONCE: Loop[] = ['attack', 'attack2', 'hurt', 'fall', 'roar', 'sniff', 'look', 'shake', 'startle', 'shoveL', 'shoveR'];
interface Rig {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  bones: number;
  /** brings the bones up to date and writes them into a row */
  write: (to: Float32Array, at: number) => void;
}
interface Batch { mesh: THREE.Mesh; geometry: THREE.InstancedBufferGeometry; source: THREE.BufferGeometry; data: Float32Array; buffer: THREE.InstancedInterleavedBuffer; n: number; shade: boolean; most: number; idle: number }
interface Kind { clips: Partial<Record<Loop, Clip>>; poses: { value: THREE.DataTexture }; near: Rig; far: THREE.BufferGeometry; done: boolean; body: Body; pace?: { walk: number; trot?: number; run: number }; nearBatch?: Batch; farBatch?: Batch; shadeBatch?: Batch }

const POSES = `
attribute vec4 rowA; attribute vec4 rowB; attribute vec4 rowC; attribute vec4 pose; attribute vec4 past;
uniform highp sampler2D poses; uniform highp sampler2D livePoses;
mat3x4 boneAt(float row, float bone) {
  int x = int(bone + .5) * 3;
  if (row < 0.) { int y = int(-row - .5); return mat3x4(texelFetch(livePoses, ivec2(x, y), 0), texelFetch(livePoses, ivec2(x + 1, y), 0), texelFetch(livePoses, ivec2(x + 2, y), 0)); }
  int y = int(row + .5); return mat3x4(texelFetch(poses, ivec2(x, y), 0), texelFetch(poses, ivec2(x + 1, y), 0), texelFetch(poses, ivec2(x + 2, y), 0));
}
mat3x4 poseAt(float row) {
  mat3x4 m = boneAt(row, skinIndex.x) * skinWeight.x;
  if (skinWeight.y > 0.) m += boneAt(row, skinIndex.y) * skinWeight.y;
  if (skinWeight.z > 0.) m += boneAt(row, skinIndex.z) * skinWeight.z;
  if (skinWeight.w > 0.) m += boneAt(row, skinIndex.w) * skinWeight.w;
  return m;
}
mat3x4 inPlace(mat3x4 m) {
  return mat3x4(rowA.x * m[0] + rowA.y * m[1] + rowA.z * m[2] + vec4(0., 0., 0., rowA.w), rowB.x * m[0] + rowB.y * m[1] + rowB.z * m[2] + vec4(0., 0., 0., rowB.w), rowC.x * m[0] + rowC.y * m[1] + rowC.z * m[2] + vec4(0., 0., 0., rowC.w));
}`;
const BASE = `
mat3x4 bent = poseAt(pose.x);
if (pose.z > 0.) bent = bent * (1. - pose.z) + poseAt(pose.y) * pose.z;
// live ones stand in the world already
if (pose.x >= 0.) bent = inPlace(bent);
if (past.y > 0.) { mat3x4 old = poseAt(past.x); if (past.x >= 0.) old = inPlace(old); bent = bent * (1. - past.y) + old * past.y; }
mat3 skinMatrix = mat3(bent[0].x, bent[1].x, bent[2].x, bent[0].y, bent[1].y, bent[2].y, bent[0].z, bent[1].z, bent[2].z);`;

/** what a body is made of: a mesh with a skeleton, or some stiff meshes, each of them a bone then */
const rigOf = (body: Body): Rig => {
  const skins: THREE.SkinnedMesh[] = [];
  const stiff: THREE.Mesh[] = [];
  body.object.traverse((o: any) => o.isMesh && (o.isSkinnedMesh ? skins : stiff).push(o));
  if (skins.length) {
    const m = skins[0];
    const bones = m.skeleton.bones.length;
    if (bones > BONES) throw new Error(`herd: more than ${BONES} bones`);
    return {
      get geometry() { return m.geometry; }, material: m.material as THREE.MeshStandardMaterial, bones,
      write: (to, at) => {
        body.object.updateMatrixWorld(true);
        m.skeleton.update();
        to.set(m.skeleton.boneMatrices as Float32Array, at);
      },
    };
  }
  let n = 0, k = 0;
  for (const m of stiff) (n += m.geometry.attributes.position.count), (k += m.geometry.index!.count);
  const p = new Float32Array(n * 3), r = new Float32Array(n * 3), bone = new Uint8Array(n * 4), weight = new Uint8Array(n * 4), index = new Uint16Array(k);
  (n = 0), (k = 0);
  stiff.forEach((m, q) => {
    const g = m.geometry;
    p.set(g.attributes.position.array, n * 3);
    r.set(g.attributes.normal.array, n * 3);
    for (let i = 0; i < g.index!.count; i++) index[k++] = g.index!.array[i] + n;
    for (let i = 0; i < g.attributes.position.count; i++, n++) (bone[n * 4] = q), (weight[n * 4] = 255);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(p, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(r, 3));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(bone, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return {
    geometry, material: stiff[0].material as THREE.MeshStandardMaterial, bones: stiff.length,
    write: (to, at) => {
      body.object.updateMatrixWorld(true);
      stiff.forEach((m, i) => to.set(m.matrixWorld.elements, at + i * 16));
    },
  };
};
/** matrices of four columns become three rows */
const pack = (from: Float32Array, to: Float32Array, at: number, bones: number) => {
  for (let i = 0; i < bones; i++) {
    const p = i * 16, q = at + i * B;
    (to[q] = from[p]), (to[q + 1] = from[p + 4]), (to[q + 2] = from[p + 8]), (to[q + 3] = from[p + 12]);
    (to[q + 4] = from[p + 1]), (to[q + 5] = from[p + 5]), (to[q + 6] = from[p + 9]), (to[q + 7] = from[p + 13]);
    (to[q + 8] = from[p + 2]), (to[q + 9] = from[p + 6]), (to[q + 10] = from[p + 10]), (to[q + 11] = from[p + 14]);
  }
};
const picture = (data: Float32Array, wide: number, rows: number) => {
  const t = new THREE.DataTexture(data, wide, rows, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
};

/** hit: the uniform (vec4: a color and how much) by which a body's own shader lights up; it becomes one of each animal */
export const createHerd = (hit = '') => {
  const root = new THREE.Group();
  root.matrixAutoUpdate = false;
  const live = new Float32Array(BONES * B * ROWS);
  const columns = new Float32Array(BONES * 16);
  const livePoses = { value: picture(live, BONES * 3, ROWS) };
  const kinds = new Map<string, Kind>();
  const batches = new Map<string, Batch>();
  const rigs = new WeakMap<Body, { rig: Rig; row: number }>();
  const free = Array.from({ length: ROWS }, (_, i) => ROWS - 1 - i);

  const skinned = (m: THREE.MeshStandardMaterial, poses: { value: THREE.DataTexture }) => {
    const own = m.clone();
    const known = !!hit && 'map' in m && !!m.map;
    own.defines = { ...m.defines, USE_SKINNING: '', BODY: '' };
    own.onBeforeCompile = (s: any, r) => {
      m.onBeforeCompile(s, r);
      Object.assign(s.uniforms, { poses, livePoses });
      patch(s, 'vertexShader', [
        ['#include <common>', '#include <common>\nattribute vec4 struck; varying vec4 vStruck; varying float vLift;'],
        ['#include <skinning_pars_vertex>', POSES],
        ['#include <skinbase_vertex>', `vStruck = struck; vLift = past.z;${BASE}`],
        ['#include <skinnormal_vertex>', 'objectNormal = skinMatrix * objectNormal;'],
        ['#include <skinning_vertex>', 'transformed = vec4(transformed, 1.) * bent;'],
      ]);
      // whoever one plays is never lost in the dark: some light of his own
      patch(s, 'fragmentShader', [['#include <common>', '#include <common>\nvarying float vLift;'], ['#include <lights_fragment_end>', '#include <lights_fragment_end>\nif (vLift > 0.) reflectedLight.indirectDiffuse += (diffuseColor.rgb * .9 + .02) * vLift * (.55 + .45 * normal.y) * vec3(1.06, 1., .9) + vec3(.42, .62, .62) * pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.) * vLift * .8;']]);
      if (known) s.fragmentShader = s.fragmentShader.replace(`uniform vec4 ${hit};`, `varying vec4 vStruck;\n#define ${hit} vStruck`);
      else patch(s, 'fragmentShader', [['#include <common>', '#include <common>\nvarying vec4 vStruck;'], ['#include <emissivemap_fragment>', 'totalEmissiveRadiance += vStruck.rgb * vStruck.a * pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.) * 2.;']]);
    };
    own.customProgramCacheKey = () => `herd ${known ? 'skin' : 'plain'}`;
    return own;
  };
  const shadowOf = (poses: { value: THREE.DataTexture }) => {
    const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    d.defines = { USE_SKINNING: '' };
    d.onBeforeCompile = (s: any) => {
      Object.assign(s.uniforms, { poses, livePoses });
      patch(s, 'vertexShader', [['#include <skinning_pars_vertex>', POSES], ['#include <skinbase_vertex>', BASE], ['#include <skinning_vertex>', 'transformed = vec4(transformed, 1.) * bent;']]);
    };
    d.customProgramCacheKey = () => 'herd shadow';
    return d;
  };
  const warmed = new Set<string>();
  const looks = new Map<string, { material: THREE.Material; depth: THREE.Material }>();
  const batchOf = (name: string, source: THREE.BufferGeometry, k: Kind, shadow: boolean, shade = false): Batch => {
    const id = `${name}|${source.uuid}|${shadow}${shade}`;
    let b = batches.get(id);
    if (b) return b;
    const l = looks.get(name) ?? looks.set(name, { material: skinned(k.near.material, k.poses), depth: shadowOf(k.poses) }).get(name)!;
    const geometry = new THREE.InstancedBufferGeometry();
    for (const a in source.attributes) geometry.setAttribute(a, source.attributes[a]);
    geometry.setIndex(source.index);
    const mesh = new THREE.Mesh(geometry, l.material);
    mesh.customDepthMaterial = l.depth;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    // seen by the sun only
    if (shade) mesh.layers.set(SHADE);
    mesh.frustumCulled = mesh.matrixAutoUpdate = false;
    root.add(mesh);
    b = { mesh, geometry, source, data: null!, buffer: null!, n: 0, shade, most: 0, idle: 0 };
    batches.set(id, b);
    news.push(`batch ${id}`);
    return b;
  };
  const room = (b: Batch) => {
    if (b.n < b.most) return;
    const old = b.data;
    b.most = Math.max(4, b.most * 2);
    b.data = new Float32Array(b.most * F);
    if (old) b.data.set(old);
    b.buffer = new THREE.InstancedInterleavedBuffer(b.data, F, 1);
    b.buffer.setUsage(THREE.DynamicDrawUsage);
    ['rowA', 'rowB', 'rowC', 'pose', 'past', 'struck'].forEach((a, i) => b.geometry.setAttribute(a, new THREE.InterleavedBufferAttribute(b.buffer, 4, i * 4)));
  };

  // ---- loops, recorded a bit in each picture
  const jobs: { name: string; run: Generator<void> }[] = [];
  function* record(name: string, make: () => Body, speeds: { walk: number; run: number }, before?: Generator<void>): Generator<void> {
    if (before) yield* before;
    const body = make();
    yield;
    const near = rigOf(body);
    const size = near.bones * 16;
    const first = near.geometry;
    (body as any).far?.(true);
    const far = near.geometry;
    (body as any).far?.(false);
    const rows: Float32Array[] = [];
    const k: Kind = { clips: {}, poses: { value: null! }, near: { ...near, geometry: first }, far, done: false, body };
    const MOST = 46, LEAD = 8;
    const obj = body.object;
    const pace: { walk: number; trot?: number; run: number } = body.pace ?? speeds;
    k.pace = pace;
    for (const loop of pace.trot ? [...LOOPS, 'trot' as const] : LOOPS) {
      const speed = loop === 'walk' || loop === 'run' || loop === 'trot' ? pace[loop]! : 0;
      const l: Float32Array[] = [];
      let z = 0;
      obj.position.set(0, 0, 0);
      obj.rotation.set(0, 0, 0);
      const turn = body.loop?.(loop, speed);
      if (turn) {
        // it says itself how long a turn is: exactly that, after two turns to find its step
        const steps: Clip['steps'] = [];
        const n = turn.frames;
        for (let i = -2 * n; i < n; i++) {
          obj.position.z = z += turn.metres / n;
          body.update(turn.seconds / n, 0, speed);
          if (i >= 0) {
            const p = new Float32Array(size);
            near.write(p, 0);
            for (let b = 0; b < size; b += 16) p[b + 14] -= z;
            rows.push(p);
            const { landed } = body;
            for (let q = 0; q < (speed || loop === 'warn' ? landed?.n ?? 0 : 0); q++) steps.push({ at: i / n, x: landed!.at[q].x, z: landed!.at[q].z - z });
          }
          yield;
        }
        k.clips[loop] = { from: rows.length - n, n, seconds: turn.seconds, speed, metres: turn.metres, steps };
        continue;
      }
      body.play(speed ? 'idle' : loop, { speed: 1 });
      // for some time it only finds its step
      for (let i = -14; i < MOST + LEAD; i++) {
        z += speed * STEP;
        obj.position.z = z;
        body.update(STEP, 0, speed);
        if (i >= 0) {
          const p = new Float32Array(size);
          near.write(p, 0);
          for (let b = 0; b < size; b += 16) p[b + 14] -= z;
          l.push(p);
        }
        yield;
      }
      // where it is again as it was
      let n = 20, least = 1e9;
      for (let t = 8; t < MOST - 4; t++) {
        let e = 0;
        for (const q of [0, 3]) { const a = l[LEAD + q], b = l[LEAD + q + t]; for (let i = 0; i < size; i += 16) for (const c of [0, 1, 2, 5, 6, 10]) e += (a[i + c] - b[i + c]) ** 2; }
        if (e < least * 0.92) (least = e), (n = t);
      }
      const soft = Math.min(LEAD, n >> 1);
      const c: Clip = { from: rows.length, n, seconds: n * STEP, speed, metres: n * STEP * speed, steps: speed ? [{ at: 0.1, x: 0, z: 0 }, { at: 0.6, x: 0, z: 0 }] : [] };
      for (let i = 0; i < n; i++) {
        const p = l[LEAD + i];
        const f = (i - (n - soft)) / soft;
        // the end goes over into what was before the beginning
        if (f > 0) { const q = l[LEAD + i - n]; if (q) for (let e = 0; e < size; e++) p[e] += (q[e] - p[e]) * f; }
        rows.push(p);
      }
      k.clips[loop] = c;
      yield;
    }
    for (const once of ONCE) {
      obj.position.set(0, 0, 0);
      body.play('idle', { speed: 1 });
      for (let i = 0; i < 8; i++) body.update(STEP, 0, 0);
      const N = once === 'fall' ? 20 : 24;
      body.play(once, { seconds: 1 });
      k.clips[once] = { from: rows.length, n: N, seconds: body.lasts?.(once) || 1, speed: -1, metres: 0, steps: [] };
      for (let i = 0; i < N; i++) {
        const p = new Float32Array(size);
        near.write(p, 0);
        rows.push(p);
        body.update(1 / (N - 1), 0, 0);
        yield;
      }
    }
    const data = new Float32Array(near.bones * B * rows.length);
    for (let i = 0; i < rows.length; i++) {
      pack(rows[i], data, i * near.bones * B, near.bones);
      if (i % 40 === 39) yield;
    }
    k.poses.value = picture(data, near.bones * 3, rows.length);
    news.push(`kind ${name}`);
    k.done = true;
    kinds.set(name, k);
  }
  const placed = (d: Float32Array, at: number, o: THREE.Object3D) => {
    o.updateMatrix();
    const e = o.matrix.elements;
    (d[at] = e[0]), (d[at + 1] = e[4]), (d[at + 2] = e[8]), (d[at + 3] = e[12]);
    (d[at + 4] = e[1]), (d[at + 5] = e[5]), (d[at + 6] = e[9]), (d[at + 7] = e[13]);
    (d[at + 8] = e[2]), (d[at + 9] = e[6]), (d[at + 10] = e[10]), (d[at + 11] = e[14]);
  };
  /** what was made since somebody looked: batches, kinds */
  const news: string[] = [];
  let sun = true;
  const herd = {
    root, news,
    /** its loops are known */
    clip: (name: string, loop: Loop) => { const k = kinds.get(name); return k?.clips[loop] ?? k?.clips.idle; },
    /** the speeds at which its loops go */
    pace: (name: string) => kinds.get(name)?.pace,
    /** there is room for one more that moves by itself */
    room: () => free.length > 0,
    ready: (name: string) => !!kinds.get(name)?.done,
    learn: (name: string, make: () => Body, speeds: { walk: number; run: number }, before?: () => Generator<void>) => {
      if (kinds.has(name) || jobs.some((j) => j.name === name)) return;
      jobs.push({ name, run: record(name, make, speeds, before?.()) });
    },
    /** goes on with what has to be recorded, for so many ms */
    work: (ms: number) => {
      const t = performance.now();
      while (jobs.length) {
        if (jobs[0].run.next().done) jobs.shift();
        if (performance.now() - t >= ms) return true;
      }
      return false;
    },
    /** shadows: they are drawn in this picture */
    begin: (shadows = true) => {
      sun = shadows;
      for (const b of batches.values()) b.n = 0;
    },
    /** an animal by its loops: `phase` from 0 to 1; before: a row that it comes from, and how much of it is left */
    put: (name: string, x: number, y: number, z: number, turn: number, pitch: number, roll: number, clip: Loop, phase: number, before: number, left: number, far: boolean, light: THREE.Vector4, lift = 0): number => {
      const k = kinds.get(name)!;
      const c = k.clips[clip] ?? k.clips.idle!;
      // near: the fine shape is seen, the plain one throws the shadow. Far: no shadow
      const b = far ? (k.farBatch ??= batchOf(name, k.far, k, false)) : (k.nearBatch ??= batchOf(name, k.near.geometry, k, false));
      room(b);
      const d = b.data;
      const at = b.n++ * F;
      // turn, then pitch, then roll: written out, for this runs for every animal in every picture
      const cy = Math.cos(turn), sy = Math.sin(turn), cx = Math.cos(pitch), sx = Math.sin(pitch);
      let m0 = cy, m1 = sy * sx, m4 = 0, m5 = cx, m8 = -sy, m9 = cy * sx;
      if (roll) {
        const cz = Math.cos(roll), sz = Math.sin(roll);
        const a0 = m0, a4 = m4, a8 = m8;
        (m0 = cz * a0 + sz * m1), (m4 = cz * a4 + sz * m5), (m8 = cz * a8 + sz * m9);
        (m1 = cz * m1 - sz * a0), (m5 = cz * m5 - sz * a4), (m9 = cz * m9 - sz * a8);
      }
      (d[at] = m0), (d[at + 1] = m1), (d[at + 2] = sy * cx), (d[at + 3] = x);
      (d[at + 4] = m4), (d[at + 5] = m5), (d[at + 6] = -sx), (d[at + 7] = y);
      (d[at + 8] = m8), (d[at + 9] = m9), (d[at + 10] = cy * cx), (d[at + 11] = z);
      let i: number, next: number, f: number;
      if (c.speed < 0) (f = phase * (c.n - 1)), (i = Math.min(c.n - 1, Math.floor(f))), (next = Math.min(c.n - 1, i + 1));
      else (f = phase * c.n), (i = Math.floor(f) % c.n), (next = (i + 1) % c.n);
      (d[at + 12] = c.from + i), (d[at + 13] = c.from + next), (d[at + 14] = f - Math.floor(f));
      (d[at + 16] = before), (d[at + 17] = left), (d[at + 18] = lift);
      (d[at + 20] = light.x), (d[at + 21] = light.y), (d[at + 22] = light.z), (d[at + 23] = light.w);
      if (!far && sun) {
        const q = (k.shadeBatch ??= batchOf(name, k.far, k, true, true));
        room(q);
        const e = q.data;
        for (let v = q.n++ * F, o = at; o < at + 18; ) e[v++] = d[o++];
      }
      return c.from + i;
    },
    /** a body that moves by itself; gives its row */
    putLive: (name: string, body: Body, o: THREE.Object3D, before: number, left: number, light: THREE.Vector4, moved: boolean, lift = 0): number => {
      let r = rigs.get(body);
      if (!r) {
        if (!free.length) return 0;
        rigs.set(body, (r = { rig: rigOf(body), row: free.pop()! }));
        moved = true;
      }
      const row = -1 - r.row;
      if (moved) body.object.position.copy(o.position), body.object.quaternion.copy(o.quaternion), r.rig.write(columns, 0), pack(columns, live, r.row * BONES * B, r.rig.bones), (livePoses.value.needsUpdate = true);
      // one that isn't recorded has no loops, only its material
      const k = kinds.get(name) ?? kinds.get(`? ${name}`) ?? kinds.set(`? ${name}`, { clips: {}, poses: livePoses, near: r.rig, far: r.rig.geometry, done: false, body }).get(`? ${name}`)!;
      const b = batchOf(kinds.get(name) ? name : `? ${name}`, r.rig.geometry, k, true);
      room(b);
      const d = b.data;
      const at = b.n++ * F;
      placed(d, at, o);
      (d[at + 12] = d[at + 13] = row), (d[at + 14] = 0);
      (d[at + 16] = before), (d[at + 17] = left), (d[at + 18] = lift);
      (d[at + 20] = light.x), (d[at + 21] = light.y), (d[at + 22] = light.z), (d[at + 23] = light.w);
      return row;
    },
    /** what a body needs of shaders: a mesh for renderer.compile, or nothing if they are there already */
    warm: (name: string, body: Body): THREE.Mesh | undefined => {
      const rig = rigOf(body);
      const id = `${!!rig.material.map} ${JSON.stringify(rig.material.defines)}`;
      if (warmed.has(id)) return undefined;
      warmed.add(id);
      const k = kinds.get(`? ${name}`) ?? kinds.set(`? ${name}`, { clips: {}, poses: livePoses, near: rig, far: rig.geometry, done: false, body }).get(`? ${name}`)!;
      const b = batchOf(`? ${name}`, rig.geometry, k, true);
      room(b);
      return b.mesh;
    },
    /** its row is free again */
    drop: (body: Body) => {
      const r = rigs.get(body);
      if (r) free.push(r.row), rigs.delete(body);
    },
    end: () => {
      for (const [id, b] of batches) {
        b.mesh.visible = b.n > 0;
        b.geometry.instanceCount = b.n;
        if (b.n) (b.idle = 0), b.buffer.clearUpdateRanges(), b.buffer.addUpdateRange(0, b.n * F), (b.buffer.needsUpdate = true);
        else if (++b.idle > 1200) {
          root.remove(b.mesh);
          batches.delete(id);
          for (const k of kinds.values()) { if (k.nearBatch === b) k.nearBatch = undefined; if (k.farBatch === b) k.farBatch = undefined; if (k.shadeBatch === b) k.shadeBatch = undefined; }
        }
      }
    },
    count: () => { let n = 0; for (const b of batches.values()) if (!b.shade) n += b.n; return n; },
    batches: () => batches.size,
    /** nobody of this kind is near any more: its loops and shapes go */
    forget: (name: string) => {
      const k = kinds.get(name);
      if (!k) return;
      for (const [id, b] of batches) if (id.startsWith(`${name}|`)) root.remove(b.mesh), b.geometry.dispose(), batches.delete(id);
      const l = looks.get(name);
      l?.material.dispose(), l?.depth.dispose();
      looks.delete(name);
      warmed.delete(name);
      k.poses.value.dispose();
      k.body.dispose();
      kinds.delete(name);
    },
    names: () => [...kinds.keys()],
    /** what the loops take on the graphics card */
    bytes: () => { let n = 0; for (const k of kinds.values()) n += (k.poses.value?.image.data as Float32Array | undefined)?.byteLength ?? 0; return n; },
    dispose: () => {
      for (const l of looks.values()) l.material.dispose(), l.depth.dispose();
      for (const k of kinds.values()) k.poses.value.dispose(), k.body.dispose();
    },
  };
  return herd;
};
export type Herd = ReturnType<typeof createHerd>;
