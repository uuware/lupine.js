import assert from 'node:assert';
import { describe, it } from 'node:test';
import { createEffect, flush } from 'lupine.core';
import { jsx } from 'lupine.native.core/jsx-runtime';
import { setPageMetaTarget } from 'lupine.core';
import { createRenderer } from '../../lupine.native.core/src/render';
import { createTestHost } from '../../lupine.native.core/src/test-host';
import { Pages, router, useShown } from './router';

// the title of the page that is shown: tabs (kept, so their own setTitle runs only once), pages over them, Pages.title
describe('router: titles', () => {
  it('follows the page that is shown', async () => {
    const titles: string[] = [];
    setPageMetaTarget({ title: (t: string) => void titles.push(t) });
    const shownLog: string[] = [];
    const Me = () => {
      const shown = useShown();
      createEffect(() => void (shown() && shownLog.push('me')));
      return null;
    };
    const t = createTestHost();
    createRenderer(t.host).render(
      jsx(Pages, {
        title: 'App',
        tabs: [
          { path: '/', page: () => null, title: 'Home' },
          { path: '/me', page: Me, title: () => 'Mine' },
          { path: '/more', page: () => null },
        ],
        routes: [
          { path: '/item/:id', page: () => null, title: (p: { [name: string]: string }) => `Item ${p.id}` },
          { path: '/plain', page: () => null },
        ],
        notFound: () => null,
      }),
      t.root
    );
    const last = async () => (flush(), await new Promise((r) => setTimeout(r, 0)), titles[titles.length - 1]);
    assert.equal(await last(), 'Home');
    router.navigate('/me');
    assert.equal(await last(), 'Mine');
    router.navigate('/more');
    assert.equal(await last(), 'App', 'a tab without a title: the one of Pages');
    router.navigate('/me');
    assert.equal(await last(), 'Mine', 'the kept tab again');
    assert.deepEqual(shownLog, ['me', 'me'], 'useShown: each time the tab is shown');
    router.push('/item/7');
    assert.equal(await last(), 'Item 7');
    router.push('/plain');
    assert.equal(await last(), 'App');
    router.navigate('/');
    assert.equal(await last(), 'Home');
  });
});
