---
title: Parts for games
---

# Parts for games

Building blocks for games: rules with undo and replay, solvers, bots, physics, loops, touches, effects, synthesized sounds and music, and 3D with three.js. They have no look and no content of their own. Pages, settings and languages are in [Games](game). What an app doesn't import isn't in it.

Only `game/three` needs one more package: `npm install three`.

| Import | What |
| --- | --- |
| `lupine.native.components/game/logic` | logic only, runs in Node too: rules, solvers, bots, seeded random numbers, boards, search for paths, short texts for levels, easing |
| `lupine.native.components/game/physics` | bodies in 2D; the same steps give the same numbers on every platform |
| `lupine.native.components/game/view` | loops, clocks, tweens, undo as signals, touches, pan and zoom, effects on a canvas, atlases |
| `lupine.native.components/game/stage` | 2D by the graphics card: thousands of sprites in few draw calls |
| `lupine.native.components/game/sound` | sounds from a few numbers, files, and a player for scores |
| `lupine.native.components/game/three` | a view for three.js, crowds, cameras, light, bodies |

## Rules

Write a game as three functions over plain data. States are never changed in place, and chance comes from a seed in the state.

```ts
import { createPlay, replay, Rules } from 'lupine.native.components/game/logic';

type State = { left: number };
const rules: Rules<State, number> = {
  actions: (s) => [1, 2, 3].filter((n) => n <= s.left),
  apply: (s, take) => (take >= 1 && take <= 3 && take <= s.left ? { left: s.left - take } : null), // null: not allowed
  status: (s) => (s.left === 0 ? 'won' : 'playing'),
};

const game = createPlay(rules, { left: 10 });
game.do(3); // false when it is not allowed
game.undo();
game.redo();
console.log(game.state(), game.status(), game.moves());

const saved = JSON.stringify(game.replay()); // the start and all actions
console.log(replay(rules, JSON.parse(saved))); // the last state, null if an action is no longer allowed
```

On a page, keep the state in `createHistory(state)` of `lupine.native.components/game/view`: a signal with undo and redo.

## Solvers and bots

```ts
import { firstGood, greedyBot, randomBot, seededRandom, solve, solveDeep, winRate } from 'lupine.native.components/game/logic';

const shortest = solve(rules, level, { key: (s) => String(s.left) });
console.log(shortest.result, shortest.actions, shortest.states); // 'solved' | 'none' | 'unknown'
const sooner = solve(rules, level, { estimate: (s) => s.left / 3, greed: 2 });
const any = solveDeep(rules, level);

const forgiving = winRate(rules, level, randomBot(), { games: 200 }); // 0 to 1
const planned = winRate(rules, level, greedyBot(rules, (s) => -s.left));

const made = firstGood(seededRandom(7), (random) => makeLevel(random), (l) => solve(rules, l).result === 'solved');
```

| Function | What |
| --- | --- |
| `solve(rules, state, options)` | the shortest solution, breadth first; with `estimate` (how many actions are missing, never too high) A*, with `greed` above 1 sooner but not the shortest |
| `solveDeep(rules, state, options)` | any solution, depth first: for games with long solutions |
| `countSolutions(start, solved, next, most)` | is there only one? |
| `winRate(rules, state, bot, options)` | how often a bot wins: with `randomBot()` how forgiving a level is |
| `playout(rules, state, bot, random)` | one game: `won`, `lost`, `stuck` or `endless` |
| `firstGood(random, make, good)` | the first level that passes |

Options of the solvers: `key` (states that are the same for the game get the same key; sorting what is interchangeable saves most of the work), `actions` (what is worth trying, best first), `most` (states), `ms`.

`packNumbers(list)` and `unpackNumbers(text)` write whole numbers as a short text, for levels and shares. `createNearby(cell)` finds what is near among thousands of moving things, `createPool` uses objects again. `ease`, `lerp`, `clamp`, `approach` and `createSpring` are for movement. Boards, shapes and `seededRandom` are described in [Games](game).

## Physics

