import * as THREE from 'three';

/**
 * three walks through the points of a geometry with getX and setXYZ and a Vector3 for each. Engines without a JIT (every
 * phone) are slow at calls: a scene of a few hundred parts took a second and a half. The same sums, written as plain
 * loops over the arrays, take a quarter of that. Results are the same to the last bit; whatever isn't a plain list of
 * three floats goes the way of three.
 */
type Floats = Float32Array;
const plain = (a: any): a is THREE.BufferAttribute => !!a && a.isBufferAttribute === true && a.array instanceof Float32Array && a.itemSize === 3 && !a.normalized;

/** [x, y, z] of each point moved by a matrix, as Vector3.applyMatrix4 does */
export const movePoints = (from: Floats, to: Floats, m: readonly number[]) => {
  // one by one: [a, b] = m asks an iterator for each of them
  const a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], g = m[6], h = m[7], i = m[8], j = m[9], k = m[10], l = m[11], n = m[12], o = m[13], p = m[14], q = m[15];
  // turned, moved and scaled only: nothing to divide by
  const flat = d === 0 && h === 0 && l === 0 && q === 1;
  for (let s = 0, end = from.length; s < end; s += 3) {
    const x = from[s], y = from[s + 1], z = from[s + 2];
    const w = flat ? 1 : 1 / (d * x + h * y + l * z + q);
    to[s] = (a * x + e * y + i * z + n) * w;
    to[s + 1] = (b * x + f * y + j * z + o) * w;
    to[s + 2] = (c * x + g * y + k * z + p) * w;
  }
};
/** normals turned by a matrix of 3 x 3, of length 1 again */
export const turnNormals = (from: Floats, to: Floats, m: readonly number[]) => {
  const a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], g = m[6], h = m[7], i = m[8];
  for (let s = 0, end = from.length; s < end; s += 3) {
    const x = from[s], y = from[s + 1], z = from[s + 2];
    const u = a * x + d * y + g * z, v = b * x + e * y + h * z, w = c * x + f * y + i * z;
    const k = 1 / (Math.sqrt(u * u + v * v + w * w) || 1);
    to[s] = u * k;
    to[s + 1] = v * k;
    to[s + 2] = w * k;
  }
};

