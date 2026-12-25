import * as THREE from 'three';
import { limit, spot } from '../maths';
import { CHUNK, Land, propKey, TILE } from '../land';
import { createChain, Link, LINK } from './chain';
import type { Decor, Look3, ThingLook } from './look';
import type { Maps } from './maps';
import type { Seen } from './seen';
import { CLOUDS, FINE_NOISE, halve, HEIGHT, LANTERN, LANTERN_COLOR, NOISE, patch, Shared, TILES, WIND } from './shaders';

// Trees, ferns, rocks and all that stands on the land: a call for each shape, however many there are. A shape's corners carry
// which picture they show, how far the wind moves them and how much light reaches them.

const readShapes = (look: Look3) => {
  const text = look.shapeData;
  const table = new Uint8Array(128);
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.split('').forEach((c, i) => (table[c.charCodeAt(0)] = i));
  const bytes = new Uint8Array(Math.ceil((text.length * 3) / 4 / 4) * 4 + 4);
  for (let i = 0, o = 0; i < text.length; i += 4) {
    const v = (table[text.charCodeAt(i)] << 18) | (table[text.charCodeAt(i + 1)] << 12) | (table[text.charCodeAt(i + 2)] << 6) | table[text.charCodeAt(i + 3)];
    bytes[o++] = v >> 16;
    bytes[o++] = v >> 8;
    bytes[o++] = v;
  }
  const pad = (n: number) => (n + 3) & ~3;
  const shapes = new Map<string, { corners: number; index: THREE.BufferAttribute; attributes: { [name: string]: THREE.BufferAttribute }; far: number; mid: number; round: number; wide: number }>();
  return (id: string) => {
    let s = shapes.get(id);
    if (s) return s;
    const [at, n, m, far] = look.shapes[id];
    const b = bytes.buffer;
    let o = at;
    const p = new Int16Array(b, o, n * 3);
    const nr = new Int8Array(b, (o += pad(n * 6)), n * 3);
    const uv = new Uint16Array(b, (o += pad(n * 3)), n * 2);
    const d = new Uint8Array(b, (o += pad(n * 4)), n * 4);
    const t = new Uint16Array(b, (o += pad(n * 4)), m);
    // four numbers each: cards don't like odd steps
    const p4 = new Int16Array(n * 4), n4 = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) (p4[i * 4 + c] = p[i * 3 + c]), (n4[i * 4 + c] = nr[i * 3 + c]);
    // the ball around it: its middle above the ground and its radius, for a size of 1
    let [high, out] = [0, 0];
    for (let i = 0; i < n; i++) (high = Math.max(high, p[i * 3 + 1])), (out = Math.max(out, Math.hypot(p[i * 3], p[i * 3 + 2])));
    const [mid, wide] = [(high / 65534) * far, (out / 32767) * far];
    s = { corners: n, wide, mid, round: Math.hypot(mid, wide), far, index: new THREE.BufferAttribute(t, 1), attributes: { position: new THREE.BufferAttribute(p4, 4, true), normal: new THREE.BufferAttribute(n4, 4, true), look: new THREE.BufferAttribute(uv, 2, true), kind: new THREE.BufferAttribute(d, 4, true) } };
    shapes.set(id, s);
    return s;
  };
};

