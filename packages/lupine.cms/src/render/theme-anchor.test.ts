import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import 'lupine.native.core/web';
import { theme, themePref } from 'lupine.native.components';
import { runActions } from './actions';
import { emptyCtx, scopeOf } from './context';
import { navigator, pathIn, setNavigator } from './nav';
import { validateDoc } from '../shared/validate';
import type { SiteInfo } from '../shared/model';

const site = { langs: ['en', 'zh'], name: 's' } as SiteInfo;

describe('the theme action and anchors', () => {
  it('theme: toggle, light, dark, system; {{theme}} is the mode shown', async () => {
    const ctx = emptyCtx(site);
    await runActions([{ action: 'theme', theme: 'dark' }], ctx);
    assert.equal(themePref(), 'dark');
    assert.equal(theme().mode, 'dark');
    assert.equal(scopeOf(ctx).scope.theme, 'dark');
    await runActions([{ action: 'theme', theme: 'toggle' }], ctx);
    assert.equal(themePref(), 'light');
    await runActions([{ action: 'theme', theme: 'toggle' }], ctx);
    assert.equal(themePref(), 'dark');
    await runActions([{ action: 'theme', theme: 'system' }], ctx);
    assert.equal(themePref(), 'system');
  });

  it('a path with an anchor keeps it after the language', () => {
    assert.equal(pathIn('#games', 'zh', site), '#games');
    assert.equal(pathIn('/#games', 'en', site), '/#games');
    assert.equal(pathIn('/#games', 'zh', site), '/zh#games');
    assert.equal(pathIn('/docs#start', 'zh', site), '/zh/docs#start');
  });

  it('go with an anchor goes through the navigator', async () => {
    const seen: string[] = [];
    const go = navigator.go;
    setNavigator({ go: (to) => void seen.push(to) });
    try {
      await runActions([{ action: 'go', to: '#games' }, { action: 'go', to: '/#games' }], emptyCtx(site, 'zh'));
    } finally {
      setNavigator({ go });
    }
    assert.deepEqual(seen, ['#games', '/zh#games']);
  });

  it('the action is known to the checks of a page', () => {
    const doc: any = { id: 'p', kind: 'page', path: '/', title: 'P', root: { id: 'r', type: 'Page', events: { press: [{ action: 'theme', theme: 'toggle' }] } } };
    const problems = validateDoc(doc).filter((p: any) => /action/i.test(JSON.stringify(p)));
    assert.deepEqual(problems, []);
  });
});
