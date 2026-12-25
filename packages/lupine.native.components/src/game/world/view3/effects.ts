import * as THREE from 'three';
import { HEIGHT, NOISE, Shared } from './shaders';

// What glows, flies and is drawn on the ground. Sparks are thrown once and then move by themselves on the graphics card: they cost
// nothing while they fly. Everything of a kind is one call.

/** colors that are mixed (smoke, chips) and added (light) in one call: the color is multiplied already */
const mixing = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation } as const;
const white = new THREE.Color();

export interface Spark {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  time?: number;
  /** wait before it appears */
  wait?: number;
  size?: number; end?: number;
  turn?: number; spin?: number;
  color?: number; alpha?: number;
  /** 1: light, 0: covers what is behind it */
  glow?: number;
  fall?: number; drag?: number;
  /** longer along its way */
  long?: number;
  /** it doesn't fall below this height, where it lies still */
  floor?: number;
  /** moved to the side on the screen, metres: for numbers */
  aside?: number;
  /** appears at once and grows a little too large first */
  pop?: boolean;
}
const F = 24;
export const createSparks = (u: Shared, sheet: THREE.Texture, cells: { [name: string]: number }, most = 1400) => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  const data = new Float32Array(most * F);
  const buffer = new THREE.InstancedInterleavedBuffer(data, F, 1);
  buffer.setUsage(THREE.DynamicDrawUsage);
  ['a', 'b', 'c', 'd', 'tone', 'e'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
  g.instanceCount = most;
  const own = { sheet: { value: sheet }, bright: { value: 1 } };
  const material = new THREE.ShaderMaterial({ name: 'sparks',
    ...mixing, uniforms: { grain: u.grain, clock: u.clock, ...own },
    vertexShader: `
      attribute vec4 a, b, c, d, tone, e; uniform float clock; varying vec2 vAt; varying vec4 vTone; varying float vGlow;
      void main() {
        float t = clock - a.w, f = t / b.w;
        if (t < 0. || f >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float drag = d.z, s = drag > 0. ? (1. - exp(-drag * t)) / drag : t;
        vec3 p = a.xyz + b.xyz * s; p.y -= .5 * d.y * t * t; vec3 v = b.xyz * exp(-drag * t); v.y -= d.y * t;
        bool lies = p.y < e.x; if (lies) p.y = e.x;
        vec4 q = viewMatrix * vec4(p, 1.); q.x += e.y;
        float size = mix(c.x, c.y, e.z > .5 ? 1. - (1. - f) * (1. - f) : f); if (e.z > .5) size *= t < .1 ? t / .1 * 1.35 : 1. + .35 * max(0., 1. - (t - .1) / .1);
        float turn = c.z + (lies ? 0. : c.w * t); vec2 k = position.xy * size;
        if (d.w > 0.) { vec2 w = (viewMatrix * vec4(v, 0.)).xy; float l = length(w); if (l > .01) turn = atan(w.y, w.x); k.x *= 1. + d.w * min(l * .08, 3.); }
        float cs = cos(turn), sn = sin(turn); q.xy += vec2(cs * k.x - sn * k.y, sn * k.x + cs * k.y); q.z += .25;
        gl_Position = projectionMatrix * q;
        vAt = (vec2(mod(d.x, 8.), floor(d.x / 8.)) + vec2(position.x, -position.y) * .5 + .5) / 8.; vTone = tone; vGlow = e.w;
        vTone.a *= min(1., f * 12. + step(.5, e.z)) * (f > .6 ? (1. - f) / .4 : 1.);
      }`,
    fragmentShader: `
      uniform sampler2D sheet; uniform float bright; varying vec2 vAt; varying vec4 vTone; varying float vGlow;
      void main() {
        vec4 s = texture2D(sheet, vAt); float a = s.r * vTone.a; if (a < .004) discard;
        vec3 lit = mix(vTone.rgb, vec3(1.), s.g * s.g * .9) * a * 1.6, flat_ = vTone.rgb * (.25 + .9 * s.g) * a * bright;
        gl_FragColor = vec4(mix(flat_, lit, vGlow), a * (1. - vGlow));
      }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  let next = 0;
  let from = -1, to = -1;
  const api = {
    mesh, own,
    spark: (cell: string, o: Spark) => {
      const i = next;
      next = (next + 1) % most;
      const q = i * F;
      white.setHex(o.color ?? 0xffffff, THREE.LinearSRGBColorSpace);
      data.set([
        o.x, o.y, o.z, u.clock.value + (o.wait ?? 0), o.vx ?? 0, o.vy ?? 0, o.vz ?? 0, o.time ?? 0.4, o.size ?? 0.2, o.end ?? o.size ?? 0.2, o.turn ?? 0, o.spin ?? 0,
        cells[cell] ?? 0, o.fall ?? 0, o.drag ?? 0, o.long ?? 0, white.r, white.g, white.b, o.alpha ?? 1, o.floor ?? -99, o.aside ?? 0, o.pop ? 1 : 0, o.glow ?? 1,
      ], q);
      if (from < 0) from = to = i;
      else if (i < to) (from = 0), (to = most - 1);
      else to = i;
    },
    /** what was thrown since the last picture goes to the card */
    send: () => {
      if (from < 0) return;
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(from * F, (to - from + 1) * F);
      buffer.needsUpdate = true;
      from = to = -1;
    },
    shift: (dx: number, dz: number) => {
      for (let i = 0; i < most; i++) (data[i * F] += dx), (data[i * F + 2] += dz);
      (from = 0), (to = most - 1);
    },
  };
  return api;
};
export type Sparks = ReturnType<typeof createSparks>;

/** Marks on the ground, lying on its bumps. */
export const MARK = { disc: 0, line: 1, cone: 2, ring: 3, cloud: 4, chosen: 5, crack: 6, blast: 7, way: 8 } as const;
export const createMarks = (u: Shared, sheet: THREE.Texture, cells: { [name: string]: number }, most = 64) => {
  const g = new THREE.InstancedBufferGeometry();
  const net = new THREE.PlaneGeometry(1, 1, 14, 14);
  g.setAttribute('position', net.getAttribute('position'));
  g.setIndex(net.getIndex());
  const data = new Float32Array(most * 16);
  const buffer = new THREE.InstancedInterleavedBuffer(data, 16, 1);
  buffer.setUsage(THREE.DynamicDrawUsage);
  ['a', 'b', 'tone', 'c'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
  const material = new THREE.ShaderMaterial({ name: 'marks',
    ...mixing, uniforms: { grain: u.grain, clock: u.clock, heights: u.heights, origin: u.origin, metre: u.metre, sheet: { value: sheet } }, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 a, b, tone, c; ${HEIGHT}
      varying vec2 vAt; varying vec4 vTone; flat varying vec4 vA; flat varying vec4 vB;
      void main() {
        // a: x, z, way; b: kind, radius, length or the cosine of the half angle, how full
        float r = b.y; vec2 lo = b.x == 1. || b.x == 8. ? vec2(-r * .4, -r * 1.1) : vec2(-r * 1.08), hi = b.x == 1. || b.x == 8. ? vec2(b.z + r * .4, r * 1.1) : vec2(r * 1.08);
        vAt = mix(lo, hi, position.xy + .5);
        vec2 p = a.xy + vec2(vAt.x * a.z - vAt.y * a.w, vAt.x * a.w + vAt.y * a.z);
        vec4 v = viewMatrix * vec4(p.x, landAt(p) + .06 + c.x, p.y, 1.);
        // in front of the grass, behind the bodies
        v.xyz *= 1. - c.y / length(v.xyz);
        gl_Position = projectionMatrix * v; vTone = tone; vA = c; vB = b;
      }`,
    fragmentShader: `
      uniform float clock; uniform sampler2D sheet; varying vec2 vAt; varying vec4 vTone; flat varying vec4 vA; flat varying vec4 vB; ${NOISE}
      vec4 cell(float n, vec2 p) { return texture2D(sheet, (vec2(mod(n, 8.), floor(n / 8.)) + clamp(p * .5 + .5, .01, .99)) / 8.); }
      void main() {
        float kind = vB.x, r = vB.y, l = length(vAt), full = vB.w, px = fwidth(l) + .001; vec3 c = vTone.rgb; float a = 0., glow = 0.;
        if (kind == 5.) {
          float an = atan(vAt.y, vAt.x);
          float arcs = smoothstep(px, 0., abs(l - r * .96) - .012) * (.35 + .65 * smoothstep(-.1, .1, cos(an * 3. + clock * .8) - .3));
          glow = arcs; a = 0.;
        } else if (kind == 6.) { vec4 s = cell(${cells.crack ?? 0}., vAt / r); float in2 = smoothstep(1., .45, l / r); a = s.r * .8 * min(1., full * 1.4); glow = pow(s.g, 5.) * in2 * max(0., full * 2. - 1.) * 1.3; c = mix(vec3(.015, .012, .01), c, step(.001, glow)); gl_FragColor = vec4(vTone.rgb * glow * vTone.a + vec3(.012) * a * vTone.a, a * vTone.a);
          return;
        } else if (kind == 7.) { float w = full * r; glow = exp(-pow((l - w) / (r * .07), 2.)) * (1. - full) * 2. + smoothstep(w, w * .4, l) * (1. - full) * .25 * step(l, w); a = glow * .3; }
        else if (kind == 4.) { float n = bumps(vAt * 1.6 + clock * vec2(.2, .13)) * .6 + bumps(vAt * 3.7 - clock * .25) * .4; a = smoothstep(r, r * .45, l + (n - .5) * r * .7) * (.35 + .5 * n); glow = a * .55; a *= .6; }
        else {
          float d, f;
          if (kind == 1. || kind == 8.) { d = max(abs(vAt.y) - r, max(-vAt.x, vAt.x - vB.z)); f = vAt.x / vB.z; }
          else if (kind == 2.) { float an = atan(abs(vAt.y), vAt.x), side = acos(clamp(vB.z, -1., 1.)); d = max(l - r, (an - side) * l); f = l / r; }
          else { d = l - r; f = l / r; }
          float inside = smoothstep(px, -px, d), edge = smoothstep(-.055 - px, -.015, d) * inside, soft = pow(smoothstep(-.7, 0., d), 2.) * inside;
          float wave = smoothstep(.035, 0., abs(f - full)) * inside, done = step(f, full) * inside;
          float lines = smoothstep(.75, 1., sin((kind == 1. || kind == 8. ? vAt.x - abs(vAt.y) * .8 : l) * 7. - clock * 9.) * .5 + .5) * inside;
          // several of them lie over each other: a clear line, hardly anything inside
          glow = edge * 1.1 + soft * .1 + wave * .75 + done * .035; a = inside * (.05 + .07 * full);
          if (kind == 8.) { glow = lines * .9 * smoothstep(0., .25, f) * smoothstep(1., .7, f); a = glow * .2; }
          if (kind == 3.) { glow = edge + soft * .4; a = glow * .3; }
          c = mix(c, vec3(1., .93, .8), edge * .06 + wave * .3);
        }
        gl_FragColor = vec4(c * glow * vTone.a + vTone.rgb * .12 * a * vTone.a, a * vTone.a);
      }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  let n = 0;
  return {
    mesh,
    begin: () => void (n = 0),
    /** hx, hz: its way; along: length of a line, cosine of half the angle of a cone; full: 0 to 1. front: metres nearer to the eye */
    put: (kind: number, x: number, z: number, hx: number, hz: number, r: number, along: number, full: number, color: number, alpha = 1, front = 1.3) => {
      if (n === most || r <= 0) return;
      const l = Math.hypot(hx, hz) || 1;
      white.setHex(color, THREE.LinearSRGBColorSpace);
      data.set([x, z, hx / l, hz / l, kind, r, along, full, white.r, white.g, white.b, alpha, 0, front, 0, 0], n++ * 16);
    },
    send: () => {
      g.instanceCount = n;
      mesh.visible = n > 0;
      if (n) buffer.clearUpdateRanges(), buffer.addUpdateRange(0, n * 16), (buffer.needsUpdate = true);
    },
  };
};
export type Marks = ReturnType<typeof createMarks>;

/**
 * What one is looking for: a soft light around it, a thin shaft and a sign that floats above. It lies over everything, so it is seen at night and
 * behind trees as well; three at the most shine fully.
 */
export const createBeacons = (u: Shared, most = 12) => {
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(2, 2);
  g.setAttribute('position', q.getAttribute('position'));
  g.setIndex(q.getIndex());
  const data = new Float32Array(most * 8);
  const buffer = new THREE.InstancedInterleavedBuffer(data, 8, 1);
  buffer.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('a', new THREE.InterleavedBufferAttribute(buffer, 4, 0));
  g.setAttribute('b', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
  const material = new THREE.ShaderMaterial({ name: 'beacons',
    ...mixing, depthTest: false, uniforms: { clock: u.clock },
    vertexShader: `
      // a: its foot; how high it is; b: half of its width, strength, size of the sign, its own beat
      attribute vec4 a, b; uniform float clock; varying vec2 vAt; varying float vMid, vHigh, vWide, vOn, vSign, vTop;
      void main() {
        float up = b.z * 3.4; vHigh = a.w + up; vWide = max(b.x * 1.7, b.z * 1.4);
        vAt = vec2(position.x * vWide, mix(-b.x * .9, vHigh, position.y * .5 + .5));
        vec4 v = viewMatrix * vec4(a.xyz, 1.);
        // it stands upright in the picture, as the thing itself does
        vec4 w = viewMatrix * vec4(a.x, a.y + vAt.y, a.z, 1.); w.x += vAt.x;
        vMid = a.w * .5; vOn = b.y; vSign = b.z; vTop = a.w + b.z * (1.7 + .28 * sin(clock * 3.4 + b.w));
        gl_Position = projectionMatrix * w;
      }`,
    fragmentShader: `
      uniform float clock; varying vec2 vAt; varying float vMid, vHigh, vWide, vOn, vSign, vTop;
      void main() {
        float beat = .8 + .2 * sin(clock * 3.4), px = fwidth(vAt.y) + .001;
        vec2 h = vec2(vAt.x / vWide, (vAt.y - vMid * .8) / (vMid + vWide * .5)); float halo = pow(max(0., 1. - dot(h, h)), 2.) * .3 * beat;
        float shaft = exp(-pow(vAt.x / (vSign * .22), 2.)) * smoothstep(vTop, vTop * .3, vAt.y) * smoothstep(0., .3, vAt.y) * .34;
        vec2 d = vec2(abs(vAt.x), vAt.y - vTop); float k = d.x / .62 + abs(d.y) - vSign, line = smoothstep(px, -px, k), core = smoothstep(px, -px, k + vSign * .36);
        float dark = smoothstep(vSign * .3 + px, 0., k) * vOn;
        vec3 gold = vec3(1., .8, .36);
        vec3 c = gold * (halo + shaft) * vOn; float al = (halo + shaft) * .15 * vOn;
        c = mix(c, vec3(.02), dark * .75); al = mix(al, 1., dark * .75);
        c = mix(c, mix(gold, vec3(1., .97, .85), core), line * vOn); al = mix(al, 1., line * vOn);
        gl_FragColor = vec4(c, al);
      }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'beacons';
  mesh.frustumCulled = false;
  mesh.renderOrder = 64;
  let n = 0;
  return {
    mesh,
    begin: () => void (n = 0),
    /** metres in the picture; on: 0 to 1 */
    put: (x: number, y: number, z: number, high: number, half: number, on: number, sign: number, beat = 0) => { if (n < most && on > 0) data.set([x, y, z, high, half, on, sign, beat], n++ * 8); },
    send: () => {
      g.instanceCount = n;
      mesh.visible = n > 0;
      if (n) buffer.clearUpdateRanges(), buffer.addUpdateRange(0, n * 8), (buffer.needsUpdate = true);
    },
  };
};

/** The way of a weapon through the air: a bent band of light that is drawn out and fades. */
export const createSlashes = (u: Shared, most = 20) => {
  const g = new THREE.InstancedBufferGeometry();
  const S = 22;
  const p = [] as number[], i = [] as number[];
  for (let q = 0; q <= S; q++) p.push(q / S, 0, 0, q / S, 1, 0);
  for (let q = 0; q < S; q++) i.push(q * 2, q * 2 + 1, q * 2 + 2, q * 2 + 1, q * 2 + 3, q * 2 + 2);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(i);
  const data = new Float32Array(most * 20);
  const buffer = new THREE.InstancedInterleavedBuffer(data, 20, 1);
  buffer.setUsage(THREE.DynamicDrawUsage);
  ['a', 'b', 'c', 'tone', 'core'].forEach((n, k) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4)));
  g.instanceCount = most;
  const material = new THREE.ShaderMaterial({ name: 'slashes',
    ...mixing, side: THREE.DoubleSide, uniforms: { grain: u.grain, clock: u.clock },
    vertexShader: `
      // a: middle, start; b: way, radius, width; c: from, to (angles), tilt, time
      attribute vec4 a, b, c, tone, core; uniform float clock; varying vec2 vAt; varying vec4 vTone; varying vec3 vCore; varying float vTime;
      void main() {
        float t = (clock - a.w) / c.w; vTime = t; vAt = position.xy; vTone = tone; vCore = core.rgb;
        if (t < 0. || t > 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec3 p;
        if (core.w > .5) {
          // a thrust: a lance of light
          float w = (position.y - .5) * b.w * (1. - position.x * .8) * (1.2 - t); p = vec3(mix(c.x, c.y, position.x) * (.6 + .4 * min(1., t * 5.)), 0., w);
        } else {
          float an = mix(c.x, c.y, position.x); float rr = b.z - b.w * (1. - position.y) * sin(position.x * 2.6 + .25) + t * .25; p = vec3(cos(an) * rr, 0., sin(an) * rr);
          p.y = p.z * sin(c.z); p.z *= cos(c.z);
        }
        vec2 h = b.xy; vec3 q = vec3(p.x * h.x - p.z * h.y, p.y, p.x * h.y + p.z * h.x) + a.xyz;
        vec4 v = viewMatrix * vec4(q, 1.); v.z += .5; gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `
      uniform float clock; varying vec2 vAt; varying vec4 vTone; varying vec3 vCore; varying float vTime; ${NOISE}
      void main() {
        float head = min(1., vTime * 3.2), tail = max(0., vTime * 1.9 - .75), x = vAt.x;
        float on = smoothstep(tail - .02, tail + .35, x) * smoothstep(head + .02, head - .06, x);
        float n = bumps(vec2(x * 5. - vTime * 3., vAt.y * 9.)); float edge = smoothstep(.72, .97, vAt.y) * smoothstep(1., .985, vAt.y), body = pow(vAt.y, 2.2) * (.45 + .75 * n);
        float a = on * (body * .8 + edge * 1.5) * (1. - vTime * .5) * vTone.a;
        gl_FragColor = vec4(mix(vTone.rgb * 1.9, vCore * 1.5, clamp(edge * .85 + pow(body, 4.) * .35, 0., 1.)) * a, a * .3);
      }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  let next = 0;
  const all = (o: number[]) => {
    data.set(o, next * 20);
    next = (next + 1) % most;
    buffer.needsUpdate = true;
  };
  const c = new THREE.Color(), k = new THREE.Color();
  return {
    mesh,
    /** hx, hz: where it goes; r: how far; from, to: angles around that way; tilt: leaning over */
    slash: (x: number, y: number, z: number, hx: number, hz: number, o: { r: number; wide: number; from: number; to: number; tilt?: number; time: number; color: number; core: number; alpha?: number; wait?: number }) => {
      c.setHex(o.color, THREE.LinearSRGBColorSpace);
      k.setHex(o.core, THREE.LinearSRGBColorSpace);
      const l = Math.hypot(hx, hz) || 1;
      all([x, y, z, u.clock.value + (o.wait ?? 0), hx / l, hz / l, o.r, o.wide, o.from, o.to, o.tilt ?? 0, o.time, c.r, c.g, c.b, o.alpha ?? 1, k.r, k.g, k.b, 0]);
    },
    thrust: (x: number, y: number, z: number, hx: number, hz: number, o: { from: number; to: number; wide: number; time: number; color: number; core: number }) => {
      c.setHex(o.color, THREE.LinearSRGBColorSpace);
      k.setHex(o.core, THREE.LinearSRGBColorSpace);
      const l = Math.hypot(hx, hz) || 1;
      all([x, y, z, u.clock.value, hx / l, hz / l, 1, o.wide, o.from, o.to, 0, o.time, c.r, c.g, c.b, 1, k.r, k.g, k.b, 1]);
    },
  };
};

/** What is in the air of a region: pollen, fireflies, embers, rain. It goes round in a box that follows the eye. */
export const createAir = (u: Shared, sheet: THREE.Texture, most = 220) => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  const s = new Float32Array(most * 4);
  for (let i = 0; i < most * 4; i++) s[i] = (0.37 + i * 0.7548776662 + (i % 4) * 0.317) % 1;
  g.setAttribute('spread', new THREE.InstancedBufferAttribute(s, 4));
  const own = { sheet: { value: sheet }, box: { value: new THREE.Vector4(0, 0, 0, 24) }, cell: { value: 0 }, size: { value: 0.05 }, speed: { value: new THREE.Vector3(0.3, 0.1, 0.2) }, tone: { value: new THREE.Color(1, 1, 1) }, glow: { value: 1 }, alpha: { value: 1 }, far: { value: 0 } };
  const material = new THREE.ShaderMaterial({ name: 'air',
    ...mixing, uniforms: { grain: u.grain, clock: u.clock, origin: u.origin, ...own },
    vertexShader: `
      attribute vec4 spread; uniform float clock, size, cell, far; uniform vec3 speed; uniform vec4 box; uniform vec2 origin; varying vec2 vAt; varying float vA;
      void main() {
        float L = box.w; vec3 span = vec3(L, L * .5, L); vec3 q = spread.xyz * span + speed * clock * (.6 + .8 * spread.w) + (far > 0. ? vec3(0.) : vec3(sin(clock * .7 + spread.w * 40.), sin(clock * .5 + spread.x * 40.), cos(clock * .6 + spread.y * 40.)) * .5);
        vec3 c = box.xyz + vec3(origin.x, 0., origin.y); vec3 p = box.xyz + mod(q - c, span) - span * vec3(.5, 0., .5);
        vec4 v = viewMatrix * vec4(p, 1.); vec2 k = position.xy * size * (.6 + .8 * spread.w); float turn = far > 0. ? 0. : clock * (spread.w - .5) * 2. + spread.x * 6.;
        if (far > 0.) { vec2 w = (viewMatrix * vec4(speed, 0.)).xy; turn = atan(w.y, w.x) - 1.5708; k.y *= far; }
        v.xy += vec2(cos(turn) * k.x - sin(turn) * k.y, sin(turn) * k.x + cos(turn) * k.y); gl_Position = projectionMatrix * v;
        vAt = (vec2(mod(cell, 8.), floor(cell / 8.)) + vec2(position.x, -position.y) * .5 + .5) / 8.; vA = far > 0. ? 1. : .35 + .65 * pow(.5 + .5 * sin(clock * (1. + spread.w * 1.5) + spread.y * 30.), 2.);
      }`,
    fragmentShader: `uniform sampler2D sheet; uniform vec3 tone; uniform float glow, alpha; varying vec2 vAt; varying float vA;
      void main() { vec4 s = texture2D(sheet, vAt); float a = s.r * vA * alpha; if (a < .004) discard; gl_FragColor = vec4(mix(tone * (.3 + s.g * .8), mix(tone, vec3(1.), s.g * .7) * 1.5, glow) * a, a * (1. - glow));
      }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  g.instanceCount = 0;
  return { mesh, own, count: (n: number) => void ((g.instanceCount = Math.min(most, Math.round(n))), (mesh.visible = n > 0.5)) };
};

/** How much life somebody has: thin bars that look at the eye, all in one call. */
export const createBars = (u: Shared, most = 40) => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  const data = new Float32Array(most * 12);
  const buffer = new THREE.InstancedInterleavedBuffer(data, 12, 1);
  buffer.setUsage(THREE.DynamicDrawUsage);
  ['a', 'b', 'tone'].forEach((n, k) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4)));
  const material = new THREE.ShaderMaterial({ name: 'bars',
    transparent: true, depthTest: false, depthWrite: false, uniforms: { grain: u.grain, clock: u.clock },
    vertexShader: `attribute vec4 a, b, tone; varying vec2 vAt; varying vec4 vB; varying vec4 vTone; void main() { vec4 v = viewMatrix * vec4(a.xyz, 1.); vec2 s = vec2(b.x, b.y) * -v.z * .001; v.xy += (position.xy - .5) * s; gl_Position = projectionMatrix * v; vAt = position.xy; vB = b; vTone = tone; }`,
    fragmentShader: `varying vec2 vAt; varying vec4 vB; varying vec4 vTone; void main() {
      vec2 px = vec2(1. / vB.x, 1. / vB.y) * 1.6; vec2 e = min(vAt, 1. - vAt); float rim = step(min(e.x / px.x, e.y / px.y), 1.);
      vec3 c = vec3(.02, .018, .016); float full = (vAt.x - px.x) / (1. - 2. * px.x);
      if (rim > .5) c = mix(vec3(.03, .025, .02), vec3(.83, .62, .26), vTone.a); else if (full < vB.z) c = vTone.rgb * (.55 + .75 * vAt.y); else if (full < vB.w) c = vec3(.95, .85, .6);
      gl_FragColor = vec4(c, .92);
    }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  let n = 0;
  return {
    mesh,
    begin: () => void (n = 0),
    /** wide, high: thousandths of the distance; full, was: 0 to 1; gold: with a golden rim */
    put: (x: number, y: number, z: number, wide: number, high: number, full: number, was: number, color: number, gold: number) => {
      if (n === most) return;
      white.setHex(color, THREE.LinearSRGBColorSpace);
      data.set([x, y, z, 0, wide, high, full, was, white.r, white.g, white.b, gold], n++ * 12);
    },
    send: () => {
      g.instanceCount = n;
      mesh.visible = n > 0;
      if (n) buffer.needsUpdate = true;
    },
  };
};

/** A layer before the eye: the corners get darker, and shafts of sunlight fall across the picture. */
export const createLens = (u: Shared) => {
  const own = { ray: { value: new THREE.Color(0, 0, 0) }, dark: { value: 0.5 }, side: { value: -1 }, shape: { value: 1 } };
  const g = new THREE.PlaneGeometry(2, 2);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'lens',
    ...mixing, depthTest: false, uniforms: { grain: u.grain, clock: u.clock, ...own },
    vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform float clock, dark, side, shape; uniform vec3 ray; varying vec2 vAt; ${NOISE}
      void main() {
        float v = smoothstep(.55, 1.5, length(vAt * vec2(.95, .9))) * dark; vec2 p = vec2(vAt.x * side * shape + 1., 1.35 - vAt.y); float an = atan(p.x, p.y), l = length(p);
        float s = bumps(vec2(an * 9. + clock * .05, clock * .07)) * .65 + bumps(vec2(an * 23. - clock * .04, 3. + clock * .05)) * .35;
        s = smoothstep(.42, .85, s) * smoothstep(2.3, .2, l); gl_FragColor = vec4(ray * (s + .22 * smoothstep(1.9, 0., l)), v);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  return { mesh, own };
};
