// Endless decoration and what it costs: how much CPU the app takes while lines like those under the titles of a home page
// move. The ways of moving them: a transition started again and again (native frames), a signal changed in every frame
// (JavaScript frames), and `repeat` (the platform moves it: Core Animation on iOS, Moves on Android), against nothing at
// all. Cards with shadows around them, as on such a page; once also without shadows.
import { animate, createMotion, createEffect, createSignal, decorationRate, Easing, flush, onCleanup, ScrollView, Text, View, windowInfo } from 'lupine.native.core';
import type { Accessor } from 'lupine.native.core';
import { act, log, wait } from './report';

type Way = 'still' | 'transition' | 'js' | 'native' | 'neon';
const [scene, setScene] = createSignal<Scene | null>(null);

const LINES = 3;
const MS = 1500;
const line = { height: 4, borderRadius: 2, marginHorizontal: 8, marginVertical: 10, overflow: 'hidden' as const, backgroundColor: '#c8c8d0' };
const light = { position: 'absolute' as const, top: 0, bottom: 0, left: 0, width: '30%' as const, backgroundColor: '#00ffff' };

/** as the home page of a music app: a light runs along the line, started again by a timer, moved by a transition */
const Sweep = () => {
  const [on, setOn] = createSignal(false);
  const [n, setN] = createSignal(0);
  const timer = setInterval(() => setN((x) => x + 1), MS);
  onCleanup(() => clearInterval(timer));
  createEffect(() => {
    n();
    setOn(false);
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(() => setOn(true))));
    onCleanup(() => cancelAnimationFrame(id));
  });
  return <View transition={() => (on() ? MS : 0)} style={{ ...light, translateX: () => (on() ? '334%' : '-100%') }} />;
};

/** as Shimmer of the components: a signal that changes in every frame */
const JsSweep = ({ width }: { width: number }) => {
  const x = createMotion(0);
  const a = animate({ from: -0.3 * width, to: width, duration: MS, easing: Easing.linear, loop: true, onUpdate: x.set });
  onCleanup(() => a.stop());
  return <View style={{ ...light, translateX: x }} />;
};

/** repeat: the platform moves it */
const NativeSweep = ({ width }: { width: number }) => <View repeat={{ prop: 'translateX', from: -0.3 * width, to: width, duration: MS }} style={light} />;

/** as the neon line of a music app: two colours that fade in and out with a glow, a transition each second */
const Neon = () => {
  const [n, setN] = createSignal(0);
  const timer = setInterval(() => setN((x) => x + 1), 1000);
  onCleanup(() => clearInterval(timer));
  const step = () => [0, 1, 2, 1][n() % 4];
  const glow = (color: string) => ({ position: 'absolute' as const, top: 0, bottom: 0, left: 0, right: 0, borderRadius: 2, backgroundColor: color, boxShadow: `0 0 8px ${color}` });
  return (
    <View style={{ height: 4, marginHorizontal: 8, marginVertical: 10 }}>
      <View style={glow('#00ffff')} />
      <View transition={1000} style={{ ...glow('#ddf124'), opacity: () => (step() > 0 ? 1 : 0) }} />
      <View transition={1000} style={{ ...glow('#ff00ff'), opacity: () => (step() > 1 ? 1 : 0) }} />
    </View>
  );
};

const Line = ({ way }: { way: Way }) => {
  const width = windowInfo().width - 16;
  if (way === 'neon') return <Neon />;
  return (
    <View style={line}>
      {way === 'transition' ? <Sweep /> : way === 'js' ? <JsSweep width={width} /> : way === 'native' ? <NativeSweep width={width} /> : null}
    </View>
  );
};

const Card = ({ i, shadow }: { i: number; shadow: boolean }) => (
  <View style={{ flexDirection: 'row', marginHorizontal: 8, marginVertical: 6, padding: 14, borderRadius: 14, backgroundColor: '#fff', gap: 12, ...(shadow ? { boxShadow: '0 3px 10px #00000033' } : {}) }}>
    <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: ['#1677ff', '#52c41a', '#fa8c16', '#eb2f96'][i % 4] }} />
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={{ fontSize: 18, fontWeight: 'bold' }}>{`Title of card ${i}`}</Text>
      <Text style={{ fontSize: 14, color: '#666' }}>The quick brown fox jumps over the lazy dog, 敏捷的棕色狐狸跳过了懒狗.</Text>
    </View>
  </View>
);

/** a section title with its line, then cards; three times. more: 300 cards below them, out of sight (hidden: display none) */
type Scene = { way: Way; shadow: boolean; more?: 'below' | 'hidden'; rate?: number };
const Page = ({ way, shadow, more }: Scene) => (
  <ScrollView style={{ flex: 1, backgroundColor: '#f2f3f5' }}>
    {Array.from({ length: LINES }, (_, s) => (
      <View>
        <Text style={{ fontSize: 20, fontWeight: 'bold', marginHorizontal: 12, marginTop: 12 }}>{`Section ${s + 1}`}</Text>
        <Line way={way} />
        {Array.from({ length: 4 }, (_, i) => <Card i={s * 4 + i} shadow={shadow} />)}
      </View>
    ))}
    {more ? <View style={{ display: more === 'hidden' ? 'none' : 'flex' }}>{Array.from({ length: 300 }, (_, i) => <Card i={i} shadow={shadow} />)}</View> : null}
  </ScrollView>
);

// over the other scenes, the whole window
export const AnimScene = () => (
  <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: () => (scene() ? 0 : undefined), height: () => (scene() ? undefined : 0) }}>
    {() => {
      const s = scene();
      return s ? <Page {...s} /> : null;
    }}
  </View>
);

const cpu = () => {
  const text = String(act('', 'cpu') || '');
  return text.includes(',') ? text.split(',').map(Number) : [NaN, NaN, NaN];
};

/** each way for `seconds`: % of one core for the whole app, its main thread and (Android) its RenderThread */
export const anim = async (seconds = 8, filter?: Accessor<string>) => {
  const scenes: Scene[] = [
    { way: 'still', shadow: true }, { way: 'transition', shadow: true }, { way: 'js', shadow: true }, { way: 'native', shadow: true },
    { way: 'neon', shadow: true }, { way: 'transition', shadow: false },
    // what else is in the window, out of sight: does every frame pay for it?
    { way: 'transition', shadow: true, more: 'below' }, { way: 'transition', shadow: true, more: 'hidden' },
    // decoration in fewer steps a second (decorationRate, Android): 20 and 15 instead of 30
    { way: 'transition', shadow: true, rate: 20 }, { way: 'transition', shadow: true, rate: 15 }, { way: 'native', shadow: true, rate: 20 },
  ];
  for (const sc of scenes) {
    const { way, shadow, more, rate } = sc;
    const name = `${way}${shadow ? '' : ' (no shadows)'}${more ? ` (+300 cards ${more})` : ''}${rate ? ` (${rate} a second)` : ''}`;
    if (filter && !filter().includes(way)) continue;
    decorationRate(rate ?? 30);
    setScene(sc);
    flush();
    await wait(2000);
    const [t0, m0, r0] = cpu();
    if (Number.isNaN(t0)) return log({ suite: 'anim', name, error: 'no cpu action on this platform' });
    const from = Date.now();
    await wait(seconds * 1000);
    const [t1, m1, r1] = cpu();
    const ms = Date.now() - from;
    const pct = (a: number, b: number) => Math.round(((b - a) / ms) * 1000) / 10;
    log({ suite: 'anim', name, total: pct(t0, t1), main: pct(m0, m1), render: pct(r0, r1) });
    setScene(null);
    flush();
    await wait(800);
  }
};
