import { appState, Child, GL, GLContext, onFrame, Style, TouchEvent, ViewStyle } from 'lupine.native.core';
import { createEffect, createSignal, onCleanup, untrack } from 'lupine.core';
import * as THREE from 'three';
import { createPace, due, paced, inSteps } from '../pace';
import { quicken } from './quick';

/** What a game draws; made once for each view. */
export interface World {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  resize(width: number, height: number): void;
  /**
   * Before each picture, dt in seconds. A picture later than 35 ms comes in several steps, or springs would swing up instead
   * of coming to rest; more: how many follow for the same picture. What is only worked out to be seen (places of a crowd,
   * labels, cameras) can wait for the last one, where more is 0: on a device that is late anyway it would be done twice.
   */
  frame(dt: number, more?: number): void;
  /** true: no picture this time, the last one stays. For devices that are too slow for each of them, but not for every second one. */
  rest?(now: number): boolean;
  dispose?(): void;
}

/** frames per second and ms of JS per frame of the last second, and what is on the GPU: for tests */
export const threeStats = { fps: 0, ms: 0, calls: 0, geometries: 0, textures: 0, programs: 0 };

/** simulators and emulators draw without a graphics card */
const isSlow = (gl: GLContext) => /software|swiftshader/i.test(gl.getParameter(gl.RENDERER));

