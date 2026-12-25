---
title: Games
---

# Games

`lupine.native.components/game` has what casual games need again and again: settings and 28 languages, a loop, boards, dragging, undo, saved games, sounds, sprites and the common pages. A whole small game made with it is the Pebbles example in the Games group of [/demo](/lupine.js/demo) (`src/examples/game/pebbles.tsx` of the package).

<img src="/lupine.js/assets/doc/demo/pebbles.png" width="280" alt="Pebbles"> <img src="/lupine.js/assets/doc/demo/levels.png" width="280" alt="LevelGrid">

The parts without a look (boards, undo, loops …) and more of them (solvers, physics, a 2D stage, music, 3D) are in [Parts for games](game-parts).

## createGame

```tsx
import { View } from 'lupine.native.core';
import { OverlayHost, Pages, router, t, tr } from 'lupine.native.components';
import { createGame, createProgress, GameButton, GameHeader, GamePage, LevelGrid, settingsRoutes } from 'lupine.native.components/game';
import * as icons from 'lupine.core/icons';

// once, before anything is shown
export const game = createGame({
  prefix: 'blocks', // the names under which it stores
  title: () => t('blocks.title', 'Blocks'),
  texts: { 'zh-Hans': { blocks: { title: '方块' } } },
  accent: { light: '#1677ff', dark: '#4c9bff' },
});
const progress = createProgress(game.store);

const Home = () => (
  <GamePage>
    <GameHeader title={game.title} />
    <GameButton title={tr('settings.title', 'Settings')} icon={icons.settings} onPress={() => router.push('/settings')} />
    <LevelGrid count={40} isOpen={(level) => progress.isOpen('classic', level)} onOpen={(level) => router.push(`/play/${level}`)} />
  </GamePage>
);
const Play = (p: { level: number }) => (
  <GamePage>
    <GameHeader title={`${p.level}`} game={game} onBack={router.back} />
  </GamePage>
);

export const App = () => (
  <View style={{ flex: 1 }}>
    <Pages
      tabs={[{ path: '/', page: Home }]}
      routes={[{ path: '/play/:level', page: (p) => <Play level={Number(p.level)} /> }, ...settingsRoutes(game)]}
      notFound={() => <Home />}
    />
    <OverlayHost />
  </View>
);
```

`createGame` adds the shared texts (28 languages, `gameLanguages`) and the game's own `texts`, sets the languages (`languages` to choose others), adds the themes of the games in the `accent` color, and makes the store and the sounds. The shared texts are `gameTexts`, the themes come from `addGameThemes(accent)`. Other options: `sounds` (name → file), `music` (an object with `play()`, `stop()` and optional styles and volume), `share`, `links` (`privacy`, `terms`, `website`, `support`).

| The game | Meaning |
| --- | --- |
| `store` | values that are kept, see below |
| `play(name, { rate?, volume?, pan? })` | a sound (only while sounds are on) |
| `vibrate(kind?)` | a short vibration (only while it is on) |
| `sound()` `musicOn()` `vibration()` | the switches, with `setSound`, `setMusic`, `setVibration` |
| `sounds` `music` `title` | the sound player, the music, the title |

`settingsRoutes(game)` are the pages of the settings (`/settings`, with language, theme, sound, music, vibration and about pages); open them with `router.push('/settings')`. `HowToPlay` (`game`, `title`, `items: { title?, text, picture? }[]`) is a page of rules.

## Pages and buttons

| Name | Props |
| --- | --- |
| `GamePage` | the background of a page of the game |
| `GameHeader` | `title`, `onBack`, `left`, `right`, `plain` (no bar), `game` (a click sound on back) |
| `GameButton` | a wide button: `title`, `icon`, `onPress`, `main` (in the accent color), `disabled` |
| `GameTools` | buttons below the board: `items` (`key`, `icon`, `label`, `onPress`, `disabled`, `count`, `on`) |
| `GameStats` | numbers above the board: `items` (`label`, `value`) |
| `LevelGrid` | the levels of a pack: `count`, `isOpen(level)`, `note(level)` (e.g. the best time), `onOpen` |
| `GamePassed` | gold with a glow and confetti, for a solved level: `top`, `title`, `lines`, buttons as children |

`themeName(name)` is the name of a theme in the settings; `themePresets(mode)`, `presetColors(name)`, `buttonColor()`, `buttonGradient()`, `lockedGradient` and `pageGradient()` are the colors that these pages use.

