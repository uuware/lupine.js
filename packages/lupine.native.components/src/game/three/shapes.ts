import * as THREE from 'three';
import { movePoints, quicken, turnNormals } from './quick';

/** The part of a canvas context that outlines are drawn with. */
export interface Pen {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number): void;
}

/**
 * An outline as a body with soft edges. The outline is drawn as on a canvas (y down) around 0, about 1 from the middle to
 * the edge. size: its radius, height: how thick, bevel: how round its edges are. It lies in the xy plane around 0; flat:
 * on the ground (y up).
 */
export const outlineBody = (outline: (pen: Pen) => void, o: { size: number; height: number; bevel: number; wide?: number; segments?: number; curve?: number; flat?: boolean }) => {
  const wide = o.wide ?? o.bevel;
  const k = o.size - wide;
  const shape = new THREE.Shape();
  outline({
    moveTo: (x, y) => shape.moveTo(x * k, -y * k),
    lineTo: (x, y) => shape.lineTo(x * k, -y * k),
    bezierCurveTo: (a, b, c, d, x, y) => shape.bezierCurveTo(a * k, -b * k, c * k, -d * k, x * k, -y * k),
  });
  const depth = Math.max(0.001, o.height - o.bevel * 2);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: wide, bevelThickness: o.bevel, bevelSegments: o.segments ?? 3, curveSegments: o.curve ?? 4 });
  geometry.translate(0, 0, -depth / 2);
  return o.flat ? geometry.rotateX(-Math.PI / 2) : geometry;
};

// for a number of segments: the points of a cube as directions of its round edges, and the side each of them is on
const cubes = new Map<number, { way: Float64Array; side: Float64Array; uv: Float32Array; index: Uint16Array | Uint32Array; groups: THREE.BufferGeometry['groups'] }>();
const cubeOf = (segments: number) => {
  const known = cubes.get(segments);
  if (known) return known;
  const n = segments * 2 + 1, middle = 1 / n;
  const g = new THREE.BoxGeometry(2, 2, 2, n, n, n);
  const at = g.attributes.position.array;
  // the middle strip is the flat side, the others are the round edge
  const bend = (a: number) => (Math.abs(a) <= middle + 1e-6 ? 0 : Math.tan((((Math.abs(a) - middle) / (1 - middle)) * Math.PI) / 4) * Math.sign(a));
  const [way, side] = [new Float64Array(at.length), new Float64Array(at.length)];
  for (let i = 0; i < at.length; i += 3) {
    const x = bend(at[i]), y = bend(at[i + 1]), z = bend(at[i + 2]), k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    way[i] = x * k;
    way[i + 1] = y * k;
    way[i + 2] = z * k;
    for (let j = i; j < i + 3; j++) side[j] = Math.abs(at[j]) > middle / 2 ? Math.sign(at[j]) : 0;
  }
  const cube = { way, side, uv: g.attributes.uv.array as Float32Array, index: g.index!.array as Uint16Array, groups: g.groups };
  cubes.set(segments, cube);
  return cube;
};

/** A box with round edges, around 0. */
export const roundBox = (width: number, height: number, depth: number, radius: number, segments = 3): THREE.BufferGeometry => {
  quicken();
  const r = Math.min(radius, width / 2, height / 2, depth / 2);
  // a sphere that is pulled apart: every corner of it goes to a corner of the box
  const { way, side, uv, index, groups } = cubeOf(segments);
  const x = width / 2 - r, y = height / 2 - r, z = depth / 2 - r;
  const at = new Float32Array(way.length);
  for (let i = 0, end = way.length; i < end; i += 3) {
    at[i] = side[i] * x + way[i] * r;
    at[i + 1] = side[i + 1] * y + way[i + 1] * r;
    at[i + 2] = side[i + 2] * z + way[i + 2] * r;
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(index.slice(), 1));
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(way), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv.slice(), 2));
  for (const { start, count, materialIndex } of groups) g.addGroup(start, count, materialIndex);
  // three computes the sphere around it when it is asked for: a part of paintTogether never is
  return g;
};

export interface PlacedPart {
  geometry: THREE.BufferGeometry;
  at?: [number, number, number];
  turn?: [number, number, number];
  scale?: number | [number, number, number];
}
export interface JoinedPart extends PlacedPart {
  /** attributes of all points of this part: { color: [r, g, b], kind: [2] }; the first part says which there are */
  values?: { readonly [name: string]: readonly number[] };
}
export interface PaintedPart extends PlacedPart {
  color: THREE.ColorRepresentation;
}
/** for points that are used at once: it only grows */
let [spareA, spareB] = [new Float32Array(0), new Float32Array(0)];
const floatsOf = (a: any): Float32Array => {
  if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) return a.array;
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) out.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
  return out;
};

