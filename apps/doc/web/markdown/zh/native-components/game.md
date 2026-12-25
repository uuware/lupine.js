---
title: 游戏
---

# 游戏

`lupine.native.components/game` 提供休闲游戏反复用到的东西：设置和 28 种语言、游戏循环、棋盘、拖动、撤销、存档、音效、精灵图以及常用页面。用它做的一个完整小游戏是 [/demo](/lupine.js/demo) 游戏分组里的 Pebbles 示例（包里的 `src/examples/game/pebbles.tsx`）。

<img src="/lupine.js/assets/doc/demo/pebbles.png" width="280" alt="Pebbles"> <img src="/lupine.js/assets/doc/demo/levels.png" width="280" alt="LevelGrid">

没有外观的部分（棋盘、撤销、循环……）以及更多零件（求解器、物理、2D 舞台、音乐、3D）见[游戏零件](game-parts)。

## createGame

```tsx
import { View } from 'lupine.native.core';
import { OverlayHost, Pages, router, t, tr } from 'lupine.native.components';
import { createGame, createProgress, GameButton, GameHeader, GamePage, LevelGrid, settingsRoutes } from 'lupine.native.components/game';
import * as icons from 'lupine.core/icons';

// 只调用一次，在显示任何东西之前
export const game = createGame({
  prefix: 'blocks', // 存储时使用的名字前缀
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

`createGame` 会加入游戏共用的文字（28 种语言，`gameLanguages`）和游戏自己的 `texts`，设置可选语言（用 `languages` 换成别的），按 `accent` 颜色加入游戏用的主题，并创建存储和音效。共用的文字是 `gameTexts`，主题来自 `addGameThemes(accent)`。其他选项：`sounds`（名字 → 文件）、`music`（一个带 `play()`、`stop()`，以及可选的风格和音量的对象）、`share`、`links`（`privacy`、`terms`、`website`、`support`）。

| game 的成员 | 说明 |
| --- | --- |
| `store` | 会保存的值，见下文 |
| `play(name, { rate?, volume?, pan? })` | 播放音效（只在音效打开时） |
| `vibrate(kind?)` | 短振动（只在振动打开时） |
| `sound()` `musicOn()` `vibration()` | 开关，配合 `setSound`、`setMusic`、`setVibration` |
| `sounds` `music` `title` | 音效播放器、音乐、标题 |

`settingsRoutes(game)` 是设置页面（`/settings`，以及语言、主题、音效、音乐、振动和关于页面）；用 `router.push('/settings')` 打开。`HowToPlay`（`game`、`title`、`items: { title?, text, picture? }[]`）是规则说明页。

## 页面和按钮

| 名称 | 属性 |
| --- | --- |
| `GamePage` | 游戏页面的背景 |
| `GameHeader` | `title`、`onBack`、`left`、`right`、`plain`（不要背景条）、`game`（返回时播放点击声） |
| `GameButton` | 宽按钮：`title`、`icon`、`onPress`、`main`（用强调色）、`disabled` |
| `GameTools` | 棋盘下方的按钮：`items`（`key`、`icon`、`label`、`onPress`、`disabled`、`count`、`on`） |
| `GameStats` | 棋盘上方的数字：`items`（`label`、`value`） |
| `LevelGrid` | 一组关卡：`count`、`isOpen(level)`、`note(level)`（例如最好成绩）、`onOpen` |
| `GamePassed` | 过关时的金色光效和彩纸：`top`、`title`、`lines`，按钮作为子元素 |

`themeName(name)` 是设置里主题的名称；`themePresets(mode)`、`presetColors(name)`、`buttonColor()`、`buttonGradient()`、`lockedGradient` 和 `pageGradient()` 是这些页面用到的颜色。

## 存储、进度、分数

```tsx
import { autosave, createProgress, createScore, createStore, loadAutosave } from 'lupine.native.components/game';

const store = createStore('blocks'); // createGame 已经创建了一个：game.store
const progress = createProgress(store);
const score = createScore(store);

progress.save('classic', 3, { time: 42, stars: 3 }); // 比以前好时返回 true
progress.isOpen('classic', 4); // 前一关通过后，这一关才开放
score.add(10); // score() 和 best() 是 signal

type Saved = { cells: number[] };
const last = loadAutosave<Saved>(store); // 上次的存档，或 null
export const keep = (state: () => Saved | null) => autosave(store, state); // 在组件里调用
```

| 名称 | 说明 |
| --- | --- |
| `createStore(prefix)` | `get`、`set`、`getJson`（同一轮里只解析一次，不要改动得到的对象）、`copyJson`（给你自己的一份）、`setJson`、`flag(name, initial?)`：带前缀名字下的值；在 JSX 或 effect 里读取时会跟随变化 |
| `createProgress(store, name?)` | 从 1 开始编号的关卡组：`save(pack, level, result)`、`best`、`isOpen`、`count`、`next`、`stars()`、`clear()` |
| `bestResult(a, b)` | 每项单独取最好：`time` 和 `moves` 取小，`score` 和 `stars` 取大 |
| `createScore(store, name?)` | `score()`、`best()`、`set(n)`、`add(n)` |
| `autosave(store, snapshot, { name?, seconds? })` | 应用切到后台、离开页面时以及每 5 秒保存一次 `snapshot()`；返回 `null` 时删除存档 |
| `loadAutosave(store, name?)` | 读取存档 |

## 游戏循环

```tsx
import { Canvas, createSignal } from 'lupine.native.core';
import { createLoop } from 'lupine.native.components/game';

