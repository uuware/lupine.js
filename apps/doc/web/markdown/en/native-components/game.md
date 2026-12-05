---
title: Games
---

# Games

`lupine.native.components/game` has what casual games need again and again: settings and languages, a loop, boards, dragging, undo, sounds, progress, common pages. Complete examples are in `apps/native-demo/app/src/components/game`.

## createGame

```tsx
import { View } from 'lupine.native.core';
import { OverlayHost, Pages, router, t, tr } from 'lupine.native.components';
import { createGame, createProgress, GameButton, GamePage, LevelGrid, settingsRoutes } from 'lupine.native.components/game';
import * as icons from 'lupine.core/icons';

export const game = createGame({
  prefix: 'blocks', // of what is stored
  title: () => t('blocks.title', 'Blocks'),
  texts: { 'zh-Hans': { blocks: { title: '方块' } } },
  accent: { light: '#1677ff', dark: '#4c9bff' },
});
const progress = createProgress(game.store);

const Home = () => (
  <GamePage>
    <GameButton title={tr('common.settings', 'Settings')} icon={icons.settings} onPress={() => router.push('/settings')} />
    <LevelGrid count={40} isOpen={(level) => progress.isOpen('classic', level)} onOpen={(level) => router.push(`/play/${level}`)} />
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
const Play = (_p: { level: number }) => <GamePage />;
```

`game` has `store` (values that are kept), `play(sound)`, `vibrate()`, and switches such as `sound()`. Common texts come in 28 languages; the settings have language, theme, sounds, music, vibration and an about page.

## The loop

```tsx
import { Canvas, createSignal } from 'lupine.native.core';
import { createLoop } from 'lupine.native.components/game';

const Ball = () => {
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
        loop.tick(); // painted each frame
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, 10, 0, Math.PI * 2);
        ctx.fill();
      }}
    />
  );
};
```

It pauses while the app is behind. For things on a canvas that move there is `createTweens()`: `await tweens.to(piece, { x: 100 }, { duration: 200 })`, with `tweens.update(dt)` in `frame`.

## Boards

```tsx
import { Canvas, createSignal, gesture } from 'lupine.native.core';
import { SquareBoard, squareBoard } from 'lupine.native.components/game';

const Cells = () => {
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

- Hexagons: `hexBoard`, `hexDisc`, `hexNeighbours`.
- Shapes (as in falling blocks): `parseShape rotateShape flipShape shapeVariants fits`.
- Searching: `flood`, `findPath`; hits: `inArea inCircle inPolygon hitTop`.

## Input

```tsx
import { Canvas } from 'lupine.native.core';
import { createDragging, DPad, Joystick, swipe } from 'lupine.native.components/game';

const Controls = () => {
  const dragging = createDragging<{ id: number }>({
    pick: (x, y) => (x < 50 && y < 50 ? { piece: { id: 1 }, x: 0, y: 0 } : null),
    drop: (d) => console.log(d.piece.id, d.x, d.y),
    lift: 40, // shown above the finger
  });
  return (
    <>
      <Canvas style={{ height: 200 }} grabTouches onTouch={dragging.onTouch} draw={(ctx) => ctx.fillRect(dragging.drag()?.x ?? 0, dragging.drag()?.y ?? 0, 50, 50)} />
      <Canvas style={{ height: 100 }} onTouch={swipe({ onSwipe: (direction) => console.log(direction) })} draw={() => {}} />
      <DPad onPress={(direction) => console.log(direction)} />
      <Joystick onMove={(x, y) => console.log(x, y)} />
    </>
  );
};
```

## Undo, time, points

```tsx
import { Text, View } from 'lupine.native.core';
import { autosave, createGame, createHistory, createScore, createTimer, GameStats, loadAutosave, seededRandom } from 'lupine.native.components/game';

const game = createGame({ prefix: 'demo', title: () => 'Demo' });
const random = seededRandom('2030-01-31'); // the same numbers for the same seed

const Play = () => {
  const history = createHistory<readonly number[]>(loadAutosave<number[]>(game.store) ?? []);
  const timer = createTimer();
  const score = createScore(game.store);
  autosave(game.store, () => (history().length ? history() : null));
  const move = () => {
    history.set([...history(), random.int(100)]);
    score.add(10);
    game.play('click');
  };
  return (
    <View>
      <GameStats items={[{ label: 'Time', value: timer.text }, { label: 'Points', value: () => String(score.score()) }, { label: 'Best', value: () => String(score.best()) }]} />
      <Text onPress={move}>{() => history().join(' ') || 'Move'}</Text>
      <Text onPress={() => history.undo()} style={{ opacity: () => (history.canUndo() ? 1 : 0.3) }}>Undo</Text>
    </View>
  );
};
```

## Sounds and pictures

```ts
import { Context2D } from 'lupine.native.core';
import { createSounds, frameAt, loadAtlas } from 'lupine.native.components/game';

const sounds = createSounds({ files: { boom } }); // import boom from './boom.mp3'
sounds.play('win'); // built in: click tick connect win stop attack fail bonus gameover
sounds.play('boom', { rate: 1.2, volume: 0.5, pan: -0.3 });

const atlas = await loadAtlas(sheet, { frameWidth: 32, frameHeight: 32 });
const paint = (ctx: Context2D, now: number) => atlas.draw(ctx, frameAt(now, 8, 12), { x: 100, y: 80 }, { w: 64, flip: true });
```
