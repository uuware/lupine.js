import * as THREE from 'three';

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

/** A box with round edges, around 0. */
export const roundBox = (width: number, height: number, depth: number, radius: number, segments = 3): THREE.BufferGeometry => {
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

/**
 * Several geometries as one, each with a color of its own (vertex colors: material.vertexColors = true): a whole figure
 * with one draw call.
 */
export const paintTogether = (parts: { geometry: THREE.BufferGeometry; color: THREE.ColorRepresentation; at?: [number, number, number]; turn?: [number, number, number]; scale?: number | [number, number, number] }[]): THREE.BufferGeometry => {
  const [position, normal, color]: number[][] = [[], [], []];
  const c = new THREE.Color();
  for (const p of parts) {
    const g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone();
    const s = p.scale ?? 1;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...(p.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.turn ?? [0, 0, 0]))), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s)));
    c.set(p.color);
    const [ps, ns] = [g.getAttribute('position').array, g.getAttribute('normal').array];
    for (let i = 0; i < ps.length; i++) {
      position.push(ps[i]);
      normal.push(ns[i]);
    }
    for (let i = 0; i < ps.length / 3; i++) color.push(c.r, c.g, c.b);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return out;
};
