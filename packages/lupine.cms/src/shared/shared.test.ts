import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { check, evaluate, roots, template } from './expr';
import { ownHtml, pickText, resolveText, resolveValue, textIn, withText } from './values';
import { allIds, cloneNew, contains, count, duplicate, find, fixIds, insert, move, remove, siblings, unwrap, update, walk, wrap } from './tree';
import { checkPath, comparePatterns, findRoute, matchPath, splitCopy, splitLang } from './routes';
import { errorsOf, validateDoc } from './validate';
import { migrateDoc } from './migrate';
import { flowValue } from './flows';
import { bindFilter } from './collections';
import { CmsNode, isI18n, newDoc, PageDoc } from './model';

describe('expressions', () => {
  const scope = { price: 2.5, qty: 4, item: { name: 'tea', tags: ['hot', 'green'] }, list: [{ n: 1 }, { n: 2 }, { n: 3 }], empty: '', zero: 0 };
  it('days and lists', () => {
    assert.equal(evaluate("addDays('2026-12-30', 3)", {}), '2027-01-02');
    assert.equal(evaluate("addDays('2026-03-01', -1)", {}), '2026-02-28');
    assert.equal(evaluate("addDays('2026-02-30', 1)", {}), '');
    assert.equal(evaluate("days('2026-12-15', '2027-01-01')", {}), 17);
    assert.equal(evaluate("monthStart('2026-12-15')", {}), '2026-12-01');
    assert.equal(evaluate("monthEnd('2024-02')", {}), '2024-02-29');
    assert.equal(evaluate('monthEnd()', {}), evaluate('addDays(monthStart(addDays(monthEnd(today()), 1)), -1)', {}));
    const rows = { rows: [{ id: 1, code: 'a' }, { id: 2, code: 'b' }, { id: 3, code: 'a' }] };
    assert.deepEqual(evaluate("pluck(without(rows, 'id', '2'), 'id')", rows), [1, 3]);
    assert.deepEqual(evaluate("pluck(append(rows, more), 'id')", { ...rows, more: { id: 4 } }), [1, 2, 3, 4]);
    assert.deepEqual(evaluate("append([1], [2, 3], 4)", {}), [1, 2, 3, 4]);
    assert.deepEqual(evaluate("pluck(unique(rows, 'code'), 'id')", rows), [1, 2]);
    assert.deepEqual(evaluate("unique([1, '1', 2, 'x', 'x'])", {}), [1, 2, 'x']);
    assert.equal(evaluate("len(unique(rows, 'code')) == len(rows)", rows), false);
  });
  it('computes', () => {
    assert.equal(evaluate('price * qty', scope), 10);
    assert.equal(evaluate('1 + 2 * 3', scope), 7);
    assert.equal(evaluate('(1 + 2) * 3', scope), 9);
    assert.equal(evaluate('10 % 4 - -1', scope), 3);
    assert.equal(evaluate("'a' + 'b' + 1", scope), 'ab1');
    assert.equal(evaluate('qty > 3 && price < 3', scope), true);
    assert.equal(evaluate('qty > 3 ? "many" : "few"', scope), 'many');
    assert.equal(evaluate('missing ?? "none"', scope), 'none');
    assert.equal(evaluate('zero || 5', scope), 5);
    assert.equal(evaluate('!empty', scope), true);
    assert.equal(evaluate('qty == "4"', scope), true);
    assert.equal(evaluate('qty != 4', scope), false);
  });
  it('reads paths and calls functions', () => {
    assert.equal(evaluate('item.name', scope), 'tea');
    assert.equal(evaluate('item.tags[1]', scope), 'green');
    assert.equal(evaluate('upper(item.name)', scope), 'TEA');
    assert.equal(evaluate('len(list)', scope), 3);
    assert.equal(evaluate('sum(pluck(list, "n"))', scope), 6);
    assert.equal(evaluate('join(item.tags, ", ")', scope), 'hot, green');
    assert.equal(evaluate('fixed(price, 2)', scope), '2.50');
    assert.deepEqual(evaluate('[1, qty]', scope), [1, 4]);
    assert.equal(evaluate('item.nothing.deeper', scope), undefined);
  });
  it('reaches nothing outside the data', () => {
    assert.equal(evaluate('item.constructor', scope), undefined);
    assert.equal(evaluate('item.__proto__', scope), undefined);
    assert.equal(evaluate('list.length', scope), 3, 'the length of a list');
    assert.equal(evaluate('item.toString', scope), undefined, 'own properties of data only');
    assert.equal(evaluate('alert(1)', scope), undefined, 'only the functions of the list');
    assert.equal(evaluate('item.name()', scope), undefined);
    assert.ok(check('alert(1)'));
    assert.ok(check('1 +'));
    assert.equal(check('a.b + c[0]'), null);
  });
  it('names the roots it reads; fills templates', () => {
    assert.deepEqual(roots('item.name + upper(user.name) + list[0].n').sort(), ['item', 'list', 'user']);
    assert.equal(template('Hello {{ item.name }}, {{ qty * 2 }} cups', scope), 'Hello tea, 8 cups');
    assert.equal(template('no {{ missing }} value', scope), 'no  value');
  });
});

