import * as THREE from 'three';
import { CLOUDS, FINE_NOISE, halve, HEIGHT, LANTERN, LANTERN_COLOR, NOISE, patch, Shared, TILES } from './shaders';
import type { Seen } from './seen';
import { TILE_SPAN } from './sizes';

// The land itself: one net that goes with the eye and takes its heights from a picture; and the water, a plain with depth.

/** the kinds of ground around a point, blended by the height of their pictures; rocks where it is steep */
export const createGround = (u: Shared, cells: number, step: number, picture: number) => {
  const shape = new THREE.PlaneGeometry(cells * step, cells * step, cells, cells).rotateX(-Math.PI / 2);
  shape.deleteAttribute('uv');
  // in bands of six rows, and in those column by column: what is seen of a band is one piece of the list
  const BAND = 6;
  const index: number[] = [];
  for (let j = 0; j < cells; j += BAND) for (let i = 0; i < cells; i++) for (let k = j; k < Math.min(cells, j + BAND); k++) {
    const a = k * (cells + 1) + i;
    index.push(a, a + cells + 1, a + 1, a + cells + 1, a + cells + 2, a + 1);
  }
  shape.setIndex(index);
  const material = new THREE.MeshLambertMaterial();
  const place = { value: new THREE.Vector3(0, 0, 1) };
  // (an engine that keeps no source of its functions can't tell the shaders apart by itself)
  material.customProgramCacheKey = () => 'ground';
  material.onBeforeCompile = (s: any) => {
    Object.assign(s.uniforms, u, { place });
    patch(s, 'vertexShader', [
      ['#include <common>', `#include <common>\n${HEIGHT}\nuniform vec3 place; uniform float clock; varying vec3 vLand; varying vec3 vWide; varying vec3 vSoft; ${NOISE} ${CLOUDS} ${TILES} ${LANTERN}`],
      ['#include <beginnormal_vertex>', `
        vec2 land = position.xz * place.z + place.xy;
        float e = metre * .5;
        vec3 objectNormal = normalize(vec3(landAt(land - vec2(e, 0)) - landAt(land + vec2(e, 0)), 2. * e, landAt(land - vec2(0, e)) - landAt(land + vec2(0, e))));`],
      ['#include <begin_vertex>', `vec3 transformed = vec3(land.x, landAt(land), land.y); vLand = transformed;
        vec2 far2 = land + origin; vWide = vec3(cloudAt(far2, clock), .78 + .44 * bumps(far2 * .11) + .12 * (bumps(far2 * .47) - .5), lanternAt(land));
        // what changes slowly is worked out here and not in every pixel: how the edges of the tiles wander, and the shade between things
        e *= .98;
        vSoft = vec3((bumps2(far2 * .7 + 11.3) - .5) * .9, (tileAt(land + vec2(e)).a + tileAt(land - vec2(e)).a + tileAt(land + vec2(e, -e)).a + tileAt(land + vec2(-e, e)).a) * .25);`],
    ]);
    patch(s, 'fragmentShader', [
      ['#include <common>', `#include <common>
        uniform highp sampler2DArray groundColor, groundDetail; uniform highp vec4 looks[24]; uniform highp vec4 looks2[24]; uniform highp vec4 cliff; uniform highp vec2 origin; uniform highp float metre, wet, night; uniform highp sampler2D tiles;
        varying highp vec3 vLand; varying vec3 vWide; varying highp vec3 vSoft; ${FINE_NOISE}
        int groundOf(ivec2 i) { return int(texelFetch(tiles, ivec2(i.x & ${TILE_SPAN - 1}, i.y & ${TILE_SPAN - 1}), 0).r * 255. + .5); }
        float gShade, gWater, gRough, gGloss; vec3 gBump;`],
      ['#include <map_fragment>', `
        // the tile that one stands on and the nearest one beside it; between them the higher stones of both pictures win
        highp vec2 at = vLand.xz + origin;
        highp vec2 p = at / metre + (bumps2(at * 1.9) - .5) * .8 + vSoft.xy;
        highp vec2 cell = floor(p); vec2 f = p - cell - .5, far = abs(f);
        ivec2 i = ivec2(cell), side = far.x > far.y ? ivec2(f.x > 0. ? 1 : -1, 0) : ivec2(0, f.y > 0. ? 1 : -1);
        float q = .5 * smoothstep(.1, .5, max(far.x, far.y));
        gShade = vSoft.z;
        int g1 = groundOf(i), g2 = groundOf(i + side);
        // (sizes of pictures by hand: a device may do anything with textures inside of a condition)
        highp vec2 ax = dFdx(at), ay = dFdy(at);
        float lod = .5 * log2(max(dot(ax, ax), dot(ay, ay)) + 1e-9) + ${(Math.log2(picture) - 0.4).toFixed(2)};
        highp vec4 l1 = looks[g1]; vec2 m1 = looks2[g1].xy;
        vec3 color = texture(groundColor, vec3(at * l1.w, m1.x)).rgb * l1.rgb, det = texture(groundDetail, vec3(at * l1.w, m1.x)).rgb;
        gRough = m1.y;
        if (g1 != g2 && q > .02) {
          highp vec4 l2 = looks[g2]; vec2 m2 = looks2[g2].xy; float lod2 = max(lod + log2(l2.w), 0.);
          vec3 c2 = textureLod(groundColor, vec3(at * l2.w, m2.x), lod2).rgb * l2.rgb, d2 = textureLod(groundDetail, vec3(at * l2.w, m2.x), lod2).rgb;
          float h1 = det.b * .55 + (1. - q) * .8, h2 = d2.b * .55 + q * .8, top = max(h1, h2) - .42;
          float b1 = max(h1 - top, 0.), b2 = max(h2 - top, 0.); q = b2 / (b1 + b2 + .0001);
          color = mix(color, c2, q); det = mix(det, d2, q); gRough = mix(gRough, m2.y, q);
        }
        // steep: rock, seen from the side it faces
        float steep = smoothstep(.86, .7, vNormalLand.y + (det.b - .5) * .16);
        if (steep > .01) {
          highp vec2 uv = (abs(vNormalLand.x) > abs(vNormalLand.z) ? vec2(at.y, vLand.y) : vec2(at.x, vLand.y)) * .24;
          float lod3 = max(lod - 2.06, 0.);
          vec3 cc = textureLod(groundColor, vec3(uv, cliff.w), lod3).rgb * cliff.rgb, cd = textureLod(groundDetail, vec3(uv, cliff.w), lod3).rgb;
          cc *= .55 + .45 * smoothstep(-.6, 2., vLand.y);
          color = mix(color, cc, steep); det = mix(det, cd, steep); gRough = mix(gRough, .88, steep);
        }
        color *= vWide.y * (1. + night * .22);
        // the shore is wet, below the water it gets dark
        gWater = smoothstep(.12, -.3, vLand.y);
        float pools = wet * smoothstep(.55, .35, det.b) * smoothstep(.9, .98, vNormalLand.y);
        color *= 1. - .42 * max(gWater, wet * .5);
        gRough = mix(mix(gRough, .38, gWater * .8), .08, pools);
        gBump = vec3(det.xy * 2. - 1., 0.) * (1. - pools); gGloss = max(pools, gWater * .35);
        diffuseColor.rgb = color * (.5 + .5 * gShade);`],
      ['#include <normal_fragment_maps>', `
        vec3 n0 = normalize(vNormalLand); vec3 tx = normalize(vec3(n0.y, -n0.x, 0.)), tz = cross(tx, n0);
        normal = normalize((viewMatrix * vec4(normalize(n0 + (tx * gBump.x - tz * gBump.y) * .95), 0.)).xyz);`],
      ['#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= vWide.x * (.45 + .55 * gShade); reflectedLight.indirectDiffuse *= .5 + .5 * gShade;
        reflectedLight.indirectDiffuse += (diffuseColor.rgb + .035) * ${LANTERN_COLOR} * vWide.z;
        #if NUM_DIR_LIGHTS > 0
          // only what is wet shines
          if (gGloss > .02) { float lit = clamp(reflectedLight.directDiffuse.g * 3.14 / (diffuseColor.g * directionalLights[0].color.g + .001), 0., 1.);
            reflectedLight.directDiffuse += directionalLights[0].color * lit * gGloss * pow(max(dot(normal, normalize(directionalLights[0].direction + geometryViewDir)), 0.), 90.) * .5; }
        #endif`],
    ]);
    s.vertexShader = s.vertexShader.replace('varying vec3 vLand;', 'varying vec3 vLand; varying vec3 vNormalLand;').replace('vLand = transformed;', 'vLand = transformed; vNormalLand = objectNormal;');
    s.fragmentShader = s.fragmentShader.replace('varying highp vec3 vLand;', 'varying highp vec3 vLand; varying vec3 vNormalLand;');
    halve(s);
  };
  const mesh = new THREE.Mesh(shape, [material]);
  mesh.name = 'ground';
  // after all that stands on it: what they hide costs nothing
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return {
    mesh,
    /** x, z: the middle, on the samples of the heights; wide: 1, or 2 when one is far away */
    move: (x: number, z: number, wide: number) => void place.value.set(x, z, wide),
    /** only what is in the picture is drawn; y: about how high the land is there */
    cut: (seen: Seen, y: number) => {
      const { x: px, y: pz, z: wide } = place.value;
      const s = step * wide, half = (cells * s) / 2;
      const top = seen.far(y - 6) - s, end = seen.near(y + 7) + s;
      shape.groups.length = 0;
      for (let j = 0; j < cells; j += BAND) {
        const z0 = pz - half + j * s, z1 = z0 + Math.min(BAND, cells - j) * s;
        if (z1 < top || z0 > end) continue;
        const w = seen.half(y - 6, z0) + s * 2;
        const a = Math.max(0, Math.floor((seen.x() - w - px + half) / s)), b = Math.min(cells, Math.ceil((seen.x() + w - px + half) / s));
        if (b > a) shape.addGroup((j * cells + a * Math.min(BAND, cells - j)) * 6, (b - a) * Math.min(BAND, cells - j) * 6, 0);
      }
    },
  };
};

export const createWater = (u: Shared) => {
  const look = { shallow: { value: new THREE.Color() }, deep: { value: new THREE.Color() }, sky: { value: new THREE.Color() }, sun: { value: new THREE.Color() }, sunFrom: { value: new THREE.Vector3(0, 1, 0) }, glow: { value: 0 }, shine: { value: 1 }, fogColor: { value: new THREE.Color() }, fog: { value: new THREE.Vector2(30, 90) }, level: { value: -0.3 } };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...u, ...look } as any,
    vertexShader: `uniform float level; varying vec3 vAt; varying float vFar; void main() { vec4 p = modelMatrix * vec4(position, 1.); p.y = level; vAt = p.xyz; vec4 v = viewMatrix * p; vFar = -v.z; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `
      uniform vec3 shallow, deep, sky, sun, sunFrom, fogColor; uniform vec2 fog; uniform float glow, shine, clock, level; varying vec3 vAt; varying float vFar;
      ${NOISE} ${HEIGHT}
      float wave(vec2 p) { return bumps(p * 1.3 + clock * vec2(.35, .22)) * .55 + bumps(p * 2.9 - clock * vec2(.28, .5)) * .3 + bumps(p * 6.7 + clock * vec2(.6, -.4)) * .15; }
      void main() {
        vec2 p = vAt.xz + origin; float depth = level - landAt(vAt.xz);
        if (depth < -.02) discard;
        float e = .09, h = wave(p);
        vec3 n = normalize(vec3(h - wave(p + vec2(e, 0)), e * 2.6, h - wave(p + vec2(0, e))));
        vec3 look = normalize(cameraPosition - vAt);
        float thick = clamp(depth * 1.5, 0., 1.);
        vec3 c = mix(shallow, deep, thick);
        float edge = 1. - pow(max(dot(n, look), 0.), 1.5);
        float hot = pow(max(dot(reflect(-sunFrom, n), look), 0.), 90.) * 2.4 + pow(max(dot(reflect(-sunFrom, n), look), 0.), 14.) * .12;
        float foam = smoothstep(.2, .02, depth + (h - .5) * .22) * smoothstep(.35, .6, bumps(p * 4.2 + clock * .3) + .18);
        vec3 o; float a;
        if (glow > .5) {
          // lava: a dark skin that breaks
          float skin = bumps(p * .9 + clock * .05) * .6 + bumps(p * 2.3 - clock * .08) * .4; float crackle = 1. - abs(skin * 2. - 1.); crackle = pow(crackle, 5.);
          o = mix(deep * .3, shallow, crackle) + shallow * smoothstep(.35, 0., depth) * .9; o *= 1.2 + .3 * sin(clock * 1.3 + p.x * .3); a = 1.;
        } else {
          o = c * (.35 + .65 * dot(sun, vec3(.33)) * .4) + sky * edge * .5 * shine + sun * hot * shine; o = mix(o, vec3(.9, .95, .95) * (.25 + dot(sun, vec3(.12))), foam * .8);
          a = clamp(mix(.35, .93, thick) + edge * .2 + foam + hot, 0., 1.) * smoothstep(-.02, .05, depth);
        }
        o = mix(o, fogColor, smoothstep(fog.x, fog.y, vFar));
        gl_FragColor = vec4(o, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return { mesh, look };
};
