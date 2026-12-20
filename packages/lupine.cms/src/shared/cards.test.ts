// The starter cards: every expression and {{ }} in them works on an item with all the fields and on one with none;
// the swatches: their looks (text on dark and light backgrounds, gradients), the palettes; stars() and short().
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { cardDocs, STARTER_CARDS } from '../templates/cards';
import { evaluate } from './expr';
import { resolveText, resolveValue } from './values';
import { walk } from './tree';
import { BUILTIN_SWATCHES, middleColor, stopsOf, swatchesOf, swatchLook } from './swatches';
import { validateDoc } from './validate';

const full = {
  title: 'A long title of a thing', subtitle: 'Sub', author: 'Ann', image: '/a.jpg', text: 'Some text', price: 12.5, old_price: 20, rating: 4.4, tag: 'New',
  views: 12345, likes: 980, date: '2026-12-18', level: 'Easy', count: 1500, progress: 40, icon: '🎻', duration: '3:20', place: 'Park', link: '/x', swatch: 'ocean',
};

describe('starter cards', () => {
  it('every value works with all the fields and with none', () => {
    assert.ok(STARTER_CARDS.length >= 24);
    for (const item of [full, {}]) {
      for (const c of STARTER_CARDS) {
        const scope = { lang: 'en', defaultLang: 'en', scope: { item, index: 2 } };
        walk(c.root(), (node) => {
          const values = [...Object.values(node.props || {}), node.when, ...Object.values(node.style?.base || {})];
          for (const v of values) {
            if (v === undefined) continue;
            assert.doesNotThrow(() => (typeof v === 'string' ? resolveText(v, scope) : resolveValue(v as any, scope)), `${c.id} ${node.id}: ${JSON.stringify(v)}`);
            const out = typeof v === 'string' && v.includes('{{') ? resolveText(v, scope) : '';
            assert.ok(!/undefined|NaN|\[object/.test(out), `${c.id} ${node.id}: ${out}`);
          }
        });
      }
    }
  });
  it('some values', () => {
    const s = { lang: 'en', defaultLang: 'en', scope: { item: full } };
    const meta = STARTER_CARDS.find((c) => c.id === 'news')!.root();
    let text = '';
    walk(meta, (n) => void (typeof n.props?.text === 'string' && n.props.text.includes('short') && (text = resolveText(n.props.text, s))));
    assert.strictEqual(text, '12-18 · 👁 12k · ♥ 980');
    assert.strictEqual(evaluate("money(item.price, '¥', 2)", { item: full }), '¥12.50');
    // a field that isn't there is null (no price: no ¥0.00)
    assert.deepStrictEqual(['item.price != null', 'item.price == null', 'item.price === null', '0 == null', "'' == null"].map((e) => evaluate(e, { item: {} })), [false, true, true, false, false]);
  });
  it('NEW on a cover for a date of the last 7 days; the color tiles by their place', () => {
    const when = (id: string) => {
      let w: any;
      walk(STARTER_CARDS.find((c) => c.id === id)!.root(), (n) => void (n.props?.text === 'NEW' && (w = n.when)));
      return w;
    };
    const today = evaluate('today()', {}) as string;
    const old = evaluate('addDays(today(), -9)', {}) as string;
    const s = (item: object) => ({ lang: 'en', defaultLang: 'en', scope: { item } });
    assert.strictEqual(resolveValue(when('tile'), s({ date: today })), true);
    assert.strictEqual(resolveValue(when('tile'), s({ date: old })), false);
    assert.strictEqual(resolveValue(when('tile'), s({})), false);
    let bg: unknown;
    walk(STARTER_CARDS.find((c) => c.id === 'color-tile')!.root(), (n) => void (n.style?.base?.backgroundImage && (bg = n.style.base.backgroundImage)));
    const at = (index: number) => resolveText(bg as string, { lang: 'en', defaultLang: 'en', scope: { item: {}, index } });
    assert.match(at(0), /#ff8a5b/);
    assert.match(at(7), /#5b8cff/);
  });
  it('as documents: valid, of kind card', () => {
    const docs = cardDocs('item');
    assert.strictEqual(new Set(docs.map((d) => d.id)).size, docs.length);
    for (const d of docs) {
      assert.strictEqual(d.kind, 'card');
      assert.deepStrictEqual(d.sample, { collection: 'item' });
      const problems = validateDoc(d).filter((p) => p.level === 'error');
      assert.deepStrictEqual(problems, [], d.id);
    }
  });
});

describe('swatches', () => {
  it('text on them', () => {
    assert.strictEqual(swatchLook(BUILTIN_SWATCHES.night, false).text, '#ffffff');
    assert.strictEqual(swatchLook(BUILTIN_SWATCHES.mint, false).text, '#111111');
    assert.strictEqual(swatchLook(BUILTIN_SWATCHES.mint, true).text, '#ffffff');
    const ocean = swatchLook(BUILTIN_SWATCHES.ocean, false);
    assert.match(ocean.image!, /^linear-gradient/);
    assert.strictEqual(ocean.color, undefined);
    assert.strictEqual(ocean.textSecondary, '#ffffffc7');
    // theme colors through resolve
    const p = swatchLook(BUILTIN_SWATCHES.primary, false, (v) => (v === '$primary' ? '#2563eb' : v === '$onPrimary' ? '#ffffff' : v));
    assert.deepStrictEqual([p.color, p.text], ['#2563eb', '#ffffff']);
    assert.deepStrictEqual(stopsOf('linear-gradient(90deg, #ff0000, rgba(0, 255, 0, 0.5) 50%, #00f)'), ['#ff0000', '#00ff00', '#00f']);
    assert.strictEqual(middleColor('linear-gradient(90deg, #000000, #ffffff)'), '#808080');
  });
  it('the site and a palette', () => {
    const site = { swatches: { brand: { light: '#ff0066' } }, palettes: { calm: { swatches: { brand: { light: '#88aacc' } } } } };
    assert.strictEqual(swatchesOf(site).brand.light, '#ff0066');
    assert.strictEqual(swatchesOf(site, 'calm').brand.light, '#88aacc');
    assert.ok(swatchesOf(site, 'calm').ocean);
  });
  it('stars and short', () => {
    assert.strictEqual(evaluate('stars(3.6)', {}), '★★★★☆');
    assert.strictEqual(evaluate('stars(2, 3)', {}), '★★☆');
    assert.strictEqual(evaluate('stars(9)', {}), '★★★★★');
    assert.deepStrictEqual(["plural(1, 'vote')", "plural(0, 'vote')", "plural(3, 'answer')", "plural(-1, 'item')", "plural(2, 'child', 'children')"].map((e) => evaluate(e, {})), ['vote', 'votes', 'answers', 'item', 'children']);
    assert.deepStrictEqual(['short(950)', 'short(1234)', 'short(12345)', 'short(1500000)'].map((e) => evaluate(e, {})), ['950', '1.2k', '12k', '1.5M']);
  });
});