describe('values', () => {
  const s = { lang: 'en', defaultLang: 'zh', scope: { user: { name: 'Ann' }, n: 3 }, texts: { hi: { zh: '你好', en: 'Hi' } } };
  it('a text in the language, else the default, else any', () => {
    assert.equal(pickText({ zh: '中', en: 'en' }, 'en', 'zh'), 'en');
    assert.equal(pickText({ zh: '中', en: '' }, 'en', 'zh'), '中');
    assert.equal(pickText({ 'zh-TW': '繁', en: 'en' }, 'zh-TW', 'en'), '繁');
    assert.equal(pickText({ zh: '中' }, 'zh-TW', 'en'), '中');
    assert.equal(pickText({ fr: 'fr' }, 'en', 'zh'), 'fr');
  });
  it('resolves bindings, expressions, texts and templates', () => {
    assert.equal(resolveValue({ $bind: 'user.name' }, s), 'Ann');
    assert.equal(resolveValue({ $expr: 'n * 2' }, s), 6);
    assert.equal(resolveValue({ $t: 'hi' }, s), 'Hi');
    assert.equal(resolveValue({ $t: 'nope' }, s), 'nope');
    assert.equal(resolveValue({ zh: '你好 {{user.name}}', en: 'Hello {{user.name}}' }, s), 'Hello Ann');
    assert.deepEqual(resolveValue([{ $expr: '1+1' }, 'x'], s), [2, 'x']);
    assert.deepEqual(resolveValue({ a: { $bind: 'n' }, b: 1 }, s), { a: 3, b: 1 });
    assert.equal(resolveText({ $bind: 'missing' }, s), '');
    assert.equal(resolveText(5, s), '5');
  });
  it('edits one language', () => {
    assert.equal(textIn({ zh: '中', en: 'e' }, 'en'), 'e');
    assert.equal(textIn('plain', 'en'), 'plain');
    assert.deepEqual(withText('原文', 'en', 'text', 'zh'), { zh: '原文', en: 'text' });
    assert.equal(withText('原文', 'zh', '新', 'zh'), '新');
    assert.deepEqual(withText({ zh: '中' }, 'en', 'e', 'zh'), { zh: '中', en: 'e' });
    assert.ok(isI18n({ zh: 'a', 'en-US': 'b' }));
    assert.ok(!isI18n({ title: 'a' }));
    assert.ok(!isI18n({}));
  });
});

const sample = (): CmsNode => ({
  id: 'root', type: 'Page',
  slots: {
    default: [
      { id: 'a', type: 'Section', slots: { default: [{ id: 'a1', type: 'Heading' }, { id: 'a2', type: 'Text' }] } },
      { id: 'b', type: 'Section', slots: { default: [] } },
    ],
  },
});