export const Ball = () => {
  const [running, setRunning] = createSignal(true);
  const ball = { x: 20, y: 20, vx: 120, vy: 80 };
  const loop = createLoop({
    running,
    hz: 120, // 每秒更新世界的次数，与屏幕刷新率无关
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
        loop.tick(); // 读取它：画布每帧重绘
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, 10, 0, Math.PI * 2);
        ctx.fill();
      }}
    />
  );
};
```

`createLoop({ running?, hz?, update?, frame? })` 在 `running` 为真且应用在前台时运行：`update(seconds)` 以固定步长调用，`frame(dt, rest)` 在每帧画面之前调用。`createTweens()` 让普通对象的数值动起来：`await tweens.to(piece, { x: 100 }, { duration: 200 })`，在 `frame` 里调用 `tweens.update(dt)`，并用 `running: tweens.active`；另有 `finish` 和 `stop`。`createTimer({ running?, seconds?, limit?, onEnd? })` 记录游戏时间（`seconds()`、`left()`、`text()` 写成 1:05、`reset`、`add`），应用在后台时暂停；`formatTime(seconds)` 写成 1:05。`fixedSteps` 是循环内部用的步数计算。

## 棋盘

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

- `squareBoard({ cols, rows, width, height, gap?, padding?, maxCell? })`：能放下的最大棋盘，带 `cell`、`center`、`at`（某点所在的格子）、`snap`、`inside`、`index`、`ofIndex`。另有 `directions`、`opposite`、`around4`、`around8`。
- 六边形：`hexBoard({ cells, width, height, gap?, padding?, flat? })`（`center`、`corners`、`at`）、`hexDisc(radius)`、`hexNeighbours`、`hexAround`、`hexDistance`、`hexKey`。
- 形状（像俄罗斯方块那样）：`parseShape('##.\n.##')`、`rotateShape`、`flipShape`、`shapeVariants`、`shapeSize`、`normalizeShape`、`fits(shape, at, free)`。
- 搜索：`flood(start, next, key)`、`findPath(start, isGoal, next, key)`。点击判断：`inArea`、`inCircle`、`inPolygon`、`hitTop`。

## 输入

```tsx
import { Canvas } from 'lupine.native.core';
import { createDragging, DPad, Joystick, swipe } from 'lupine.native.components/game';

export const Controls = () => {
  const pieces = createDragging<{ id: number }>({
    pick: (x, y) => (x < 50 && y < 50 ? { piece: { id: 1 }, x: 0, y: 0 } : null),
    drop: (d) => console.log(d.piece.id, d.x, d.y),
    lift: 40, // 显示在手指上方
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

`createDragging({ pick, drop, move?, tap?, lift?, slop? })` 用手指拖动棋子：`drag()` 是正在拖的棋子和它的位置，`onTouch` 交给画布。`swipe({ onSwipe, onTap?, min? })` 一旦能确定方向就报告上下左右之一。`DPad`（`onPress`、`size`、按住时重复的 `repeat`）和 `Joystick`（`onMove(x, y)`，范围 -1 到 1，`size`、`color`）是屏幕上的方向控件。

## 撤销和随机数

```tsx
import { createHistory, seededRandom } from 'lupine.native.components/game';

const random = seededRandom('2030-01-31'); // 同样的种子在所有平台上得到同样的数
const history = createHistory<readonly number[]>([]);

history.set([...history(), random.int(100)]); // 走一步
history.undo();
history.redo();
console.log(history.canUndo(), history.moves());
```

`createHistory(initial, limit?)` 是可以撤销和重做的状态：`set`（走一步）、`replace`（不算一步，例如拖动期间）、`undo`、`redo`、`canUndo()`、`canRedo()`、`moves()`、`reset`，以及存档用的 `save()` 和 `load()`；状态不能原地修改。`seededRandom(seed?)`：`random()`（0 到 1）、`int(n)`、`between(a, b)`、`pick(list)`、`shuffle(list)`、`chance(p)`，`state()` 用于以后接着生成；`hashText(text)` 把文字变成种子。

## 音效和图片

```ts
import { Context2D } from 'lupine.native.core';
import { createSounds, frameAt, loadAtlas } from 'lupine.native.components/game';
import boom from './boom.mp3';
import sheet from './sheet.png';

const sounds = createSounds({ files: { boom } });
sounds.play('win'); // 内置：click tick connect win stop attack fail bonus gameover
sounds.play('boom', { rate: 1.2, volume: 0.5, pan: -0.3 });

export const loadPainter = async () => {
  const atlas = await loadAtlas(sheet, { frameWidth: 32, frameHeight: 32 });
  return (ctx: Context2D, now: number) => atlas.draw(ctx, frameAt(now, 8, 12), { x: 100, y: 80 }, { w: 64, flip: true });
};
```

`createSounds({ enabled?, files?, volume? })` 播放内置音效（实时合成，不是文件）和 `files`，同一个声音最多同时 4 个；`preload()` 预先加载文件。`loadAtlas(src, { frameWidth, frameHeight, margin? } | { frames })` 从一张图里切出帧；`draw(ctx, frame, at, { w, h, rotate, scale, alpha, flip, anchor })`。`frameAt(ms, count, fps, once?)` 是当前应显示的帧。`centerText(ctx, text, area, { size, color })` 和 `polygon(ctx, points)` 辅助绘制。

另见：[画布](../native/canvas)、[触摸](../native/touch)、[音频](../native/audio)。
