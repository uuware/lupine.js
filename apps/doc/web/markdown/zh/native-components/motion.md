---
title: 动效
---

# 动效

现成的动画效果。它们背后的函数（`transition`、`createMotion`、`createTween`、弹簧）见[动画](../native/animation)。

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Button, CountUp, FadeIn, Presence, Pulse, Shake, Spin, T, TextGlow, TextScale, TextWave } from 'lupine.native.components';

export const Show = () => {
  const [on, setOn] = createSignal(true);
  const [score, setScore] = createSignal(0);
  const [wrong, setWrong] = createSignal(0);
  return (
    <View style={{ gap: 12 }}>
      <Presence when={on} from={{ opacity: 0, translateY: 20 }} to={{ opacity: 0, scale: 0.8 }} duration={250}>
        <T>出现和消失</T>
      </Presence>
      <FadeIn from='left' delay={100}>
        <T>淡入</T>
      </FadeIn>
      <Pulse on={on}><T>♥</T></Pulse>
      <Spin><T>✦</T></Spin>
      <Shake trigger={wrong}><T>密码错误</T></Shake>
      <CountUp value={score} format={(v) => v.toFixed(0)} style={{ fontSize: 32 }} />
      <TextWave text='加载中…' />
      <TextGlow text='发光' size={28} />
      <TextScale text='新' />
      <Button
        title='试试'
        onPress={() => {
          setOn(!on());
          setScore(score() + 100);
          setWrong(wrong() + 1);
        }}
      />
    </View>
  );
};
```

| 名称 | 属性 |
| --- | --- |
| `Presence` | `when`（函数）：子元素从 `from` 状态进入、到 `to` 状态离开（`opacity`、`translateX`、`translateY`、`scale`、`rotate`）；`duration`、`delay` |
| `FadeIn` | 出现一次：`from`（`'top'`、`'bottom'`、`'left'`、`'right'`）、`distance`、`duration`、`delay` |
| `Pulse` | `on` 为真时（默认一直）放大缩小：`scale`、`duration` |
| `Spin` | `on` 为真时旋转：`duration` |
| `Shake` | `trigger` 每变化一次就抖动一次：`distance`、`duration` |
| `CountUp` | 数字滚动到 `value`（函数）：`from`、`duration`、`format`、`style` |
| `TextWave` | 字母依次跳动：`text`、`duration`、`height`、`style` |
| `TextGlow` | 光晕在两种颜色间变化的文字：`text`、`size`、`weight`、`color`、`glow: [a, b]`、`duration` |
| `TextScale` | 在胶囊背景上呼吸的文字：`text`、`color`、`background`、`scale`、`duration` |

<img src="/lupine.js/assets/doc/demo/presence.png" width="280" alt="Presence"> <img src="/lupine.js/assets/doc/demo/count.png" width="280" alt="CountUp"> <img src="/lupine.js/assets/doc/demo/texts.png" width="280" alt="TextWave, TextGlow, TextScale">

## 文字效果

```tsx
import { createSignal, Text, View } from 'lupine.native.core';
import { Button, col, formatNumber, GradientText, RollingNumber, RollingText, ShinyText, Typewriter, WordRotate } from 'lupine.native.components';

