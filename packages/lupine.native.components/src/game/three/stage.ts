import * as THREE from 'three';

/**
 * Moves a camera back (or widens an orthographic one) until a box of the world just fits into the view, keeping the
 * direction in which it looks. margin: free room at the edges, parts of the view (0.04). shift: where the middle of the
 * box is shown, parts of the height (0.1: a tenth higher), for room under it.
 */
export const fitCamera = (camera: THREE.PerspectiveCamera | THREE.OrthographicCamera, box: THREE.Box3, width: number, height: number, o: { margin?: number; shift?: number } = {}) => {
  const room = 1 - (o.margin ?? 0.04) * 2;
  const corners = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
  camera.updateMatrixWorld();
  const [right, up, ahead] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  camera.matrixWorld.extractBasis(right, up, ahead);
  ahead.negate();
  const middle = box.getCenter(new THREE.Vector3());
  const seen = corners.map((c) => c.clone().sub(middle)).map((c) => ({ x: c.dot(right), y: c.dot(up), z: c.dot(ahead) }));
  const aspect = width / height;
  if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
    const cam = camera as THREE.OrthographicCamera;
    const [x1, x2] = [Math.min(...seen.map((c) => c.x)), Math.max(...seen.map((c) => c.x))];
    const [y1, y2] = [Math.min(...seen.map((c) => c.y)), Math.max(...seen.map((c) => c.y))];
    const half = Math.max((x2 - x1) / 2 / aspect, (y2 - y1) / 2) / room;
    Object.assign(cam, { left: -half * aspect, right: half * aspect, top: half, bottom: -half, zoom: 1 });
    const far = Math.max(...seen.map((c) => Math.abs(c.z))) + 1;
    cam.position.copy(middle).addScaledVector(right, (x1 + x2) / 2).addScaledVector(up, (y1 + y2) / 2 - (o.shift ?? 0) * 2 * half).addScaledVector(ahead, -far * 2);
    cam.near = 0.01;
    cam.far = far * 4;
  } else {
    const cam = camera as THREE.PerspectiveCamera;
    cam.aspect = aspect;
    const tan = Math.tan((cam.fov * Math.PI) / 360) * room;
    // the box is lopsided when it is seen from above: find the place where both sides are as near to the edge
    let [cx, cy, away] = [0, 0, 0];
    for (let i = 0; i < 24; i++) {
      away = Math.max(...seen.map((c) => Math.max(Math.abs(c.x - cx) / (tan * aspect), Math.abs(c.y - cy) / tan) - c.z), 0.01);
      const sx = seen.map((c) => (c.x - cx) / (away + c.z));
      const sy = seen.map((c) => (c.y - cy) / (away + c.z));
      cx += ((Math.max(...sx) + Math.min(...sx)) / 2) * away;
      cy += ((Math.max(...sy) + Math.min(...sy)) / 2) * away;
    }
    cam.position.copy(middle).addScaledVector(right, cx).addScaledVector(up, cy - (o.shift ?? 0) * 2 * (tan / room) * away).addScaledVector(ahead, -away);
    cam.near = Math.max(0.01, away / 50);
    cam.far = away * 6;
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
};

/**
 * Light for a friendly picture: from the sky, and a sun that throws soft shadows. around: what the shadows have to cover.
 */
export const addDaylight = (scene: THREE.Scene, o: { around?: THREE.Box3; sky?: THREE.ColorRepresentation; ground?: THREE.ColorRepresentation; sun?: THREE.ColorRepresentation; strength?: number; from?: THREE.Vector3; shadow?: number } = {}) => {
  const strength = o.strength ?? 1;
  const sky = new THREE.HemisphereLight(o.sky ?? 0xffffff, o.ground ?? 0xc9b8d8, 1.7 * strength);
  const sun = new THREE.DirectionalLight(o.sun ?? 0xfff4e0, 2.1 * strength);
  const box = o.around ?? new THREE.Box3(new THREE.Vector3(-6, 0, -6), new THREE.Vector3(6, 2, 6));
  const middle = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  sun.position.copy(middle).addScaledVector((o.from ?? new THREE.Vector3(-0.5, 1.4, 0.55)).clone().normalize(), radius * 2);
  sun.target.position.copy(middle);
  sun.castShadow = true;
  sun.shadow.mapSize.set(o.shadow ?? 1024, o.shadow ?? 1024);
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: radius * 0.5, far: radius * 3.5 });
  scene.add(sky, sun, sun.target);
  return { sky, sun };
};

/** A soft material as of clay or plastic toys. shine: 0 dull to 1 glossy */
export const toyMaterial = (color: THREE.ColorRepresentation = 0xffffff, shine = 0.45) => new THREE.MeshStandardMaterial({ color, roughness: 0.95 - shine * 0.7, metalness: 0 });

/** The place on a level plane (y) under a touch. */
export const onGround = (ndc: THREE.Vector2, camera: THREE.Camera, y = 0): THREE.Vector3 | null => {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
};
