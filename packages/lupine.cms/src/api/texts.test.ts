// What a site of long texts asked for (plan-cms-apps-2: cms-book without code): fields worked out from the record
// (compute), the first or last record that points here (rollup first / last), a text cut into sections (text.sections),
// data sources only when (when), read as the server (server), that count views (count); the functions of texts.
import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import { checkCollection } from '../shared/collections';
import type { FlowDef } from '../shared/flows';
import { newDoc, PageDoc } from '../shared/model';
import { evaluate } from '../shared/expr';
import { createRecord, getRecord, listRecords, saveCollection, updateRecord, Who } from './collections';
import { autoRunJobs, hookFlows, runFlow, saveFlow } from './flows';
import { createPage, publishPage } from './store';
import { flushViews, resolveRoute } from './route';
import { splitSections } from './text-sections';
import { cmsTestSite } from './testing';
import './flow-actions';

const ed: Who = { user: { id: 'ed', name: 'ed' }, editor: true };
const req: any = { headers: { host: 'books.example.com' }, socket: {}, locals: { cookies: () => ({ get: (_k: string, d: string) => d }) } };

test('texts: functions', () => {
  assert.strictEqual(evaluate("wordCount('第一章 你好，世界。 Hello brave new-world')", {}), 7 + 2 + 3);
  assert.strictEqual(evaluate("slug('Alice’s Adventures in Wonderland!')", {}), 'alice-s-adventures-in-wonderland');
  assert.strictEqual(evaluate("slug('阿Q正传')", {}), 'q');
  assert.strictEqual(evaluate("slug('Café  au lait', 5)", {}), 'cafe');
  assert.deepStrictEqual([evaluate("cjk('第一章')", {}), evaluate("cjk('Chapter')", {})], [true, false]);
  assert.deepStrictEqual(evaluate('lines(t)', { t: '　　One.\r\n\n  Two.  \n' }), ['One.', 'Two.']);
});

test('texts: sections of a text', () => {
  const zh = '阿Q正传\n鲁迅\n\n第一卷 上\n第一章 序\n\n　　我要给阿Q做正传。\n\n第二章 优胜记略\n阿Q不独是姓名籍贯有些渺茫。';
  const s = splitSections(zh);
  assert.deepStrictEqual(s.map((c) => [c.title, c.vol, c.body]), [['第一章 序', '第一卷 上', '　　我要给阿Q做正传。'], ['第二章 优胜记略', '第一卷 上', '阿Q不独是姓名籍贯有些渺茫。']]);
  assert.strictEqual(s[0].words, 9);
  const fables = splitSections('The Fox and the Grapes\nA fox saw grapes.\n\nThe Ant and the Grasshopper\nAn ant worked.', '^The [A-Z]');
  assert.deepStrictEqual(fables.map((c) => c.title), ['The Fox and the Grapes', 'The Ant and the Grasshopper']);
  // no titles: parts by length, at the ends of paragraphs
  const long = Array.from({ length: 30 }, (_, i) => `Paragraph ${i} ${'word '.repeat(40)}`).join('\n');
  const parts = splitSections(long, undefined, 1000);
  assert.ok(parts.length > 3 && parts.every((p, i) => p.title === `Part ${i + 1}`));
  assert.throws(() => splitSections('x', '(['));
});

