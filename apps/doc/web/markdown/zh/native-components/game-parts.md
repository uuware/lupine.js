---
title: 游戏零件
---

# 游戏零件

做游戏的基础零件：带撤销和回放的规则、求解器、机器人、物理、循环、触摸、特效、合成的音效和音乐，以及基于 three.js 的 3D。它们没有外观，也没有内容。页面、设置和多语言在[游戏](game)里。应用没有导入的部分不会打包进去。

只有 `game/three` 需要多装一个包：`npm install three`。

| 导入 | 内容 |
| --- | --- |
| `lupine.native.components/game/logic` | 只有逻辑，在 Node 里也能运行：规则、求解器、机器人、种子随机数、棋盘、寻路、关卡短文本、缓动 |
| `lupine.native.components/game/physics` | 2D 物体；同样的步骤在每个平台得到同样的数字 |
| `lupine.native.components/game/view` | 循环、计时、补间、信号形式的撤销、触摸、平移缩放、画布特效、图集 |
| `lupine.native.components/game/stage` | 显卡绘制的 2D：上千个精灵只要几次绘制 |
| `lupine.native.components/game/sound` | 用几个数字描述的音效、音频文件，以及乐谱播放器 |
| `lupine.native.components/game/three` | three.js 视图、成群的物体、相机、灯光、模型 |

## 规则

把游戏写成作用在普通数据上的三个函数。状态不能原地修改，随机来自状态里的种子。

```ts
import { createPlay, replay, Rules } from 'lupine.native.components/game/logic';

type State = { left: number };
const rules: Rules<State, number> = {
  actions: (s) => [1, 2, 3].filter((n) => n <= s.left),
  apply: (s, take) => (take >= 1 && take <= 3 && take <= s.left ? { left: s.left - take } : null), // null：不允许
  status: (s) => (s.left === 0 ? 'won' : 'playing'),
};

const game = createPlay(rules, { left: 10 });
game.do(3); // 不允许时返回 false
game.undo();
game.redo();
console.log(game.state(), game.status(), game.moves());

const saved = JSON.stringify(game.replay()); // 开局和全部操作
console.log(replay(rules, JSON.parse(saved))); // 最后的状态；有操作不再允许时为 null
```

在页面上，把状态放进 `lupine.native.components/game/view` 的 `createHistory(state)`：带撤销和重做的信号。

## 求解器和机器人

```ts
import { firstGood, greedyBot, randomBot, seededRandom, solve, solveDeep, winRate } from 'lupine.native.components/game/logic';

const shortest = solve(rules, level, { key: (s) => String(s.left) });
console.log(shortest.result, shortest.actions, shortest.states); // 'solved' | 'none' | 'unknown'
const sooner = solve(rules, level, { estimate: (s) => s.left / 3, greed: 2 });
const any = solveDeep(rules, level);

const forgiving = winRate(rules, level, randomBot(), { games: 200 }); // 0 到 1
const planned = winRate(rules, level, greedyBot(rules, (s) => -s.left));

const made = firstGood(seededRandom(7), (random) => makeLevel(random), (l) => solve(rules, l).result === 'solved');
```

| 函数 | 作用 |
| --- | --- |
| `solve(rules, state, options)` | 最短解，广度优先；给了 `estimate`（还差几步，不能高估）就是 A*，`greed` 大于 1 更快但不保证最短 |
| `solveDeep(rules, state, options)` | 任意一个解，深度优先：适合解很长的游戏 |
| `countSolutions(start, solved, next, most)` | 是不是只有一个解 |
| `winRate(rules, state, bot, options)` | 机器人赢的比例；用 `randomBot()` 可以看出一关有多宽容 |
| `playout(rules, state, bot, random)` | 玩一局：`won`、`lost`、`stuck` 或 `endless` |
| `firstGood(random, make, good)` | 第一个合格的关卡 |

