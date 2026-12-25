import * as THREE from 'three';
import { limit, spot } from '../maths';
import type { Look3 } from './look';
import type { Maps } from './maps';
import type { Seen } from './seen';
import { CLOUDS, halve, HEIGHT, LANTERN, LANTERN_COLOR, NOISE, patch, Shared, TILES, WIND } from './shaders';

// Grass and flowers. The land has cells of 3.2 m; each one that is in the picture gets as many bunches of 16 cards as grow there, so all
// that one sees has its grass at once, wherever the eye goes and however far it is. Where a card stands comes from its cell: it is always
// the same one. Only those near the player bend in the wind and under feet; the others are the same cards, standing still, with
// less to compute. What part of the cards grows is the same everywhere in the picture and never depends on where the player is, or what
// else is in the picture: he walks through a meadow that stands still. Only a slower device gets fewer of them, slowly, card by card.

/** metres of a cell; 128 of them are one round of the pictures of the land */
const CELL = 3.2;
const BUNCH = 16;
/** cards of a cell where it grows most densely */
const MOST = 14 * BUNCH;

export const createCover = (u: Shared, look: Look3, maps: Pick<Maps, 'height' | 'grows' | 'ready' | 'M'>, unit: number) => {
  const metre = maps.M;
  const own = {
    /** the player, x and z; how far the lively ones go; */
    middle: { value: new THREE.Vector3(0, 0, 10) },
    /** what part of the cards grows; how large they are */
    thick: { value: 0.2 }, tuft: { value: 1 }, tall: { value: 1 },
    rects: { value: Array.from({ length: 8 }, (_, k) => new THREE.Vector4(...((look.covers[k] ?? look.covers[0]).rect as [number, number, number, number]))) },
    sizes: { value: Array.from({ length: 8 }, (_, k) => new THREE.Vector2((look.covers[k] ?? look.covers[0]).wide, (look.covers[k] ?? look.covers[0]).high)) },
    tints: { value: Array.from({ length: 8 }, (_, k) => new THREE.Color().setHex((look.covers[k] ?? look.covers[0]).tint, THREE.LinearSRGBColorSpace)) },
  };
  const field = (near: boolean) => {
    const g = new THREE.InstancedBufferGeometry();
    // cards of three rows, bent a little; two are enough far away
    const rows = near ? 3 : 2;
    const p = [] as number[], i = [] as number[], n = [] as number[], s = [] as number[];
    for (let q = 0; q < BUNCH; q++) {
      const o = p.length / 3;
      // by chance, as it grows: numbers that are spread evenly make rows
      const v = [0, 1, 2, 3].map((k) => spot(77, k, q));
      for (let r = 0; r < rows; r++) for (const x of [-0.5, 0.5]) p.push(x, r / (rows - 1), q / MOST), s.push(...v), n.push(0, 1, 0);
      for (let r = 0; r < rows - 1; r++) i.push(...[0, 1, 2, 1, 3, 2].map((k) => o + r * 2 + k));
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('spread', new THREE.Float32BufferAttribute(s, 4));
    g.setIndex(i);
    g.instanceCount = 0;
    const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaToCoverage: true });
    if (near) material.defines = { ...material.defines, LIVELY: 1 };
    material.customProgramCacheKey = () => (near ? 'cover near' : 'cover');
    material.onBeforeCompile = (sh: any) => {
      Object.assign(sh.uniforms, u, own);
      patch(sh, 'vertexShader', [
        ['#include <common>', `#include <common>
          attribute vec4 spread; attribute vec4 cell; attribute float first; uniform vec3 middle; uniform float thick, tuft, tall; uniform vec4 rects[8]; uniform vec2 sizes[8]; uniform vec3 tints[8]; uniform vec4 feet[8];
          varying vec2 vLook; varying vec3 vTint; varying float vUp; varying vec2 vLand; varying float vShade;
          varying float vCloud; varying float vLamp; ${NOISE} ${CLOUDS} ${LANTERN} ${HEIGHT} ${TILES} ${WIND}`],
        ['#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);'],
        ['#include <begin_vertex>', `
          vec2 at = cell.xy + fract(spread.xy + cell.zw) * ${CELL.toFixed(1)}; vec2 land = at + origin;
          float c1 = fract(spread.z + cell.w * 7.), c2 = fract(spread.w + cell.z * 5.);
          vec4 t = tileAt(at + (vec2(fract(c2 * 7.), fract(c1 * 7.)) - .5) * 2.4);
          int k = int(t.b * 255. + .5); if (k == 0 && c2 > .985) k = 1;
          // those that came last go first, and get smaller before they do
          float room = t.g * thick, grows = room < .001 ? 0. : clamp((room - first - position.z) / (room * .14), 0., 1.);
          float patches = bumps(land * .33); vec2 size = sizes[k] * (.6 + .6 * c2) * vec2(.8 + .4 * fract(c2 * 13.), (.5 + .95 * patches) * tall) * grows * tuft;
          float a = (fract(c1 * 11.) - .5) * 1.1 + (c2 > .5 ? 0. : 3.1416); vec3 side = vec3(cos(a), 0., sin(a));
          float up = position.y; float h = landAt(at);
          if (h < -.24) size = vec2(0.);
          vec3 transformed = vec3(at.x, h - .04, at.y) + side * position.x * size.x * (1. - up * .12) + vec3(0., up * size.y, 0.);
          vec2 bend = vec2((fract(spread.y * 17.) - .5) * .34 + (bumps(land * .21 + 40.) - .5) * .5, -.5 + fract(spread.y * 29.) * .3) * up * size.y;
          #ifdef LIVELY
          for (int f = 0; f < 8; f++) { vec2 d = at - feet[f].xy; float l = length(d); float w = feet[f].z; if (w > 0. && l < w) { float s = (1. - l / w); s = s * (2. - s); bend += d / max(l, .05) * s * up * size.y * .9; transformed.y -= s * up * size.y * .62; } }
          transformed.xz += bend; transformed += windAt(transformed, up * up * size.y * .45 * (1. - smoothstep(.6, 1., distance(at, middle.xy) / middle.z)));
          vLamp = lanternAt(at);
          #else
          transformed.xz += bend; vLamp = 0.;
          #endif
          vec4 rc = rects[k]; vLook = vec2(mix(rc.x, rc.z, position.x + .5), mix(rc.w, rc.y, up)); vTint = tints[k] * (.72 + .3 * bumps(land * .17) + .28 * fract(c2 * 23.)); vUp = up; vLand = land; vShade = t.a; vCloud = cloudAt(vLand, clock) * (.45 + .55 * vShade);`],
      ]);
      patch(sh, 'fragmentShader', [
        ['#include <common>', `#include <common>
          uniform sampler2D leavesColor, leavesDetail; uniform highp float leafLight, night; varying highp vec2 vLook; varying vec3 vTint; varying float vUp; varying vec2 vLand; varying float vShade; varying float vCloud; varying float vLamp;`],
        ['#include <map_fragment>', `
          float a = texture2D(leavesDetail, vLook).b; highp vec2 dx = dFdx(vLook * 2048.), dy = dFdy(vLook * 2048.); a *= 1. + max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)))) * .3;
          diffuseColor.a = clamp((a - .4) / max(fwidth(a), .001) + .5, 0., 1.); if (diffuseColor.a < .05) discard;
          diffuseColor.rgb = texture2D(leavesColor, vLook).rgb * vTint * 1.9 * (.5 + .6 * vUp * vUp) * (.5 + .5 * vShade) * (1. - night * .28);`],
        ['#include <normal_fragment_maps>', 'normal = normalize(vNormal);'],
        ['#include <lights_fragment_end>', `#include <lights_fragment_end>
          float cl = vCloud; reflectedLight.directDiffuse *= cl; reflectedLight.indirectDiffuse += (mix(diffuseColor.rgb, vec3(diffuseColor.g), .6) + .035) * ${LANTERN_COLOR} * vLamp;
          #if NUM_DIR_LIGHTS > 0
            reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.05, 1.1, .4) * directionalLights[0].color * pow(max(dot(-geometryViewDir, directionalLights[0].direction) * .5 + .5, 0.), 2.) * leafLight * cl * vUp * .26;
          #endif`],
      ]);
      halve(sh);
    };
    const mesh = new THREE.Mesh(g, material);
    mesh.name = near ? 'cover near' : 'cover far';
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    let most = 0;
    let cells = new Float32Array(0), firsts = new Float32Array(0);
    const list = {
      mesh, n: 0,
      cell: (i: number, k: number) => cells[i * 4 + k], first: (i: number) => firsts[i],
      put: (x: number, z: number, a: number, b: number, first: number) => {
        if (list.n >= most) {
          most = Math.max(256, most * 2);
          const [c, f] = [new Float32Array(most * 4), new Float32Array(most)];
          c.set(cells), f.set(firsts);
          [cells, firsts] = [c, f];
          // (a new size is a new buffer)
          g.dispose();
          g.setAttribute('cell', new THREE.InstancedBufferAttribute(cells, 4).setUsage(THREE.DynamicDrawUsage));
          g.setAttribute('first', new THREE.InstancedBufferAttribute(firsts, 1).setUsage(THREE.DynamicDrawUsage));
        }
        const o = list.n * 4;
        (cells[o] = x), (cells[o + 1] = z), (cells[o + 2] = a), (cells[o + 3] = b);
        firsts[list.n++] = first;
      },
      send: () => {
        g.instanceCount = list.n;
        for (const k of ['cell', 'first']) {
          const q = g.getAttribute(k) as THREE.InstancedBufferAttribute | undefined;
          if (!q) continue;
          q.clearUpdateRanges();
          q.addUpdateRange(0, list.n * q.itemSize);
          q.needsUpdate = true;
        }
      },
    };
    list.put(0, 0, 0, 0, 1);
    return list;
  };
  const near = field(true), far = field(false);
  const root = new THREE.Group();
  root.name = 'cover';
  root.add(near.mesh, far.mesh);
  /** what part of the cards there is now, how far the lively ones go, and where the field was put together the last time */
  let [thick, reach, grown] = [0, 0, 0];
  let last = { x: 1e9, z: 1e9, ox: 0, oz: 0, top: 0, end: 0, half: 0, thick: 0, reach: 0, version: -1 };
  /** for tests: cells that were taken care of */
  let cared: Set<string> | undefined;
  return {
    mesh: root, own,
    /** cards that are drawn, and those near */
    count: () => [(near.n + far.n) * BUNCH, near.n * BUNCH],
    /** for tests: which cards there are, by their places in the world; from wherever one looks at a piece of land it is the same list */
    clumps: (x0: number, z0: number, x1: number, z1: number) => {
      const out: string[] = [];
      for (const l of [near, far]) for (let i = 0; i < l.n; i++) {
        const [cx, cz, a, b] = [0, 1, 2, 3].map((k) => l.cell(i, k));
        const [x, z] = [cx + last.ox, cz + last.oz];
        if (x >= x0 && x + CELL <= x1 && z >= z0 && z + CELL <= z1) out.push([Math.round(x * 10), Math.round(z * 10), a.toFixed(3), b.toFixed(3), l.first(i).toFixed(3), thick.toFixed(3), own.tuft.value.toFixed(3)].join(' '));
      }
      return out.sort();
    },
    /** for tests: cells in the picture that should have grass and have none; y: height of the land there */
    lacks: (seen: Seen, y: number, ox: number, oz: number) => {
      let n = 0;
      const [top, end, T] = [seen.far(y), seen.near(y), Math.round(CELL / metre)];
      if (!cared) return (cared = new Set()), (last.x = 1e9), 0;
      for (let j = Math.ceil(top / CELL); j < end / CELL; j++) for (let i = Math.ceil((seen.x() - seen.half(y, j * CELL)) / CELL); i < (seen.x() + seen.half(y, j * CELL)) / CELL; i++) {
        const tx = Math.round((i * CELL + ox) / metre), ty = Math.round((j * CELL + oz) / metre);
        if ((!maps.ready(tx, ty) || maps.grows(tx, ty, T)) && !cared.has(`${i} ${j}`) && seen.ball((i + 0.5) * CELL, maps.height(((i + 0.5) * CELL + ox) * unit, ((j + 0.5) * CELL + oz) * unit), (j + 0.5) * CELL, CELL * 0.5)) n++;
      }
      return n;
    },
    /**
     * density: what part of all cards grows (1: 22 on a square metre of the thickest grass); lens: a wide view takes a smaller part of that; range: how far from
     * the player (x, z) they move; y: height of the land there. seconds below 0: without going there slowly.
     * What is in the picture gets its grass; true: something had to be done.
     */
    gather: (seen: Seen, x: number, z: number, y: number, ox: number, oz: number, density: number, lens: number, range: number, seconds: number, version: number, high = 1): boolean => {
      own.middle.value.set(x, z, Math.max(1, reach));
      const step = (a: number, b: number, much: number) => (Math.abs(a - b) <= much ? b : a + Math.sign(b - a) * much);
      // (it gets less within seconds, it comes back so slowly that nobody sees it)
      grown = seconds < 0 ? density : step(grown, density, density * (density < grown ? 0.2 : 0.012) * seconds);
      thick = Math.min(1, grown * lens);
      reach = seconds < 0 ? range : step(reach, range, 7 * seconds);
      own.thick.value = thick;
      own.tall.value = high;
      // few of them are larger, or the ground would look bare
      own.tuft.value = limit(Math.pow(21 / Math.max(0.1, (thick * MOST) / (CELL * CELL)), 0.2), 1, 1.8);
      const top = seen.far(y - 4), end = seen.near(y + 2), half = seen.half(y - 4, top);
      const all = last.ox !== ox || last.oz !== oz || seconds < 0;
      const changed = Math.abs(thick - last.thick) > last.thick * 0.03 || Math.abs(reach - last.reach) > 0.8;
      if (!all && !changed && last.version === version && Math.abs(x - last.x) < 0.8 && Math.abs(z - last.z) < 0.8 && Math.abs(top - last.top) < 0.9 && Math.abs(end - last.end) < 0.9 && Math.abs(half - last.half) < 0.9) return false;
      last = { x, z, ox, oz, top, end, half, thick, reach, version };
      near.n = far.n = 0;
      cared?.clear();
      const c0 = Math.floor((top - 1) / CELL), c1 = Math.floor((end + 1) / CELL);
      const T = Math.round(CELL / metre);
      for (let j = c0; j <= c1; j++) {
        const cz = j * CELL;
        const wide = seen.half(y - 4, cz) + 1.5;
        const a = Math.floor((seen.x() - wide) / CELL), b = Math.floor((seen.x() + wide) / CELL);
        for (let i = a; i <= b; i++) {
          const cx = i * CELL;
          const tx = Math.round((cx + ox) / metre), ty = Math.round((cz + oz) / metre);
          const dense = maps.grows(tx, ty, T);
          if (!dense) continue;
          const h = maps.height((cx + ox + CELL / 2) * unit, (cz + oz + CELL / 2) * unit);
          if (!seen.ball(cx + CELL / 2, h + 0.4, cz + CELL / 2, CELL * 0.71 + 1.9)) continue;
          cared?.add(`${i} ${j}`);
          const s1 = spot(91, tx, ty), s2 = spot(92, tx, ty);
          const field = Math.hypot(cx + CELL / 2 - x, cz + CELL / 2 - z) < reach + CELL * 0.7 ? near : far;
          const much = (dense * thick * MOST) / BUNCH;
          if (much < 1) {
            // less than a bunch for each cell: some cells have one, and it gets smaller before it goes
            const whole = Math.min(1, (much - s1) / (much * 0.2));
            if (whole > 0) field.put(cx, cz, s1, s2, dense * thick * (1 - whole) - (whole < 1 ? 0 : BUNCH / MOST));
            continue;
          }
          const n = Math.min(MOST / BUNCH, Math.ceil(much));
          for (let q = 0; q < n; q++) field.put(cx, cz, (s1 + q * 0.381966) % 1, (s2 + q * 0.754877) % 1, (q * BUNCH) / MOST);
        }
      }
      near.send();
      far.send();
      return true;
    },
  };
};
