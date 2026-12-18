// What a call from JavaScript to the native side costs, and how much of making 1000 rows it is. Measured 2026-12-18: the
// calls themselves are 1-3 % of it, so names as numbers or several styles in one call aren't worth it (see animation.md).
import { createSignal, flush, For, onFrame, ScrollView, Show, Text, View } from 'lupine.native.core';
import { log, median, wait } from './report';

const native = (globalThis as any).__lupine;
const N = 20000;

/** ns for one call of fn, the best of 5 runs of n */
const per = (n: number, fn: (i: number) => void) => {
  const runs: number[] = [];
  for (let r = 0; r < 5; r++) {
    const from = performance.now();
    for (let i = 0; i < n; i++) fn(i);
    runs.push(((performance.now() - from) * 1e6) / n);
  }
  return Math.round(Math.min(...runs));
};

interface Row { id: number; label: string }
const [rows, setRows] = createSignal<readonly Row[]>([]);
const [shown, setShown] = createSignal(false);
export const CallsScene = () => (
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
const frame = () => new Promise<void>((done) => { let n = 0; const stop = onFrame(() => { if (++n === 2) stop(), done(); }); });

export const calls = async () => {
  const node: number = native.createNode('view'); // not shown anywhere
  const out: { [name: string]: number } = {};
  out['now(): the call alone'] = per(N, () => native.now());
  out['now(node, "backgroundColor", "#ff0000"): two strings'] = per(N, () => native.now(node, 'backgroundColor', '#ff0000'));
  out['now(node, 7, 1): numbers'] = per(N, () => native.now(node, 7, 1));
  out['setStyle(node, "width", 10): layout only'] = per(N, (i) => native.setStyle(node, 'width', 10 + (i & 1)));
  out['setStyle(node, "alignSelf", "center"): last of the layout names'] = per(N, (i) => native.setStyle(node, 'alignSelf', i & 1 ? 'center' : 'auto'));
  out['setStyle(node, "backgroundColor", ...): to the platform'] = per(N, (i) => native.setStyle(node, 'backgroundColor', i & 1 ? '#ff0000' : '#00ff00'));
  const six = (i: number) => {
    native.setStyle(node, 'width', 10 + (i & 1));
    native.setStyle(node, 'height', 20);
    native.setStyle(node, 'marginTop', 2);
    native.setStyle(node, 'paddingLeft', 4);
    native.setStyle(node, 'flexDirection', 'row');
    native.setStyle(node, 'backgroundColor', i & 1 ? '#ff0000' : '#00ff00');
  };
  out['six setStyle calls, for each style'] = Math.round(per(N / 6, six) / 6);
  out['createNode("view") + remove'] = per(2000, () => native.remove(native.createNode('view')));
  native.remove(node);
  for (const [name, ns] of Object.entries(out)) log({ suite: 'calls', name, ns });

  // the calls that making 1000 rows takes: how many of each kind, and the time of the whole
  setShown(true);
  flush();
  await frame();
  const counted = ['createNode', 'setProp', 'setStyle', 'insert', 'listen', 'command'];
  const real: { [name: string]: any } = {};
  const count: { [name: string]: number } = {};
  const times: number[] = [];
  const make = async (counting: boolean) => {
    setRows([]);
    flush();
    await frame();
    await wait(30);
    if (counting) {
      for (const k of counted) {
        real[k] = native[k];
        count[k] = 0;
        native[k] = (...a: unknown[]) => (count[k]++, real[k](...a));
      }
    }
    const list = Array.from({ length: 1000 }, (_, id) => ({ id, label: `Row ${id}` }));
    const from = performance.now();
    setRows(list);
    flush();
    if (!counting) times.push(performance.now() - from);
    else for (const k of counted) native[k] = real[k];
    await frame();
  };
  for (let r = 0; r < 5; r++) await make(false);
  await make(true);
  setRows([]);
  setShown(false);
  flush();
  // the time without the counting
  log({ suite: 'calls', name: 'create 1000 rows', ms: Math.round(median(times) * 10) / 10, ...count });
};