/** shadows: soft ones, where there is a graphics card. The background stays clear. */
export const createRenderer = (gl: GLContext, o: { shadows?: boolean } = {}) => {
  quicken();
  const renderer = new THREE.WebGLRenderer({ canvas: gl.canvas as any, context: gl as any, antialias: true, alpha: true });
  renderer.setPixelRatio(isSlow(gl) ? 0.5 : Math.min(2, gl.drawingBufferWidth / gl.canvas.clientWidth || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  if (o.shadows && !isSlow(gl)) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  return renderer;
};

/** Everything below an object is freed, what it shares with others as well. */
export const disposeAll = (root: THREE.Object3D) =>
  root.traverse((o: any) => {
    o.geometry?.dispose();
    for (const m of [o.material].flat()) {
      if (!m) continue;
      for (const key in m) if (m[key]?.isTexture) m[key].dispose();
      m.dispose();
    }
    if (o.isInstancedMesh) o.dispose();
    o.shadow?.dispose?.();
  });

const pace = createPace();

/**
 * What the first picture of a world would make all at once, piece by piece: the textures and the shaders of everything in
 * its scene. A step per material and kind of body.
 */
export function* warmUp(w: World): Generator<unknown, void> {
  const known = new Set<string>();
  const bodies: THREE.Object3D[] = [], pictures = new Set<THREE.Texture>();
  w.scene.traverse((o: any) => {
    if (!o.material) return;
    for (const m of [o.material].flat()) {
      for (const key in m) if (m[key]?.isTexture) pictures.add(m[key]);
      for (const key in m.uniforms) if (m.uniforms[key]?.value?.isTexture) pictures.add(m.uniforms[key].value);
      // the same material needs another program for bodies of another kind
      const kind = [m.uuid, o.isInstancedMesh, o.isSkinnedMesh, !!o.instanceColor, o.receiveShadow, ...Object.keys(o.geometry?.attributes ?? {})].join();
      if (known.has(kind)) continue;
      known.add(kind);
      bodies.push(o);
    }
  });
  for (const t of pictures) {
    if (!t.image || (t as any).isRenderTargetTexture) continue;
    w.renderer.initTexture(t);
    yield;
  }
  for (const body of bodies) {
    w.renderer.compile(body, w.camera, w.scene);
    yield;
  }
}

export interface ThreePoint {
  x: number;
  y: number;
  /** from -1 to 1, as Raycaster.setFromCamera wants it */
  ndc: THREE.Vector2;
  width: number;
  height: number;
}

/**
 * A view with a world. It stands still while the app is behind or running() is false. The background of the page is seen
 * where nothing is drawn. failed: shown when there is no OpenGL here.
 */
export const ThreeView = (p: {
  /** a function* may yield between the parts of a large world: see `spread` */
  make: (gl: GLContext) => World | Generator<unknown, World>;
  /**
   * The world is made over several frames: the page is there at once and what moves on it goes on. true: about 8 ms in each;
   * a number: so many ms. With 20 it is there sooner, and what moves meanwhile has about 30 pictures a second.
   * Without, everything is made before the next picture of the app, which takes half a second and more on slow phones.
   */
  spread?: boolean | number;
  /** shown over the view until the first picture is there */
  waiting?: () => Child;
  /** true: always all pixels. Without, a phone whose graphics card is too slow for them draws fewer after a few seconds, as long as the world leaves setPixelRatio alone */
  sharp?: boolean;
  /** at most as many pictures in a second: 30 for a scene behind the buttons of a first page saves half of its power */
  fps?: number;
  running?: () => boolean;
  onTouch?: (e: TouchEvent, at: ThreePoint) => void;
  failed?: (message: string) => Child;
  style?: Style<ViewStyle>;
  testID?: string;
  children?: Child;
}) => {
  const [world, setWorld] = createSignal<World | null>(null);
  const [failure, setFailure] = createSignal('');
  const [work, setWork] = createSignal<Generator<unknown, World> | null>(null);
  // what has been made, also when the view goes away before its first picture
  let made: World | null = null;
  let size = { width: 1, height: 1 };
  let after: ReturnType<typeof pace.watch> | null = null;
  const watch = (w: World) => {
    // the pixels for a point that the world has chosen; once it sets others itself, they are its own matter
    const full = w.renderer.getPixelRatio();
    let set = full;
    after = pace.watch(full, (part) => {
      if (w.renderer.getPixelRatio() !== set) return;
      w.renderer.setPixelRatio((set = full * part));
      w.resize(size.width, size.height);
    });
  };
  createEffect(() => {
    const w = world();
    if (!w || appState() !== 'active' || (p.running && !p.running())) return;
    let last = 0;
    let [frames, busy, since] = [0, 0, 0];
    onFrame((now) => {
      // the same picture isn't made twice
      if (now === last || (last && !due(now - last, p.fps)) || untrack(() => w.rest?.(now))) return;
      const start = performance.now();
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
      last = now;
      untrack(() => inSteps(dt, (step, more) => w.frame(step, more)));
      w.renderer.render(w.scene, w.camera);
      const spent = performance.now() - start;
      busy += spent;
      if (!p.fps) after?.(now, spent);
      frames++;
      since = since || now;
      if (now - since < 1000) return;
      const { render, memory, programs } = w.renderer.info;
      Object.assign(threeStats, { fps: Math.round((frames * 1000) / (now - since)), ms: Math.round((busy / frames) * 100) / 100, calls: render.calls, geometries: memory.geometries, textures: memory.textures, programs: programs?.length ?? 0 });
      [frames, busy, since] = [0, 0, now];
    });
  });
  const enter = (w: World) => {
    if (paced && !p.sharp) watch(w);
    setWorld(w);
  };
  createEffect(() => {
    const steps = work();
    if (!steps) return;
    const most = typeof p.spread === 'number' ? p.spread : 8;
    onFrame(() => {
      const start = performance.now();
      const step = untrack(() => {
        let now = steps.next();
        while (!now.done && performance.now() - start < most) now = steps.next();
        return now;
      });
      if (!step.done) return;
      setWork(null);
      enter(step.value);
    });
  });
  onCleanup(() => {
    const w = made;
    if (!w) return;
    w.dispose?.();
    disposeAll(w.scene);
    w.renderer.dispose();
  });
  return (
    <GL
      testID={p.testID} grabTouches alpha style={{ flex: 1, ...p.style }}
      onError={setFailure}
      onContext={(gl) => {
        quicken();
        const all = (function* (): Generator<unknown, World> {
          const start = p.make(gl);
          const w = (made = 'next' in start ? yield* start : start);
          w.resize(size.width, size.height);
          if (p.spread) {
            yield;
            yield* warmUp(w);
          }
          return w;
        })();
        if (p.spread) return void setWork(() => all);
        untrack(() => {
          let step = all.next();
          while (!step.done) step = all.next();
          enter(step.value);
        });
      }}
      onLayout={({ width, height }) => {
        size = { width, height };
        made?.resize(width, height);
      }}
      onTouch={(e) => p.onTouch?.(e, { x: e.point.x, y: e.point.y, ndc: new THREE.Vector2((e.point.x / size.width) * 2 - 1, 1 - (e.point.y / size.height) * 2), ...size })}
    >
      {() => (world() || failure() || !p.waiting ? null : p.waiting())}
      {p.children}
      {() => (failure() && p.failed ? p.failed(failure()) : null)}
    </GL>
  );
};