test('texts: compute, rollup last, text.sections, when, server, count', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'x_' });
  apiCache.set(apiCache.KEYS.DB, db);
  autoRunJobs(false);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  hookFlows();

  const book: CollectionDef = {
    name: 'book',
    titleField: 'title',
    fields: [
      { name: 'title', type: 'text', required: true },
      { name: 'slug', type: 'text', unique: true, compute: "slug || slug(title) || 'book-' + code(6)" },
      { name: 'access', type: 'text' },
      { name: 'chapters', type: 'int', rollup: { from: 'chapter', ref: 'book', op: 'count' } },
      { name: 'words', type: 'int', rollup: { from: 'chapter', ref: 'book', op: 'sum', field: 'words' } },
      { name: 'latest', type: 'text', rollup: { from: 'chapter', ref: 'book', op: 'last', field: 'title', by: 'n' } },
      { name: 'hits', type: 'int', views: true },
    ],
    access: { list: [{ roles: ['public'] }], get: [{ roles: ['public'] }] },
  };
  const chapter: CollectionDef = {
    name: 'chapter',
    titleField: 'title',
    fields: [
      { name: 'book', type: 'ref', ref: 'book' },
      { name: 'n', type: 'int' },
      { name: 'title', type: 'text' },
      // the text: members, or everyone when the book is free
      { name: 'body', type: 'longtext', read: [{ roles: ['login'] }, { roles: ['public'], filter: { book: { _in: { from: 'book', field: 'id', filter: { access: { _neq: 'members' } } } } } }] },
      // a default too: the compute still decides
      { name: 'words', type: 'int', default: 0, compute: 'wordCount(body)' },
    ],
    // the list for everybody; the text by its own rules
    access: { list: [{ roles: ['public'] }] },
  };
  // a compute that isn't an expression, or on a rollup: refused
  assert.ok(checkCollection({ name: 'x', fields: [{ name: 'a', type: 'text', compute: 'len(' }] } as any, []).some((p: any) => p.code === 'bad_compute'));
  await saveCollection({ ...book, fields: book.fields.filter((f) => !f.rollup) }, 0, 'ed');
  await saveCollection(chapter, 0, 'ed');
  await saveCollection(book, 1, 'ed');

  // ---- an address made from the title, unless one is given; words counted from the text
  const alice = (await createRecord(book, { title: "Alice's Adventures", access: 'public' }, ed)) as any;
  assert.strictEqual(alice.slug, 'alice-s-adventures');
  const aq = (await createRecord(book, { title: '阿Q正传', slug: 'a-q', access: 'members' }, ed)) as any;
  assert.strictEqual(aq.slug, 'a-q');
  const zh = (await createRecord(book, { title: '呐喊' }, ed)) as any;
  assert.match(zh.slug, /^book-[a-z0-9]{6}$/);
  await updateRecord(book, alice.id, { title: 'Alice in Wonderland' }, ed);
  assert.strictEqual(((await getRecord(book, alice.id, ed)) as any).slug, 'alice-s-adventures');

  // ---- import: a flow cuts the text and writes the chapters; the book's numbers follow (count, sum, last by n)
  const importFlow: FlowDef = {
    name: 'import',
    trigger: { type: 'manual' },
    access: { roles: ['admin'] },
    steps: [
      { id: 'parts', type: 'text.sections', opts: { text: '{{input.text}}' } },
      { id: 'some', type: 'check.rule', opts: { cond: { $expr: 'len(steps.parts) > 0' }, field: 'text', message: 'No text' } },
      { id: 'book', type: 'record.create', opts: { collection: 'book', data: { title: '{{input.title}}' } } },
      {
        id: 'each', type: 'loop', opts: { list: '{{steps.parts}}' },
        steps: [{ id: 'ch', type: 'record.create', opts: { collection: 'chapter', data: { book: { $bind: 'steps.book.id' }, n: '{{ index + 1 }}', title: '{{item.title}}', body: { $bind: 'item.body' } } } }],
      },
      { id: 'answer', type: 'respond', opts: { value: '{{ { id: steps.book.id, slug: steps.book.slug, chapters: steps.each } }}' } },
    ],
  } as any;
  await saveFlow(importFlow, 0, 'ed');
  const r = await runFlow(importFlow, { input: { title: 'The Tales', text: 'Chapter 1\nOne two three.\n\nChapter 2\nFour five.\n\nChapter 3\nSix.' }, who: ed });
  assert.ok(r.ok, JSON.stringify(r));
  const tales = (await getRecord(book, (r.output as any).id, ed)) as any;
  assert.deepStrictEqual([tales.slug, tales.chapters, tales.words, tales.latest], ['the-tales', 3, 6, 'Chapter 3']);
  // a chapter changed: its words again, the book's sum too
  const chs = await import('./collections').then((m) => m.listRecords(chapter, { filter: { book: tales.id }, sort: ['n'] }, ed));
  await updateRecord(chapter, (chs.items[2] as any).id, { body: 'Six seven eight nine.', title: 'The end' }, ed);
  const again = (await getRecord(book, tales.id, ed)) as any;
  assert.deepStrictEqual([again.words, again.latest], [9, 'The end']);
  assert.strictEqual(((await getRecord(book, tales.id, ed)) as any).updated_at, again.updated_at);
  // no text: refused, nothing written
  const none = await runFlow(importFlow, { input: { title: 'Empty', text: '' }, who: ed });
  assert.strictEqual(none.ok, false);

  // ---- the reader page: the text only for those who may read it (the rules of its field); views counted
  await createRecord(chapter, { book: aq.id, n: 1, title: '第一章 序', body: '我要给阿Q做正传。' }, ed);
  const page: PageDoc = {
    ...newDoc('chapter', 'page', '/b/:slug/:n'),
    data: {
      book: { from: 'collection', collection: 'book', one: true, filter: { slug: { $bind: 'params.slug' } }, notFound: true, count: true },
      ch: { from: 'collection', collection: 'chapter', one: true, filter: { book: { $bind: 'book.id' }, n: { $bind: 'params.n' } }, fields: ['n', 'title'], notFound: true },
      text: { from: 'collection', collection: 'chapter', one: true, filter: { book: { $bind: 'book.id' }, n: { $bind: 'params.n' } }, fields: ['body'] },
    },
  };
  for (const doc of [page, newDoc('404', 'page', '/404')]) {
    await createPage(doc, 'ed');
    await publishPage(doc.id, 'ed');
  }
  const open = async (path: string, user: any = null) => (await resolveRoute({ path }, req, async () => user)).route;
  const visitor = await open('/b/a-q/1');
  assert.strictEqual(visitor.status, 200);
  assert.strictEqual((visitor.data.ch as any).title, '第一章 序');
  assert.strictEqual((visitor.data.text as any).body, null, 'a members book: no text for a visitor');
  const member = await open('/b/a-q/1', { id: 'm1', roles: ['member'] });
  assert.strictEqual((member.data.text as any).body, '我要给阿Q做正传。');
  assert.strictEqual((await open('/b/a-q/9')).status, 404);
  assert.strictEqual((await open('/b/nothing/1')).status, 404);
  // a public book: everybody reads it
  assert.strictEqual(((await open(`/b/${tales.slug}/2`)).data.text as any).body, 'Four five.');
  // the text can't be found by a filter of a visitor (they may not filter by it)
  await assert.rejects(listRecords(chapter, { filter: { body: { _contains: 'Q' } } }, { user: null }), /body/);
  // the views: added up, written later, not a change of the book; a page not found (no chapter 9) not counted; the
  // same visitor (address) again within 10 minutes: once
  const before = ((await getRecord(book, aq.id, ed)) as any).updated_at;
  await flushViews();
  const after = (await getRecord(book, aq.id, ed)) as any;
  assert.strictEqual(after.hits, 1);
  assert.strictEqual(after.updated_at, before);
});

