import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderToString } from 'lupine.native.core/web/server';
import '../index';
import { CmsPage, CmsTree } from './view';
import { CmsNode, PageDoc, RouteResult, SiteInfo } from '../shared/model';
import { toStyle } from './style';

const site: SiteInfo = { langs: ['zh', 'en'], name: { zh: '站点', en: 'Site' }, colors: { brand: '#ff0066' }, texts: { more: { zh: '更多', en: 'More' } } };
const node = (id: string, type: string, extra: Partial<CmsNode> = {}): CmsNode => ({ id, type, ...extra });
const doc = (id: string, root: CmsNode, extra: Partial<PageDoc> = {}): PageDoc => ({ schemaVersion: 1, id, kind: 'page', path: '/', root, ...extra });
const route = (page: PageDoc, extra: Partial<RouteResult> = {}): RouteResult => ({ status: 200, lang: 'zh', path: '/', params: {}, page, globals: {}, data: {}, ...extra });
const html = async (child: () => any) => (await renderToString(child)).html;
const both = async (child: () => any) => {
  const r = await renderToString(child);
  return r.html + r.css;
};

describe('styles', () => {
  it('a key of one width is a media value; colors of the theme and the site', () => {
    const s = toStyle({ base: { padding: 8, color: '$brand' }, tabletAbove: { padding: '24' } }, { site });
    assert.equal(typeof s.view.padding, 'function');
    assert.deepEqual((s.view.padding as any).media, { base: 8, tabletAbove: 24 });
    assert.equal(s.text.color, '#ff0066');
    const t = toStyle({ base: { backgroundColor: '$primary' } });
    assert.equal(typeof t.view.backgroundColor, 'function');
  });
  it('a key set only on wider windows gets its default below', () => {
    const s = toStyle({ mobileAbove: { flexDirection: 'row' } });
    assert.deepEqual((s.view.flexDirection as any).media, { base: 'column', mobileAbove: 'row' });
  });
  it('block defaults under the node; visibility by width', () => {
    const s = toStyle({ base: { gap: 4 } }, { defaults: { base: { gap: 16, padding: 2 }, tabletAbove: { padding: 9 } }, visible: { base: false, tabletAbove: true } });
    assert.equal(s.view.gap, 4);
    assert.deepEqual((s.view.padding as any).media, { base: 2, tabletAbove: 9 });
    assert.deepEqual((s.view.display as any).media, { base: 'none', tabletAbove: 'flex' });
  });
});

