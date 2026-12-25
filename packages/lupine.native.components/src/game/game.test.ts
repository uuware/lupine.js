import assert from 'node:assert';
import { describe, it } from 'node:test';
import { installServices } from 'lupine.native.core/services';
import { bestResult, createProgress, createScore, createStore } from './store';
import { matchLanguage } from '../i18n';

const memory = new Map<string, string>();
installServices({ getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string | null) => void (v === null ? memory.delete(k) : memory.set(k, v)), on: () => () => {} } as any);

describe('store', () => {
  it('progress', () => {
    const store = createStore('test');
    const p = createProgress(store);
    assert.ok(p.isOpen('easy', 1) && !p.isOpen('easy', 2));
    assert.equal(p.save('easy', 1, { time: 30, moves: 12 }), true);
    assert.equal(p.save('easy', 1, { time: 40, moves: 10 }), true);
    assert.equal(p.save('easy', 1, { time: 45 }), false);
    assert.deepEqual(p.best('easy', 1), { time: 30, moves: 10 });
    p.save('easy', 4, {});
    assert.deepEqual([p.isOpen('easy', 5), p.isOpen('easy', 6), p.count('easy', 10), p.next('easy', 10), p.isOpen('hard', 2)], [true, false, 2, 2, false]);
    assert.deepEqual(bestResult({ score: 5 }, { score: 3, stars: 2 }), { score: 5, stars: 2 });
    assert.equal(createProgress(createStore('test')).count('easy', 10), 2);
  });
  it('score, flags', () => {
    const store = createStore('s');
    const s = createScore(store);
    s.add(10);
    s.set(4);
    assert.deepEqual([s.score(), s.best()], [4, 10]);
    const [on, setOn] = store.flag('-x');
    setOn(false);
    assert.deepEqual([on(), createStore('s').flag('-x')[0]()], [false, false]);
    memory.set('s-bad', '{');
    assert.equal(store.getJson('-bad', 7), 7);
  });
});

it('languages', () => {
  const codes = ['en', 'zh-Hans', 'zh-Hant', 'pt-BR', 'pt-PT', 'fil', 'no'];
  assert.deepEqual(['zh-TW', 'zh_CN', 'zh', 'pt-AO', 'pt-BR', 'tl', 'nb-NO', 'en-GB', 'xx'].map((l) => matchLanguage(l, codes)), ['zh-Hant', 'zh-Hans', 'zh-Hans', 'pt-PT', 'pt-BR', 'fil', 'no', 'en', undefined]);
  assert.equal(matchLanguage('zh-TW', ['en', 'zh-CN']), 'zh-CN');
});
