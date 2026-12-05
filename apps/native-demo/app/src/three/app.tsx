import { Button, createSignal, gesture, GL, GLContext, insets, onCleanup, onMount, Platform, setAppearance, Text, View } from 'lupine.native.core';
import { loadThree, Way, ways } from './load';
import { makeCrowd, makeScene, setThree } from './scene';

export const [page, setPage] = createSignal<'scene' | 'crowd' | 'raw' | 'alpha'>('scene');
export const [picked, setPicked] = createSignal('');
/** frames per second, ms of JS per frame, draw calls */
export const [stats, setStats] = createSignal({ fps: 0, ms: 0, calls: 0 });
export const [context, setContext] = createSignal<GLContext | null>(null);
export const [failure, setFailure] = createSignal('');
export const [small, setSmall] = createSignal(false);
export const [paused, setPaused] = createSignal(false);
export let current: ReturnType<typeof makeScene> | undefined;
/** three.js is there: the way it came (the web: assets or entry, see load.web.ts) and the milliseconds it took */
export const [three, setThreeLoaded] = createSignal<{ way: Way | ''; ms: number } | null>(null);
const [way, setWay] = createSignal<Way>(ways[0] || 'entry');

const load = (to: Way) => {
  setWay(to);
  setThreeLoaded(null);
  const start = performance.now();
  loadThree(to).then(
    (lib) => {
      setThree(lib);
      setThreeLoaded({ way: ways.length ? to : '', ms: Math.round(performance.now() - start) });
    },
    (e) => setFailure(`three.js: ${e}`)
  );
};

const Three = (p: { make: (gl: GLContext) => any }) => {
  let world: any;
  let frame = 0;
  let size = { width: 1, height: 1 };
  let [frames, busy, since] = [0, 0, 0];
  const step = (now: number) => {
    frame = requestAnimationFrame(step);
    if (paused()) return;
    const start = performance.now();
    world.render(now);
    busy += performance.now() - start;
    frames++;
    if (now - since < 1000) return;
    setStats({ fps: Math.round((frames * 1000) / (now - since)), ms: Math.round((busy / frames) * 100) / 100, calls: world.renderer.info.render.calls });
    [frames, busy, since] = [0, 0, now];
  };
  onCleanup(() => {
    cancelAnimationFrame(frame);
    world?.dispose();
    current = undefined;
    setContext(null);
  });
  return (
    <GL
      testID='gl' grabTouches style={{ flex: 1 }}
      onContext={(gl) => {
        world = current = p.make(gl);
        world.resize(size.width, size.height);
        setContext(gl);
        frame = requestAnimationFrame(step);
      }}
      onError={setFailure}
      onLayout={(l) => {
        size = l;
        world?.resize(l.width, l.height);
      }}
      onTouch={gesture({ onTap: (t) => setPicked(world.pick(t.x / size.width, t.y / size.height)) })}
    >
      <View pointerEvents='none' style={{ position: 'absolute', left: 12, top: 10, padding: 8, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.45)' }}>
        <Text testID='stats' style={{ color: '#ffffff', fontSize: 14, fontWeight: '600' }}>{() => `${Platform.OS}  ${stats().fps} fps  ${stats().ms} ms  ${stats().calls} calls`}</Text>
        <Text testID='picked' style={{ color: '#ffe08a', fontSize: 13 }}>{() => (picked() ? `touched: ${picked()}` : 'touch something')}</Text>
      </View>
    </GL>
  );
};

const Raw = (p: { alpha?: boolean }) => {
  onCleanup(() => setContext(null));
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundImage: 'linear-gradient(90deg, #ff9a9e 0%, #1677ff 100%)' }}>
      <GL
        testID='gl' alpha={p.alpha} style={{ width: 200, height: 150, borderRadius: 20, overflow: 'hidden' }} onError={setFailure}
        onContext={(gl) => {
          setContext(gl);
          if (!p.alpha) return;
          gl.clearColor(0, 0.5, 0, 0.5);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }}
      />
      <Text style={{ marginTop: 10 }}>WebGL 2 without three.js</Text>
    </View>
  );
};

export const App = () => {
  setAppearance('light');
  // not while the page is rendered on a server
  onMount(() => load(way()));
  return (
    <View style={{ flex: 1, backgroundColor: '#ffffff', paddingTop: () => insets().top, paddingBottom: () => insets().bottom }}>
      <View style={{ flex: 1, paddingHorizontal: () => (small() ? 60 : 0), paddingBottom: () => (small() ? 200 : 0) }}>
        {() =>
          failure() ? (
            <Text style={{ padding: 20, color: '#d0021b' }}>{failure()}</Text>
          ) : page() === 'raw' || page() === 'alpha' ? (
            <Raw alpha={page() === 'alpha'} />
          ) : !three() ? (
            <Text testID='three-loading' style={{ padding: 20 }}>loading three.js</Text>
          ) : page() === 'scene' ? (
            <Three make={makeScene} />
          ) : (
            <Three make={makeCrowd} />
          )
        }
      </View>
      {ways.length ? (
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' }}>
          <Text testID='three-way' style={{ fontSize: 13, color: '#555555' }}>{() => (three() ? `three.js: ${three()!.way}, ${three()!.ms} ms` : `three.js: ${way()} ...`)}</Text>
          {ways.map((w) => (
            <Button testID={`three-${w}`} title={w} disabled={() => way() === w} onPress={() => load(w)} />
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8, padding: 8, justifyContent: 'center' }}>
        <Button title='Scene' onPress={() => setPage('scene')} />
        <Button title='300' onPress={() => setPage('crowd')} />
        <Button title='Raw' onPress={() => setPage('raw')} />
        <Button testID='size' title='Size' onPress={() => setSmall(!small())} />
      </View>
    </View>
  );
};