describe('pages on the server', () => {
  it('renders texts in the language, with data and the site texts', async () => {
    const root = node('root', 'Page', {
      slots: {
        default: [
          node('s', 'Section', {
            slots: {
              default: [
                node('h', 'Heading', { props: { text: { zh: '你好 {{user.name}}', en: 'Hello {{user.name}}' }, level: 1 } }),
                node('t', 'Text', { props: { text: { $t: 'more' } } }),
                node('x', 'Text', { props: { text: 'hidden' }, visible: { base: false } }),
                node('w', 'Text', { props: { text: 'when' }, when: { $expr: 'user.vip' } }),
              ],
            },
          }),
        ],
      },
    });
    const out = await html(() => <CmsPage route={route(doc('home', root), { lang: 'en', data: { user: { name: 'Ann', vip: false } } })} site={site} />);
    assert.ok(out.includes('Hello Ann'), out);
    assert.ok(out.includes('More'));
    assert.ok(!out.includes('hidden'), 'hidden on every width: not rendered');
    assert.ok(!out.includes('>when<'), 'when is false');
  });

  it('columns side by side from a width: css rules in the page', async () => {
    const root = node('root', 'Page', {
      slots: {
        default: [
          node('c', 'Columns', {
            props: { from: 'tabletAbove' },
            slots: { default: [node('c1', 'Column', { props: { width: 240 }, slots: { default: [node('a', 'Text', { props: { text: 'left' } })] } }), node('c2', 'Column', { slots: { default: [node('b', 'Text', { props: { text: 'right' } })] } })] },
          }),
        ],
      },
    });
    const out = await both(() => <CmsPage route={route(doc('p', root))} site={site} />);
    assert.ok(out.includes('left') && out.includes('right'));
    assert.ok(/@media \(min-width: ?992px\)\{[^}]*flex-direction:row/.test(out), 'a rule from 992px');
    assert.ok(/@media \(min-width: ?992px\)\{[^}]*width:240px/.test(out), 'the fixed column');
  });

  it('a grid puts each child in a cell of the width of its columns', async () => {
    const cells = [1, 2, 3, 4].map((i) => node(`g${i}`, 'Text', { props: { text: `cell${i}` } }));
    const root = node('root', 'Page', { slots: { default: [node('g', 'Grid', { props: { cols: 1, colsMobileAbove: 2, colsTabletAbove: 4 }, slots: { default: cells } })] } });
    const out = await both(() => <CmsPage route={route(doc('p', root))} site={site} />);
    for (const i of [1, 2, 3, 4]) assert.ok(out.includes(`cell${i}`));
    assert.ok(out.includes('width:100%'), 'one column on phones');
    assert.ok(out.includes('50%') && out.includes('25%'), 'two and four columns wider');
  });

  it('a page in its frame; a global block with an override', async () => {
    const header = doc('header', node('hroot', 'Box', { slots: { default: [node('logo', 'Heading', { props: { text: 'Logo' } })] } }), {
      kind: 'global', exposed: { title: { node: 'logo', prop: 'text' } },
    });
    const frame = doc('main', node('froot', 'Page', { slots: { default: [node('ref', '$ref', { ref: 'header', overrides: { title: 'My Logo' } }), node('slot', 'Slot'), node('foot', 'Text', { props: { text: 'footer' } })] } }), { kind: 'frame' });
    const page = doc('about', node('root', 'Page', { slots: { default: [node('body', 'Text', { props: { text: 'about us' } })] } }));
    const out = await html(() => <CmsPage route={route(page, { frame, globals: { header } })} site={site} />);
    const i = (s: string) => out.indexOf(s);
    assert.ok(i('My Logo') >= 0 && i('about us') > i('My Logo') && i('footer') > i('about us'), out);
    assert.ok(!out.includes('>Logo<'), 'the override is shown');
  });

  it('headings are <h1>…<h6> (search engines)', async () => {
    const root = node('root', 'Page', { slots: { default: [node('a', 'Heading', { props: { text: 'Big', level: 1 } }), node('b', 'Heading', { props: { text: 'Small', level: 4 } })] } });
    const out = await html(() => <CmsPage route={route(doc('p', root))} site={site} />);
    assert.ok(/<h1 [^>]*>Big<\/h1>/.test(out), out);
    assert.ok(/<h4 [^>]*>Small<\/h4>/.test(out));
  });

  it('links are <a href> with the language of the page', async () => {
    const root = node('root', 'Page', {
      slots: {
        default: [
          node('l', 'Link', { props: { text: 'About', to: '/about' } }),
          node('b', 'Button', { props: { text: 'Go' }, events: { press: [{ action: 'go', to: '/shop' }] } }),
          node('ext', 'Link', { props: { text: 'Out', to: 'https://example.com' } }),
        ],
      },
    });
    const out = await html(() => <CmsPage route={route(doc('p', root), { lang: 'en' })} site={site} />);
    assert.ok(out.includes('href="/en/about"'), out);
    assert.ok(out.includes('href="/en/shop"'));
    assert.ok(out.includes('href="https://example.com"'));
    const zh = await html(() => <CmsPage route={route(doc('p', root), { lang: 'zh' })} site={site} />);
    assert.ok(zh.includes('href="/about"'), 'the default language has no prefix');
  });

  it('in the designer nodes carry their ids; empty slots are places to drop; unknown blocks are shown', async () => {
    const root = node('root', 'Page', { slots: { default: [node('s', 'Section'), node('u', 'Nope')] } });
    const out = await html(() => <CmsPage route={route(doc('p', root))} site={site} editing />);
    assert.ok(out.includes('data-testid="n:root"'));
    assert.ok(out.includes('data-testid="n:s"'));
    assert.ok(out.includes('data-testid="s:s:default"'));
    assert.ok(out.includes('? Nope'));
    const live = await html(() => <CmsPage route={route(doc('p', root))} site={site} />);
    assert.ok(!live.includes('data-testid'), 'no ids for visitors');
    assert.ok(!live.includes('Nope'));
  });

  it('no page: the status page', async () => {
    const out = await html(() => <CmsPage route={{ status: 404, lang: 'en', path: '/x', params: {}, globals: {}, data: {} }} site={site} />);
    assert.ok(out.includes('404') && out.includes('There is no such page.'));
  });

  it('a tree from code', async () => {
    const out = await html(() => <CmsTree root={node('r', 'Box', { slots: { default: [node('t', 'Text', { props: { text: { zh: '中文', en: 'English' } } })] } })} site={site} lang='en' />);
    assert.ok(out.includes('English'));
  });
});