求解器的选项：`key`（对游戏来说相同的状态给相同的键；把可以互换的部分排序，能省掉大部分计算）、`actions`（值得尝试的操作，好的在前）、`most`（状态数上限）、`ms`。

`packNumbers(list)` 和 `unpackNumbers(text)` 把整数写成短文本，用于关卡和分享。`createNearby(cell)` 在成千上万个移动的物体里找附近的，`createPool` 重复使用对象。`ease`、`lerp`、`clamp`、`approach` 和 `createSpring` 用于运动。棋盘、形状和 `seededRandom` 见[游戏](game)。

## 物理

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

长度单位是点，y 向下。一步是 1/60 秒（`dt`）。只用 `+ - * /` 和平方根，顺序固定，所以程序验证过的关卡在每台手机上表现一致。

| | |
| --- | --- |
| 形状 | `circle(r)`、`box(w, h, round)`、`capsule(a, b, r)`、`hull(points, round)`；一个物体可以有多个（最多 32 个） |
| `world.add(options)` | `x`、`y`、`angle`、`fixed`、`driven`、`sensor`、`density`、`friction`、`bounce`、`vx`、`vy`、`spin`、`drag`、`gravity`、`turns`、`weight`（重心的位置：圆的物体重心低，就会像不倒翁一样自己站起来）、`asleep`（一开始就静止）、`group` 和 `touches`（位）、`data` |
| `world.join(options)` | `kind`：`pin`、`rod`、`rope`；`spring` 和 `damping` 让它变软，`strength` 让它会断 |
| `addRope(world, { a, b })` | 两点之间由小物体组成的绳子 |
| `world.move(body, x, y)` | `driven` 物体移到那里，推开路上的东西 |
| `world.hits()` | 上一步开始接触的物体，带位置和速度 |
| `world.at(x, y)`、`ray`、`touching`、`quiet` | 查询 |
| `world.pairs((a, b) => …)` | 现在碰在一起的所有物体，两个两个给出：合成、破碎、点燃都用它 |
| `world.reshape(body, shapes)` | 换形状，用于会变大的物体 |
| `world.save()`、`load(numbers)` | 以后从这里继续，和没有中断过完全一样 |

## 触摸和特效