test('texts: a template whose rollups come before their collection; computed fields of its records', async () => {
  // book counts its chapters, but chapter points to book: book first without the rollups, in full at the end
  const site = await cmsTestSite({
    lupineCms: 1,
    collections: [
      {
        name: 'book', sort: ['-chapters'],
        fields: [
          { name: 'title', type: 'text' },
          { name: 'chapters', type: 'int', default: 0, rollup: { from: 'chapter', ref: 'book', op: 'count' } },
          { name: 'words', type: 'int', default: 0, rollup: { from: 'chapter', ref: 'book', op: 'sum', field: 'words' } },
        ],
      },
      { name: 'chapter', sort: ['book', 'n'], fields: [{ name: 'book', type: 'ref', ref: 'book' }, { name: 'n', type: 'int' }, { name: 'body', type: 'longtext' }, { name: 'words', type: 'int', default: 0, compute: 'wordCount(body)' }] },
    ],
    records: { book: [{ id: 1, title: 'A' }], chapter: [{ id: 1, book: 1, n: 1, body: 'One two.' }, { id: 2, book: 1, n: 2, body: '三四五' }] },
  } as any);
  try {
    assert.deepStrictEqual((await site.records('chapter')).map((c) => c.words), [2, 3]);
    assert.deepStrictEqual((await site.records('book')).map((b) => [b.chapters, b.words]), [[2, 5]]);
  } finally {
    await site.close();
  }
});
