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