## Store, progress, points

```tsx
import { autosave, createProgress, createScore, createStore, loadAutosave } from 'lupine.native.components/game';

const store = createStore('blocks'); // createGame makes one: game.store
const progress = createProgress(store);
const score = createScore(store);

progress.save('classic', 3, { time: 42, stars: 3 }); // true if it is better than before
progress.isOpen('classic', 4); // a level is open when the one before is solved
score.add(10); // score() and best() are signals

type Saved = { cells: number[] };
const last = loadAutosave<Saved>(store); // the game to go on with, or null
export const keep = (state: () => Saved | null) => autosave(store, state); // inside a component
```

| Name | Meaning |
| --- | --- |
| `createStore(prefix)` | `get`, `set`, `getJson` (parsed once per turn: don't change the object), `copyJson` (one of your own), `setJson`, `flag(name, initial?)`: values under names with a prefix; reading them in JSX or an effect follows changes |
| `createProgress(store, name?)` | packs of levels from 1: `save(pack, level, result)`, `best`, `isOpen`, `count`, `next`, `stars()`, `clear()` |
| `bestResult(a, b)` | each value on its own: less `time` and `moves`, more `score` and `stars` |
| `createScore(store, name?)` | `score()`, `best()`, `set(n)`, `add(n)` |
| `autosave(store, snapshot, { name?, seconds? })` | saves `snapshot()` when the app goes to the back, when the page is left and every 5 seconds; `null` removes it |
| `loadAutosave(store, name?)` | what was saved |

## The loop

```tsx
import { Canvas, createSignal } from 'lupine.native.core';
import { createLoop } from 'lupine.native.components/game';

export const Ball = () => {
  const [running, setRunning] = createSignal(true);
  const ball = { x: 20, y: 20, vx: 120, vy: 80 };
  const loop = createLoop({
    running,
    hz: 120, // updates of the world per second, whatever the screen does
    update: (seconds) => {
      ball.x += ball.vx * seconds;
      ball.y += ball.vy * seconds;
      if (ball.x < 10 || ball.x > 290) ball.vx *= -1;
      if (ball.y < 10 || ball.y > 190) ball.vy *= -1;
    },
  });
  return (
    <Canvas
      style={{ width: 300, height: 200 }}
      onPress={() => setRunning(!running())}
      draw={(ctx) => {
        loop.tick(); // read it: the canvas is painted on each frame
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, 10, 0, Math.PI * 2);
        ctx.fill();
      }}
    />
  );
};
```

`createLoop({ running?, hz?, update?, frame? })` runs while `running` and the app is in front: `update(seconds)` in equal steps, `frame(dt, rest)` before each picture. `createTweens()` moves numbers of plain objects: `await tweens.to(piece, { x: 100 }, { duration: 200 })`, with `tweens.update(dt)` in `frame` and `running: tweens.active`; also `finish` and `stop`. `createTimer({ running?, seconds?, limit?, onEnd? })` counts played seconds (`seconds()`, `left()`, `text()` as 1:05, `reset`, `add`) and stops while the app is behind; `formatTime(seconds)` writes 1:05. `fixedSteps` is the step counter behind the loop.

## Boards

```tsx
import { Canvas, createSignal, gesture } from 'lupine.native.core';
import { SquareBoard, squareBoard } from 'lupine.native.components/game';

export const Cells = () => {
  const [on, setOn] = createSignal<ReadonlySet<number>>(new Set());
  let board: SquareBoard;
  return (
    <Canvas
      style={{ flex: 1 }}
      onTouch={gesture({
        onTap: (p) => {
          const cell = board.at(p.x, p.y);
          if (!cell) return;
          const next = new Set(on());
          const i = board.index(cell.c, cell.r);
          if (!next.delete(i)) next.add(i);
          setOn(next);
        },
      })}
      draw={(ctx, size) => {
        board = squareBoard({ cols: 8, rows: 8, ...size, gap: 2, padding: 8 });
        for (let i = 0; i < 64; i++) {
          const { c, r } = board.ofIndex(i);
          const a = board.cell(c, r);
          ctx.fillStyle = on().has(i) ? '#1677ff' : '#dddddd';
          ctx.fillRect(a.x, a.y, a.w, a.h);
        }
      }}
    />
  );
};
```

- `squareBoard({ cols, rows, width, height, gap?, padding?, maxCell? })`: the largest board that fits, with `cell`, `center`, `at` (the cell at a point), `snap`, `inside`, `index`, `ofIndex`. `directions`, `opposite`, `around4`, `around8`.
- Hexagons: `hexBoard({ cells, width, height, gap?, padding?, flat? })` (`center`, `corners`, `at`), `hexDisc(radius)`, `hexNeighbours`, `hexAround`, `hexDistance`, `hexKey`.
- Shapes, as in falling blocks: `parseShape('##.\n.##')`, `rotateShape`, `flipShape`, `shapeVariants`, `shapeSize`, `normalizeShape`, `fits(shape, at, free)`.
- Searching: `flood(start, next, key)`, `findPath(start, isGoal, next, key)`. Hits: `inArea`, `inCircle`, `inPolygon`, `hitTop`.

## Input

```tsx
import { Canvas } from 'lupine.native.core';
import { createDragging, DPad, Joystick, swipe } from 'lupine.native.components/game';

export const Controls = () => {
  const pieces = createDragging<{ id: number }>({
    pick: (x, y) => (x < 50 && y < 50 ? { piece: { id: 1 }, x: 0, y: 0 } : null),
    drop: (d) => console.log(d.piece.id, d.x, d.y),
    lift: 40, // shown above the finger
  });
  return (
    <>
      <Canvas style={{ height: 200 }} grabTouches onTouch={pieces.onTouch} draw={(ctx) => ctx.fillRect(pieces.drag()?.x ?? 0, pieces.drag()?.y ?? 0, 50, 50)} />
      <Canvas style={{ height: 100 }} onTouch={swipe({ onSwipe: (direction) => console.log(direction) })} draw={() => {}} />
      <DPad onPress={(direction) => console.log(direction)} />
      <Joystick onMove={(x, y) => console.log(x, y)} />
    </>
  );
};
```

`createDragging({ pick, drop, move?, tap?, lift?, slop? })` moves pieces with a finger: `drag()` is the piece being dragged and its place, `onTouch` goes to the canvas. `swipe({ onSwipe, onTap?, min? })` reports one of four directions as soon as it is clear. `DPad` (`onPress`, `size`, `repeat` while held) and `Joystick` (`onMove(x, y)` from -1 to 1, `size`, `color`) are on-screen controls.

## Undo and random numbers

```tsx
import { createHistory, seededRandom } from 'lupine.native.components/game';

const random = seededRandom('2030-01-31'); // the same numbers for the same seed, on every platform
const history = createHistory<readonly number[]>([]);

history.set([...history(), random.int(100)]); // a move
history.undo();
history.redo();
console.log(history.canUndo(), history.moves());
```

`createHistory(initial, limit?)` is a state with undo and redo: `set` (a move), `replace` (no step, e.g. while dragging), `undo`, `redo`, `canUndo()`, `canRedo()`, `moves()`, `reset`, `save()` and `load()` for saved games; states must not be changed in place. `seededRandom(seed?)`: `random()` (0 to 1), `int(n)`, `between(a, b)`, `pick(list)`, `shuffle(list)`, `chance(p)`, `state()` to continue later; `hashText(text)` turns a text into a seed.

## Sounds and pictures

```ts
import { Context2D } from 'lupine.native.core';
import { createSounds, frameAt, loadAtlas } from 'lupine.native.components/game';
import boom from './boom.mp3';
import sheet from './sheet.png';

const sounds = createSounds({ files: { boom } });
sounds.play('win'); // built in: click tick connect win stop attack fail bonus gameover
sounds.play('boom', { rate: 1.2, volume: 0.5, pan: -0.3 });

export const loadPainter = async () => {
  const atlas = await loadAtlas(sheet, { frameWidth: 32, frameHeight: 32 });
  return (ctx: Context2D, now: number) => atlas.draw(ctx, frameAt(now, 8, 12), { x: 100, y: 80 }, { w: 64, flip: true });
};
```

`createSounds({ enabled?, files?, volume? })` plays the built-in sounds (made, not files) and the `files`, up to 4 of one at a time; `preload()` loads the files first. `loadAtlas(src, { frameWidth, frameHeight, margin? } | { frames })` cuts frames from a picture; `draw(ctx, frame, at, { w, h, rotate, scale, alpha, flip, anchor })`. `frameAt(ms, count, fps, once?)` is the frame to show now. `centerText(ctx, text, area, { size, color })` and `polygon(ctx, points)` help with drawing.

See also: [Canvas](../native/canvas), [Touch](../native/touch), [Audio](../native/audio).
