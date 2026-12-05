// What the games use of three.js, in one scene. three.js itself comes from load.ts (native: in the bundle) or
// load.web.ts (the web: loaded when the part is opened), through setThree.
import { createOffscreen, GLContext, loadTexture } from 'lupine.native.core';

let THREE: any;
export const setThree = (three: any) => void (THREE = three);

// 2 x 2: red green / blue yellow
const pixels = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFUlEQVR4nGP4z8DAcACIGf7/f8AAABx6BJ6Y0hFiAAAAAElFTkSuQmCC';

/** simulators without a GPU */
const isSlow = (gl: GLContext) => /software|swiftshader/i.test(gl.getParameter(gl.RENDERER));

export const makeRenderer = (gl: GLContext) => {
  const renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl, antialias: true });
  renderer.setPixelRatio(isSlow(gl) ? 0.5 : gl.canvas.width / gl.canvas.clientWidth);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return renderer;
};

const label = (text: string, background: string) => {
  const canvas = createOffscreen(256, 128) as any;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 112);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 52px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 66);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

export const makeScene = (gl: GLContext) => {
  const renderer = makeRenderer(gl);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9cc9ee');
  scene.fog = new THREE.Fog('#9cc9ee', 14, 34);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 7, 11);
  camera.lookAt(0, 0.6, 0);

  scene.add(new THREE.AmbientLight('#ffffff', 0.35));
  scene.add(new THREE.HemisphereLight('#cfe8ff', '#556644', 0.9));
  const sun = new THREE.DirectionalLight('#fff3dd', 2.4);
  sun.position.set(5, 9, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(isSlow(gl) ? 512 : 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 25 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const lamp = new THREE.PointLight('#ff66aa', 30, 8);
  lamp.position.set(-2.6, 2, 2.2);
  scene.add(lamp);

  const add = (name: string, geometry: any, material: any, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const floor = add('floor', new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: '#7fae6a', roughness: 0.95 }), 0, 0, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  const box = add('box', new THREE.BoxGeometry(1.6, 1.6, 1.6), new THREE.MeshStandardMaterial({ map: label('你好 GL', '#c0392b'), roughness: 0.6 }), 0, 1, 0.6);
  const ball = add('ball', new THREE.SphereGeometry(0.8, 48, 32), new THREE.MeshPhysicalMaterial({ color: '#2266ee', roughness: 0.25, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.1 }), -2.6, 0.8, 0.3);
  const metal = add('metal', new THREE.TorusKnotGeometry(0.55, 0.2, 96, 16), new THREE.MeshStandardMaterial({ color: '#e0b030', metalness: 0.6, roughness: 0.3 }), 2.7, 1.1, 0.2);
  const basic = add('basic', new THREE.ConeGeometry(0.6, 1.4, 6), new THREE.MeshBasicMaterial({ color: '#8e44ad' }), -1.4, 0.7, 3);
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-3.5, 0.4, -2), new THREE.Vector3(-1.2, 2.2, -2.6), new THREE.Vector3(1.2, 0.6, -2), new THREE.Vector3(3.5, 2, -2.6)]);
  const tube = add('tube', new THREE.TubeGeometry(curve, 80, 0.22, 12, false), new THREE.MeshStandardMaterial({ color: '#16a085', roughness: 0.4 }), 0, 0, 0);
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const [a, r] = [(i * Math.PI) / 5 + Math.PI / 2, i % 2 ? 0.35 : 0.8];
    if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const star = add('star', new THREE.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 }), new THREE.MeshStandardMaterial({ color: '#f1c40f', roughness: 0.35 }), 1.7, 1, 3);
  const glass = add('glass', new THREE.CylinderGeometry(0.5, 0.5, 1.3, 32), new THREE.MeshPhysicalMaterial({ color: '#88ffee', transparent: true, opacity: 0.45, roughness: 0.1 }), 0.2, 0.65, 3.6);
  // lines, instances, a picture
  const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 48 }, (_, i) => new THREE.Vector3(Math.cos((i * Math.PI) / 24) * 5, 0.05, Math.sin((i * Math.PI) / 24) * 5))), new THREE.LineBasicMaterial({ color: '#ffffff' }));
  scene.add(ring);
  const crowd = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.18, 1), new THREE.MeshStandardMaterial({ roughness: 0.5 }), 40);
  for (let i = 0; i < 40; i++) {
    crowd.setMatrixAt(i, new THREE.Matrix4().makeTranslation(Math.cos((i * Math.PI) / 20) * 4.6, 0.18, Math.sin((i * Math.PI) / 20) * 4.6));
    crowd.setColorAt(i, new THREE.Color().setHSL(i / 40, 0.8, 0.5));
  }
  crowd.castShadow = true;
  scene.add(crowd);
  const card = add('card', new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 3.4, 0.9, 2.4);
  loadTexture(THREE, pixels).then((t: any) => {
    t.magFilter = THREE.NearestFilter;
    card.material.map = t;
    card.material.needsUpdate = true;
  });

  // sparks
  const count = 300;
  const places = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) places[i] = ((Math.sin(i * 12.9898) * 43758.5453) % 1) * (i % 3 === 1 ? 1.2 : 2.6);
  const points = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(places, 3)),
    new THREE.PointsMaterial({ color: '#ffaa33', size: 0.12, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  points.position.set(0, 3.2, -1);
  scene.add(points);

  const view = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 50);
  view.position.set(0, 20, 0);
  view.lookAt(0, 0, 0);

  const ray = new THREE.Raycaster();
  return {
    renderer, scene, camera,
    resize(width: number, height: number) {
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.fov = width < height ? 62 : 45;
      camera.updateProjectionMatrix();
    },
    render(time: number) {
      const t = time / 1000;
      box.rotation.y = t * 0.8;
      metal.rotation.set(t, t * 0.7, 0);
      star.rotation.y = t;
      ball.position.y = 0.8 + Math.abs(Math.sin(t * 2)) * 0.8;
      points.rotation.y = t * 0.3;
      lamp.intensity = 25 + Math.sin(t * 3) * 10;
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, renderer.domElement.width / renderer.getPixelRatio(), renderer.domElement.height / renderer.getPixelRatio());
      renderer.render(scene, camera);
      // a map of it in a corner
      renderer.setScissorTest(true);
      renderer.setScissor(10, 10, 80, 80);
      renderer.setViewport(10, 10, 80, 80);
      renderer.render(scene, view);
      renderer.setScissorTest(false);
    },
    /** x, y: 0..1 from the top left */
    pick(x: number, y: number): string {
      ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), camera);
      const hit = ray.intersectObjects([box, ball, metal, basic, tube, star, glass, card, floor])[0];
      if (hit && hit.object !== floor) hit.object.material.color.set('#ff3355');
      return hit ? hit.object.name : '';
    },
    dispose: () => renderer.dispose(),
  };
};

