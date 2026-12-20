import assert from 'node:assert';
import { describe, it } from 'node:test';
import { flush } from 'lupine.core';
import { jsx } from 'lupine.native.core/jsx-runtime';
import { createRenderer } from '../../lupine.native.core/src/render';
import { createTestHost } from '../../lupine.native.core/src/test-host';
import { Pages, router } from './router';

// Route.load: the page shown stays while the next one loads (router.loading()), then the new page comes with what load
// gave; back stops it; a failure leaves the page shown (onLoadError); the latest navigation wins
describe('router: load before a page is shown', () => {
  it('loads first, then shows', async () => {
    const made: string[] = [];
    const waiting = new Map<string, { resolve: (v: unknown) => void; reject: (e: unknown) => void; signal: AbortSignal }>();
    const later = (key: string, signal: AbortSignal) => new Promise((resolve, reject) => waiting.set(key, { resolve, reject, signal }));
    let homeLoads = 0;
    const t = createTestHost();
    createRenderer(t.host).render(
      jsx(Pages, {
        tabs: [
          { path: '/', page: () => (made.push('home'), null) },
          {
            path: '/shop',
            load: (_: unknown, signal: AbortSignal) => (homeLoads++, later('shop', signal)),
            page: (_: unknown, loaded: unknown) => (made.push(`shop ${loaded}`), null),
          },
        ],
        routes: [
          { path: '/a/:id', load: (params: { [name: string]: string }, signal: AbortSignal) => later(`a${params.id}`, signal), page: (params: { [name: string]: string }, loaded: unknown) => (made.push(`a${params.id} ${loaded}`), null) },
          { path: '/plain', page: () => (made.push('plain'), null) },
        ],
        notFound: () => null,
      }),
      t.root
    );
    const settle = async () => (flush(), await new Promise((r) => setTimeout(r, 0)));
    await settle();
    assert.deepEqual(made, ['home']);

    // the page shown stays until what it needs has come
    const shown = router.push('/a/1');
    await settle();
    assert.equal(router.loading(), '/a/1');
    assert.equal(router.path(), '/', 'still the page shown');
    assert.deepEqual(made, ['home'], 'not made yet');
    waiting.get('a1')!.resolve('one');
    assert.equal(await shown, true);
    await settle();
    assert.equal(router.loading(), null);
    assert.equal(router.path(), '/a/1');
    assert.equal(made[made.length - 1], 'a1 one', 'made with what load gave');

    // back while loading: it stops, the page shown stays (and what comes later is not shown)
    const stopped = router.push('/a/2');
    await settle();
    assert.equal(router.back(), true);
    assert.equal(router.loading(), null);
    assert.ok(waiting.get('a2')!.signal.aborted, 'its signal is aborted');
    waiting.get('a2')!.resolve('two');
    assert.equal(await stopped, false);
    await settle();
    assert.equal(router.path(), '/a/1');

    // a failure: onLoadError; the page shown stays; retry loads again
    const errors: string[] = [];
    let retry = () => {};
    router.onLoadError((_e, path, again) => {
      errors.push(path);
      retry = again;
    });
    const failed = router.push('/a/3');
    await settle();
    waiting.get('a3')!.reject(new Error('offline'));
    assert.equal(await failed, false);
    await settle();
    assert.deepEqual(errors, ['/a/3']);
    assert.equal(router.path(), '/a/1');
    retry();
    await settle();
    assert.equal(router.loading(), '/a/3');
    waiting.get('a3')!.resolve('three');
    await settle();
    await settle();
    assert.equal(router.path(), '/a/3');
    assert.equal(made[made.length - 1], 'a3 three');
    router.onLoadError(null);

    // two navigations: the latest wins
    const first = router.push('/a/4');
    const second = router.push('/a/5');
    waiting.get('a4')!.resolve('four');
    waiting.get('a5')!.resolve('five');
    assert.equal(await first, false);
    assert.equal(await second, true);
    await settle();
    assert.equal(router.path(), '/a/5');
    assert.ok(!made.some((x) => x.startsWith('a4')), 'the one replaced is never made');

    // a page without a load: at once
    void router.push('/plain');
    await settle();
    assert.equal(router.path(), '/plain');

    // back to a page in the stack: not loaded again
    router.back();
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(router.path(), '/a/5');
    assert.equal(made.filter((x) => x.startsWith('a5')).length, 1);

    // a tab with a load: the first time it loads first; then it is kept
    const tab = router.navigate('/shop');
    await settle();
    assert.equal(router.tab(), '/', 'the tab shown stays');
    waiting.get('shop')!.resolve('open');
    assert.equal(await tab, true);
    await settle();
    assert.equal(router.tab(), '/shop');
    assert.equal(made[made.length - 1], 'shop open');
    router.navigate('/');
    await settle();
    await router.navigate('/shop');
    await settle();
    assert.equal(homeLoads, 1, 'a tab is loaded once');
  });
});