describe('tree', () => {
  it('walks and finds', () => {
    const seen: string[] = [];
    walk(sample(), (n) => void seen.push(n.id));
    assert.deepEqual(seen, ['root', 'a', 'a1', 'a2', 'b']);
    const f = find(sample(), 'a2')!;
    assert.equal(f.parent?.id, 'a');
    assert.equal(f.slot, 'default');
    assert.equal(f.index, 1);
    assert.deepEqual(f.path.map((n) => n.id), ['root', 'a']);
    assert.equal(find(sample(), 'zz'), undefined);
    assert.equal(count(sample()), 5);
    assert.deepEqual([...allIds(sample())].sort(), ['a', 'a1', 'a2', 'b', 'root']);
  });
  it('changes without touching what stays', () => {
    const root = sample();
    const next = update(root, 'a1', (n) => ({ ...n, props: { text: 'x' } }));
    assert.notEqual(next, root);
    assert.equal(find(next, 'a1')!.node.props?.text, 'x');
    assert.equal(find(next, 'b')!.node, find(root, 'b')!.node, 'the other section is the same object');
    assert.equal(find(root, 'a1')!.node.props, undefined, 'the old tree is unchanged');
  });
  it('removes, inserts and moves', () => {
    let root = remove(sample(), 'a1');
    assert.equal(find(root, 'a1'), undefined);
    root = insert(root, 'b', 'default', { id: 'n', type: 'Text' });
    assert.equal(find(root, 'n')!.parent?.id, 'b');
    root = insert(root, 'b', 'default', { id: 'm', type: 'Text' }, 0);
    assert.deepEqual(find(root, 'b')!.node.slots!.default.map((n) => n.id), ['m', 'n']);
    root = move(root, 'a2', 'b', 'default', 1);
    assert.deepEqual(find(root, 'b')!.node.slots!.default.map((n) => n.id), ['m', 'a2', 'n']);
    assert.deepEqual(find(root, 'a')!.node.slots!.default, []);
    assert.ok(contains(root, 'root', 'a2'));
    assert.equal(move(root, 'a', 'a', 'default'), root, 'not into itself');
  });
  it('moves within the same list to the right place', () => {
    const root = sample();
    const next = move(root, 'a1', 'a', 'default', 2);
    assert.deepEqual(find(next, 'a')!.node.slots!.default.map((n) => n.id), ['a2', 'a1']);
  });
  it('duplicates with new ids', () => {
    const { root, id } = duplicate(sample(), 'a');
    assert.ok(id && id !== 'a');
    const list = find(root, 'root')!.node.slots!.default;
    assert.equal(list.length, 3);
    assert.equal(list[1].id, id);
    assert.equal(allIds(root).size, 8);
    const c = cloneNew({ id: 'x', type: 'Box', slots: { default: [{ id: 'y', type: 'Text' }] } });
    assert.notEqual(c.id, 'x');
    assert.notEqual(c.slots!.default[0].id, 'y');
  });
  it('wraps and unwraps', () => {
    const { root, id } = wrap(sample(), ['a1', 'a2'], { type: 'Box' });
    const a = find(root, 'a')!.node;
    assert.equal(a.slots!.default.length, 1);
    assert.equal(a.slots!.default[0].id, id);
    assert.deepEqual(a.slots!.default[0].slots!.default.map((n) => n.id), ['a1', 'a2']);
    const back = unwrap(root, id!);
    assert.deepEqual(find(back, 'a')!.node.slots!.default.map((n) => n.id), ['a1', 'a2']);
  });
  it('siblings; fixes duplicate ids', () => {
    const s = siblings(sample(), 'a2')!;
    assert.equal(s.prev, 'a1');
    assert.equal(s.next, undefined);
    assert.equal(s.parent, 'a');
    assert.equal(siblings(sample(), 'a').first, 'a1');
    const broken: CmsNode = { id: 'r', type: 'Page', slots: { default: [{ id: 'x', type: 'Text' }, { id: 'x', type: 'Text' }] } };
    assert.equal(allIds(fixIds(broken)).size, 3);
  });
});