```tsx
import { Canvas } from 'lupine.native.core';
import { box, circle, createWorld } from 'lupine.native.components/game/physics';
import { createLoop } from 'lupine.native.components/game/view';

export const Balls = () => {
  const world = createWorld({ gravity: { x: 0, y: 1400 } });
  world.add({ fixed: true, x: 160, y: 390, shapes: [box(320, 20)] });
  const loop = createLoop({ update: () => world.step() });
  return (
    <Canvas
      style={{ width: 320, height: 400 }}
      onTouch={(e) => e.type === 'start' && world.add({ x: e.point.x, y: e.point.y, shapes: [circle(18)], bounce: 0.3 })}
      draw={(ctx) => {
        loop.tick();
        for (const b of world.bodies()) {
          if (b.fixed) continue;
          ctx.beginPath();
          ctx.arc(b.x, b.y, 18, 0, Math.PI * 2);
          ctx.fill();
        }
      }}
    />
  );
};
```

Lengths are points and y goes down. A step is 1/60 second (`dt`). Only `+ - * /` and square roots are used, in a fixed order, so a level that a program has solved behaves the same on every phone.

| | |
| --- | --- |
| shapes | `circle(r)`, `box(w, h, round)`, `capsule(a, b, r)`, `hull(points, round)`; a body can have several (at most 32) |
| `world.add(options)` | `x`, `y`, `angle`, `fixed`, `driven`, `sensor`, `density`, `friction`, `bounce`, `vx`, `vy`, `spin`, `drag`, `gravity`, `turns`, `weight` (the middle of its mass: low in a round body, and it stands up again), `asleep` (it rests already), `group` and `touches` (bits), `data` |
| `world.join(options)` | `kind`: `pin`, `rod`, `rope`; `spring` and `damping` make it soft, `strength` lets it break |
| `addRope(world, { a, b })` | a rope of small bodies between two places |
| `world.move(body, x, y)` | a `driven` body goes there and pushes what is in its way |
| `world.hits()` | what began to touch in the last step, with its place and speed |
| `world.at(x, y)`, `ray`, `touching`, `quiet` | questions |
| `world.pairs((a, b) => …)` | all bodies that touch now, two by two: what may join, break, burn |
| `world.reshape(body, shapes)` | other shapes, for a body that grows |
| `world.save()`, `load(numbers)` | go on from there later, exactly as without the break |

## Touches and effects

`createLoop`, `createTimer`, `createTweens`, `createHistory`, `swipe` and `createDragging` are described in [Games](game). `createPanZoom` moves and zooms a large board, `countUp(score)` is a number that runs to its new value.

```tsx
import { reduceMotion } from 'lupine.native.components';
import { createSignal } from 'lupine.core';
import { createEffects, createLoop } from 'lupine.native.components/game/view';

const [busy, setBusy] = createSignal(false);
const effects = createEffects({ changed: setBusy, calm: reduceMotion });
const loop = createLoop({ running: busy, frame: (dt) => effects.update(dt) });

effects.sparks(120, 80, { colors: ['#ffd84d', '#ff6f91'], count: 20 });
effects.label(120, 80, '+30');
effects.ring(120, 80);
effects.shake(6);
// in the draw of the board: loop.tick(); ctx.translate(effects.offset().x, effects.offset().y); … effects.draw(ctx);
```

## A 2D stage

`StageView` draws a tree of nodes with the graphics card. Up to 4096 sprites whose pictures lie on up to eight pages of 2048 × 2048 pixels are one draw call. Its children are ordinary components over the game: scores, buttons, dialogs.

