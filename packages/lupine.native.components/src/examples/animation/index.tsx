import { animate, createMotion, createSignal, createSpring, createTween, Easing, For, gesture, keyframes, parallel, sequence, spring, stagger, Text, View, wait } from 'lupine.native.core';
import { Button, Chips, col, CountUp, FadeIn, Icon, Particles, ParticlesHandle, Presence, Pulse, Shake, Spin, T, TextGlow, TextScale, TextWave } from '../../index';
import type { Example } from '../types';
import * as icons from 'lupine.core/icons';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14 } as const;
const ball = { width: 36, height: 36, borderRadius: 18, backgroundColor: col('primary') } as const;

const names = ['linear', 'ease', 'easeIn', 'easeOut', 'easeInOut', 'back', 'bounce', 'elastic'] as const;
const Easings = () => {
  const [width, setWidth] = createSignal(0);
  const all = names.map((name) => ({ name, x: createMotion(0) }));
  let far = false;
  const play = () => {
    far = !far;
    all.forEach(({ name, x }) => x.to(far ? 1 : 0, { duration: 1200, easing: Easing[name] }));
  };
  return (
    <>
      <View onLayout={(l) => setWidth(l.width - 90 - 18)} style={{ gap: 6 }}>
        {all.map(({ name, x }) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', height: 20 }}>
            <Text style={{ width: 90, fontSize: 13, color: col('textSecondary') }}>{name}</Text>
            <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: col('primary'), translateX: () => x() * width() }} />
          </View>
        ))}
      </View>
      <Button testID='easing-play' size='small' title='Play' onPress={play} style={{ alignSelf: 'flex-start' }} />
    </>
  );
};

const SpringDemo = () => {
  const x = createMotion({ x: 0, y: 0 });
  let from = x();
  const [damping, setDamping] = createSignal<number | null>(10);
  return (
    <>
      <Chips options={[5, 10, 26].map((value) => ({ value, label: `damping ${value}` }))} value={damping} onChange={setDamping} />
      <View style={{ height: 120, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: col('bgSecondary') }}>
        <View
          testID='spring-ball' grabTouches style={{ ...ball, translateX: () => x().x, translateY: () => x().y }}
          onTouch={gesture({ slop: 1, onStart: () => (x.stop(), (from = x())), onPan: (g) => x.set({ x: from.x + g.dx, y: from.y + g.dy }), onEnd: () => x.spring({ x: 0, y: 0 }, { damping: damping()! }) })}
        />
      </View>
      <T kind='caption' testID='spring-value'>{() => `${Math.round(x().x)}, ${Math.round(x().y)}`}</T>
    </>
  );
};

const Follow = () => {
  const [v, setV] = createSignal(0);
  const tween = createTween(() => v() * 200, { duration: 500 });
  const springy = createSpring(() => v() * 200, { damping: 12 });
  const color = createTween(() => (v() ? '#ff2d55' : '#1677ff'), { duration: 500 });
  return (
    <>
      <View style={{ ...ball, backgroundColor: color, translateX: tween }} />
      <View style={{ ...ball, backgroundColor: color, translateX: springy }} />
      <View style={row}><Button testID='follow' size='small' title='Toggle' onPress={() => setV(1 - v())} /><T kind='caption' testID='follow-value'>{() => String(Math.round(tween()))}</T></View>
    </>
  );
};

const Several = () => {
  const [log, setLog] = createSignal('');
  const bars = Array.from({ length: 6 }, () => createMotion(0));
  const play = async () => {
    setLog('running');
    const up = (m: (typeof bars)[number]) => () => animate({ from: 0, to: 1, duration: 250, easing: Easing.back, onUpdate: m.set });
    const ended = await sequence([
      () => stagger(70, bars.map(up)),
      () => wait(150),
      () => parallel(bars.map((m) => () => keyframes([1, 1.4, 0.3, 0], { duration: 500, onUpdate: m.set }))),
      () => spring({ from: 0, to: 0.5, damping: 8, onUpdate: (n) => bars.forEach((m) => m.set(n)) }),
    ]).finished;
    setLog(ended ? 'done' : 'stopped');
  };
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 90 }}>
        {bars.map((m) => <View style={{ width: 24, height: () => 8 + m() * 50, borderRadius: 5, backgroundColor: col('success') }} />)}
      </View>
      <View style={row}><Button testID='several' size='small' title='Play' onPress={play} /><T kind='caption' testID='several-value'>{log}</T></View>
    </>
  );
};

