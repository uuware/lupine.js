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
  g.computeBoundingSphere();
  return g;
};

export interface PaintedPart {
  geometry: THREE.BufferGeometry;
  color: THREE.ColorRepresentation;
  at?: [number, number, number];
  turn?: [number, number, number];
  scale?: number | [number, number, number];
}
const floatsOf = (a: any): Float32Array => {
  if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) return a.array;
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) out.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
  return out;
};

/**
 * Several geometries as one, each with a color of its own (vertex colors: material.vertexColors = true): a whole figure
 * with one draw call. indexed: corners that triangles share are kept once, a fifth to a half of the points, less work for
 * the graphics card and faster to make; without, every triangle has three points of its own, as long as you bend, cut or
 * join the result yourself.
 */
export const paintTogether = (parts: PaintedPart[], o: { indexed?: boolean } = {}): THREE.BufferGeometry => {
  quicken();
  let points = 0, corners = 0;
  for (const { geometry: g } of parts) {
    const n = g.attributes.position.count, c = g.index ? g.index.count : n;
    points += o.indexed ? n : c;
    corners += c;
  }
  const [position, normal, color] = [new Float32Array(points * 3), new Float32Array(points * 3), new Float32Array(points * 3)];
  const index = !o.indexed ? null : points > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
  const [c, m, n3, move, turn, size, angles] = [new THREE.Color(), new THREE.Matrix4(), new THREE.Matrix3(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Euler()];
  let [point, corner] = [0, 0];
  for (const p of parts) {
    const s = p.scale ?? 1;
    m.compose(move.set(...(p.at ?? [0, 0, 0])), turn.setFromEuler(angles.set(...(p.turn ?? [0, 0, 0]))), typeof s === 'number' ? size.set(s, s, s) : size.set(...s));
    c.set(p.color);
    const from = floatsOf(p.geometry.attributes.position), list = p.geometry.index?.array;
    // each point once
    const direct = o.indexed || !list;
    const at = direct ? position.subarray(point * 3, point * 3 + from.length) : new Float32Array(from.length);
    const to = direct ? normal.subarray(point * 3, point * 3 + from.length) : new Float32Array(from.length);
    movePoints(from, at, m.elements);
    turnNormals(floatsOf(p.geometry.attributes.normal), to, n3.getNormalMatrix(m).elements);
    const first = point * 3;
    if (direct) {
      if (index) {
        const count = list ? list.length : from.length / 3;
        for (let i = 0; i < count; i++) index[corner++] = point + (list ? list[i] : i);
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
    const { r, g, b } = c;
    for (let k = first, end = point * 3; k < end; k += 3) {
      color[k] = r;
      color[k + 1] = g;
      color[k + 2] = b;
    }
  }
  const out = new THREE.BufferGeometry();
  if (index) out.setIndex(new THREE.BufferAttribute(index, 1));
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return out;
};