let done = false;
/** Once, before the first scene. */
export const quicken = () => {
  if (done) return;
  done = true;
  const [attribute, geometry, box] = [THREE.BufferAttribute.prototype, THREE.BufferGeometry.prototype, THREE.Box3.prototype];

  const applyMatrix4 = attribute.applyMatrix4;
  attribute.applyMatrix4 = function (this: THREE.BufferAttribute, m) {
    if (!plain(this)) return applyMatrix4.call(this, m) as any;
    movePoints(this.array as Floats, this.array as Floats, m.elements);
    return this as any;
  };
  const applyNormalMatrix = attribute.applyNormalMatrix;
  attribute.applyNormalMatrix = function (this: THREE.BufferAttribute, m) {
    if (!plain(this)) return applyNormalMatrix.call(this, m) as any;
    turnNormals(this.array as Floats, this.array as Floats, m.elements);
    return this as any;
  };

  const setFromBufferAttribute = box.setFromBufferAttribute;
  box.setFromBufferAttribute = function (this: THREE.Box3, from) {
    if (!plain(from)) return setFromBufferAttribute.call(this, from) as any;
    const list = from.array as Floats;
    let [ax, ay, az, bx, by, bz] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0, end = list.length; i < end; i += 3) {
      const x = list[i], y = list[i + 1], z = list[i + 2];
      // a point that isn't a number: three says so
      if (x !== x || y !== y || z !== z) return setFromBufferAttribute.call(this, from) as any;
      if (x < ax) ax = x;
      if (x > bx) bx = x;
      if (y < ay) ay = y;
      if (y > by) by = y;
      if (z < az) az = z;
      if (z > bz) bz = z;
    }
    this.min.set(ax, ay, az);
    this.max.set(bx, by, bz);
    return this as any;
  };

  const computeBoundingSphere = geometry.computeBoundingSphere;
  const around = new THREE.Box3();
  geometry.computeBoundingSphere = function (this: THREE.BufferGeometry) {
    const from = this.attributes.position;
    if (!plain(from) || this.morphAttributes.position || !from.count) return computeBoundingSphere.call(this);
    around.setFromBufferAttribute(from);
    const sphere = this.boundingSphere || (this.boundingSphere = new THREE.Sphere());
    around.getCenter(sphere.center);
    const { x: cx, y: cy, z: cz } = sphere.center;
    const list = from.array as Floats;
    let most = 0;
    for (let i = 0, end = list.length; i < end; i += 3) {
      const x = cx - list[i], y = cy - list[i + 1], z = cz - list[i + 2];
      const far = x * x + y * y + z * z;
      if (!(far <= most)) most = far;
    }
    // not a number: three says so
    if (most !== most) return computeBoundingSphere.call(this);
    sphere.radius = Math.sqrt(most);
  };

  const computeVertexNormals = geometry.computeVertexNormals;
  geometry.computeVertexNormals = function (this: THREE.BufferGeometry) {
    const from = this.attributes.position, had = this.attributes.normal as THREE.BufferAttribute | undefined, index = this.index;
    if (!plain(from) || (had && !plain(had))) return computeVertexNormals.call(this);
    const p = from.array as Floats;
    let normal = had;
    if (!normal || normal.count !== from.count) this.setAttribute('normal', (normal = new THREE.BufferAttribute(new Float32Array(p.length), 3)));
    else (normal.array as Floats).fill(0);
    const n = normal.array as Floats;
    const corners = index ? index.array : null;
    for (let i = 0, end = corners ? corners.length : from.count; i + 2 < end; i += 3) {
      const a = (corners ? corners[i] : i) * 3, b = (corners ? corners[i + 1] : i + 1) * 3, c = (corners ? corners[i + 2] : i + 2) * 3;
      const bx = p[b], by = p[b + 1], bz = p[b + 2];
      const ux = p[c] - bx, uy = p[c + 1] - by, uz = p[c + 2] - bz, vx = p[a] - bx, vy = p[a + 1] - by, vz = p[a + 2] - bz;
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      n[a] += x;
      n[a + 1] += y;
      n[a + 2] += z;
      n[b] += x;
      n[b + 1] += y;
      n[b + 2] += z;
      n[c] += x;
      n[c + 1] += y;
      n[c + 2] += z;
    }
    for (let i = 0, end = n.length; i < end; i += 3) {
      const x = n[i], y = n[i + 1], z = n[i + 2], k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      n[i] = x * k;
      n[i + 1] = y * k;
      n[i + 2] = z * k;
    }
    normal.needsUpdate = true;
  };
  const toNonIndexed = geometry.toNonIndexed;
  geometry.toNonIndexed = function (this: THREE.BufferGeometry) {
    const index = this.index, names = Object.keys(this.attributes);
    if (!index || Object.keys(this.morphAttributes).length) return toNonIndexed.call(this);
    for (const name of names) if ((this.attributes[name] as any).isInterleavedBufferAttribute) return toNonIndexed.call(this);
    const list = index.array, count = list.length;
    const out = new THREE.BufferGeometry();
    for (const name of names) {
      const old = this.attributes[name] as THREE.BufferAttribute, size = old.itemSize, from = old.array;
      const to = new (from.constructor as Float32ArrayConstructor)(count * size);
      if (size === 3) {
        for (let i = 0, k = 0; i < count; i++, k += 3) {
          const j = list[i] * 3;
          to[k] = from[j];
          to[k + 1] = from[j + 1];
          to[k + 2] = from[j + 2];
        }
      } else if (size === 2) {
        for (let i = 0, k = 0; i < count; i++, k += 2) {
          const j = list[i] * 2;
          to[k] = from[j];
          to[k + 1] = from[j + 1];
        }
      } else for (let i = 0, k = 0; i < count; i++) for (let j = list[i] * size, end = j + size; j < end; j++) to[k++] = from[j];
      out.setAttribute(name, new THREE.BufferAttribute(to, size, old.normalized));
    }
    for (const { start, count: n, materialIndex } of this.groups) out.addGroup(start, n, materialIndex);
    return out;
  };
};
