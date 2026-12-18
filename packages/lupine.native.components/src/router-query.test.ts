import assert from 'node:assert';
import { describe, it } from 'node:test';
import { flush, setPageMetaTarget } from 'lupine.core';
import { jsx } from 'lupine.native.core/jsx-runtime';
import { createRenderer } from '../../lupine.native.core/src/render';
import { createTestHost } from '../../lupine.native.core/src/test-host';
import { Pages, router } from './router';

// PageTab.query: an address of a tab with a query is a page of its own over the tabs (the tab's page with the query)
describe('router: a tab with a query', () => {
  it('is a page of its own with the query; the tab stays the tab', async () => {
    const titles: string[] = [];
    setPageMetaTarget({ title: (t: string) => void titles.push(t) });
    const made: string[] = [];
    const t = createTestHost();
    createRenderer(t.host).render(
      jsx(Pages, {
        title: 'App',
        tabs: [
          { path: '/', query: true, title: 'Home', page: (params?: { [name: string]: string }) => (made.push(params?.path ? JSON.stringify(params) : 'tab'), null) },
          { path: '/me', page: () => (made.push('me'), null) },
        ],
        routes: [{ path: '*', page: (params: { [name: string]: string }) => (made.push(`any ${params.path}`), null) }],
        notFound: () => null,
      }),
      t.root
    );
    const settle = async () => (flush(), await new Promise((r) => setTimeout(r, 0)));
    await settle();
    assert.deepEqual(made, ['tab']);
    router.push('/?tag=js&q=a%20b');
    await settle();
    assert.equal(router.path(), '/?tag=js&q=a%20b');
    assert.equal(router.tab(), '/');
    assert.ok(router.canGoBack());
    assert.deepEqual(JSON.parse(made[made.length - 1]), { tag: 'js', q: 'a b', path: '/' }, 'the page of the tab, with the query (not the route *)');
    assert.equal(titles[titles.length - 1], 'Home', "the tab's title");
    // another query: another page over it; back: the one before
    router.push('/?tag=css');
    await settle();
    assert.deepEqual(JSON.parse(made[made.length - 1]), { tag: 'css', path: '/' });
    router.back();
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(router.path(), '/?tag=js&q=a%20b');
    // the tab without a query is the tab (the stack is emptied)
    router.push('/');
    await settle();
    assert.equal(router.path(), '/');
    assert.ok(!router.canGoBack());
    assert.equal(made.filter((x) => x === 'tab').length, 1, 'the tab is kept, not made again');
    // a tab without query: true is not changed (a route takes the address)
    router.push('/me?x=1');
    await settle();
    assert.equal(made[made.length - 1], 'any /me');
  });
});
