import { appState, Child, GL, GLContext, onFrame, Style, TouchEvent, ViewStyle } from 'lupine.native.core';
import { createEffect, createSignal, onCleanup, untrack } from 'lupine.core';
import { createPace, due, paced, inSteps } from '../pace';
import { Node, nodeAt, StageTouch, updateTree } from './nodes';
import { createRenderer, stageStats } from './renderer';
import { createTextures, Textures } from './textures';

export interface Stage {
  /** everything is in it; with `design` it is made larger or smaller so that the design fits */
  root: Node;
  textures: Textures;
  /** in the units of the design (points without one): what can be seen, which is more than the design on other shapes of screens */
  area: () => { x: number; y: number; width: number; height: number };
  gl: GLContext;
}

const pace = createPace();

/**
 * A 2D game in a view, drawn by the graphics card: a tree of nodes, thousands of sprites in few draw calls. Children lie
 * over it: scores, buttons, dialogs are ordinary components (their touches don't reach the stage).
 *   <StageView design={{ width: 400, height: 700 }} make={async (stage) => {
 *     const ball = await stage.textures.paint(40, 40, (ctx) => …);
 *     const b = stage.root.add(new Sprite(ball, { x: 200, y: 100 }));
 *     return { update: (seconds) => (b.y += 90 * seconds) };
 *   }} />
 */
export const StageView = (p: {
  /** builds the stage once; update is called before each frame with the seconds that have passed, after onUpdate of the nodes */
  make: (stage: Stage) => { update?: (seconds: number) => void; dispose?: () => void } | void | Promise<{ update?: (seconds: number) => void; dispose?: () => void } | void>;
  /** the size that the game is made for: always seen completely, in the middle */
  design?: { width: number; height: number };
  /** 0 stands still, 0.3 slow motion, 2 twice as fast */
  speed?: () => number;
  /** false: not even drawn again */
  running?: () => boolean;
  /** '#rrggbb'; without: what is behind the view is seen */
  background?: string;
  /** true: always all pixels. Without, a phone whose graphics card is too slow for them draws fewer after a few seconds */
  sharp?: boolean;
  /** at most as many pictures in a second: 30 for a scene behind the buttons of a first page saves half of its power */
  fps?: number;
  /** touches that no node has heard, in the units of the stage */
  onTouch?: (t: { type: StageTouch['type']; x: number; y: number; id: number; event: TouchEvent }) => void;
  failed?: (message: string) => Child;
  style?: Style<ViewStyle>;
  testID?: string;
  children?: Child;
}) => {
  const [ready, setReady] = createSignal<{ stage: Stage; draw: (seconds: number) => void; dispose: () => void } | null>(null);
  const [failure, setFailure] = createSignal('');
  let size = { width: 1, height: 1 };
  let gone = false;
  /** pixels for a point, and what part of them is drawn */
  let density = 0;
  let part = 1;
  let after: ReturnType<typeof pace.watch> | null = null;
  const setPixels = (gl: GLContext) => {
    const [width, height] = [Math.round(size.width * density * part), Math.round(size.height * density * part)];
    if (gl.canvas.width !== width) gl.canvas.width = width;
    if (gl.canvas.height !== height) gl.canvas.height = height;
  };
  const root = new Node();
  const fit = () => {
    if (!p.design) return;
    const k = Math.min(size.width / p.design.width, size.height / p.design.height);
    root.scale = k;
    root.x = (size.width - p.design.width * k) / 2;
    root.y = (size.height - p.design.height * k) / 2;
  };
  const open = async (gl: GLContext) => {
    const renderer = createRenderer(gl);
    const textures = createTextures(gl, Math.min(3, gl.drawingBufferWidth / size.width || 1) * (p.design ? Math.max(1, Math.min(size.width / p.design.width, size.height / p.design.height)) : 1));
    const stage: Stage = { root, textures, gl, area: () => ({ x: -root.x / root.scaleX, y: -root.y / root.scaleY, width: size.width / root.scaleX, height: size.height / root.scaleY }) };
    const hex = parseInt((p.background ?? '#000000').slice(1), 16);
    const background: [number, number, number, number] = p.background ? [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, 1] : [0, 0, 0, 0];
    fit();
    const made = (await untrack(() => p.make(stage))) || {};
    if (gone) return made.dispose?.();
    density = gl.drawingBufferWidth / size.width || 1;
    if (paced && !p.sharp) after = pace.watch(density, (n) => ((part = n), setPixels(gl)));
    setReady({
      stage,
      draw: (seconds) => {
        inSteps(seconds, (dt) => {
          updateTree(root, dt);
          made.update?.(dt);
        });
        Object.assign(counts, renderer.render(root, size.width, size.height, background));
      },
      dispose: () => {
        made.dispose?.();
        root.clear();
      },
    });
  };
  const counts = { calls: 0, quads: 0 };
  createEffect(() => {
    const r = ready();
    if (!r || appState() !== 'active' || (p.running && !p.running())) return;
    let [last, frames, busy, since] = [0, 0, 0, 0];
    onFrame((now) => {
      if (last && !due(now - last, p.fps)) return;
      const start = performance.now();
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
      last = now;
      untrack(() => r.draw(dt * (p.speed ? p.speed() : 1)));
      const spent = performance.now() - start;
      busy += spent;
      if (!p.fps) after?.(now, spent);
      frames++;
      since = since || now;
      if (now - since < 1000) return;
      Object.assign(stageStats, { fps: Math.round((frames * 1000) / (now - since)), ms: Math.round((busy / frames) * 100) / 100, ...counts });
      [frames, busy, since] = [0, 0, now];
    });
  });
  onCleanup(() => {
    gone = true;
    untrack(ready)?.dispose();
  });

  // a finger stays with the node on which it was put down
  const held = new Map<number, Node | null>();
  const touch = (e: TouchEvent) => {
    if (e.type !== 'start' && e.type !== 'move' && e.type !== 'end' && e.type !== 'cancel') return;
    const { x, y, id } = e.point;
    const finger = Number(id) || 0;
    if (e.type === 'start') held.set(finger, nodeAt(root, x, y));
    const target = held.get(finger) ?? null;
    if (e.type === 'end' || e.type === 'cancel') held.delete(finger);
    const at = root.toLocal(x, y);
    let stopped = false;
    for (let node = target; node && !stopped; node = node.parent) node.onTouch?.({ type: e.type, ...at, local: node.toLocal(x, y), id: finger, target: target!, stop: () => (stopped = true), event: e });
    if (!target) p.onTouch?.({ type: e.type, ...at, id: finger, event: e });
  };
  return (
    <GL
      testID={p.testID} grabTouches alpha={!p.background} antialias={false} style={{ flex: 1, ...p.style }}
      onError={setFailure} onTouch={touch}
      // the context can be there just before the first onLayout: the stage is built when it knows its size
      onContext={(gl) => void Promise.resolve().then(() => (gone ? undefined : open(gl))).catch((e) => setFailure(String(e?.message ?? e)))}
      onLayout={({ width, height }) => {
        size = { width, height };
        fit();
        const r = untrack(ready);
        if (r && part < 1) setPixels(r.stage.gl);
      }}
    >
      {p.children}
      {() => (failure() && p.failed ? p.failed(failure()) : null)}
    </GL>
  );
};