const PLACE = `
attribute vec4 place; attribute vec4 more; attribute vec4 tone; attribute vec2 look; attribute vec4 kind;
varying vec2 vLook; varying vec4 vKind; varying vec4 vTone; varying vec3 vAt; varying vec3 vWay; varying float vShine;
vec3 turned(vec3 v) {
  float c = cos(more.x), s = sin(more.x); v.xz = vec2(c * v.x + s * v.z, c * v.z - s * v.x);
  float a = more.y; if (a != 0.) { float ca = cos(a), sa = sin(a); v.xy = vec2(ca * v.x + sa * v.y, ca * v.y - sa * v.x); }
  return v;
}`;
/** tiles */
export interface Box { x0: number; y0: number; x1: number; y1: number }
/** those that are drawn with one material */
export const createThings = (u: Shared, land: Land, maps: Maps, look: Look3) => {
  const shapeOf = readShapes(look);
  const vertex: [string, string][] = [
    ['#include <common>', `#include <common>\n${PLACE}\n${WIND}\nuniform vec2 origin; varying float vCloud; varying float vLamp; ${NOISE} ${CLOUDS} ${LANTERN}`],
    ['#include <begin_vertex>', `
      vec3 transformed = turned(position.xyz * place.w);
      transformed += windAt(transformed + place.xyz, kind.y * (1. + more.z * 5.)) * min(1.6, .35 + transformed.y * .25) + vec3(sin(clock * 34.) * more.z * .09 * transformed.y, 0., 0.);
      transformed += place.xyz; vAt = transformed; vLook = look * 16.; vKind = vec4(kind.x * 255., kind.yzw); vTone = tone; vShine = max(0., more.w); vCloud = cloudAt(vAt.xz + origin, clock); vLamp = lanternAt(vAt.xz);
      #ifdef PLAIN
      // it is drawn as a see-through one
      if (more.w < 0.) transformed = vec3(0., -900., 0.);
      #endif`],
  ];
  /** '': as they are; what hides the player is drawn on its own, see-through: first only its depth ('deep'), then its colors on that, one alpha for the whole of it ('clear') */
  const paint = (kind: '' | 'deep' | 'clear') => {
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaToCoverage: kind !== 'clear' });
  material.name = kind ? `things ${kind}` : 'things';
  if (kind) Object.assign(material, { transparent: true, colorWrite: kind === 'clear', depthWrite: kind === 'deep', depthFunc: kind === 'clear' ? THREE.EqualDepth : THREE.LessEqualDepth, blending: kind === 'clear' ? THREE.NormalBlending : THREE.NoBlending });
  // (an engine that keeps no source of its functions can't tell the shaders apart by itself)
  material.defines = { ...material.defines, [kind ? 'CLEAR' : 'PLAIN']: 1 };
  material.customProgramCacheKey = () => `things${kind && ' clear'}`;
  material.onBeforeCompile = (s: any) => {
    Object.assign(s.uniforms, u);
    patch(s, 'vertexShader', [vertex[0], ['#include <beginnormal_vertex>', 'vec3 objectNormal = turned(normal); vWay = objectNormal;'], vertex[1]]);
    patch(s, 'fragmentShader', [
      ['#include <common>', `#include <common>
        uniform highp sampler2DArray groundColor, groundDetail; uniform sampler2D leavesColor, leavesDetail; uniform highp vec2 origin; uniform highp float clock, night, leafLight;
        varying highp vec2 vLook; varying vec4 vKind; varying vec4 vTone; varying highp vec3 vAt; varying vec3 vWay; varying float vShine; varying float vCloud; varying float vLamp;
        ${FINE_NOISE}
        vec3 tBump; float tLeaf;`],
      ['#include <map_fragment>', `
        tLeaf = step(.5, vKind.w); tBump = vec3(0.); float layer = floor(vKind.x + .5);
        if (layer > 254.) {
          vec3 det = texture2D(leavesDetail, vLook).rgb;
          float a = det.b; highp vec2 dx = dFdx(vLook * 2048.), dy = dFdy(vLook * 2048.);
          a *= 1. + max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)))) * .28;
          diffuseColor.a = clamp((a - .42) / max(fwidth(a), .001) + .5, 0., 1.);
          if (diffuseColor.a < .05) discard;
          diffuseColor.rgb = texture2D(leavesColor, vLook).rgb; tBump = vec3(det.xy * 2. - 1., 0.) * .8;
        } else {
          vec3 det;
          if (dot(vLook, vLook) > 0.) { diffuseColor.rgb = texture(groundColor, vec3(vLook, layer)).rgb; det = texture(groundDetail, vec3(vLook, layer)).rgb; }
          else {
            // rocks: from three sides
            highp vec3 p = (vAt + vec3(origin.x, 0., origin.y)) * .42; vec3 w = pow(abs(vWay), vec3(5.)); w /= w.x + w.y + w.z;
            diffuseColor.rgb = texture(groundColor, vec3(p.zy, layer)).rgb * w.x + texture(groundColor, vec3(p.xz, layer)).rgb * w.y + texture(groundColor, vec3(p.xy, layer)).rgb * w.z;
            det = texture(groundDetail, vec3(w.x > w.z ? p.zy : p.xy, layer)).rgb;
            // moss where the rain stays
            float moss = smoothstep(.55, .85, vWay.y + (det.b - .5) * .7 + (bumps(p.xz * 2.) - .5) * .5) * vTone.w;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .17, .045) * (.6 + det.b), moss);
          }
          tBump = vec3(det.xy * 2. - 1., 0.);
          diffuseColor.a = 1.;
        }
        diffuseColor.rgb *= vTone.rgb * (1.6 + .5 * tLeaf) * (.16 + .84 * vKind.z * vKind.z);`],
      ['#include <normal_fragment_maps>', `
        normal = normalize(vNormal);
        normal = normalize(normal + (tBump.x * vec3(1., 0., 0.) + tBump.y * vec3(0., 1., 0.)) * .7);`],
      ['#include <lights_fragment_end>', `#include <lights_fragment_end>
        float cl = vCloud; reflectedLight.directDiffuse *= cl; reflectedLight.indirectDiffuse *= .35 + .65 * vKind.z; reflectedLight.indirectDiffuse += (mix(diffuseColor.rgb, vec3(diffuseColor.g), .6) + .035) * ${LANTERN_COLOR} * vLamp;
        #if NUM_DIR_LIGHTS > 0
          // the sun shines through leaves
          float through = pow(max(dot(-geometryViewDir, directionalLights[0].direction) * .5 + .5, 0.), 2.) * leafLight * tLeaf * vKind.z * cl;
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.1, 1.15, .45) * directionalLights[0].color * through * .2;
        #endif`],
      ['#include <opaque_fragment>', `
        #if defined(CLEAR) && !defined(ALPHA_TO_COVERAGE)
          diffuseColor.a = vShine;
        #endif
        #include <opaque_fragment>`],
      ['#include <emissivemap_fragment>', `
        #ifdef PLAIN
          totalEmissiveRadiance += vShine * diffuseColor.rgb * (.3 + night * .7) * (1. + .25 * sin(clock * 1.6 + vAt.x + vAt.z));
        #endif`],
    ]);
    if (kind) s.vertexShader = `invariant gl_Position;\n${s.vertexShader}`;
    halve(s);
  };
  return material;
  };
  const material = paint('');
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.customProgramCacheKey = () => 'things shadow';
  depth.onBeforeCompile = (s: any) => {
    Object.assign(s.uniforms, u);
    patch(s, 'vertexShader', vertex);
    patch(s, 'fragmentShader', [
      ['#include <common>', '#include <common>\nuniform sampler2D leavesDetail; varying vec2 vLook; varying vec4 vKind;'],
      ['#include <map_fragment>', 'if (vKind.x > 254. && texture2D(leavesDetail, vLook).b < .4) discard;'],
    ]);
  };
  const F = LINK;
  const groups = new Map<string, Link & { far: number; mid: number; round: number; wide: number }>();
  const chain = createChain(material, depth, shapeOf(Object.keys(look.shapes)[0]));
  const root = new THREE.Group();
  root.add(chain.mesh);
  // what is see-through: after all else that is
  const clear = (['deep', 'clear'] as const).map((k, i) => {
    const c = createChain(paint(k), depth, shapeOf(Object.keys(look.shapes)[0]));
    c.mesh.castShadow = false;
    c.mesh.renderOrder = 60 + i;
    c.mesh.name = `things ${k}`;
    root.add(c.mesh);
    return { c, links: new Map<string, Link>() };
  });
  const groupOf = (id: string) => {
    let g = groups.get(id);
    if (g) return g;
    const s = shapeOf(id);
    g = Object.assign(chain.add(s, !look.flat?.includes(id)), { far: s.far, mid: s.mid, round: s.round, wide: s.wide });
    groups.set(id, g);
    return g;
  };
  /** what is high enough to hide somebody, and what is see-through now: how much of it is left */
  const tall: { e: Entry; g: string; i: number }[] = [];
  const ghosts = new Map<Entry, number>();
  /** what stands in camps and at places */
  const fixed = new Map<string, Entry[]>();
  const c1 = new THREE.Color(), c2 = new THREE.Color();
  const M = 1 / look.metre;
  /** a chunk's things, made once: shape, then place (metres in the world), turn, color */
  interface Entry { id: string; x: number; y: number; z: number; size: number; turn: number; lean: number; r: number; g: number; b: number; moss: number; glow: number; key: number }
  const made = new Map<number, { at: number; list: Entry[]; props: number }>();
  const one = (l: ThingLook, x: number, y: number, n: number, key: number, list: Entry[], lift = 0) => {
    const v = (k: number) => (n * 7919.37 * (k + 1.37)) % 1;
    c1.setHex(l.tint ?? 0xa0a0a0, THREE.LinearSRGBColorSpace);
    if (l.tint2 !== undefined) c1.lerp(c2.setHex(l.tint2, THREE.LinearSRGBColorSpace), v(1));
    const light = 0.86 + v(2) * 0.28;
    list.push({ id: l.shapes[Math.floor(v(3) * l.shapes.length)], x: x * M, y: maps.height(x, y) + lift, z: y * M, size: (l.size ?? 1) * (1 + (v(4) - 0.5) * 2 * (l.vary ?? 0.18)), turn: v(5) * 6.283, lean: (v(6) - 0.5) * 0.12, r: c1.r * light, g: c1.g * light, b: c1.b * light, moss: v(7) > 0.35 ? 1 : 0.2, glow: l.glow ? 1 : 0, key });
  };
  function* chunkOf(cx: number, cy: number): Generator<void> {
    const at = cy * land.columns + cx;
    const c = land.chunk(cx, cy);
    const list: Entry[] = [];
    c.props.forEach((p, i) => {
      const l = look.props[land.plan.props[p.kind].id];
      if (l) one(l, p.x, p.y, p.look, propKey(land, c, i), list);
    });
    yield;
    const zone = look.zones[Math.max(0, land.zoneAt(cx * CHUNK + 8, cy * CHUNK + 8))];
    const grounds = land.plan.grounds;
    for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
      if (!i && j % 3 === 2) yield;
      const tx = cx * CHUNK + i, ty = cy * CHUNK + j;
      const high = c.high[j * CHUNK + i] === 1;
      const edge = high && maps.edge(tx, ty);
      let luck = spot(land.seed + 601, tx, ty);
      if (!high && c.block[j * CHUNK + i]) continue;
      for (const d of zone.decor) {
        if (d.on !== (edge ? 'edge' : high ? 'high' : 'low') || (d.grounds && !d.grounds.includes(grounds[c.ground[j * CHUNK + i]].id))) continue;
        if (luck < d.chance) {
          one(d, (tx + 0.2 + spot(land.seed + 602, tx, ty) * 0.6) * TILE, (ty + 0.2 + spot(land.seed + 603, tx, ty) * 0.6) * TILE, spot(land.seed + 604, tx, ty), -1, list, edge ? -0.35 : -0.04);
          break;
        }
        luck -= d.chance;
      }
    }
    made.set(at, { at, list, props: c.props.length });
    last.gone = '?';
  }
  let job: Generator<void> | undefined;
  /** things that move for a moment: struck (shake) or falling */
  const moving = new Map<number, { t: number; fall: number; way: number }>();
  const where = new Map<number, { g: string; i: number }>();
  const copy = (e: Entry, ox: number, oz: number, big = 1) => {
    const g = groupOf(e.id);
    chain.room(g, g.n + 1);
    const o = g.n * F;
    const q = g.data;
    (q[o] = e.x - ox), (q[o + 1] = e.y), (q[o + 2] = e.z - oz), (q[o + 3] = e.size * g.far * big);
    (q[o + 4] = e.turn), (q[o + 5] = e.lean), (q[o + 6] = 0), (q[o + 7] = e.glow);
    (q[o + 8] = e.r), (q[o + 9] = e.g), (q[o + 10] = e.b), (q[o + 11] = e.moss);
    if (e.key >= 0) where.set(e.key, { g: e.id, i: g.n });
    if (g.mid * e.size > 0.7) tall.push({ e, g: e.id, i: g.n });
    g.n++;
  };
  let last = { x: 1e9, top: 0, end: 0, half: 0, ox: 0, oz: 0, gone: '', thin: 0 };
  /** for tests: what is drawn */
  let drawn: Set<Entry> | undefined;
  return {
    root, material, depth,
    /** how many pieces of land there are without what stands on them */
    lacking: (b: Box) => { let n = 0; for (let y = Math.max(0, b.y0 >> 4); y <= Math.min(land.rows - 1, b.y1 >> 4); y++) for (let x = Math.max(0, b.x0 >> 4); x <= Math.min(land.columns - 1, b.x1 >> 4); x++) if (!made.has(y * land.columns + x)) n++; return n; },
    /** goes on with chunks that are missing near a place while `more` says so; false: all are there */
    near: (b: Box, more: () => boolean): boolean => {
      const x0 = Math.max(0, b.x0 >> 4), x1 = Math.min(land.columns - 1, b.x1 >> 4), y0 = Math.max(0, b.y0 >> 4), y1 = Math.min(land.rows - 1, b.y1 >> 4);
      const mx = (b.x0 + b.x1) / 2 / CHUNK - 0.5, my = (b.y0 + b.y1) / 2 / CHUNK - 0.5;
      for (;;) {
        if (!job) {
          let [best, bx, by] = [1e9, 0, 0];
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const d = (x - mx) ** 2 + (y - my) ** 2;
            if (d < best && !made.has(y * land.columns + x) && maps.ready(x * CHUNK, y * CHUNK)) (best = d), (bx = x), (by = y);
          }
          if (best > 1e8) return false;
          job = chunkOf(bx, by);
        }
        let done = false;
        do done = !!job.next().done; while (!done && more());
        if (done) job = undefined;
        if (!more()) return true;
      }
    },
    /** puts together what is in the picture, with some metres around it; only when something has changed. y: height of the land there; ox, oz: where the middle of the picture lies in the world */
    gather: (seen: Seen, y: number, more: number, ox: number, oz: number, gone: { [key: number]: unknown }, version: string, thin = 0) => {
      const top = seen.far(y - 6), end = seen.near(y + 8), half = seen.half(y - 6, top), x = seen.x() + ox;
      if (Math.abs(x - last.x) + Math.abs(half - last.half) < 2.5 && Math.abs(top - last.top) < 2.5 && Math.abs(end - last.end) < 2.5 && last.ox === ox && last.oz === oz && last.gone === version && last.thin === thin) return false;
      last = { x, top, end, half, ox, oz, gone: version, thin };
      for (const g of groups.values()) g.n = 0;
      where.clear();
      tall.length = 0;
      drawn?.clear();
      const S = CHUNK * TILE * M;
      const a = Math.floor((x - half - 9) / S), b = Math.floor((x + half + 9) / S), c = Math.floor((top + oz - 9) / S), d = Math.floor((end + oz + 9) / S);
      for (let cy = Math.max(0, c); cy <= Math.min(land.rows - 1, d); cy++) for (let cx = Math.max(0, a); cx <= Math.min(land.columns - 1, b); cx++) {
        const m = made.get(cy * land.columns + cx);
        if (!m) continue;
        for (const e of m.list) {
          // what only looks nice may be thinner on a slow device
          const v = e.key < 0 && thin ? (e.turn * 13.7) % 1 : 1;
          if (v < thin) continue;
          if (e.key >= 0 && gone[e.key] !== undefined && !moving.get(e.key)?.fall) continue;
          const g = groupOf(e.id);
          if (seen.ball(e.x - ox, e.y + g.mid * e.size, e.z - oz, g.round * e.size + 3 + more)) copy(e, ox, oz, v < thin + 0.12 ? (v - thin) / 0.12 : 1), drawn?.add(e);
        }
      }
      for (const l of fixed.values()) for (const e of l) if (Math.abs(e.x - x) < half + 9 && e.z - oz > top - 9 && e.z - oz < end + 11) copy(e, ox, oz);
      for (const g of groups.values()) g.dirty = g.n;
      return true;
    },
    /** are all chunks of it there? */
    whole: (b: Box) => {
      for (let y = Math.max(0, b.y0 >> 4); y <= Math.min(land.rows - 1, b.y1 >> 4); y++) for (let x = Math.max(0, b.x0 >> 4); x <= Math.min(land.columns - 1, b.x1 >> 4); x++) if (!made.has(y * land.columns + x)) return false;
      return true;
    },
    /** for tests: what is in the picture and isn't drawn: chunks that aren't there yet, and things */
    lacks: (seen: Seen, y: number, ox: number, oz: number, gone: { [key: number]: unknown }): [number, number] => {
      if (!drawn) return (drawn = new Set()), (last.gone = '?'), [0, 0];
      const S = CHUNK * TILE * M;
      const top = seen.far(y) + oz, end = seen.near(y) + oz;
      let [chunks, n] = [0, 0];
      for (let cy = Math.max(0, Math.floor(top / S)); cy <= Math.min(land.rows - 1, Math.floor(end / S)); cy++) {
        const half = seen.half(y, Math.max(top, cy * S) - oz), x = seen.x() + ox;
        for (let cx = Math.max(0, Math.floor((x - half) / S)); cx <= Math.min(land.columns - 1, Math.floor((x + half) / S)); cx++) {
          const m = made.get(cy * land.columns + cx);
          if (!m) { chunks++; continue; }
          for (const e of m.list) if (!drawn.has(e) && !(e.key < 0 && (e.turn * 13.7) % 1 < last.thin) && !(e.key >= 0 && gone[e.key] !== undefined) && seen.ball(e.x - ox, e.y + groupOf(e.id).mid * e.size, e.z - oz, groupOf(e.id).round * e.size * 0.8)) n++;
        }
      }
      return [chunks, n];
    },
    /** what stands between the eye and those one wants to see (metres in the picture; h: half of how high they are) gets see-through and comes back, in a quarter of a second */
    reveal: (ex: number, ey: number, ez: number, who: readonly { x: number; y: number; z: number; h: number }[], seconds: number) => {
      for (const l of clear) for (const k of l.links.values()) k.n = 0;
      for (const { e, g: id, i } of tall) {
        const g = groups.get(id)!;
        if (i >= g.n) continue;
        const o = i * F, q = g.data;
        const [x, y, z] = [q[o], q[o + 1], q[o + 2]];
        const wide = g.wide * e.size, high = g.mid * 2 * e.size;
        let hides = false;
        for (const p of who) {
          const t = (z + wide * 0.7 - p.z) / (ez - p.z), t0 = Math.max(0, (z - wide * 0.7 - p.z) / (ez - p.z));
          // (the crown is what is wide, a trunk alone hides nobody)
          hides ||= t > 0.02 && t0 < 1 && Math.abs(x - p.x - (ex - p.x) * t0) < wide * 0.85 + p.h && p.y - p.h + (ey - p.y) * t0 < y + high;
        }
        const was = ghosts.get(e) ?? 1;
        const now = hides ? Math.max(0, was - seconds * 4) : Math.min(1, was + seconds * 4);
        if (now < 1) ghosts.set(e, now);
        else if (was < 1) ghosts.delete(e);
        const flag = now < 1 ? -1 : e.glow;
        if (q[o + 7] !== flag) (q[o + 7] = flag), (g.dirty = g.n);
        if (now >= 1) continue;
        for (const { c, links } of clear) {
          let l = links.get(id);
          if (!l) links.set(id, (l = c.add(shapeOf(id), false)));
          c.room(l, l.n + 1);
          for (let k = 0; k < F; k++) l.data[l.n * F + k] = q[o + k];
          l.data[l.n * F + 7] = 0.28 + 0.72 * now * now * (3 - 2 * now);
          l.dirty = ++l.n;
        }
      }
      // those that are no longer in the picture
      if (ghosts.size > 40) ghosts.clear();
    },
    shake: (key: number) => { const v = moving.get(key); if (!v?.fall) moving.set(key, { t: 0, fall: 0, way: 1 }); },
    /** it falls over and is gone */
    fell: (key: number, way: number) => void moving.set(key, { t: 0, fall: 1, way }),
    move: (seconds: number) => {
      let ended = false;
      for (const [key, v] of moving) {
        v.t += seconds;
        const w = where.get(key);
        const g = w && groups.get(w.g);
        if (g) {
          const o = w!.i * F;
          if (v.fall) {
            g.data[o + 5] = v.way * Math.min(1.5, v.t * v.t * 1.9);
            if (v.t > 1.5) g.data[o + 1] -= seconds * 1.4;
          } else g.data[o + 6] = Math.max(0, 1 - v.t * 3.4);
          g.dirty = g.n;
        }
        if (v.t > (v.fall ? 2.4 : 0.32)) moving.delete(key), (ended ||= !!v.fall);
      }
      if (ended) last.gone = '?';
    },
    forget: (x: number, z: number, r: number) => {
      const S = CHUNK * TILE * M;
      for (const [key] of made) if (Math.hypot(((key % land.columns) + 0.5) * S - x, (Math.floor(key / land.columns) + 0.5) * S - z) > r) made.delete(key);
    },
    /** shapes that stand somewhere for good, for camps and places (metres in the world); nothing: they are gone */
    fix: (id: string, parts?: readonly { shape: string; x: number; y: number; z: number; size: number; turn: number; tint: number }[]) => {
      if (parts) fixed.set(id, parts.map((p) => (c1.setHex(p.tint, THREE.LinearSRGBColorSpace), { id: p.shape, x: p.x, y: p.y, z: p.z, size: p.size, turn: p.turn, lean: 0, r: c1.r, g: c1.g, b: c1.b, moss: 1, glow: 0, key: -1 })));
      else fixed.delete(id);
      last.gone = '?';
    },
    dispose: () => (chain.dispose(), clear.forEach((l) => l.c.dispose())),
    count: () => [...groups.values()].reduce((a, g) => a + g.n, 0),
  };
};
export type Things = ReturnType<typeof createThings>;
