// The components that move for ever (lupine.native.components), all on one page: they repeat (the platform moves
// them). How much CPU the app takes while they are shown (pictures of the screen: adb screencap while it runs).
import { createSignal, flush, Text, View } from 'lupine.native.core';
import * as current from 'lupine.native.components';
import { bell, heart, settings } from 'lupine.core/icons';
import { act, log, wait } from './report';

type Set = typeof current;
current.addIcons(bell, heart, settings);
const [shown, setShown] = createSignal<Set | null>(null);

const Row = (p: { title: string; children: any }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginVertical: 8 }}>
    <Text style={{ width: 90, fontSize: 13, color: '#555' }}>{p.title}</Text>
    {p.children}
  </View>
);

const Page = ({ Icon, LoadingSpinner, Marquee, Progress, Pulse, Shimmer, Skeleton, Spin, TextWave }: Set) => (
  <View style={{ paddingTop: 60, paddingHorizontal: 16 }}>
    <Row title='spinners'>
      <LoadingSpinner kind='ring' />
      <LoadingSpinner kind='dots' />
      <LoadingSpinner kind='bars' />
      <LoadingSpinner kind='pulse' />
    </Row>
    <Row title='pulse, spin'>
      <Pulse scale={1.3}>
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: '#ff4d4f' }} />
      </Pulse>
      <Spin>
        <View style={{ width: 30, height: 30, backgroundColor: '#1677ff' }} />
      </Spin>
    </Row>
    <Row title='icons'>
      <Icon name='settings' animation='spin' size={28} color='#222222' />
      <Icon name='heart' animation='pulse' size={28} color='#ff4d4f' />
      <Icon name='bell' animation='fade' size={28} color='#222222' />
    </Row>
    <Row title='text wave'>
      <TextWave text='Loading...' style={{ color: '#1677ff' }} />
    </Row>
    <Row title='shimmer'>
      <Shimmer style={{ width: 200, height: 40, borderRadius: 8, backgroundColor: '#d9d9d9' }} />
    </Row>
    <Row title='skeletons'>
      <View style={{ gap: 6 }}>
        <Skeleton width={200} />
        <Skeleton width={200} animation='shimmer' />
      </View>
    </Row>
    <Row title='progress'>
      <Progress value={0.7} striped animated style={{ width: 200 }} />
    </Row>
    <Row title='marquee'>
      <Marquee text='A line of text that is much too long for its box, so it moves along' fade='#ffffff' pause={600} textStyle={{ color: '#222222' }} style={{ width: 200 }} />
    </Row>
  </View>
);

export const ComponentsScene = () => (
  <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: () => (shown() ? 0 : undefined), height: () => (shown() ? undefined : 0), backgroundColor: '#ffffff' }}>
    {() => {
      const set = shown();
      return set ? <Page {...set} /> : null;
    }}
  </View>
);

const cpu = () => {
  const text = String(act('', 'cpu') || '');
  return text.includes(',') ? text.split(',').map(Number) : [NaN, NaN, NaN];
};

/** the page for `seconds`: % of one core for the app, its main thread, its RenderThread (Android) */
export const components = async (seconds = 10) => {
  // 2026-12-18, against the components before repeat (frames in JavaScript), the same page: Huawei 99 % of a core ->
  // 49 %, iPhone XR 35 % -> 0 %
  for (const [name, set] of [['repeat', current]] as [string, Set][]) {
    setShown(() => set);
    flush();
    log({ suite: 'components', name: `${name}: shown` });
    await wait(2000);
    const [t0, m0, r0] = cpu();
    const from = Date.now();
    await wait(seconds * 1000);
    const [t1, m1, r1] = cpu();
    const ms = Date.now() - from;
    const pct = (a: number, b: number) => Math.round(((b - a) / ms) * 1000) / 10;
    log({ suite: 'components', name, total: pct(t0, t1), main: pct(m0, m1), render: pct(r0, r1) });
    setShown(null);
    flush();
    await wait(800);
  }
};
