import assert from 'node:assert';
import { it } from 'node:test';
import * as THREE from 'three';
import { quicken } from './quick';
import { joinParts, PaintedPart, paintTogether, roundBox } from './shapes';

const near = (a: ArrayLike<number>, b: ArrayLike<number>, by: number, what: string) => {
  assert.equal(a.length, b.length, what);
  let most = 0;
  for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i]));
  assert.ok(most <= by, `${what}: ${most}`);
};
// the same with the methods of three, point by point
const slowBox = (width: number, height: number, depth: number, radius: number, segments = 3): THREE.BufferGeometry => {
  const r = Math.min(radius, width / 2, height / 2, depth / 2);
  // a sphere that is pulled apart: every corner of it goes to a corner of the box
  const g = new THREE.BoxGeometry(2, 2, 2, segments * 2 + 1, segments * 2 + 1, segments * 2 + 1);
  const at = g.getAttribute('position') as THREE.BufferAttribute;
  const normal = g.getAttribute('normal') as THREE.BufferAttribute;
  const [v, inner] = [new THREE.Vector3(), new THREE.Vector3(width / 2 - r, height / 2 - r, depth / 2 - r)];
  const middle = 1 / (segments * 2 + 1);
  // the middle strip is the flat side, the others are the round edge
  const bend = (a: number) => (Math.abs(a) <= middle + 1e-6 ? 0 : Math.tan((((Math.abs(a) - middle) / (1 - middle)) * Math.PI) / 4) * Math.sign(a));
  for (let i = 0; i < at.count; i++) {
    v.set(at.getX(i), at.getY(i), at.getZ(i));
    const side = [Math.sign(v.x), Math.sign(v.y), Math.sign(v.z)];
    v.set(bend(v.x), bend(v.y), bend(v.z)).normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
    at.setXYZ(i, side[0] * inner.x * (Math.abs(at.getX(i)) > middle / 2 ? 1 : 0) + v.x * r, side[1] * inner.y * (Math.abs(at.getY(i)) > middle / 2 ? 1 : 0) + v.y * r, side[2] * inner.z * (Math.abs(at.getZ(i)) > middle / 2 ? 1 : 0) + v.z * r);
  }
  g.computeBoundingSphere();
  return g;
};
const slowTogether = (parts: PaintedPart[]) => {
  const out: { [name: string]: number[] } = { position: [], normal: [], color: [] };
  for (const p of parts) {
    const g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone(), s = p.scale ?? 1, c = new THREE.Color(p.color);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...(p.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.turn ?? [0, 0, 0]))), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s)));
    for (const name of ['position', 'normal']) out[name].push(...g.attributes[name].array);
    for (let i = 0; i < g.attributes.position.count; i++) out.color.push(c.r, c.g, c.b);
  }
  return out;
};
const parts = (): PaintedPart[] => [
  { geometry: roundBox(2, 0.4, 1, 0.13), color: '#c98f56', at: [1, 2, -3], turn: [0.3, -0.2, 1] },
  { geometry: new THREE.SphereGeometry(1, 12, 8), color: '#ffffff', scale: [1, 0.4, 2] },
  { geometry: new THREE.IcosahedronGeometry(1, 1), color: '#123456', scale: 0.5, at: [0, 1, 0] },
];
it('the plain loops give what three gives', () => {
  const run = () => {
    const g = new THREE.TorusKnotGeometry(1, 0.3, 40, 8);
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.4, 1, -2)).scale(new THREE.Vector3(1, 2, 0.5)).setPosition(3, 1, 2);
    g.applyMatrix4(m);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const [p, n, s, b] = [g.attributes.position.array.slice(), g.attributes.normal.array.slice(), g.boundingSphere!.clone(), g.boundingBox!.clone()];
    g.computeVertexNormals();
    const loose = g.toNonIndexed();
    const flat = Object.values(loose.attributes).flatMap((a) => [...a.array, a.itemSize]);
    loose.computeVertexNormals();
    return { flat, p, n, s, b, v: g.attributes.normal.array.slice(), l: loose.attributes.normal.array.slice() };
  };
  const a = run();
  const [boxes, all] = [[[1, 1, 1, 0.19, 4], [3, 0.2, 1, 0.5, 3], [2, 2, 2, 0.1, 1]].map((v) => slowBox(v[0], v[1], v[2], v[3], v[4])), slowTogether(parts())];
  quicken();
  const b = run();
  near(a.flat, b.flat, 1e-6, 'a point for each corner');
  near(a.p, b.p, 1e-6, 'points');
  near(a.n, b.n, 1e-6, 'normals');
  near(a.v, b.v, 1e-6, 'normals of corners');
  near(a.l, b.l, 1e-6, 'normals of triangles');
  near([a.s.radius, ...a.s.center.toArray(), ...a.b.min.toArray(), ...a.b.max.toArray()], [b.s.radius, ...b.s.center.toArray(), ...b.b.min.toArray(), ...b.b.max.toArray()], 1e-6, 'around it');
  [[1, 1, 1, 0.19, 4], [3, 0.2, 1, 0.5, 3], [2, 2, 2, 0.1, 1]].forEach((v, i) => {
    const g = roundBox(v[0], v[1], v[2], v[3], v[4]);
    for (const name of ['position', 'normal', 'uv']) near(boxes[i].attributes[name].array, g.attributes[name].array, 1e-6, `box ${i} ${name}`);
    near(boxes[i].index!.array, g.index!.array, 0, 'index');
  });
  const now = paintTogether(parts()), small = paintTogether(parts(), { indexed: true }), wide = small.toNonIndexed();
  for (const name of ['position', 'normal', 'color']) {
    near(all[name], now.attributes[name].array, 1e-6, name);
    near(all[name], wide.attributes[name].array, 1e-6, `${name}, indexed`);
  }
  assert.ok(small.attributes.position.count < now.attributes.position.count * 0.5);
  // values of any size, for all points of a part
  const box = () => new THREE.BoxGeometry(1, 1, 1);
  const mixed = joinParts([{ geometry: box(), values: { kind: [3, 1], slot: [7] } }, { geometry: box(), at: [0, 2, 0], values: { kind: [5, 0], slot: [9] } }]);
  assert.deepEqual([...mixed.attributes.kind.array], [...Array(36).fill([3, 1]).flat(), ...Array(36).fill([5, 0]).flat()]);
  assert.deepEqual([...mixed.attributes.slot.array], [...Array(36).fill(7), ...Array(36).fill(9)]);
  // two of them can be thrown away on their own
  assert.notEqual(roundBox(1, 1, 1, 0.1).index, roundBox(1, 1, 1, 0.1).index);
});