describe('routes', () => {
  it('matches paths', () => {
    assert.deepEqual(matchPath('/', '/'), {});
    assert.deepEqual(matchPath('/about', '/about'), {});
    assert.equal(matchPath('/about', '/about/x'), null);
    assert.deepEqual(matchPath('/news/:id', '/news/12'), { id: '12' });
    assert.deepEqual(matchPath('/news/:id', '/news/%E4%B8%AD'), { id: '中' });
    assert.deepEqual(matchPath('/docs/*', '/docs/a/b'), { rest: 'a/b' });
    assert.deepEqual(matchPath('/docs/*', '/docs'), { rest: '' });
    assert.deepEqual(matchPath('/a', '/a?x=1'), {});
  });
  it('the most specific first', () => {
    const list = ['/docs/*', '/news/:id', '/', '/news/latest', '/about'].map((path) => ({ path })).sort((a, b) => comparePatterns(a.path, b.path));
    assert.equal(findRoute(list, '/news/latest')!.item.path, '/news/latest');
    assert.equal(findRoute(list, '/news/7')!.item.path, '/news/:id');
    assert.equal(findRoute(list, '/docs/x/y')!.item.path, '/docs/*');
    assert.equal(findRoute(list, '/')!.item.path, '/');
    assert.equal(findRoute(list, '/nothing'), null);
  });
  it('languages in paths and ids', () => {
    assert.deepEqual(splitLang('/en/about', ['zh', 'en']), { lang: 'en', path: '/about' });
    assert.deepEqual(splitLang('/en', ['zh', 'en']), { lang: 'en', path: '/' });
    assert.deepEqual(splitLang('/zh/about', ['zh', 'en']), { path: '/zh/about' }, 'the default language has no prefix');
    assert.deepEqual(splitLang('/english', ['zh', 'en']), { path: '/english' });
    assert.deepEqual(splitCopy('en:home'), { lang: 'en', base: 'home' });
    assert.deepEqual(splitCopy('home'), { base: 'home' });
  });
  it('checks paths', () => {
    assert.equal(checkPath('/a/b'), null);
    assert.equal(checkPath('a'), 'starts_with_slash');
    assert.equal(checkPath('/a/'), 'ends_with_slash');
    assert.equal(checkPath('/en/x', ['zh', 'en']), 'language_prefix');
    assert.equal(checkPath('/api/x'), 'reserved');
    assert.equal(checkPath('/a/*/b'), 'star_not_last');
    assert.equal(checkPath('/a/:1x'), 'bad_param');
  });
});

