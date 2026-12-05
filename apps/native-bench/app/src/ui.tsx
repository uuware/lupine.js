// The framework: rows that are made, changed one by one and taken away, with the layout and the controls of the platform.
import { createEffect, createRoot, createSignal, flush, For, onFrame, ScrollView, Show, Text, View } from 'lupine.native.core';
import { log, median, wait } from './report';

interface Row { id: number; label: () => string; setLabel: (v: string) => void }
const make = (n: number): Row[] =>
  Array.from({ length: n }, (_, id) => {
    const [label, setLabel] = createSignal(`Row ${id}`);
    return { id, label, setLabel };
  });
const [rows, setRows] = createSignal<readonly Row[]>([]);
const [shown, setShown] = createSignal(false);

export const Rows = () => (
  <Show when={shown}>
    <ScrollView style={{ flex: 1, backgroundColor: '#fff' }}>
      <For each={rows}>
        {(row: Row) => (
          <View style={{ flexDirection: 'row', padding: 6, gap: 8, alignItems: 'center' }}>
            <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: '#1677ff' }} />
            <Text style={{ flex: 1, fontSize: 15 }}>{row.label}</Text>
          </View>
        )}
      </For>
    </ScrollView>
  </Show>
);

/** until the next frame has been laid out and painted */
const frame = () => new Promise<void>((done) => { let n = 0; const stop = onFrame(() => { if (++n === 2) stop(), done(); }); });
const timed = async (times: number, before: () => void, work: () => void) => {
  const js: number[] = [];
  for (let i = 0; i < times; i++) {
    before();
    flush();
    await frame();
    await wait(30);
    const from = performance.now();
    work();
    flush();
    js.push(performance.now() - from);
    await frame();
  }
  return median(js);
};

export const ui = async () => {
  setShown(true);
  const thousand = make(1000);
  log({ suite: 'ui', name: 'create 1000 rows', ms: await timed(5, () => setRows([]), () => setRows(thousand)) });
  let n = 0;
  setRows(thousand);
  log({ suite: 'ui', name: 'change 100 of 1000 rows', ms: await timed(9, () => {}, () => { n++; for (let i = 0; i < 1000; i += 10) thousand[i].setLabel(`Row ${i}, ${n}`); }) });
  log({ suite: 'ui', name: 'swap two of 1000 rows', ms: await timed(9, () => {}, () => { const a = [...rows()]; [a[1], a[998]] = [a[998], a[1]]; setRows(a); }) });
  log({ suite: 'ui', name: 'remove 1000 rows', ms: await timed(5, () => setRows(thousand), () => setRows([])) });
  setShown(false);

  // signals alone: one changes, 10000 effects read it
  const [v, setV] = createSignal(0);
  let reads = 0;
  const dispose = createRoot((d) => { for (let i = 0; i < 10000; i++) createEffect(() => void (reads += v())); return d; });
  flush();
  const list: number[] = [];
  for (let i = 1; i <= 20; i++) { const from = performance.now(); setV(i); flush(); list.push(performance.now() - from); }
  dispose();
  log({ suite: 'ui', name: 'one signal, 10000 effects', ms: median(list) });
};
