// Benchmarks: scripts/run.js builds and starts it, and reads the lines. The same on every platform; started by index.native.tsx
// and index.web.tsx.
import { createSignal, Platform, Show, Text, View, windowInfo } from 'lupine.native.core';
import type { Child } from 'lupine.native.core';
import { draw, Scene } from './draw';
import { js } from './js';
import { act, log, wait } from './report';
import { anim, AnimScene } from './anim';
import { calls, CallsScene } from './calls';
import { cull, CullScene } from './cull';
import { repeat, RepeatScene } from './repeat';
import { components, ComponentsScene } from './components';

// --define=BENCH=anim,calls: only these suites (js, ui, draw, anim, calls, cull, repeat, components); without it the first three
declare const BENCH: string;
const only = typeof BENCH === 'string' ? BENCH.split(',') : ['js', 'ui', 'draw'];
import { Rows, ui } from './ui';

// what is measured: JavaScript runs on the UI thread, so nothing else can be shown meanwhile
const [status, setStatus] = createSignal('Lupine Bench');
const Status = () => (
  <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#fff' }}>
    <Text style={{ fontSize: 20, fontWeight: 'bold', color: '#222' }}>{status}</Text>
    <Text style={{ fontSize: 14, color: '#777' }}>The window doesn't answer while the engine is measured.</Text>
  </View>
);

/** The page of the benchmarks; run() measures (in the page that is shown). */
export const BenchApp = () => (
  <View style={{ flex: 1 }}>
    <Rows />
    <Scene />
    <AnimScene />
    <CallsScene />
    <CullScene />
    <RepeatScene />
    <ComponentsScene />
    <Show when={() => !!status()}>
      <Status />
    </Show>
  </View>
);

export const run = () =>
  (async () => {
    await wait(1500);
    const { width, height } = windowInfo();
    log({ suite: 'about', platform: Platform.OS, renderer: act('', 'renderer') || '', width, height });
    if (only.includes('js')) await js(undefined, (name, i, n) => setStatus(`JavaScript: ${name} (${i} of ${n})`));
    setStatus('');
    if (only.includes('ui')) await ui();
    if (only.includes('draw')) await draw(['list', 'fade', 'move', 'canvas', 'still', 'gl']);
    if (only.includes('calls')) await calls();
    if (only.includes('anim')) await anim();
    if (only.includes('cull')) await cull();
    if (only.includes('repeat')) await repeat();
    if (only.includes('components')) await components();
    console.log('TEST RESULT PASSED 1 ok, 0 failed');
  })().catch((e) => console.log(`TEST RESULT FAILED ${e} ${e?.stack}`));

export const start = (runApp: (app: () => Child) => void) => {
  runApp(BenchApp);
  run();
};
