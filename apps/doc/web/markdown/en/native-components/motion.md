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

## Text effects

```tsx
import { createSignal, Text, View } from 'lupine.native.core';
import { Button, col, formatNumber, GradientText, RollingNumber, RollingText, ShinyText, Typewriter, WordRotate } from 'lupine.native.components';

export const Hero = () => {
  const [sales, setSales] = createSignal(1234);
  const [state, setState] = createSignal('BOARDING');
  return (
    <View style={{ gap: 12 }}>
      <Typewriter texts={['Hello, world.', 'Typed letter by letter.']} style={{ fontSize: 20 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Text style={{ fontSize: 22, color: col('text') }}>Apps for</Text>
        <WordRotate words={['iOS', 'Android', 'the web']} effect='slide' interval={1600} />
      </View>
      <RollingNumber value={sales} style={{ fontSize: 34, fontWeight: '700' }} />
      <RollingNumber value={() => sales() * 1.5} format={(v) => `$${formatNumber(v, { decimals: 2 })}`} />
      <RollingText text={state} style={{ fontSize: 22, fontFamily: 'monospace' }} />
      <GradientText text='Lupine' size={34} colors={['#1677ff', '#ff2d55']} move={3000} />
      <ShinyText text='A light runs over it' size={20} weight={600} />
      <Button title='More' onPress={() => (setSales(sales() + 987), setState('DEPARTED'))} />
    </View>
  );
};
```

| Name | Props |
| --- | --- |
| `Typewriter` | texts typed letter by letter with a blinking caret: `texts` (one, or several that are typed, deleted and typed in turn), `speed` (70 ms a letter), `deleteSpeed` (35), `pause` (1600 ms a whole text stays), `loop` (default with several), `caret` (`'\|'`, or `false`), `caretColor`, `onDone`, `style` |
| `WordRotate` | words that take turns: `words`, `interval` (2200 ms), `effect` (`'slide'` default, `'fade'`, `'zoom'`, `'flip'`: turned over like a board), `duration`, `style` |
| `RollingNumber` | a number whose digits roll to a new value like the wheels of a counter: `value`, `format` (default `formatNumber`: 1,234), `duration` (800), `style` |
| `RollingText` | a text whose changed letters roll in from below one after another, as on a departure board: `text`, `duration`, `stagger`, `style` |
| `GradientText` | a text in a gradient: `text`, `size` (32), `weight`, `family`, `colors`, `angle` (90: from left to right, as in CSS), `move` (ms for the colors to flow along it once; default still), `style` |
| `ShinyText` | a text with a light that runs over it: `text`, `size`, `weight`, `family`, `color`, `shine`, `duration` (2600 ms), `style` |

`GradientText` and `ShinyText` are a `Text` with the `textGradient` style: they wrap like any text, and `style` may add `textAlign`, `numberOfLines` and so on.

## Touches, lists, backgrounds

```tsx
import { createSignal, Text, View } from 'lupine.native.core';
import { AnimatedList, Background, Button, col, confetti, Ripple, Shimmer, T } from 'lupine.native.components';

export const Feed = () => {
  const [names, setNames] = createSignal<readonly string[]>(['Ada', 'Alan', 'Grace']);
  const [loading, setLoading] = createSignal(true);
  return (
    <View style={{ gap: 12 }}>
      <Ripple onPress={() => confetti()} style={{ height: 64, borderRadius: 14, backgroundColor: col('primary'), alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#ffffff', fontSize: 16 }}>Press me</Text>
      </Ripple>
      <Shimmer on={loading} style={{ height: 60, borderRadius: 12, backgroundColor: col('bgSecondary') }} />
      <AnimatedList each={names} stagger={90}>
        {(name: string) => <T style={{ padding: 10 }}>{name}</T>}
      </AnimatedList>
      <Background kind='dots' fade style={{ height: 150, alignItems: 'center', justifyContent: 'center' }}>
        <T kind='title'>Welcome</T>
      </Background>
      <Button title='Add' onPress={() => (setNames([...names(), 'Linus']), setLoading(false))} />
      <Button title='Rain' onPress={() => confetti({ kind: 'rain', duration: 2000 })} />
    </View>
  );
};
```

