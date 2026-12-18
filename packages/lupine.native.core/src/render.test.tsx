import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEffect, createSignal, flush, onCleanup } from 'lupine.core';
import { For, Fragment, media, Show, Text, View, Button } from './index';
import { setWindowInfo, windowInfo } from './app-services';
import { createRenderer, longestIncreasing } from './render';
import { createTestHost, TestNode } from './test-host';

const count = (calls: string[], prefix: string) => calls.filter((c) => c.startsWith(prefix)).length;

describe('renderer', () => {
  let t: ReturnType<typeof createTestHost>;
  let render: (child: any) => () => void;
  const text = () => t.toText(t.root);
  beforeEach(() => {
    t = createTestHost();
    render = (child) => createRenderer<TestNode>(t.host).render(child, t.root);
  });

  it('repeat: the host gets it as text, again when it changes, nothing when it is over', () => {
    const [on, setOn] = createSignal(true);
    const [to, setTo] = createSignal(360);
    render(<View repeat={() => on() && { prop: 'rotate', from: 0, to: to(), duration: 1200 }} />);
    assert.ok(t.take().includes('prop repeat=rotate,0,360,1200,0,linear,0,0'));
    setTo(-360);
    flush();
    assert.deepEqual(t.take(), ['prop repeat=rotate,0,-360,1200,0,linear,0,0']);
    setOn(false);
    flush();
    assert.deepEqual(t.take(), ['prop repeat=undefined']);
  });

  it('media(): the value of the width of the window, and again when it changes', () => {
    const before = windowInfo();
    setWindowInfo({ ...before, width: 400 });
    render(<View style={{ width: media({ base: 1, mobileAbove: 2, desktopAbove: 3 }) }} />);
    const width = () => t.take().filter((c) => c.includes('width')).pop();
    assert.ok(width()?.includes('1'));
    setWindowInfo({ ...before, width: 800 });
    flush();
    assert.ok(width()?.includes('2'));
    setWindowInfo({ ...before, width: 1600 });
    flush();
    assert.ok(width()?.includes('3'));
    setWindowInfo(before);
  });

  it('a component runs once; a signal only changes the property that reads it', () => {
    let runs = 0;
    const [n, setN] = createSignal(0);
    const App = () => {
      runs++;
      return (
        <View style={{ padding: 8, opacity: () => (n() ? 1 : 0.5) }}>
          <Text>n={n}</Text>
          <Text style={() => (n() > 1 ? { color: 'red' } : { fontSize: 20 })}>{() => `n*2=${n() * 2}`}</Text>
        </View>
      );
    };
    render(<App />);
    assert.equal(text(), 'root(view(n=0 n*2=0))');
    t.take();
    setN(1);
    setN(2);
    flush();
    assert.equal(text(), 'root(view(n=2 n*2=4))');
    assert.equal(runs, 1);
    assert.deepEqual(t.take().sort(), [
      'prop text=n*2=4', 'prop text=n=2', 'style color=red', 'style fontSize=undefined', 'style opacity=1',
    ]);
  });

  it('children are attached before their parent, in one insert', () => {
    render(<View><Text>a</Text><View><Text>b</Text></View></View>);
    assert.deepEqual(t.take().filter((c) => c === 'insert').length, 4);
    assert.equal(text(), 'root(view(a view(b)))');
  });

  it('reactive content keeps its place between siblings, without placeholder nodes', () => {
    const [a, setA] = createSignal(false);
    const [b, setB] = createSignal(false);
    render(
      <View>
        {() => a() && <><Text>a1</Text><Text>a2</Text></>}
        {() => b() && <Text>b</Text>}
        <Text>end</Text>
      </View>
    );
    const view = t.root.children[0];
    assert.equal(view.children.length, 1);
    setB(true);
    flush();
    assert.equal(text(), 'root(view(b end))');
    setA(true);
    flush();
    assert.equal(text(), 'root(view(a1 a2 b end))');
    setB(false);
    setA(false);
    flush();
    assert.equal(text(), 'root(view(end))');
  });

  it('nested regions at the end of a parent find the next sibling further up', () => {
    const [x, setX] = createSignal(0);
    const Inner = () => () => x() > 0 && <Text>inner{x}</Text>;
    render([<View><Inner /></View>, <Show when={() => x() > 0}><Inner /></Show>, <Text>last</Text>]);
    setX(1);
    flush();
    assert.equal(text(), 'root(view(inner1) inner1 last)');
    setX(2);
    flush();
    assert.equal(text(), 'root(view(inner2) inner2 last)');
  });

  it('Show: cleanup on hide, effects after mount', () => {
    const [on, setOn] = createSignal(true);
    const log: string[] = [];
    const Child = () => {
      createEffect(() => {
        log.push(`mounted ${text()}`);
        onCleanup(() => log.push('gone'));
      });
      return <Text>child</Text>;
    };
    render(<Show when={on} fallback={<Text>off</Text>}><Child /></Show>);
    flush();
    setOn(false);
    flush();
    assert.equal(text(), 'root(off)');
    setOn(true);
    flush();
    assert.deepEqual(log, ['mounted root(child)', 'gone', 'mounted root(child)']);
  });

  it('async component', async () => {
    const Async = async () => {
      await null;
      return <Text>loaded</Text>;
    };
    render([<Async />, <Text>end</Text>]);
    assert.equal(text(), 'root(end)');
    await new Promise((r) => setTimeout(r));
    assert.equal(text(), 'root(loaded end)');
  });

  it('events, and they are released with their node', () => {
    const [on, setOn] = createSignal(true);
    let pressed = 0;
    render(() => on() && <View><Button title='x' onPress={() => pressed++} /></View>);
    t.root.children[0].children[0].events.press();
    assert.equal(pressed, 1);
    t.take();
    setOn(false);
    flush();
    assert.deepEqual(t.take(), ['release', 'remove']);
  });

  it('text outside <Text> is an error', () => {
    assert.throws(() => render(<View>{'oops' as any}</View>), /inside <Text>/);
  });

  it('dispose removes everything and stops updates', () => {
    const [n, setN] = createSignal(0);
    const stop = render([<Text>{n}</Text>, <Text>b</Text>]);
    stop();
    assert.equal(text(), 'root()');
    t.take();
    setN(1);
    flush();
    assert.deepEqual(t.take(), []);
  });
});