/**
 * Several geometries as one, placed, turned and scaled: a whole figure with one draw call. What the points of a part have
 * in common (its color, what it is made of) are its values. indexed: corners that triangles share are kept once, a fifth
 * to a half of the points, less work for the graphics card and faster to make; without, every triangle has three points
 * of its own, as long as you bend, cut or join the result yourself. The parts are left as they were.
 */
export const joinParts = (parts: JoinedPart[], o: { indexed?: boolean } = {}): THREE.BufferGeometry => {
  quicken();
  let points = 0, corners = 0;
  for (const { geometry: g } of parts) {
    const n = g.attributes.position.count, c = g.index ? g.index.count : n;
    points += o.indexed ? n : c;
    corners += c;
  }
  const [position, normal] = [new Float32Array(points * 3), new Float32Array(points * 3)];
  const extra = Object.entries(parts[0]?.values ?? {}).map(([name, v]) => ({ name, size: v.length, list: new Float32Array(points * v.length) }));
  const index = !o.indexed ? null : points > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
  const [m, n3, move, turn, size, angles] = [new THREE.Matrix4(), new THREE.Matrix3(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Euler()];
  let [point, corner] = [0, 0];
  for (const p of parts) {
    const s = p.scale ?? 1;
    const { at: place, turn: way } = p;
    if (place) move.set(place[0], place[1], place[2]);
    else move.set(0, 0, 0);
    if (way) turn.setFromEuler(angles.set(way[0], way[1], way[2]));
    else turn.identity();
    m.compose(move, turn, typeof s === 'number' ? size.set(s, s, s) : size.set(s[0], s[1], s[2]));
    const from = floatsOf(p.geometry.attributes.position), list = p.geometry.index?.array;
    // each point once
    const direct = o.indexed || !list;
    if (!direct && spareA.length < from.length) [spareA, spareB] = [new Float32Array(from.length * 2), new Float32Array(from.length * 2)];
    const at = direct ? position.subarray(point * 3, point * 3 + from.length) : spareA;
    const to = direct ? normal.subarray(point * 3, point * 3 + from.length) : spareB;
    movePoints(from, at, m.elements);
    turnNormals(floatsOf(p.geometry.attributes.normal), to, n3.getNormalMatrix(m).elements);
    const first = point * 3;
    if (direct) {
      if (index) {
        if (list) for (let i = 0, end = list.length; i < end; i++) index[corner++] = point + list[i];
        else for (let i = point, end = point + from.length / 3; i < end; i++) index[corner++] = i;
      }
      point += from.length / 3;
    } else {
      let k = first;
      for (let i = 0, end = list.length; i < end; i++, k += 3) {
        const j = list[i] * 3;
        position[k] = at[j];
        position[k + 1] = at[j + 1];
        position[k + 2] = at[j + 2];
        normal[k] = to[j];
        normal[k + 1] = to[j + 1];
        normal[k + 2] = to[j + 2];
      }
      point += list.length;
    }
    if (point * 3 === first) continue;
    for (const { name, size, list: all } of extra) {
      const value = p.values?.[name];
      if (!value) continue;
      // the first one, then what is there once more behind it: a few copies instead of a loop
      const [start, end] = [(first / 3) * size, point * size];
      for (let i = 0; i < size; i++) all[start + i] = value[i];
      for (let had = size; start + had < end; had *= 2) all.copyWithin(start + had, start, Math.min(start + had, end - had));
    }
  }
  const out = new THREE.BufferGeometry();
  if (index) out.setIndex(new THREE.BufferAttribute(index, 1));
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  for (const { name, size, list } of extra) out.setAttribute(name, new THREE.BufferAttribute(list, size));
  return out;
};

/** Several geometries as one (joinParts), each with a color of its own: vertex colors, material.vertexColors = true. */
export const paintTogether = (parts: PaintedPart[], o: { indexed?: boolean } = {}): THREE.BufferGeometry => {
  const c = new THREE.Color();
  const g = joinParts(parts.map((p) => (c.set(p.color), { geometry: p.geometry, at: p.at, turn: p.turn, scale: p.scale, values: { color: [c.r, c.g, c.b] } })), o);
  // no parts: still a geometry that a material with vertex colors takes
  if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(0), 3));
  return g;
};
