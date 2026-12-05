---
title: Motion
---

# Motion

Ready-made movements. The functions behind them (`transition`, `createMotion`, `createTween`, springs) are in [Animation](../native/animation).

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
        <T>Comes and goes</T>
      </Presence>
      <FadeIn from='left' delay={100}>
        <T>Fades in</T>
      </FadeIn>
      <Pulse on={on}><T>♥</T></Pulse>
      <Spin><T>✦</T></Spin>
      <Shake trigger={wrong}><T>Wrong password</T></Shake>
      <CountUp value={score} format={(v) => v.toFixed(0)} style={{ fontSize: 32 }} />
      <TextWave text='Loading…' />
      <TextGlow text='Glow' size={28} />
      <TextScale text='New' />
      <Button
        title='Try'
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

| Name | Props |
| --- | --- |
| `Presence` | `when` (a function): the children come from `from` and go to `to` (`opacity`, `translateX`, `translateY`, `scale`, `rotate`); `duration`, `delay` |
| `FadeIn` | appears once: `from` (`'top'`, `'bottom'`, `'left'`, `'right'`), `distance`, `duration`, `delay` |
| `Pulse` | grows and shrinks while `on` (default always): `scale`, `duration` |
| `Spin` | turns while `on`: `duration` |
| `Shake` | shakes each time `trigger` changes: `distance`, `duration` |
| `CountUp` | a number that runs to `value` (a function): `from`, `duration`, `format`, `style` |
| `TextWave` | letters that jump one after another: `text`, `duration`, `height`, `style` |
| `TextGlow` | a text whose glow moves between two colors: `text`, `size`, `weight`, `color`, `glow: [a, b]`, `duration` |
| `TextScale` | a text on a pill that breathes: `text`, `color`, `background`, `scale`, `duration` |

<img src="/lupine.js/assets/doc/demo/presence.png" width="280" alt="Presence"> <img src="/lupine.js/assets/doc/demo/count.png" width="280" alt="CountUp"> <img src="/lupine.js/assets/doc/demo/texts.png" width="280" alt="TextWave, TextGlow, TextScale">

## Particles

Confetti, snow, fireworks: put `Particles` last in the page, over everything.

```tsx
import { View } from 'lupine.native.core';
import { Button, Particles, ParticlesHandle } from 'lupine.native.components';

export const Party = () => {
  let particles: ParticlesHandle;
  return (
    <View style={{ flex: 1 }}>
      <Button title='Celebrate' onPress={() => particles.burst({ x: 0.5, y: 0.3, count: 120, shapes: ['ribbon', 'star'] })} />
      {/* snow, all the time */}
      <Particles rate={20} angle={90} speed={[20, 60]} gravity={0} shapes={['circle']} colors={['#ffffff']} />
      <Particles ref={(h) => (particles = h)} />
    </View>
  );
};
```

`burst(options)` throws a burst; `trigger` (a function) throws one each time it changes, `rate` throws so many each second all the time. Options, as props or for `burst`:

| Option | Meaning |
| --- | --- |
| `x` `y` | where, 0 to 1 of the view (default 0.5, 0.4) |
| `count` | how many (80) |
| `colors` `shapes` | `'square'`, `'circle'`, `'star'`, `'ribbon'`, or a function `(ctx, size) => void` that draws one |
| `size` `speed` `life` | `[min, max]`: px, px per second, ms |
| `angle` `spread` | direction in degrees (-90 is up) and how far they fan out |
| `gravity` `drag` `spin` | pull down (px/s²), speed left after a second, turns per second |

`starPath(ctx, r)` is the path of the star shape, for canvases of your own.
