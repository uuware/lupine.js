---
title: Motion
---

# Motion

For the functions behind it see [Animation](../native/animation).

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Button, CountUp, FadeIn, Presence, Pulse, Shake, Spin, T, TextGlow, TextScale, TextWave } from 'lupine.native.components';

const Show = () => {
  const [on, setOn] = createSignal(true);
  const [score, setScore] = createSignal(0);
  const [wrong, setWrong] = createSignal(0);
  return (
    <View style={{ gap: 12 }}>
      <Presence when={on} from={{ opacity: 0, translateY: 20 }} to={{ opacity: 0, scale: 0.8 }} duration={250}>
        <T>Comes and goes</T>
      </Presence>
      <FadeIn from='left' delay={100}><T>Fades in</T></FadeIn>
      <Pulse on={on}><T>♥</T></Pulse>
      <Spin><T>✦</T></Spin>
      <Shake trigger={wrong}><T>Wrong password</T></Shake>
      <CountUp value={score} format={(v) => v.toFixed(0)} style={{ fontSize: 32 }} />
      <TextWave text='Loading…' />
      <TextGlow text='Glow' size={28} />
      <TextScale text='Breathe' />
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

## Particles

Confetti, snow, fireworks. The last child of a page:

```tsx
import { View } from 'lupine.native.core';
import { Button, Particles, ParticlesHandle } from 'lupine.native.components';

const Page = () => {
  let particles: ParticlesHandle;
  return (
    <View style={{ flex: 1 }}>
      <Button title='🎉' onPress={() => particles.burst({ x: 0.5, y: 0.3, count: 120, shapes: ['ribbon', 'star'] })} />
      <Particles rate={20} angle={90} speed={[20, 60]} gravity={0} shapes={['circle']} colors={['#ffffff']} />
      <Particles ref={(h) => (particles = h)} />
    </View>
  );
};
```