```tsx
import { Text } from 'lupine.native.core';
import { createSignal } from 'lupine.core';
import { Node, Sprite, StageView } from 'lupine.native.components/game/stage';

const [score, setScore] = createSignal(0);
export const Balloons = () => (
  <StageView
    design={{ width: 400, height: 700 }} background='#8fd0f0'
    make={async ({ root, textures }) => {
      const balloon = await textures.paint(60, 76, (ctx) => {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(30, 36, 27, 34, 0, 0, Math.PI * 2);
        ctx.fill();
      });
      const sky = root.add(new Node());
      let wait = 0;
      return {
        update: (seconds) => {
          wait -= seconds;
          if (wait > 0) return;
          wait = 0.6;
          const b = sky.add(new Sprite(balloon, { x: 40 + Math.random() * 320, y: 760, tint: 0xff5a7a }));
          b.onUpdate = (s) => (b.y -= 120 * s) < -60 && b.remove();
          b.onTouch = (t) => {
            if (t.type !== 'start') return;
            setScore(score() + 1);
            b.remove();
          };
        },
      };
    }}
  >
    <Text style={{ position: 'absolute', left: 16, top: 12, fontSize: 24 }}>{() => `${score()}`}</Text>
  </StageView>
);
```

| | |
| --- | --- |
| `Node` | a group: `x`, `y`, `scale` (`scaleX`, `scaleY`), `rotation`, `alpha`, `visible`, `z`, `clip`, `sortByY`; what it is counts for everything in it. `add`, `remove`, `clear`, `toLocal`, `toStage` |
| `Sprite` | a picture: `tint` (`0xrrggbb`), `anchor`, `width`, `height`, `glow` (light; the stage needs a `background`) |
| `Frames` | pictures one after the other: `fps`, `loop`, `onEnd`, `play(frames)` |
| `Panel` | a picture whose corners stay as they are when it is made larger |
| `Mesh` | triangles of your own: water, ropes, the output of skeleton runtimes |
| `Shader` | a rectangle whose colors a small program of your own computes on the graphics card (GLSL): `vec4 shade(vec2 uv)`, with `uniforms`, a `texture` as `picture(uv)` and `size`: liquid, fire, fog |
| `Direct` | what the game draws itself with WebGL, at its place between the others: `new Direct(({ gl, world, alpha, width, height, ratio }) => …)`: tens of thousands of grains, a program with textures of its own |
| `onTouch(t)` | the front node under the finger hears it, then its parents (`t.stop()` ends that); a finger stays with the node on which it was put down. `hit`: another area |
| `onUpdate(seconds)` `onRemove()` | before each frame, and when the node is gone |

`design` is the size that the game is made for: it is always seen completely, `stage.area()` tells what else is seen. `speed` is 0 for a pause, 0.3 for slow motion. The stage stands still while the app is behind.

Pictures: `textures.paint(width, height, draw)` paints one with the canvas, `named(name, …)` only once for each name, `load(src)` takes a file, `sheet(src, frames)` a file with many (`sheetFrames(json)` reads those of TexturePacker), `grid` cuts equal frames. `stageStats` has frames per second and draw calls.

`loadAll(tasks, { onProgress })` of `lupine.native.components/game/logic` loads many things at the same time for the first page. For simple games `boxesTouch`, `discsTouch`, `discTouchesBox` and `wayOut` are enough in place of physics.

### Phones with a weak graphics card

When a phone can't draw all its pixels in time, `StageView` and `ThreeView` draw fewer of them: after a few seconds below about 47 pictures per second the picture gets a step coarser (82 %, 68 % and at least 56 % of the pixels of a side, never fewer than 1.2 for a point), and the system makes it as large as before. A step that doesn't help, because the time is spent in JavaScript, is taken back. Texts and buttons over the view stay sharp, and coordinates don't change. `sharp` switches this off, for a game that has its own steps. `fps={30}` is for a scene that only moves behind the buttons of a first page: half the pictures, about half the power.

## Sounds and music

The package has no sounds of its own: a game describes them.

```ts
import { createMusicPlayer, createSounds, Score } from 'lupine.native.components/game/sound';

export const sounds = createSounds({
  tones: { pop: [{ wave: 'sine', from: 420, to: 880, volume: 0.3, length: 0.09 }] },
  files: { cheer: 'https://example.com/cheer.mp3' },
});
sounds.play('pop', { rate: 1.2 });

const song: Score = {
  bpm: 96,
  tracks: [
    { instrument: { wave: 'triangle', decay: 0.3, sustain: 0.3 }, notes: '(C4 E4 G4:0.5 E4:0.5 A4)x2' },
    { instrument: { wave: [1, 0.4, 0.1], attack: 0.3, release: 0.8 }, notes: '[C3 G3]:4 [F3 A3]:4', volume: 0.25 },
  ],
};
export const music = createMusicPlayer({ context: sounds.context, volume: 0.4 });
music.play(song); // for ever; times: 2 plays it twice
music.stop({ fade: 1 });
```