| Name | Props |
| --- | --- |
| `Ripple` | a pressable area with the ripple of Android: a circle grows from where it is touched, cut by the corners (`borderRadius` in `style`). `onPress`, `onLongPress`, `color`, `duration`, `disabled`, `style`, children |
| `Shimmer` | a band of light that moves over what is in it again and again, for things that load: `on` (default always), `duration` (1500), `color`, `style`, children |
| `AnimatedList` | rows that come in one after another (a `FadeIn` each, a little later): `each` (a list or a signal: items added later come in too) with a function as child, or rows as children; `stagger` (70 ms), `from`, `distance`, `duration`, `style` |
| `Background` | something cheap drawn behind content on a canvas: `kind` (`'dots'` default, `'grid'`, `'linear'`, `'radial'`, `'aurora'`: soft colors that move slowly), `color` (of dots and lines; default the border color), `colors` (of gradients and the aurora), `gap` (20), `size` (of a dot, 1.5), `angle` (of a linear gradient), `fade` (it fades towards the edges), `style`, children |

`confetti(options?)` throws confetti over everything at once and returns a function that takes it away. `kind` is `'burst'` (default), `'cannons'` (from both bottom corners) or `'rain'` (for `duration` ms, 2500, at `rate` a second); the other options are those of a burst of `Particles` (below): `confetti({ shapes: ['star'], colors: ['#ffcc00'], count: 50 })`.

## Decorative lines

`DecoLine` is a line that moves, for under a title or between parts of a page: neon, a laser, a heart monitor, notes, lights, stripes, a twisted ribbon or rope, dotted lines. It takes any colours and any height.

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

| Kind | What it is |
| --- | --- |
| `neon`, `neon-dash`, `neon-dash-short` | a spectrum that flows along with a white core and a glow; in lit dashes; in short ones |
| `laser` | a pale line, a beam with a white head crosses it, then a pause |
| `heartbeat`, `notes` | the beats of a heart monitor; notes up and down as in a tune, which bob a little |
| `lights` | lights along the line, every third one lit, chasing along |
| `stripes`, `bands`, `ribbon`, `drift` | slanted stripes; soft bands; wide bands with short blends; one long soft gradient that drifts |
| `twist`, `twist-short`, `rope` | a ribbon that twists (lenses tip to tip, short ones in `twist-short`); strands twisted into a round rope |
| `dots-glow`, `dots-symbol`, `dots-scroll`, `dots-comet`, `dots-wave` | glowing dots whose colours flow; the same with diamonds, or with any `symbol` (`'♥'`, `'★'` …); dots in a wave that runs right; a comet that slides over pale dots; dots that rise and fall in a short wave |

- `colors`: 1 to 8, each kind goes round them. Without them `neon`, the dashes, `dots-glow` and `dots-symbol` take `neonColors.spectrum` (`neonColors.cool` and `neonColors.warm` are two more sets), the others three colours.
- `height` (4): how thick the line is. Notes, heartbeat, twist, rope and the dots are as high as they need around it and take that room, so a title above them moves up.
- `symbol`: for `dots-symbol`, what it draws instead of diamonds: a character or so, in the colours with a glow behind (emoji keep their own colours).
- `running`: `false` stops it where it is (its page is not on the screen). It stops in the background too, and stays still when the system asks for less motion.
- `style`, `testID`. It is as wide as its parent and measures itself.

The lines step instead of moving smoothly: one clock moves all of them a step three times a second, and each step changes a few things only (a row moves as one). On Android, where anything that moves draws the whole window again, that is 3 frames a second instead of 30. `pickGradient` and `editGradient` ([Pickers](pickers)) choose colours for them.

## Less motion

`reduceMotion()` is true when the user asks the system for less motion (reduce motion, animations off); it is read once. Effects that only move for their looks then stay still or only fade: `FadeIn`, `Pulse`, `Spin`, `Shake` and all the effects above (`WordRotate` fades, `confetti` shows nothing). Check it in movements of your own.

What moves for ever (`Pulse`, `Spin`, `TextWave`, `Shimmer`, `Marquee`, the spinners and the animated icons) is moved by the platform with [`repeat`](../native/animation): on iOS, HarmonyOS and the web it costs the app nothing; on Android every step draws the window again (see `decorationRate`).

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