describe('For', () => {
  type Item = { id: number };
  const setup = (n: number) => {
    const t = createTestHost();
    const initial: Item[] = Array.from({ length: n }, (_, id) => ({ id }));
    const [items, setItems] = createSignal(initial);
    const stats = { created: 0, disposed: 0 };
    const stop = createRenderer<TestNode>(t.host).render(
      <View>
        <Text>head</Text>
        <For each={items} fallback={<Text>empty</Text>}>
          {(item, index) => {
            stats.created++;
            onCleanup(() => stats.disposed++);
            return <><Text>{item.id}</Text><Text>@{index}</Text></>;
          }}
        </For>
        <Text>tail</Text>
      </View>,
      t.root
    );
    const ids = () => t.root.children[0].children.map((c) => c.props.text);
    const expected = (list: Item[]) =>
      ['head', ...(list.length ? list.flatMap((i, at) => [`${i.id}`, `@${at}`]) : ['empty']), 'tail'];
    t.take();
    return { t, items, setItems, stats, stop, ids, expected };
  };

  it('moves only what has to move', () => {
    const { t, items, setItems, stats, ids, expected } = setup(1000);
    const first = items()[0];
    const next = [...items().slice(1), first];
    setItems(next);
    flush();
    assert.deepEqual(ids(), expected(next));
    assert.equal(count(t.take(), 'move'), 2); // one row of two nodes
    assert.equal(stats.created, 1000);
  });

  it('inserting above does not touch the rows below', () => {
    const { t, items, setItems, ids, expected } = setup(100);
    const next = [{ id: -1 }, { id: -2 }, ...items()];
    setItems(next);
    flush();
    assert.deepEqual(ids(), expected(next));
    const calls = t.take();
    assert.equal(count(calls, 'move'), 0);
    assert.equal(count(calls, 'insert'), 4);
  });

  it('removing rows disposes them; empty shows the fallback', () => {
    const { t, items, setItems, stats, ids, expected } = setup(10);
    const next = items().filter((i) => i.id % 2);
    setItems(next);
    flush();
    assert.deepEqual(ids(), expected(next));
    assert.equal(stats.disposed, 5);
    assert.equal(count(t.take(), 'remove'), 10);
    setItems([]);
    flush();
    assert.deepEqual(ids(), ['head', 'empty', 'tail']);
    setItems([{ id: 7 }]);
    flush();
    assert.deepEqual(ids(), ['head', '7', '@0', 'tail']);
  });

  it('the same item twice', () => {
    const { items, setItems, ids, expected } = setup(2);
    const [a, b] = items();
    for (const next of [[a, b, a], [a, a], [b, a, a, b], [a]]) {
      setItems(next);
      flush();
      assert.deepEqual(ids(), expected(next));
    }
  });

  it('random edits end in the right order', () => {
    const { items, setItems, stats, stop, ids, expected, t } = setup(20);
    let seed = 1;
    const rnd = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    let id = 1000;
    for (let round = 0; round < 300; round++) {
      const next = [...items()];
      for (let i = rnd(6); i >= 0; i--) {
        const op = rnd(3);
        if (op === 0) next.splice(rnd(next.length + 1), 0, { id: id++ });
        else if (op === 1) next.splice(rnd(next.length || 1), 1);
        else if (next.length) next.splice(rnd(next.length), 0, next.splice(rnd(next.length), 1)[0]);
      }
      setItems(next);
      flush();
      assert.deepEqual(ids(), expected(next), `round ${round}`);
    }
    stop();
    assert.equal(stats.created, stats.disposed);
    assert.equal(t.root.children.length, 0);
  });

  it('longestIncreasing', () => {
    assert.deepEqual([...longestIncreasing([1, 2, 3, 0])].sort(), [0, 1, 2]);
    assert.deepEqual([...longestIncreasing([-1, 5, -1, 6])].sort(), [1, 3]);
    assert.equal(longestIncreasing([]).size, 0);
  });
});

describe('no direct UI access outside the web shell', () => {
  const forbidden = /\b(document|window|innerHTML|outerHTML|insertAdjacentHTML|querySelector(All)?|dangerouslySetInnerHTML|HtmlVar|useState)\b/;
  const packages = path.join(process.cwd(), '..');
  for (const name of ['core', 'android', 'ios', 'macos', 'windows']) {
    it(`lupine.native.${name}`, () => {
      const dir = path.join(packages, `lupine.native.${name}`, 'src');
      if (!fs.existsSync(dir)) return;
      for (const file of fs.readdirSync(dir, { recursive: true }) as string[]) {
        if (!/\.(ts|tsx|js)$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
        const code = fs.readFileSync(path.join(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
        assert.equal(forbidden.exec(code)?.[0], undefined, file);
      }
    });
  }
});