A note is its name and its beats: `C4` (one beat), `F#3:0.5`, `-` a rest, `[C4 E4 G4]:2` a chord, `!0.5` half as loud, `( … )x4` repeated. An instrument has a `wave` (a name, a list of harmonics, or `noise` for drums) or `samples` (note → file), `attack`, `decay`, `sustain`, `release`, `filter`, `detune` and `vibrato`. `playAll(scores, { shuffle })` plays one after the other.

## three.js

```tsx
import * as THREE from 'three';
import { addDaylight, createCrowd, createRenderer, fitCamera, roundBox, ThreeView, toyMaterial } from 'lupine.native.components/game/three';

export const Cars = () => {
  const cars = createCrowd([{ geometry: roundBox(1, 0.7, 2, 0.25), material: toyMaterial(), castShadow: true }], 90);
  const camera = new THREE.PerspectiveCamera(35);
  return (
    <ThreeView
      make={(gl) => {
        const renderer = createRenderer(gl, { shadows: true });
        const scene = new THREE.Scene();
        for (let i = 0; i < 90; i++) cars.add({ x: (i % 9) * 1.4 - 5.6, z: Math.floor(i / 9) * 2.4 - 11, color: `hsl(${i * 40}, 80%, 60%)` });
        scene.add(cars.group);
        const area = new THREE.Box3(new THREE.Vector3(-7, 0, -13), new THREE.Vector3(7, 1, 13));
        addDaylight(scene, { around: area });
        camera.rotation.x = -1.1;
        return {
          renderer, scene, camera,
          resize: (width, height) => {
            renderer.setSize(width, height, false);
            fitCamera(camera, area, width, height);
          },
          frame: () => cars.update(),
        };
      }}
      onTouch={(e, at) => {
        const car = e.type === 'start' && cars.pick(at.ndc, camera);
        if (car) car.y = 1;
      }}
    />
  );
};
```

`createCrowd(parts, most)` draws many of the same thing with one draw call for each part; its members have `x`, `y`, `z`, `turn`, `tiltX`, `tiltZ`, `scale`, `squash`, `color` and `visible`. `fitCamera` shows a box of the world as large as the view allows. `paintTogether` makes one geometry of several colored ones (with `{ indexed: true }` corners that triangles share are kept once: less to draw; not if you bend or join the result yourself), `joinParts` the same with attributes of your own for the points of a part (`values: { color: [1, 0, 0], kind: [2] }`), `outlineBody` a body of an outline that is drawn as on a canvas. `threeStats` has frames per second and draw calls, for tests.

A world is made before the next picture of the app: on slow phones everything stands still for half a second or more, most of it for shaders and textures. With `spread` it is made over several frames, about 8 ms in each (or as many as you give: `spread={20}` is done sooner), so the page is there at once and goes on moving; `waiting` is shown until the first picture. Large worlds can be cut, too: `make` may be a `function*` that yields between its parts.

When a picture is late (more than 35 ms), `frame(dt, more)` is called in several steps, or springs would swing up instead of coming to rest. `more` is how many follow for the same picture: what is only worked out to be seen (places of a crowd, labels, the camera) waits for the last step, where `more` is 0. Otherwise a phone that is late does the same work two or three times and falls further behind. A world without springs can add up the time of the first steps and do everything in the last one.

```tsx
<ThreeView
  spread waiting={() => <LoadingPicture />}
  make={function* (gl) {
    const renderer = createRenderer(gl), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40);
    addGround(scene);
    yield;
    addTrees(scene);
    return { renderer, scene, camera, resize, frame };
  }}
/>
```
