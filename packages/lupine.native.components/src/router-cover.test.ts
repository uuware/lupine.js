import assert from 'node:assert';
import { describe, it } from 'node:test';
import { flush } from 'lupine.core';
import { Platform, View } from 'lupine.native.core';
import { jsx } from 'lupine.native.core/jsx-runtime';
import { createRenderer } from '../../lupine.native.core/src/render';
import { createTestHost, TestNode } from '../../lupine.native.core/src/test-host';
import { Pages, router } from './router';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// What lies under a page that is still in its place is hidden (an app draws no snow under a game), and is seen again
// before that page moves
describe('router: covered pages', () => {
  it('are hidden once the page over them lies still, and seen again before it goes', async () => {
    const before = Platform.OS;
    (Platform as { OS: string }).OS = 'android';
    try {
      const t = createTestHost();
      const page = (id: string) => () => jsx(View, { testID: id });
      createRenderer(t.host).render(
        jsx(Pages, { tabs: [{ path: '/', page: page('home') }], routes: [{ path: '/a', page: page('a') }, { path: '/b', page: page('b') }], notFound: () => null }) as never,
        t.root,
      );
      const find = (n: TestNode, id: string): TestNode | null => (n.props.testID === id ? n : n.children.reduce<TestNode | null>((r, c) => r || find(c, id), null));
      const seen = () =>
        ['home', 'a', 'b'].filter((id) => {
          let n = find(t.root, id);
          if (!n) return false;
          for (; n; n = n.parent) if (n.props.hidden) return false;
          return true;
        });
      flush();
      assert.deepEqual(seen(), ['home']);
      await sleep(20);
      router.push('/a');
      await sleep(150);
      assert.deepEqual(seen(), ['home', 'a'], 'it comes');
      await sleep(400);
      assert.deepEqual(seen(), ['a'], 'it lies still');
      router.push('/b');
      await sleep(150);
      assert.deepEqual(seen(), ['a', 'b'], 'the second comes over the first');
      await sleep(400);
      assert.deepEqual(seen(), ['b']);
      router.back();
      flush();
      assert.deepEqual(seen(), ['a', 'b'], 'the first is there at once when the second goes');
      await sleep(400);
      assert.deepEqual(seen(), ['a']);
      router.replace('/b');
      await sleep(150);
      assert.deepEqual(seen(), ['home', 'b'], 'the one in its place comes over the home page');
      await sleep(400);
      assert.deepEqual(seen(), ['b']);
      // a finger draws it from the left edge
      const edge = find(t.root, 'b')!.parent!.children.find((c) => c.events.touch)!;
      const touch = (what: string, time: number, x: number) => edge.events.touch(`${what},${time},0|1,${x},200,${x},200` as never);
      touch('start', 0, 2);
      touch('move', 50, 30);
      touch('move', 100, 60);
      flush();
      assert.deepEqual(seen(), ['home', 'b'], 'a finger moves it');
      touch('move', 1000, 20);
      touch('move', 1500, 10);
      touch('end', 1600, 10);
      await sleep(150);
      assert.deepEqual(seen(), ['home', 'b'], 'it goes back to its place');
      await sleep(400);
      assert.deepEqual(seen(), ['b']);
      router.back();
      flush();
      assert.deepEqual(seen(), ['home', 'b']);
      await sleep(400);
      assert.deepEqual(seen(), ['home']);
    } finally {
      (Platform as { OS: string }).OS = before;
    }
  });
});