describe('documents', () => {
  const schemas: any[] = [
    { type: 'Page', version: 1, label: 'Page', category: 'layout', fields: [], slots: [{ name: 'default' }, { name: 'top' }], styleKind: 'view', events: [] },
    { type: 'Columns', version: 1, label: 'C', category: 'layout', fields: [], slots: [{ name: 'default', accepts: ['Column'] }], styleKind: 'view', events: [] },
    { type: 'Column', version: 1, label: 'C', category: 'layout', fields: [], slots: [{ name: 'default' }], parents: ['Columns'], styleKind: 'view', events: [] },
    { type: 'Heading', version: 1, label: 'H', category: 'basic', fields: [], slots: [], styleKind: 'text', events: ['press'] },
  ];
  it('a new document is valid', () => {
    assert.deepEqual(validateDoc(newDoc('home', 'page', '/'), { schemas }), []);
  });
  it('finds what is broken', () => {
    const doc: PageDoc = {
      ...newDoc('x y', 'page', 'nope'),
      root: {
        id: 'root', type: 'Page',
        slots: {
          default: [
            { id: 'h', type: 'Heading', props: { level: 1, text: { $expr: '1 +' } }, events: { press: [{ action: 'nope' } as any] } },
            { id: 'h', type: 'Heading', props: { level: 1 } },
            { id: 'c', type: 'Column' },
            { id: 'cs', type: 'Columns', slots: { default: [{ id: 'q', type: 'Heading' }] } },
            { id: 'u', type: 'Unknown' },
          ],
        },
      },
    };
    const codes = validateDoc(doc, { schemas }).map((p) => p.code);
    for (const c of ['bad_id', 'path_starts_with_slash', 'bad_expression', 'bad_action', 'duplicate_id', 'bad_parent', 'not_accepted', 'unknown_block', 'many_h1'])
      assert.ok(codes.includes(c), c);
    assert.ok(!errorsOf(validateDoc(doc, { schemas })).some((p) => p.code === 'unknown_block'), 'an unknown block is a warning');
  });
  it('what a global block lets pages change: of its own blocks', () => {
    const doc: PageDoc = {
      ...newDoc('header', 'global'),
      exposed: { title: { node: 'h', prop: 'text' }, gone: { node: 'nope', prop: 'text' }, bad: 5 as any },
      root: { id: 'root', type: 'Page', slots: { default: [{ id: 'h', type: 'Heading' }] } },
    };
    const problems = validateDoc(doc, { schemas });
    assert.deepEqual(problems.filter((p) => p.code === 'exposed_gone').map((p) => p.level), ['warning']);
    assert.deepEqual(errorsOf(problems).map((p) => p.code), ['bad_exposed']);
  });
  it('upgrades nodes of older blocks', () => {
    const doc = { ...newDoc('p'), schemaVersion: 0, root: { id: 'root', type: 'Page', slots: { default: [{ id: 'a', type: 'Old', v: 1, props: { title: 'x' } }] } } };
    const blocks: any = { Old: { version: 3, migrate: (n: CmsNode, from: number) => ({ ...n, props: { ...n.props, [`step${from}`]: true } }) } };
    const out = migrateDoc(doc, (t) => blocks[t]);
    assert.equal(out.schemaVersion, 1);
    const a = out.root.slots!.default[0];
    assert.equal(a.v, 3);
    assert.deepEqual(a.props, { title: 'x', step1: true, step2: true });
  });
});

describe('what changed between two versions', () => {
  const page = (kids: any[], extra: object = {}): PageDoc => ({ ...newDoc('p', 'page', '/'), root: { id: 'root', type: 'Page', slots: { default: kids } }, ...extra });
  const a = { id: 'a', type: 'Text', props: { text: 'one' } };
  const b = { id: 'b', type: 'Text', props: { text: 'two' } };
  const c = { id: 'c', type: 'Text', props: { text: 'three' } };
  it('added, removed, changed (which parts)', async () => {
    const { diffDocs } = await import('./diff');
    const from = page([a, b]);
    const to = page([{ ...a, props: { text: 'ONE' }, style: { base: { color: 'red' } } }, c], { meta: { title: 'New' } });
    const d = diffDocs(from, to);
    assert.deepEqual(d.map((x) => `${x.kind} ${x.id || 'page'} ${(x.what || []).join(',')}`), ['changed page meta', 'changed a props.text,style', 'added c ', 'removed b ']);
  });
  it('moved: to another parent, or among the same siblings; not when only others came or went', async () => {
    const { diffDocs } = await import('./diff');
    const box = (kids: any[]) => ({ id: 'box', type: 'Box', slots: { default: kids } });
    assert.deepEqual(diffDocs(page([a, box([])]), page([box([a])])).map((x) => `${x.kind} ${x.id}`), ['moved a']);
    assert.deepEqual(diffDocs(page([a, b]), page([b, a])).map((x) => `${x.kind} ${x.id}`), ['moved b', 'moved a']);
    assert.deepEqual(diffDocs(page([a, b]), page([c, a, b])).map((x) => `${x.kind} ${x.id}`), ['added c']);
    assert.deepEqual(diffDocs(page([a, b]), page([a, b])), []);
    // changed and moved: one change, with its place
    assert.deepEqual(diffDocs(page([a, b]), page([b, { ...a, props: { text: 'ONE' } }])).map((x) => `${x.kind} ${x.id} ${(x.what || []).join(',')}`), ['moved b ', 'changed a props.text,place']);
  });
  it('what is inside a node added or removed is not listed again', async () => {
    const { diffDocs } = await import('./diff');
    const box = { id: 'box', type: 'Box', slots: { default: [c, { id: 'inner', type: 'Box', slots: { default: [{ id: 'd', type: 'Text' }] } }] } };
    assert.deepEqual(diffDocs(page([a]), page([a, box])).map((x) => `${x.kind} ${x.id}`), ['added box']);
    assert.deepEqual(diffDocs(page([a, box]), page([a])).map((x) => `${x.kind} ${x.id}`), ['removed box']);
  });
});

