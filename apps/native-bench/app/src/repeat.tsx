// `repeat` of a view: does the platform move it? A red block that goes along a white track at 100 points a second, one
// that grows (scale) and one that fades (opacity); the colours on the screen along the track, twice, 600 ms apart.
import { createSignal, flush, Platform, View } from 'lupine.native.core';
import { act, log, wait } from './report';

const [shown, setShown] = createSignal(false);
const TRACK = 300;
const BLOCK = 40;

const track = (id: string) => ({ testID: id, style: { width: TRACK, height: BLOCK, backgroundColor: '#ffffff', marginVertical: 12 } });
const block = { width: BLOCK, height: BLOCK, backgroundColor: '#ff0000' };

export const RepeatScene = () => (
  <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: () => (shown() ? 0 : undefined), height: () => (shown() ? undefined : 0), backgroundColor: '#ffffff' }}>
    {() =>
      shown() ? (
        <View style={{ paddingTop: 120, paddingLeft: 20 }}>
          <View {...track('moves')}>
            <View testID='moves-block' repeat={{ prop: 'translateX', from: 0, to: TRACK - BLOCK, duration: (TRACK - BLOCK) * 10 }} style={block} />
          </View>
          <View {...track('grows')}>
            <View style={{ position: 'absolute', left: TRACK / 2 - BLOCK / 2, top: 0 }}>
              <View testID='grows-block' repeat={{ prop: 'scaleX', from: 1, to: 6, duration: 2000, alternate: true }} style={block} />
            </View>
          </View>
          <View {...track('scale1')}>
            <View style={{ position: 'absolute', left: TRACK / 2 - BLOCK / 2, top: 0 }}>
              <View testID='scale1-block' repeat={{ prop: 'scaleX', from: 1, to: 1.01, duration: 2000, alternate: true }} style={block} />
            </View>
          </View>
          <View {...track('fades')}>
            <View testID='fades-block' repeat={{ prop: 'opacity', from: 1, to: 0, duration: 2000, alternate: true }} style={block} />
          </View>
        </View>
      ) : null
    }
  </View>
);

/** in a page: what the browser computes for the block now (the animations of the browser are in it) */
const computed = (id: string) => {
  const el = (globalThis as any).document.querySelector(`[data-testid="${id}-block"]`);
  const st = (globalThis as any).getComputedStyle(el);
  const x = parseFloat(st.translate) || 0;
  const k = parseFloat(st.scale) || 1;
  const mid = id === 'grows' || id === 'scale1';
  return { first: Math.round(mid ? TRACK / 2 - (BLOCK * k) / 2 : x), last: Math.round(mid ? TRACK / 2 + (BLOCK * k) / 2 - 2 : x + BLOCK), green: Math.round(255 * (1 - Number(st.opacity))) };
};

type Seen = { first: number; last: number; green: number; error?: string };
/** where the red is along a track: first and last x (-1: none); the green of its first point */
const red = (id: string): Seen => {
  if (Platform.OS === 'web') return computed(id);
  let first = -1;
  let last = -1;
  for (let x = 1; x < TRACK; x += 2) {
    const p = String(act(id, 'pixel', `${x},${BLOCK / 2}`) || '').split(',').map(Number);
    if (p.length < 3 || Number.isNaN(p[0])) return { first: -1, last: -1, green: NaN, error: 'no pixel action' };
    if (p[0] > 200 && p[1] < 80 && p[2] < 80) {
      if (first < 0) first = x;
      last = x;
    }
  }
  const at0 = String(act(id, 'pixel', `${BLOCK / 2},${BLOCK / 2}`) || '').split(',').map(Number);
  return { first, last, green: at0[1] };
};

export const repeat = async () => {
  setShown(true);
  flush();
  await wait(1500);
  const look = () => ({ moves: red('moves'), grows: red('grows'), fades: red('fades'), scale1: red('scale1') });
  // three times, 600 ms apart: two around a turn of one that goes back may be alike
  const s = [look()];
  for (let i = 0; i < 2; i++) {
    await wait(600);
    s.push(look());
  }
  // 100 points a second along 260 (then from the start again): 600 ms is 60 points
  const moved = [1, 2].map((i) => (s[i].moves.first - s[i - 1].moves.first + 260) % 260);
  const widths = s.map((x) => x.grows.last - x.grows.first);
  const greens = s.map((x) => x.fades.green);
  const ok = {
    moves: s.every((x) => x.moves.first >= 0) && moved.some((m) => Math.abs(m - 60) <= 20),
    grows: s.every((x) => x.grows.first >= 0) && Math.max(...widths) - Math.min(...widths) > 10,
    // the green of the first point: 0 all red, 255 all white
    fades: Math.max(...greens) - Math.min(...greens) > 20,
    // a scale is multiplied: 1 to 1.01 stays as wide as it is
    scale: s.every((x) => Math.abs(x.scale1.last - x.scale1.first - (BLOCK - 2)) <= 4),
  };
  log({ suite: 'repeat', moved, at: s.map((x) => x.moves.first), widths, greens, scale1: s.map((x) => x.scale1.last - x.scale1.first), ok, passed: ok.moves && ok.grows && ok.fades && ok.scale });
  setShown(false);
  flush();
  await wait(300);
};
