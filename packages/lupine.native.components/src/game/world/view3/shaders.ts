import * as THREE from 'three';
import { FINE_SPAN, TILE_SPAN } from './sizes';

// Pieces of shaders that the land, its plants, the water and the marks on the ground share.

/** what all of them know; one object, so that setting it once is enough */
export const createShared = (M: number, layers: number) => ({
  clock: { value: 0 },
  grain: { value: grain() as THREE.Texture },
  /** where the middle of the picture lies in the pictures of the land, metres */
  origin: { value: new THREE.Vector2() },
  heights: { value: null as THREE.Texture | null },
  tiles: { value: null as THREE.Texture | null },
  metre: { value: M },
  wind: { value: new THREE.Vector3(0.8, 0.5, 0.35) },
  /** how wet it is, how dark (night) */
  wet: { value: 0 },
  night: { value: 0 },
  clouds: { value: 0.5 },
  /** the light that the player carries at night: x, z, radius, strength */
  lantern: { value: new THREE.Vector4(0, 0, 8, 0) },
  /** those who bend the grass: x, z, radius */
  feet: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  groundColor: { value: null as THREE.Texture | null },
  groundDetail: { value: null as THREE.Texture | null },
  leavesColor: { value: null as THREE.Texture | null },
  leavesDetail: { value: null as THREE.Texture | null },
  /** for each kind of ground: tint and size; layer, roughness */
  looks: { value: Array.from({ length: 24 }, () => new THREE.Vector4(1, 1, 1, 0.25)) },
  looks2: { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, 0.9, 0, 0)) },
  cliff: { value: new THREE.Vector4(1, 1, 1, 0) },
  leafLight: { value: 0.55 },
  layers: { value: layers },
});
/** 256 x 256 random numbers, two in each point: what `bumps` reads instead of working them out in every pixel */
const grain = () => {
  const n = 256, d = new Uint8Array(n * n * 2);
  let s = 12345;
  for (let i = 0; i < d.length; i++) (s = (Math.imul(s, 1103515245) + 12345) >>> 0), (d[i] = s >>> 23);
  return Object.assign(new THREE.DataTexture(d, n, n, THREE.RGFormat, THREE.UnsignedByteType), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1, needsUpdate: true });
};
export type Shared = ReturnType<typeof createShared>;

export const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
uniform sampler2D grain;
vec2 bumps2(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return texture2D(grain, (i + f + .5) / 256.).rg; }
float bumps(vec2 p) { return bumps2(p).r; }`;
/** height of the land at a place, from the middle of the picture, metres */
export const HEIGHT = `
uniform highp sampler2D heights; uniform vec2 origin; uniform float metre;
float landAt(vec2 p) { return texture2D(heights, (((p + origin) / metre - .5) * 2. + .5) / ${FINE_SPAN}.).r; }`;
export const TILES = `
uniform highp sampler2D tiles;
vec4 tileAt(vec2 p) { ivec2 i = ivec2(floor((p + origin) / metre)); return texelFetch(tiles, ivec2(i.x & ${TILE_SPAN - 1}, i.y & ${TILE_SPAN - 1}), 0); }`;
export const WIND = `
uniform float clock; uniform vec3 wind;
vec3 windAt(vec3 p, float much) {
  float gust = sin(p.x * .21 + p.z * .13 + clock * 1.1) * .5 + sin(p.x * .07 - clock * .43) * .5 + .55;
  float flutter = sin(clock * 5.2 + p.x * 2.1 + p.z * 1.7 + p.y) * .22;
  float a = (gust + flutter) * wind.z * much;
  return vec3(wind.x * a, -abs(a) * .28, wind.y * a);
}`;
/** shadows of clouds that move over the land, 0.45 to 1 */
export const CLOUDS = `
uniform float clouds;
float cloudAt(vec2 p, float t) { float c = bumps(p * .031 + t * vec2(.05, .03)) * .7 + bumps(p * .083 - t * vec2(.02, .05)) * .3; return 1. - clouds * smoothstep(.42, .72, c); }`;

/** the light that the player carries, 0 to 1 and more */
export const LANTERN = `
uniform vec4 lantern;
float lanternAt(vec2 p) { float l = max(1. - length(p - lantern.xy) / lantern.z, 0.); return l * l * lantern.w; }`;
export const LANTERN_COLOR = 'vec3(2.3, 1.02, .34)';

/** NOISE for a pixel of a shader that works with half numbers: places need whole ones */
export const FINE_NOISE = `precision highp float;${NOISE}
precision mediump float;`;

type Shader = { uniforms: any; vertexShader: string; fragmentShader: string };
/** colors and lights with half numbers, which many phones work out twice as fast; shadows, and all that says highp, keep whole ones.
 * (a uniform that both shaders have must be the same in both: they all say highp) */
export const halve = (shader: Shader) => {
  const name = '#include <shadowmap_pars_fragment>';
  shader.fragmentShader = `precision mediump float;\n${shader.fragmentShader.replace(name, `precision highp float;\n${name}\nprecision mediump float;`)}`;
};
/** replaces pieces of a built-in shader; says so when one isn't there (another version of three.js) */
export const patch = (shader: Shader, where: 'vertexShader' | 'fragmentShader', list: readonly (readonly [string, string])[]) => {
  for (const [name, code] of list) {
    if (!shader[where].includes(name)) throw new Error(`view3: ${name} is not in the shader`);
    shader[where] = shader[where].replace(name, code);
  }
};

/** The last step of every colour. toneMappingExposure carries two numbers: its whole part is the night in hundredths, the rest a tenth of the brightness. At night colours go over into a pale
 * blue-green, bodies much less than the land, and what is warm stays warm: fires, eyes, flowers and what is announced stand out, and nothing has to be black. Very bright things keep their colour. */
export const TONES = `
vec3 CustomToneMapping(vec3 c) {
  float packed = floor(toneMappingExposure), soft = floor(packed / 128.); float dusk = (packed - soft * 128.) * .01; soft *= .125; c = max(c * fract(toneMappingExposure) * 10., 0.);
  float l = dot(c, vec3(.3, .56, .14)), warm = clamp((c.r - max(c.g, c.b)) / (l + .02) * 1.1, 0., 1.);
  float pale = .5;
  #ifdef BODY
    pale = .15;
  #endif
  // what lies in the shade goes to a deep blue, what is lit by the moon to a pale green
  c = mix(c, l * mix(vec3(.3, .98, 1.12), vec3(.72, 1.1, .8), smoothstep(.04, .42, l)), dusk * pale * (1. - warm));
  // for a dark theme: large bright places are held down, shadows and middle tones stay as they are, all of it a little cooler; bodies hardly change, what warns not at all
  #ifdef BODY
    soft *= .2;
  #endif
  float light = dot(c, vec3(.25, .65, .1)), over = max(light - .09 - .05 * dusk, 0.);
  c *= mix(vec3(1.), vec3(.92, .985, 1.08) * ((light - over + over / (1. + over * (3.4 - .8 * dusk))) / max(light, .001)), soft);
  float peak = max(c.r, max(c.g, c.b));
  if (peak < .74) return c;
  float d = .26, top = 1. - d * d / (peak + d - .74);
  c *= top / peak;
  return mix(c, vec3(top), 1. - 1. / (.15 * (peak - top) + 1.));
}`;
/** soft: 0, or up to 1 for a dark theme */
export const packTone = (bright: number, night: number, soft = 0) => Math.round(soft * 8) * 128 + Math.round(Math.min(1, Math.max(0, night)) * 100) + Math.min(9.9, Math.max(0.01, bright)) / 10;
