// What a scroll view can't show isn't drawn (Android: Box.drawChild, Culls in Views.kt). This checks that what comes into
// sight is drawn all the same: rows of colours, scrolled by jumps, by an animation, by small steps, with rows that change
// above and a horizontal scroll view inside; after each, the colour on the screen at the middle of each row in sight.
import { createSignal, flush, For, Handle, ScrollView, Text, View, windowInfo } from 'lupine.native.core';
import { act, log, wait } from './report';

const SECTIONS = 4;
const ROWS = 60;
const H = 50;
const color = (i: number) => [(i * 37 + 40) % 256, (i * 91 + 20) % 256, (i * 53 + 90) % 256];
const css = (c: number[]) => `rgb(${c[0]},${c[1]},${c[2]})`;

const [shown, setShown] = createSignal(false);
const [tall, setTall] = createSignal(H);
const [extra, setExtra] = createSignal<number[]>([]);
const rows = new Map<string, { h: Handle; c: number[] }>();
let scroller: Handle | undefined;
let pager: Handle | undefined;

const Row = ({ id, i, height }: { id: string; i: number; height?: () => number }) => (
  <View
    testID={id}
    ref={(h: Handle) => rows.set(id, { h, c: color(i) })}
    style={{ height: height ?? H, backgroundColor: css(color(i)) }}
  />
);

const Page = () => (
  <ScrollView ref={(h: Handle) => (scroller = h)} style={{ flex: 1, backgroundColor: '#fff' }}>
    {Array.from({ length: SECTIONS }, (_, s) => (
      <View style={{ borderRadius: 8, marginVertical: 6 }}>
        <Text style={{ fontSize: 18, fontWeight: 'bold', margin: 10 }}>{`Section ${s + 1}`}</Text>
        {s === 2 ? (
          <ScrollView horizontal ref={(h: Handle) => (pager = h)} style={{ height: 80 }}>
            {Array.from({ length: 40 }, (_, k) => (
              <View testID={`col-${k}`} ref={(h: Handle) => rows.set(`col-${k}`, { h, c: color(500 + k) })} style={{ width: 120, height: 80, backgroundColor: css(color(500 + k)) }} />
            ))}
          </ScrollView>
        ) : null}
        {Array.from({ length: ROWS }, (_, r) => {
          const i = s * ROWS + r;
          return <Row id={`row-${i}`} i={i} height={i === 0 ? tall : undefined} />;
        })}
        {s === 1 ? <For each={extra}>{(i) => <Row id={`extra-${i}`} i={1000 + i} />}</For> : null}
      </View>
    ))}
  </ScrollView>
);

export const CullScene = () => (
  <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: () => (shown() ? 0 : undefined), height: () => (shown() ? undefined : 0) }}>
    {() => (shown() ? <Page /> : null)}
  </View>
);

const frames = (n: number) => new Promise<void>((done) => {
  const next = () => (n-- <= 0 ? done() : requestAnimationFrame(next));
  next();
});

/** rows whose middle is on the screen but whose colour isn't there */
const look = async () => {
  await wait(220); // the shot of the window is kept 150 ms
  const { width, height } = windowInfo();
  const bad: string[] = [];
  const ids: string[] = [];
  let seen = 0;
  for (const [id, { h, c }] of rows) {
    const m = h.measure();
    if (!m.height) continue;
    const x = m.width / 2;
    const y = m.height / 2;
    if (m.pageY + y < 30 || m.pageY + y > height - 30 || m.pageX + x < 10 || m.pageX + x > width - 10) continue;
    const at = String(act(id, 'pixel', `${x},${y}`) || '');
    if (!at.includes(',')) return { seen: 0, bad: ['no pixel action'], first: '', last: '' };
    seen++;
    ids.push(`${id}@${Math.round(m.pageY)}`);
    const p = at.split(',').map(Number);
    if (Math.abs(p[0] - c[0]) > 6 || Math.abs(p[1] - c[1]) > 6 || Math.abs(p[2] - c[2]) > 6) bad.push(`${id} ${at}`);
  }
  return { seen, bad, first: ids[0], last: ids[ids.length - 1] };
};

export const cull = async () => {
  setShown(true);
  flush();
  await wait(1500);
  let failed = 0;
  const step = async (name: string, todo: () => void | Promise<void>) => {
    await todo();
    const r = await look();
    if (r.bad.length || !r.seen) failed++;
    log({ suite: 'cull', name, seen: r.seen, first: r.first, last: r.last, bad: r.bad.slice(0, 5), bads: r.bad.length });
  };
  const screen = windowInfo().height;
  let y0 = 0; // where it was scrolled to (measure: in the window)
  const to = (y: number, animated = false) => {
    y0 = y;
    scroller!.scrollTo({ y, animated });
  };
  await step('top', () => {});
  await step('jump 3000', () => to(3000));
  await step('jump 9000', () => to(9000));
  await step('back to 600', () => to(600));
  await step('animated to 6000', async () => {
    to(6000, true);
    await wait(1200);
  });
  // small steps, each a frame: a third of a screen
  for (let k = 1; k <= 12; k++) await step(`steps ${k}`, async () => {
    to(6000 - k * Math.round(screen / 3));
    await frames(2);
  });
  // the horizontal one: into sight, then along
  const section3 = rows.get('row-120')!.h.measure();
  await step('to the horizontal one', () => to(Math.max(0, y0 + section3.pageY - 300)));
  await step('horizontal 2400', () => pager!.scrollTo({ x: 2400, animated: false }));
  await step('horizontal 600 animated', async () => {
    pager!.scrollTo({ x: 600, animated: true });
    await wait(1000);
  });
  // rows that change above what is shown: what is in sight moves
  await step('the first row taller (+900)', async () => {
    to(4000);
    await frames(2);
    setTall(950);
    flush();
    await frames(3);
  });
  await step('the first row back', async () => {
    setTall(H);
    flush();
    await frames(3);
  });
  await step('rows added in section 2', async () => {
    const at = y0 + rows.get('row-119')!.h.measure().pageY; // in the content
    to(Math.max(0, at - 100));
    await frames(2);
    setExtra(Array.from({ length: 30 }, (_, i) => i));
    flush();
    await frames(3);
  });
  await step('down into the added rows', async () => {
    to(y0 + 700);
    await frames(2);
  });
  await step('bottom', () => to(100000));
  await step('top again', () => to(0));
  log({ suite: 'cull', name: 'result', failed });
  setShown(false);
  flush();
};