describe('the sample site', () => {
  it('every document is valid with the blocks of the CMS', async () => {
    const { sampleDocs, sampleSite } = await import('../templates');
    const { blockSchemas } = await import('../blocks/registry');
    const { validateDoc } = await import('../shared/validate');
    const docs = sampleDocs();
    assert.ok(docs.length >= 15);
    for (const d of docs) assert.deepEqual(validateDoc(d, { schemas: blockSchemas(), langs: sampleSite.langs }), [], d.id);
    assert.equal(new Set(docs.map((d) => d.id)).size, docs.length);
  });
  it('the landing page in its frame renders in both languages', async () => {
    const { sampleDocs, sampleSite } = await import('../templates');
    const docs = Object.fromEntries(sampleDocs().map((d) => [d.id, d]));
    for (const lang of ['zh', 'en']) {
      const out = await html(() => <CmsPage route={route(docs.home, { lang, frame: docs.site, globals: { header: docs.header, footer: docs.footer } })} site={sampleSite} />);
      assert.ok(out.includes(lang === 'zh' ? '做一次页面' : 'Make a page once'), lang);
      assert.ok(out.includes('© 2026 Sample Site · lupine.cms'), 'the override of the footer');
    }
  });
});

describe('navigation blocks', () => {
  const on = (kids: CmsNode[], o: Partial<RouteResult> = {}) => route(doc('p', node('root', 'Page', { slots: { default: kids } })), o);
  const items = [
    { label: { zh: '首页', en: 'Home' }, link: '/' },
    { label: { zh: '博客', en: 'Blog' }, link: '/blog', children: [{ label: { zh: '新闻', en: 'News' }, link: '/blog/news' }] },
  ];
  it('a menu: links in the language of the page; the current page in its color', async () => {
    const out = await both(() => <CmsPage route={on([node('m', 'Menu', { props: { items, direction: 'column', activeColor: '#123456' } })], { lang: 'en', path: '/blog/news' })} site={site} />);
    assert.ok(out.includes('Home') && out.includes('Blog') && out.includes('News'), 'a column shows its sub items');
    assert.ok(out.includes('href="/en/blog/news"'), out);
    assert.ok(out.includes('href="/en/"') || out.includes('href="/en"'));
    assert.ok(out.includes('#123456'), 'the current page (and the item above it)');
  });
  it('a menu that becomes ☰: both are in the page, the width chooses', async () => {
    const out = await both(() => <CmsPage route={on([node('m', 'Menu', { props: { items, collapse: 'mobileAbove' } })])} site={site} />);
    assert.ok(out.includes('data-testid="cms-menu-toggle"'));
    assert.ok(out.includes('首页'), 'the items for wide windows');
    assert.ok(/@media[^{]*768/.test(out), 'a rule from 768');
  });
  it('tabs: every pane is in the page, the first one shown', async () => {
    const tabs = node('t', 'Tabs', {
      slots: {
        default: [
          node('a', 'TabPane', { props: { title: '甲' }, slots: { default: [node('ta', 'Text', { props: { text: 'first pane' } })] } }),
          node('b', 'TabPane', { props: { title: '乙' }, slots: { default: [node('tb', 'Text', { props: { text: 'second pane' } })] } }),
        ],
      },
    });
    const out = await html(() => <CmsPage route={on([tabs])} site={site} />);
    assert.ok(out.includes('甲') && out.includes('乙'));
    assert.ok(out.includes('first pane') && out.includes('second pane'), 'both in the html (found by search engines)');
    assert.ok(/style="display:flex;"><div[^>]*><div[^>]*>first pane/.test(out), 'the first shown');
    assert.ok(/style="display:none;"><div[^>]*><div[^>]*>second pane/.test(out), 'the second hidden');
    // in the designer: each title carries the id of its pane, so a click selects it
    const ed = await html(() => <CmsPage route={on([tabs])} site={site} editing />);
    assert.ok(ed.includes('data-testid="n:a"') && ed.includes('data-testid="n:b"'));
  });
  it('an accordion: the titles and the answers', async () => {
    const acc = node('ac', 'Accordion', {
      slots: {
        default: [
          node('q1', 'AccordionItem', { props: { title: { zh: '问一', en: 'Q one' } }, slots: { default: [node('a1', 'Text', { props: { text: 'A one' } })] } }),
          node('q2', 'AccordionItem', { props: { title: 'Q two' }, slots: { default: [node('a2', 'Text', { props: { text: 'A two' } })] } }),
        ],
      },
    });
    const out = await html(() => <CmsPage route={on([acc], { lang: 'en' })} site={site} />);
    assert.ok(out.includes('Q one') && out.includes('Q two') && out.includes('A one'));
  });
  it('a carousel: its slides', async () => {
    const c = node('c', 'Carousel', { props: { autoplay: false }, slots: { default: [node('s1', 'Text', { props: { text: 'slide one' } }), node('s2', 'Text', { props: { text: 'slide two' } })] } });
    const out = await html(() => <CmsPage route={on([c])} site={site} />);
    assert.ok(out.includes('slide one'));
  });
  it('the ready-made sections are valid on a page', async () => {
    const { SECTIONS } = await import('../templates');
    const { blockSchemas } = await import('../blocks/registry');
    const { validateDoc } = await import('../shared/validate');
    for (const s of SECTIONS) {
      const d = doc('p', node('root', 'Page', { slots: { default: [s.make()] } }));
      assert.deepEqual(validateDoc(d, { schemas: blockSchemas(), langs: ['zh', 'en'] }), [], s.id);
      const out = await html(() => <CmsPage route={route(d, { lang: 'en' })} site={site} />);
      assert.ok(!out.includes('? '), `${s.id}: every block is known`);
    }
  });
});

describe('templates of new documents', () => {
  it('each one is valid, with ids of its own, and renders', async () => {
    const { PAGE_TEMPLATES } = await import('../templates');
    const { blockSchemas } = await import('../blocks/registry');
    const { validateDoc } = await import('../shared/validate');
    const { allIds } = await import('../shared/tree');
    for (const x of PAGE_TEMPLATES) {
      const d = doc('n', x.make(), { kind: x.kind, ...(x.kind === 'page' ? { path: '/n' } : { path: undefined }), ...(x.frameless ? { frame: 'none' } : {}) });
      assert.deepEqual(validateDoc(d, { schemas: blockSchemas(), langs: ['zh', 'en'] }), [], x.id);
      const ids: string[] = [];
      const walk = (nd: CmsNode) => (ids.push(nd.id), Object.values(nd.slots || {}).flat().forEach(walk));
      walk(d.root);
      assert.equal(new Set(ids).size, ids.length, `${x.id}: ids are unique`);
      assert.equal(allIds(d.root).size, ids.length);
      if (x.kind === 'frame') assert.ok(ids.length && JSON.stringify(d.root).includes('"Slot"'), `${x.id}: a place for the page`);
      if (x.kind === 'page') {
        const out = await html(() => <CmsPage route={route(d, { lang: 'en' })} site={site} />);
        assert.ok(!out.includes('? '), `${x.id}: every block known`);
      }
    }
  });
});

describe('data: lists, forms, pages of a collection', () => {
  const def = {
    name: 'product', label: { zh: '产品', en: 'Products' }, titleField: 'title',
    fields: [
      { name: 'title', type: 'text' as const, required: true, label: { zh: '名称', en: 'Name' } },
      { name: 'price', type: 'number' as const, label: { zh: '价格', en: 'Price' } },
      { name: 'kind', type: 'select' as const, options: [{ value: 'a', label: { zh: '甲', en: 'A' } }, { value: 'b', label: { zh: '乙', en: 'B' } }], label: { zh: '种类', en: 'Kind' } },
      { name: 'cat', type: 'ref' as const, ref: 'category', label: { zh: '分类', en: 'Category' } },
      { name: 'top', type: 'bool' as const, label: { zh: '推荐', en: 'Top' } },
    ],
  };
  const items = [1, 2, 3].map((i) => ({ id: i, title: `P${i}`, price: i * 2, kind: i % 2 ? 'a' : 'b', cat: { id: 1, title: 'Fruit' }, top: i === 2 }));

  it('the pages made for a collection are valid and show the records', async () => {
    const { crudPages } = await import('../templates/crud');
    const { blockSchemas } = await import('../blocks/registry');
    const { validateDoc } = await import('../shared/validate');
    const docs = crudPages(def, { base: '/product', id: 'product' });
    assert.deepEqual(docs.map((d) => [d.id, d.path]), [['product', '/product'], ['product-item', '/product/:id'], ['product-new', '/product/new'], ['product-edit', '/product/:id/edit']]);
    for (const d of docs) assert.deepEqual(validateDoc(d, { schemas: blockSchemas(), langs: ['zh', 'en'] }), [], d.id);
    assert.deepEqual((docs[0].data as any).list, { from: 'collection', collection: 'product', limit: 24, expand: ['cat'] });
    const list = await html(() => <CmsPage route={route(docs[0], { path: '/product', data: { list: { items, total: 30, page: 1, pages: 2, limit: 24 } } })} site={site} />);
    for (const x of ['P1', 'P3', '甲', '乙', 'Fruit', '1 / 2', '下一页']) assert.ok(list.includes(x), `list: ${x}`);
    assert.ok(list.includes('href="/product?page=2"'), 'a link to the next page');
    const one = await html(() => <CmsPage route={route(docs[1], { path: '/product/2', params: { id: '2' }, data: { record: items[1] } })} site={site} />);
    for (const x of ['P2', '乙', 'Fruit', '✓', '修改']) assert.ok(one.includes(x), `record: ${x}`);
  });

  it('a list without items shows its empty slot; at most', async () => {
    const list = (data: unknown, props: object = {}) =>
      doc('l', node('root', 'Page', { slots: { default: [node('l', 'List', { props: { items: { $bind: 'rows' }, ...props }, slots: { item: [node('t', 'Text', { props: { text: '#{{item.id}} {{index}}' } })], empty: [node('e', 'Text', { props: { text: 'none' } })] } })] } }));
    assert.ok((await html(() => <CmsPage route={route(list([]), { data: { rows: [] } })} site={site} />)).includes('none'));
    const two = await html(() => <CmsPage route={route(list(items, { max: 2 }), { data: { rows: items } })} site={site} />);
    assert.ok(two.includes('#1 0') && two.includes('#2 1') && !two.includes('#3') && !two.includes('none'), two);
  });

  it('a form shows the fields that the visitor may fill in', async () => {
    const { crudPages } = await import('../templates/crud');
    const create = crudPages(def, { base: '/product', id: 'product', pages: ['create'] })[0];
    const collections = { product: { name: 'product', fields: def.fields.filter((f) => ['title', 'price', 'kind'].includes(f.name)), create: ['title', 'price', 'kind'] } };
    const out = await html(() => <CmsPage route={route(create, { lang: 'en', collections })} site={site} />);
    for (const x of ['Name *', 'Price', 'Kind', 'Send']) assert.ok(out.includes(x), `form: ${x}`);
    assert.ok(!out.includes('Category') && !out.includes('Top'), 'no fields they may not fill in');
    assert.ok(out.includes('data-testid="product.title"') && out.includes('data-testid="product.submit"'), 'test ids');
  });
});