describe('expressions: objects, members of any value, a function for each item', () => {
  const cart = [{ id: 1, qty: 2, price: 3 }, { id: 2, qty: 1, price: 5 }];
  it('tr: a text in the language of the page', () => {
    const name = { zh: '拿铁', en: 'Latte' };
    assert.equal(evaluate('tr(name)', { name, lang: 'en' }), 'Latte');
    assert.equal(evaluate('tr(name)', { name, lang: 'zh-CN' }), '拿铁');
    assert.equal(evaluate('tr(name)', { name, lang: 'fr' }), '拿铁');
    assert.equal(evaluate('tr(5)', {}), '5');
    // inside a function for each item, still in the page's language
    assert.equal(evaluate("join(map(names, 'tr(item)'), ' / ')", { names: [name, { zh: '大杯', en: 'Large' }], lang: 'en' }), 'Latte / Large');
    // the options of a product as they are picked (state pick_<id>_<n>), its price with them
    const product = { id: 2, price: 22, specs: [{ options: [{}, { price: 3 }] }, { options: [{}, {}], initial: 1 }] };
    const state = { pick_2_0: 1 };
    assert.deepEqual(evaluate("map(product.specs, \"state['pick_' + product.id + '_' + index] ?? initial ?? 0\")", { product, state }), [1, 1]);
    assert.equal(evaluate("product.price + sumOf(product.specs, \"options[state['pick_' + product.id + '_' + index] ?? initial ?? 0].price ?? 0\")", { product, state }), 25);
  });
  it('objects and members', () => {
    assert.deepEqual(evaluate("{ id: item.id, qty: 1, 'a b': 2, lang }", { item: { id: 7 }, lang: 'en' }), { id: 7, qty: 1, 'a b': 2, lang: 'en' });
    assert.equal(evaluate("lookup(cart, 'id', 2).price", { cart }), 5);
    assert.equal(evaluate('[10, 20][1]', {}), 20);
    assert.equal(evaluate("(cart[5] ?? { qty: 9 }).qty", { cart }), 9);
    assert.equal(check('{ __proto__: 1 }') !== null, true);
    assert.deepEqual(roots("{ a: x.y, b: lookup(z, 'id', 1).q }"), ['x', 'z']);
  });
  it('map, filter, find, sumOf, countOf, sortBy', () => {
    assert.equal(evaluate("sumOf(cart, 'qty * price')", { cart }), 11);
    assert.deepEqual(evaluate("map(cart, '{ id, sum: qty * price * rate }')", { cart, rate: 2 }), [{ id: 1, sum: 12 }, { id: 2, sum: 10 }]);
    assert.deepEqual(evaluate("map(filter(cart, 'qty > 1'), 'id')", { cart }), [1]);
    assert.equal(evaluate("find(cart, 'index == 1').id", { cart }), 2);
    assert.equal(evaluate("countOf(cart, 'price >= 3')", { cart }), 2);
    assert.deepEqual(evaluate("pluck(sortBy(cart, 'price', true), 'id')", { cart }), [2, 1]);
    assert.equal(template('{{ { n: len(cart) }.n }} items', { cart }), '2 items');
  });
  it('flowValue: a text in languages is worked out in each', () => {
    const name = { zh: '洗剪吹', en: 'Cut' };
    assert.deepEqual(flowValue({ zh: '好了：{{ tr(name) }}', en: 'Done: {{ tr(name) }}' } as any, { name }), { zh: '好了：洗剪吹', en: 'Done: Cut' });
    // other objects: as they are
    assert.deepEqual(flowValue({ to: '{{ tr(name) }}' } as any, { name }), { to: '洗剪吹' });
  });
});

