// What search engines read: /sitemap.xml (pages anyone may see, in each language; the pages of records that ask for it),
// /rss.xml (SiteInfo.rss), /robots.txt; and rollups of a collection over its own records (the answers of a question).
import test from 'node:test';
import assert from 'node:assert';
import { newDoc, PageDoc } from '../shared/model';
import type { CmsBundle } from '../shared/bundle';
import { cmsTestSite } from './testing';
import { evaluate } from '../shared/expr';

const page = (id: string, path: string, more: Partial<PageDoc> = {}) => {
  const d = { ...newDoc(id, 'page', path), ...more } as PageDoc;
  return { draft: d, published: 'draft' as const };
};

test('seo: plain() of Markdown', () => {
  const md = '# Title\n\n> A quote with **bold**, *it*, `created_by` and [a link](https://x.dev).\n\n- one\n- two_three\n\n```js\nx()\n```\n![p](/a.png) 3 * 4 = 12';
  assert.strictEqual(evaluate('plain(t)', { t: md }), 'Title A quote with bold, it, created_by and a link. one two_three 3 * 4 = 12');
  assert.strictEqual(evaluate('plain(t, 12)', { t: md }), 'Title A quo…');
  assert.strictEqual(evaluate('plain(null)', {}), '');
});

test('seo: sitemap, rss, robots', async (t) => {
  const bundle: CmsBundle = {
    lupineCms: 1,
    site: {
      langs: ['zh', 'en'],
      name: { zh: '问答', en: 'Q&A' },
      rss: { collection: 'question', filter: { hidden: false }, link: '/q/{id}', titleField: 'title', textField: 'body', title: { zh: '最新问题', en: 'New questions' } },
    },
    collections: [
      {
        name: 'question',
        titleField: 'title',
        fields: [
          { name: 'title', type: 'text', required: true },
          { name: 'body', type: 'longtext' },
          { name: 'hidden', type: 'bool', default: false },
        ],
        access: { list: [{ roles: ['public'] }], get: [{ roles: ['public'] }] },
      },
    ],
    records: {
      question: [
        { id: 1, title: 'How to <sort>?', body: '# Sorting\nUse **sort()** & [docs](https://x.dev).', hidden: false },
        { id: 2, title: 'Spam', body: 'buy', hidden: true },
      ],
    },
    pages: [
      page('home', '/'),
      page('about', '/about'),
      page('login', '/login'),
      page('secret', '/secret', { access: { login: true } }),
      page('hidden', '/draft-ish', { sitemap: false }),
      page('q', '/q/:id', { sitemap: { collection: 'question', filter: { hidden: false } } }),
      page('u', '/u/:id'),
    ],
  };
  const site = await cmsTestSite(bundle, { host: 'qa.example.com' });
  t.after(() => site.close());

  const map = (await site.seo('sitemap'))!;
  const locs = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
  assert.deepStrictEqual(locs, [
    'https://qa.example.com/',
    'https://qa.example.com/about',
    'https://qa.example.com/en',
    'https://qa.example.com/en/about',
    'https://qa.example.com/en/q/1',
    'https://qa.example.com/q/1',
  ]);
  assert.match(map, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);

  const rss = (await site.seo('rss'))!;
  assert.match(rss, /<title>最新问题<\/title>/);
  assert.match(rss, /<title>How to &lt;sort&gt;\?<\/title>/);
  assert.match(rss, /<link>https:\/\/qa.example.com\/q\/1<\/link>/);
  assert.match(rss, /<description>Sorting Use sort\(\) &amp; docs\.<\/description>/);
  assert.ok(!rss.includes('Spam'));

  assert.match((await site.seo('robots'))!, /Sitemap: https:\/\/qa.example.com\/sitemap.xml/);
});

test('rollups: a collection that counts its own records (answers of a question), 0 when made', async (t) => {
  const site = await cmsTestSite({
    lupineCms: 1,
    site: { langs: ['en'] },
    collections: [{
      name: 'post',
      titleField: 'title',
      fields: [
        { name: 'title', type: 'text' },
        { name: 'parent', type: 'ref', ref: 'post' },
        { name: 'hidden', type: 'bool', default: false },
        { name: 'answers', type: 'int', rollup: { from: 'post', ref: 'parent', op: 'count', filter: { hidden: false } } },
      ],
      access: { create: [{ roles: ['public'] }], update: [{ roles: ['public'] }] },
    }],
    records: { post: [{ id: 1, title: 'Q' }, { id: 2, parent: 1 }, { id: 3, parent: 1 }, { id: 4, parent: 1, hidden: true }] },
  });
  t.after(() => site.close());
  const answers = async (id: number) => (await site.records('post', { id }))[0].answers;
  assert.strictEqual(await answers(1), 2, 'after an import');
  const made = await site.data('create', { c: 'post', data: { title: 'Q2' } });
  assert.ok(made.ok, JSON.stringify(made));
  assert.strictEqual(await answers(made.record.id), 0, 'none yet: 0, not empty');
  assert.ok((await site.data('create', { c: 'post', data: { parent: made.record.id } })).ok);
  assert.ok((await site.data('update', { c: 'post', id: 4, data: { hidden: false } })).ok);
  assert.deepStrictEqual([await answers(1), await answers(made.record.id)], [3, 1]);
});