const PresenceDemo = () => {
  const [on, setOn] = createSignal(true);
  return (
    <>
      <View style={{ ...row, height: 60 }}>
        <Presence when={on}><View style={ball} /></Presence>
        <Presence when={on} from={{ opacity: 0, translateY: 30 }} to={{ opacity: 0, translateY: -30 }}><View testID='presence' style={{ ...ball, backgroundColor: col('success') }} /></Presence>
        <Presence when={on} from={{ scale: 0, rotate: -180 }} duration={400}><View style={{ ...ball, borderRadius: 8, backgroundColor: col('warning') }} /></Presence>
      </View>
      <Button testID='presence-toggle' size='small' title='Toggle' onPress={() => setOn(!on())} style={{ alignSelf: 'flex-start' }} />
    </>
  );
};

const Effects = () => {
  const [on, setOn] = createSignal(true);
  const [errors, setErrors] = createSignal(0);
  return (
    <>
      <View style={{ ...row, gap: 28 }}>
        <Pulse on={on} scale={1.2}><Icon name={icons.heart} fill size={34} color='#ff2d55' /></Pulse>
        <Spin on={on}><Icon name={icons.refreshCw} size={34} color={col('primary')} /></Spin>
        <Shake trigger={errors}><View style={{ ...ball, borderRadius: 8, width: 80, backgroundColor: col('error') }} /></Shake>
      </View>
      <View style={row}><Button size='small' title='Pause' onPress={() => setOn(!on())} /><Button testID='shake' size='small' title='Shake' onPress={() => setErrors(errors() + 1)} /></View>
    </>
  );
};

const Fade = () => {
  const [round, setRound] = createSignal<readonly number[]>([0]);
  return (
    <>
      <For each={round}>
        {() => <View style={row}>{(['bottom', 'top', 'left', 'right'] as const).map((from, i) => <FadeIn from={from} delay={i * 120}><View style={{ ...ball, borderRadius: 8 }} /></FadeIn>)}</View>}
      </For>
      <Button testID='fade' size='small' title='Again' onPress={() => setRound([round()[0] + 1])} style={{ alignSelf: 'flex-start' }} />
    </>
  );
};

const Count = () => {
  const [v, setV] = createSignal(1280);
  return (
    <View style={{ ...row, justifyContent: 'space-between' }}>
      <CountUp testID='count' from={0} value={v} format={(n) => '$' + String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',')} style={{ fontSize: 30, fontWeight: '700' }} />
      <Button testID='count-more' size='small' title='+ 5000' onPress={() => setV(v() + 5000)} />
    </View>
  );
};

const Texts = () => (
  <>
    <View style={{ alignItems: 'center' }}><TextWave text='Wave, 波浪 👋' style={{ fontSize: 26, fontWeight: '700' }} /></View>
    <TextGlow text='Glow 光' />
    <TextScale text='Scale' />
  </>
);

const Confetti = () => {
  let particles: ParticlesHandle;
  return (
    <View style={{ height: 220, borderRadius: 10, overflow: 'hidden', backgroundColor: col('bgSecondary'), alignItems: 'center', justifyContent: 'flex-end', padding: 12 }}>
      <View style={row}>
        <Button testID='confetti' size='small' kind='primary' title='Confetti' onPress={() => particles.burst()} />
        <Button testID='stars-burst' size='small' title='Stars' onPress={() => particles.burst({ shapes: ['star'], colors: ['#ffcc00', '#ffe680'], count: 30, spread: 180, gravity: 0, drag: 0.1, size: [8, 16], speed: [100, 400], life: [900, 1400] })} />
      </View>
      <Particles ref={(h) => (particles = h)} />
      <Particles rate={8} angle={90} spread={15} speed={[15, 50]} gravity={0} drag={1} shapes={['circle']} colors={['#9fc5ff', '#c9dfff']} size={[3, 7]} life={[6000, 9000]} />
    </View>
  );
};

export const animation: Example[] = [
  { id: 'easing', title: 'createMotion, Easing', render: Easings },
  { id: 'spring', title: 'spring: drag the ball', render: SpringDemo },
  { id: 'follow', title: 'createTween, createSpring', render: Follow },
  { id: 'several', title: 'sequence, stagger, parallel, keyframes', render: Several },
  { id: 'presence', title: 'Presence', render: PresenceDemo },
  { id: 'fade', title: 'FadeIn', render: Fade },
  { id: 'effects', title: 'Pulse, Spin, Shake', render: Effects },
  { id: 'count', title: 'CountUp', render: Count },
  { id: 'texts', title: 'TextWave, TextGlow, TextScale', render: Texts },
  { id: 'particles', title: 'Particles', render: Confetti },
];