export const Hero = () => {
  const [sales, setSales] = createSignal(1234);
  const [state, setState] = createSignal('BOARDING');
  return (
    <View style={{ gap: 12 }}>
      <Typewriter texts={['你好，世界。', '一个字一个字地打出来。']} style={{ fontSize: 20 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Text style={{ fontSize: 22, color: col('text') }}>应用适用于</Text>
        <WordRotate words={['iOS', 'Android', '网页']} effect='slide' interval={1600} />
      </View>
      <RollingNumber value={sales} style={{ fontSize: 34, fontWeight: '700' }} />
      <RollingNumber value={() => sales() * 1.5} format={(v) => `¥${formatNumber(v, { decimals: 2 })}`} />
      <RollingText text={state} style={{ fontSize: 22, fontFamily: 'monospace' }} />
      <GradientText text='Lupine' size={34} colors={['#1677ff', '#ff2d55']} move={3000} />
      <ShinyText text='一道光从上面掠过' size={20} weight={600} />
      <Button title='更多' onPress={() => (setSales(sales() + 987), setState('DEPARTED'))} />
    </View>
  );
};
```

| 名称 | 属性 |
| --- | --- |
| `Typewriter` | 带闪烁光标、逐字打出的文字：`texts`（一段，或几段轮流打出、删除、再打出），`speed`（每个字 70 ms），`deleteSpeed`（35），`pause`（整段停留 1600 ms），`loop`（有多段时默认开启），`caret`（`'\|'`，或 `false`），`caretColor`，`onDone`，`style` |
| `WordRotate` | 轮流出现的词：`words`、`interval`（2200 ms）、`effect`（`'slide'` 默认、`'fade'`、`'zoom'`、`'flip'`：像翻牌一样翻过来）、`duration`、`style` |
| `RollingNumber` | 数字的每一位像计数器的滚轮一样滚到新值：`value`、`format`（默认 `formatNumber`：1,234）、`duration`（800）、`style` |
| `RollingText` | 变化的字母一个接一个从下方滚入，像机场的航班显示牌：`text`、`duration`、`stagger`、`style` |
| `GradientText` | 渐变色文字：`text`、`size`（32）、`weight`、`family`、`colors`、`angle`（90：从左到右，和 CSS 相同）、`move`（颜色沿文字流动一遍的毫秒数；默认不动）、`style` |
| `ShinyText` | 有一道光掠过的文字：`text`、`size`、`weight`、`family`、`color`、`shine`、`duration`（2600 ms）、`style` |

`GradientText` 和 `ShinyText` 是带 `textGradient` 样式的 `Text`：和普通文字一样会换行，`style` 里还可以加 `textAlign` 等。

## 点击、列表、背景

```tsx
import { createSignal, Text, View } from 'lupine.native.core';
import { AnimatedList, Background, Button, col, confetti, Ripple, Shimmer, T } from 'lupine.native.components';

export const Feed = () => {
  const [names, setNames] = createSignal<readonly string[]>(['Ada', 'Alan', 'Grace']);
  const [loading, setLoading] = createSignal(true);
  return (
    <View style={{ gap: 12 }}>
      <Ripple onPress={() => confetti()} style={{ height: 64, borderRadius: 14, backgroundColor: col('primary'), alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#ffffff', fontSize: 16 }}>点我</Text>
      </Ripple>
      <Shimmer on={loading} style={{ height: 60, borderRadius: 12, backgroundColor: col('bgSecondary') }} />
      <AnimatedList each={names} stagger={90}>
        {(name: string) => <T style={{ padding: 10 }}>{name}</T>}
      </AnimatedList>
      <Background kind='dots' fade style={{ height: 150, alignItems: 'center', justifyContent: 'center' }}>
        <T kind='title'>欢迎</T>
      </Background>
      <Button title='添加' onPress={() => (setNames([...names(), 'Linus']), setLoading(false))} />
      <Button title='彩带雨' onPress={() => confetti({ kind: 'rain', duration: 2000 })} />
    </View>
  );
};
```

| 名称 | 属性 |
| --- | --- |
| `Ripple` | 带 Android 水波纹的可点击区域：从点击处扩散出一个圆，被圆角裁掉（`style` 里的 `borderRadius`）。`onPress`、`onLongPress`、`color`、`duration`、`disabled`、`style`、子元素 |
| `Shimmer` | 一道光反复从内容上扫过，用于正在加载的东西：`on`（默认一直开启）、`duration`（1500）、`color`、`style`、子元素 |
| `AnimatedList` | 一行接一行出现的列表（每行一个 `FadeIn`，依次延后）：`each`（数组或 signal：后来加入的项也会这样出现）加一个函数作为子元素，或者直接用行作为子元素；`stagger`（70 ms）、`from`、`distance`、`duration`、`style` |
| `Background` | 画在内容后面、开销很小的背景（画布）：`kind`（`'dots'` 默认、`'grid'`、`'linear'`、`'radial'`、`'aurora'`：缓慢流动的柔和色彩），`color`（点和线的颜色，默认边框色），`colors`（渐变和极光的颜色），`gap`（20），`size`（点的大小，1.5），`angle`（线性渐变的角度），`fade`（向边缘渐隐），`style`，子元素 |

`confetti(options?)` 立刻在所有内容上方撒彩带，返回一个把它撤掉的函数。`kind` 可以是 `'burst'`（默认）、`'cannons'`（从底部两角喷出）或 `'rain'`（持续 `duration` ms，默认 2500，每秒 `rate` 片）；其他选项和 `Particles`（见下文）的一次喷发相同：`confetti({ shapes: ['star'], colors: ['#ffcc00'], count: 50 })`。

## 装饰线

`DecoLine` 是一条会动的装饰线，放在标题下或页面的各部分之间：霓虹、激光、心跳、音符、跑马灯、条纹、扭转的彩带或绳子、点线。颜色和粗细都可以自己定。

```tsx
import { View } from 'lupine.native.core';
import { DecoLine, neonColors, T } from 'lupine.native.components';

export const Title = (p: { text: string; shown: () => boolean }) => (
  <View style={{ gap: 6 }}>
    <T kind='title'>{p.text}</T>
    <DecoLine kind='twist' colors={['#ff5f8f', '#ffb03a', '#3fa9ff']} height={4} running={p.shown} />
  </View>
);

export const Neon = () => <DecoLine kind='neon' colors={neonColors.cool} />;
```

| 式样 | 效果 |
| --- | --- |
| `neon`、`neon-dash`、`neon-dash-short` | 带白色内芯和光晕的流动光谱；一段段发光的虚线；短一些的虚线 |
| `laser` | 淡色底线上，一道带白色光头的光束扫过，然后停一下 |
| `heartbeat`、`notes` | 心电图的心跳；像旋律一样高低排列、轻轻跳动的音符 |
| `lights` | 沿线的一排灯，每三盏亮一盏，依次追逐 |
| `stripes`、`bands`、`ribbon`、`drift` | 斜条纹；柔和的色带；宽色带加短过渡；一条缓慢漂移的长渐变 |
| `twist`、`twist-short`、`rope` | 扭转的彩带（一节节尖头相接，`twist-short` 每节短一些）；几股拧成的圆绳 |
| `dots-glow`、`dots-symbol`、`dots-scroll`、`dots-comet`、`dots-wave` | 颜色流动的发光圆点；同样的发光菱形，也可以用 `symbol` 换成任意字符（`'♥'`、`'★'` …）；排成波浪、整体向右前进的圆点；滑过淡色圆点的流星；按短波浪上下起伏的圆点 |

- `colors`：1 到 8 个，每种式样按顺序循环使用。不给时，`neon`、两种虚线、`dots-glow`、`dots-symbol` 用 `neonColors.spectrum`（另有 `neonColors.cool`、`neonColors.warm` 两组），其他式样用默认的三色。
- `height`（默认 4）：线的粗细。音符、心跳、扭转、绳子和点线会按需要比它高一些，并占用这部分空间，所以上面的标题会被撑开。
- `symbol`：`dots-symbol` 用来代替菱形的字符（一两个字符），按颜色显示，背后带光晕（emoji 保持自己的颜色）。
- `running`：为 `false` 时停在原处（比如页面不在屏幕上）。应用在后台时也会停；系统要求减少动态效果时不动。
- `style`、`testID`。宽度和父元素一样，自己测量。

这些线是一步一步跳的，而不是平滑移动：一个时钟每秒让所有线走 3 步，每一步只改很少的东西（整排一起移动）。在 Android 上，任何会动的东西都会让整个窗口重画，这样每秒只重画 3 次而不是 30 次。颜色可以用 `pickGradient` 和 `editGradient`（[选择器](pickers)）来选。

## 减少动态效果

用户在系统里要求减少动态效果（减弱动态效果、关闭动画）时，`reduceMotion()` 为 true；它只读取一次。这时只为好看而动的效果会保持静止或只淡入淡出：`FadeIn`、`Pulse`、`Spin`、`Shake`，以及上面所有的效果（`WordRotate` 改为淡入淡出，`confetti` 什么都不显示）。自己做动画时也请检查它。

一直在动的效果（`Pulse`、`Spin`、`TextWave`、`Shimmer`、`Marquee`、加载转圈和动画图标）由平台用 [`repeat`](../native/animation) 来动：在 iOS、鸿蒙和网页上不占应用的 CPU；在 Android 上每一步都要重画窗口（见 `decorationRate`）。

## 粒子

彩纸、雪花、烟花：把 `Particles` 放在页面最后，盖在所有内容上面。

```tsx
import { View } from 'lupine.native.core';
import { Button, Particles, ParticlesHandle } from 'lupine.native.components';

export const Party = () => {
  let particles: ParticlesHandle;
  return (
    <View style={{ flex: 1 }}>
      <Button title='庆祝' onPress={() => particles.burst({ x: 0.5, y: 0.3, count: 120, shapes: ['ribbon', 'star'] })} />
      {/* 一直下雪 */}
      <Particles rate={20} angle={90} speed={[20, 60]} gravity={0} shapes={['circle']} colors={['#ffffff']} />
      <Particles ref={(h) => (particles = h)} />
    </View>
  );
};
```

`burst(options)` 喷出一次；`trigger`（函数）每变化一次喷出一次，`rate` 每秒持续喷出这么多。下面的选项可以作为属性，也可以传给 `burst`：

| 选项 | 说明 |
| --- | --- |
| `x` `y` | 位置，视图的 0 到 1（默认 0.5、0.4） |
| `count` | 数量（80） |
| `colors` `shapes` | `'square'`、`'circle'`、`'star'`、`'ribbon'`，或绘制一个粒子的函数 `(ctx, size) => void` |
| `size` `speed` `life` | `[min, max]`：像素、每秒像素、毫秒 |
| `angle` `spread` | 方向的角度（-90 向上）和散开的范围 |
| `gravity` `drag` `spin` | 向下的加速度（px/s²）、一秒后剩下的速度比例、每秒转的圈数 |

`starPath(ctx, r)` 是星形的路径，可在自己的画布上使用。