describe('the html of an Html block', () => {
  const s = { lang: 'zh', defaultLang: 'en', texts: { ad: { en: '<script>t()</script>' } }, scope: { params: { q: '"><script>x()</script>' }, item: { n: 2 } } };
  it('is its own text; {{ }} values are escaped', () => {
    assert.equal(ownHtml('<div data-q="{{ params.q }}">{{ item.n }}</div>', s), '<div data-q="&quot;&gt;&lt;script&gt;x()&lt;/script&gt;">2</div>');
    assert.equal(ownHtml({ en: '<b>en</b>', zh: '<b>zh</b>' }, s), '<b>zh</b>');
    assert.equal(ownHtml('<i>no values</i>', s), '<i>no values</i>');
  });
  it('never data, an expression or a text of the site (others change those)', () => {
    assert.equal(ownHtml({ $t: 'ad' }, s), '');
    assert.equal(ownHtml({ $bind: 'params.q' }, s), '');
    assert.equal(ownHtml({ $expr: 'params.q' }, s), '');
    assert.equal(ownHtml(undefined, s), '');
  });
});

describe('the style of a node', () => {
  const page = (style: any): any => ({ schemaVersion: 1, id: 'p', kind: 'page', path: '/p', root: { id: 'root', type: 'Page', style } });
  const codes = (style: any) => errorsOf(validateDoc(page(style))).map((p) => p.code);
  it('names and plain values by width; nothing that ends a rule', () => {
    assert.deepEqual(codes({ base: { padding: 8, color: '$brand' }, mobileAbove: { width: '{{ local.w ?? 10 }}', backgroundImage: 'url("/a;b.png")' }, pressed: { opacity: 0.5 } }), []);
    assert.deepEqual(codes({ mobileAbove: { color: 'red}</style><script>x()</script>' } }), ['bad_style']);
    assert.deepEqual(codes({ base: { 'x}</style>': '1' } }), ['bad_style']);
    assert.deepEqual(codes({ wide: { color: 'red' } }), ['bad_style']);
    assert.deepEqual(codes({ base: { color: { $bind: 'x' } } }), ['bad_style']);
  });
  it('a value in a filter is not more filter', () => {
    const at = (v: unknown) => bindFilter({ code: { $bind: 'params.q' } }, { params: { q: v } });
    const by = (src: string, q: unknown) => bindFilter({ $expr: src }, { params: { q } });
    assert.deepEqual(by("params.q ? { kind: 'a', tags: { _has: params.q } } : {}", 'js'), { kind: 'a', tags: { _has: 'js' } });
    assert.deepEqual(by("params.q ? { tags: { _has: params.q } } : {}", ''), {});
    assert.deepEqual(by("{ _or: [{ a: params.q }, { b: 1 }] }", 'x'), { _or: [{ a: 'x' }, { b: 1 }] });
    assert.throws(() => by('{ a: params.q }', { _neq: '' }));
    assert.throws(() => by('params.q', { a: 1 }));
    assert.deepEqual(at('a'), { code: 'a' });
    assert.deepEqual(at(['a', 1]), { code: ['a', 1] });
    assert.throws(() => at({ _neq: '' }));
    assert.throws(() => at([{ _neq: '' }]));
  });
});
