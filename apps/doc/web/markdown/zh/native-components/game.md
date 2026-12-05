---
title: 游戏
---

# 游戏

`lupine.native.components/game` 是写休闲游戏时反复需要的东西：设置和多语言、循环、棋盘、拖动、撤销、音效、进度、常用页面。完整的例子在 `apps/native-demo/app/src/components/game`。

## createGame

```tsx
import { View } from 'lupine.native.core';
import { OverlayHost, Pages, router, t, tr } from 'lupine.native.components';
import { createGame, createProgress, GameButton, GamePage, LevelGrid, settingsRoutes } from 'lupine.native.components/game';
import * as icons from 'lupine.core/icons';

export const game = createGame({
  prefix: 'blocks', // 保存数据的名字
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

`game` 有：`store`（保存的值）、`play(声音)`、`vibrate()`、`sound() music` 等开关。内置 28 种语言的通用文字，设置页包括语言、主题、声音、音乐、震动和关于。

## 循环

```tsx
import { Canvas, createSignal } from 'lupine.native.core';
import { createLoop } from 'lupine.native.components/game';

const Ball = () => {
  const [running, setRunning] = createSignal(true);
  const ball = { x: 20, y: 20, vx: 120, vy: 80 };
  const loop = createLoop({
    running,
    hz: 120, // 世界每秒更新的次数，与屏幕无关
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
        loop.tick(); // 每一帧重画
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, 10, 0, Math.PI * 2);
        ctx.fill();
      }}
    />
  );
};
```

应用到后台时暂停。画布上移动的对象用 `createTweens()`：`await tweens.to(piece, { x: 100 }, { duration: 200 })`，在 `frame` 里调用 `tweens.update(dt)`。

## 棋盘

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

- 六边形：`hexBoard`、`hexDisc`、`hexNeighbours`。
- 图形（俄罗斯方块那样）：`parseShape rotateShape flipShape shapeVariants fits`。
- 搜索：`flood`、`findPath`；命中：`inArea inCircle inPolygon hitTop`。

## 输入

```tsx
import { Canvas } from 'lupine.native.core';
import { createDragging, DPad, Joystick, swipe } from 'lupine.native.components/game';

const Controls = () => {
  const dragging = createDragging<{ id: number }>({
    pick: (x, y) => (x < 50 && y < 50 ? { piece: { id: 1 }, x: 0, y: 0 } : null),
    drop: (d) => console.log(d.piece.id, d.x, d.y),
    lift: 40, // 在手指上方显示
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

## 撤销、计时、分数

```tsx
import { Text, View } from 'lupine.native.core';
import { autosave, createGame, createHistory, createScore, createTimer, GameStats, loadAutosave, seededRandom } from 'lupine.native.components/game';

const game = createGame({ prefix: 'demo', title: () => 'Demo' });
const random = seededRandom('2030-01-31'); // 同样的种子，同样的数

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
      <GameStats items={[{ label: '时间', value: timer.text }, { label: '分数', value: () => String(score.score()) }, { label: '最高', value: () => String(score.best()) }]} />
      <Text onPress={move}>{() => history().join(' ') || '走一步'}</Text>
      <Text onPress={() => history.undo()} style={{ opacity: () => (history.canUndo() ? 1 : 0.3) }}>撤销</Text>
    </View>
  );
};
```

## 声音与图片

```ts
import { Context2D } from 'lupine.native.core';
import { createSounds, frameAt, loadAtlas } from 'lupine.native.components/game';

const sounds = createSounds({ files: { boom } }); // import boom from './boom.mp3'
sounds.play('win'); // 内置：click tick connect win stop attack fail bonus gameover
sounds.play('boom', { rate: 1.2, volume: 0.5, pan: -0.3 });

const atlas = await loadAtlas(sheet, { frameWidth: 32, frameHeight: 32 });
const paint = (ctx: Context2D, now: number) => atlas.draw(ctx, frameAt(now, 8, 12), { x: 100, y: 80 }, { w: 64, flip: true });
```