/** About 300 moving meshes with shadows. */
export const makeCrowd = (gl: GLContext) => {
  const renderer = makeRenderer(gl);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#222833');
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 14, 16);
  camera.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight('#ffffff', '#444444', 1));
  const sun = new THREE.DirectionalLight('#ffffff', 2);
  sun.position.set(6, 12, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(isSlow(gl) ? 512 : 1024);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 });
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: '#556070' }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const geometries = [new THREE.BoxGeometry(0.7, 0.7, 0.7), new THREE.SphereGeometry(0.4, 20, 14), new THREE.ConeGeometry(0.4, 0.9, 12)];
  const materials = Array.from({ length: 8 }, (_, i) => new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(i / 8, 0.7, 0.5), roughness: 0.5 }));
  const meshes = Array.from({ length: 300 }, (_, i) => {
    const mesh = new THREE.Mesh(geometries[i % 3], materials[i % 8]);
    mesh.position.set((i % 20) - 9.5, 0.6, Math.floor(i / 20) - 7);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  });
  return {
    renderer,
    resize(width: number, height: number) {
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },
    render(time: number) {
      meshes.forEach((m, i) => {
        m.position.y = 0.6 + Math.abs(Math.sin(time / 400 + i));
        m.rotation.y = time / 500 + i;
      });
      renderer.render(scene, camera);
    },
    pick: () => '',
    dispose: () => renderer.dispose(),
  };
};
