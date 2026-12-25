import * as THREE from 'three';

/** One of a crowd: change it, the picture follows with the next crowd.update(). */
export interface Member {
  x: number;
  y: number;
  z: number;
  /** radians around the y axis */
  turn: number;
  /** leaning, around the x and z axis */
  tiltX: number;
  tiltZ: number;
  scale: number;
  /** flatter and wider: 1 is as it is, 0.8 is squashed; the volume stays */
  squash: number;
  color: THREE.Color;
  visible: boolean;
}
export interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** true (default): times the color of the member; false: only the material's (eyes, wheels, windows) */
  tinted?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/**
 * Many of the same thing (cars, animals, balls) with one draw call for each of its parts.
 *   const cars = createCrowd([{ geometry: body, material }, { geometry: wheels, material: dark, tinted: false }], 90);
 *   scene.add(cars.group); const car = cars.add({ x: 3, color: 0xff5544 }); car.x += dt; cars.update();
 */
export const createCrowd = (parts: Part[], most: number) => {
  const group = new THREE.Group();
  const meshes = parts.map((p) => {
    const mesh = new THREE.InstancedMesh(p.geometry, p.material, most);
    mesh.castShadow = p.castShadow ?? false;
    mesh.receiveShadow = p.receiveShadow ?? false;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (p.tinted !== false) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3).fill(1), 3);
    // they are spread over the whole board
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  const members: Member[] = [];
  const matrix = new THREE.Matrix4();
  const place = new THREE.Vector3();
  const size = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  let shown: Member[] = [];
  const ray = new THREE.Raycaster();
  return {
    group, meshes, members,
    add: (m: Partial<Omit<Member, 'color'>> & { color?: THREE.ColorRepresentation } = {}): Member => {
      if (members.length >= most) throw new Error(`createCrowd: more than ${most}`);
      const member: Member = { x: 0, y: 0, z: 0, turn: 0, tiltX: 0, tiltZ: 0, scale: 1, squash: 1, visible: true, ...m, color: new THREE.Color(m.color ?? 0xffffff) };
      members.push(member);
      return member;
    },
    remove: (member: Member) => {
      const i = members.indexOf(member);
      if (i >= 0) members.splice(i, 1);
    },
    clear: () => void (members.length = 0),
    /** once a frame, after everything has moved */
    update: () => {
      shown = members.filter((m) => m.visible && m.scale > 0);
      shown.forEach((m, i) => {
        const wide = m.scale / Math.sqrt(m.squash);
        matrix.compose(place.set(m.x, m.y, m.z), q.setFromEuler(euler.set(m.tiltX, m.turn, m.tiltZ)), size.set(wide, m.scale * m.squash, wide));
        for (const mesh of meshes) {
          mesh.setMatrixAt(i, matrix);
          if (mesh.instanceColor) mesh.setColorAt(i, m.color);
        }
      });
      for (const mesh of meshes) {
        mesh.count = shown.length;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        // for picking
        mesh.boundingSphere = null;
      }
    },
    /** the one under a touch (at.ndc of ThreeView), the nearest */
    pick: (ndc: THREE.Vector2, camera: THREE.Camera): Member | null => {
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(meshes, false)[0];
      return hit?.instanceId === undefined ? null : shown[hit.instanceId] ?? null;
    },
  };
};
export type Crowd = ReturnType<typeof createCrowd>;
