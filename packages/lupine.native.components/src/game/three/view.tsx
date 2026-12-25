import { appState, Child, GL, GLContext, onFrame, Style, TouchEvent, ViewStyle } from 'lupine.native.core';
import { createEffect, createSignal, onCleanup, untrack } from 'lupine.core';
import * as THREE from 'three';
import { createPace, due, paced } from '../pace';
import { quicken } from './quick';

/** What a game draws; made once for each view. */
export interface World {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  resize(width: number, height: number): void;
  /** before each picture, dt in seconds */
  frame(dt: number): void;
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
  make: (gl: GLContext) => World;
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
      untrack(() => w.frame(dt));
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
  onCleanup(() => {
    const w = world();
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
        const w = untrack(() => p.make(gl));
        w.resize(size.width, size.height);
        if (paced && !p.sharp) watch(w);
        setWorld(w);
      }}
      onLayout={({ width, height }) => {
        size = { width, height };
        world()?.resize(width, height);
      }}
      onTouch={(e) => p.onTouch?.(e, { x: e.point.x, y: e.point.y, ndc: new THREE.Vector2((e.point.x / size.width) * 2 - 1, 1 - (e.point.y / size.height) * 2), ...size })}
    >
      {p.children}
      {() => (failure() && p.failed ? p.failed(failure()) : null)}
    </GL>
  );
};