`createLoop`、`createTimer`、`createTweens`、`createHistory`、`swipe` 和 `createDragging` 见[游戏](game)。`createPanZoom` 平移和缩放大棋盘，`countUp(score)` 是会滚动到新值的数字。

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
// 在棋盘的 draw 里：loop.tick(); ctx.translate(effects.offset().x, effects.offset().y); … effects.draw(ctx);
```

## 2D 舞台

`StageView` 用显卡绘制一棵节点树。图片在八张 2048 × 2048 以内的大图里时，最多 4096 个精灵只要一次绘制。它的子元素是盖在游戏上面的普通组件：分数、按钮、对话框。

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
| `Node` | 分组：`x`、`y`、`scale`（`scaleX`、`scaleY`）、`rotation`、`alpha`、`visible`、`z`、`clip`、`sortByY`，对里面的一切生效。`add`、`remove`、`clear`、`toLocal`、`toStage` |
| `Sprite` | 图片：`tint`（`0xrrggbb`）、`anchor`、`width`、`height`、`glow`（发光；舞台要有 `background`） |
| `Frames` | 序列帧：`fps`、`loop`、`onEnd`、`play(frames)` |
| `Panel` | 九宫格：放大时四角不变 |
| `Mesh` | 自己的三角形：水面、绳子、骨骼动画运行时的输出 |
| `Shader` | 一块矩形，颜色由自己的一小段显卡程序（GLSL）算出：`vec4 shade(vec2 uv)`，可带 `uniforms`、用 `picture(uv)` 取 `texture`、`size` 是大小：液体、火、雾 |
| `Direct` | 游戏自己用 WebGL 画的东西，按它在其他节点之间的位置画：`new Direct(({ gl, world, alpha, width, height, ratio }) => …)`，例如几万粒沙、带自己纹理的程序 |
| `onTouch(t)` | 手指下最前面的节点先收到，再到它的父节点（`t.stop()` 停止）；手指一直属于按下时的节点。`hit`：另设触摸区域 |
| `onUpdate(seconds)` `onRemove()` | 每帧之前，以及节点移除时 |

`design` 是游戏的设计尺寸，总是完整可见，`stage.area()` 告诉你还能看到多大。`speed` 为 0 是暂停，0.3 是慢动作。应用在后台时舞台不动。

图片：`textures.paint(width, height, draw)` 用画布画一张，`named(name, …)` 同名只画一次，`load(src)` 读文件，`sheet(src, frames)` 读多图文件（`sheetFrames(json)` 解析 TexturePacker），`grid` 切等大的帧。`stageStats` 有帧率和绘制次数。

`lupine.native.components/game/logic` 的 `loadAll(tasks, { onProgress })` 同时加载多个资源，用于首页进度。简单的游戏用 `boxesTouch`、`discsTouch`、`discTouchesBox` 和 `wayOut` 就够，不需要物理。

### 显卡较弱的手机

手机来不及画完所有像素时，`StageView` 和 `ThreeView` 会少画一些：连续几秒低于每秒约 47 帧，画面就降一档（每边 82%、68%、最低 56% 的像素，每点不少于 1.2 个），再由系统放大到原来的大小。如果降档没有效果（时间花在 JavaScript 上），会退回上一档。盖在视图上面的文字和按钮始终清晰，坐标也不变。游戏自己有画质档位时，用 `sharp` 关掉。只在首页按钮后面动的场景可以用 `fps={30}`：画面少一半，耗电也差不多少一半。

## 音效和音乐

包里没有自带的声音，由游戏自己描述。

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
music.play(song); // 一直循环；times: 2 播放两遍
music.stop({ fade: 1 });
```

一个音写成音名加拍数：`C4`（一拍）、`F#3:0.5`、`-` 休止、`[C4 E4 G4]:2` 和弦、`!0.5` 音量减半、`( … )x4` 重复。乐器有 `wave`（波形名、谐波列表，或做鼓用的 `noise`）或 `samples`（音名 → 文件），以及 `attack`、`decay`、`sustain`、`release`、`filter`、`detune` 和 `vibrato`。`playAll(scores, { shuffle })` 依次播放多首。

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

`createCrowd(parts, most)` 用每个部件一次绘制画出很多相同的东西；成员有 `x`、`y`、`z`、`turn`、`tiltX`、`tiltZ`、`scale`、`squash`、`color` 和 `visible`。`fitCamera` 让场景里的一个盒子在视图里尽量大。`paintTogether` 把几个带颜色的几何体合成一个（加上 `{ indexed: true }`，三角形共用的顶点只存一份，绘制更省；如果之后还要自己弯曲或拼接它，就不要加），`joinParts` 与它相同，但每个部件的顶点可以带自己的属性（`values: { color: [1, 0, 0], kind: [2] }`），`outlineBody` 把像画布上那样画的轮廓变成立体。`threeStats` 有帧率和绘制次数，供测试使用。

场景默认在应用的下一帧之前一次做完：在慢手机上，画面会停住半秒甚至更久，大部分时间花在着色器和贴图上。加上 `spread`，它会分到很多帧里去做，每帧只用几毫秒，所以页面马上出现，动画也不会停；第一帧画好之前显示 `waiting`。大的场景自己也可以切开：`make` 可以是 `function*`，在各部分之间 `yield`。

一帧来晚了（超过 35 毫秒），`frame(dt, more)` 会分几步调用，不然弹簧会越荡越大。`more` 是这一帧后面还有几步：只为了看见才算的东西（一群物体的位置、标签、镜头）等到最后一步（`more` 是 0）再算，不然慢手机上同样的活会做两三遍，越来越慢。没有弹簧的场景可以把前几步的时间攒起来，最后一步一起算。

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
