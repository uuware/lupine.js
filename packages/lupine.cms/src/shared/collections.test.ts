import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bindFilter, checkCollection, checkRecord, CollectionDef, compileFilter, compileSort, errorText } from './collections';

const news: CollectionDef = {
  name: 'news',
  fields: [
    { name: 'title', type: 'text', required: true, max: 20 },
    { name: 'body', type: 'markdown' },
    { name: 'views', type: 'int', min: 0, default: 0 },
    { name: 'kind', type: 'select', options: [{ value: 'a' }, { value: 'b' }] },
    { name: 'day', type: 'date' },
    { name: 'mail', type: 'email' },
    { name: 'top', type: 'bool' },
  ],
  titleField: 'title',
  sort: ['-day'],
  access: { list: [{ roles: ['public'], filter: { top: true } }], create: [{ roles: ['login'], fields: ['title', 'body'] }] },
};

describe('collections', () => {
  it('a definition: names, types, options, references, rules', () => {
    assert.deepEqual(checkCollection(news), []);
    const bad: any = {
      name: 'Bad Name',
      fields: [{ name: 'id', type: 'text' }, { name: 'x', type: 'nope' }, { name: 'x', type: 'text' }, { name: 's', type: 'select' }, { name: 'r', type: 'ref', ref: 'missing' }, { name: 'j', type: 'json', unique: true }],
      titleField: 'none',
      access: { list: [{ roles: ['public'], filter: { nope: 1 } }], fly: [] },
    };
    const codes = checkCollection(bad).map((p) => p.code);
    for (const c of ['bad_name', 'system_field', 'bad_type', 'duplicate_field', 'no_options', 'bad_ref', 'bad_unique', 'bad_title_field', 'bad_filter', 'bad_access']) assert.ok(codes.includes(c), c);
    assert.deepEqual(checkCollection({ name: 'b', fields: [{ name: 'n', type: 'ref', ref: 'news' }] }, ['news']), []);
  });

  it('a record: values made right, errors of fields, defaults, only the allowed fields', () => {
    const r = checkRecord(news, { title: ' Hi ', views: '3', kind: 'a', day: '2026-12-15', top: 'true', mail: '' }, 'create');
    assert.equal(r.ok, true);
    assert.deepEqual(r.values, { title: 'Hi', views: 3, kind: 'a', day: '2026-12-15', top: true, mail: null });
    const e = checkRecord(news, { title: '', views: -1, kind: 'c', day: '15.12.2026', mail: 'x@', extra: 1, body: 'x'.repeat(10) }, 'create');
    assert.equal(e.ok, false);
    assert.deepEqual(Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v.error])), { extra: 'unknown', title: 'required', views: 'too_small', kind: 'option', day: 'date', mail: 'email' });
    assert.equal(errorText(e.errors.views, 'zh'), '不能小于 0');
    assert.equal(errorText(checkRecord(news, { title: 'x'.repeat(21) }, 'create').errors.title, 'en'), 'At most 20 characters');
    // the default when missing; update: only what is given
    assert.equal(checkRecord(news, { title: 'a' }, 'create').values.views, 0);
    assert.deepEqual(checkRecord(news, { body: 'b' }, 'update').values, { body: 'b' });
    // only some fields may be written
    const only = checkRecord(news, { title: 'a', views: 5 }, 'create', new Set(['title', 'body']));
    assert.deepEqual(Object.keys(only.errors), ['views']);
  });

  it('filters become SQL with parameters; unknown fields and operators are refused', () => {
    const fields = new Set(['id', 'title', 'views', 'top', 'created_by', 'day']);
    const q = (s: string) => `"${s}"`;
    const f = compileFilter({ title: 'a', views: { _gte: 2, _lt: 10 }, _or: [{ top: true }, { created_by: '$USER' }], day: { _in: ['2026-12-01', '$TODAY'] } }, fields, { quote: q, user: 'u1', now: new Date('2026-12-15T10:00:00Z') });
    assert.equal(f.sql, '("title" = ? AND "views" >= ? AND "views" < ? AND ("top" = ? OR "created_by" = ?) AND "day" IN (?, ?))');
    assert.deepEqual(f.params, ['a', 2, 10, 1, 'u1', '2026-12-01', '2026-12-15']);
    // $TODAY is the day where the server runs (just after midnight too): a day for a date, its start for a moment
    const early = new Date(2026, 11, 15, 0, 30);
    const t = compileFilter({ day: '$TODAY', created_at: { _gte: '$TODAY' } }, new Set(['day', 'created_at']), { quote: q, now: early });
    assert.deepEqual(t.params, ['2026-12-15', new Date(2026, 11, 15).toISOString()]);
    // nobody signed in: their own is nothing
    assert.equal(compileFilter({ created_by: '$USER' }, fields, { quote: q }).sql, '1=0');
    assert.equal(compileFilter({ title: { _contains: '50%_' } }, fields, { quote: q }).params[0], '%50\\%\\_%');
    assert.equal(compileFilter({ _not: { title: { _null: true } } }, fields, { quote: q }).sql, 'NOT ("title" IS NULL)');
    for (const bad of [{ secret: 1 }, { title: { _like: 'a' } }, { title: { _eq: { a: 1 } } }, { _or: [] }, { title: { _in: 'a' } }])
      assert.throws(() => compileFilter(bad as any, fields, { quote: q }), JSON.stringify(bad));
    assert.equal(compileSort(['-day', 'title'], fields, q), '"day" DESC, "title" ASC');
    assert.throws(() => compileSort(['secret'], fields, q));
  });

  it('bindings in a filter are filled in; the rest stays', () => {
    const out = bindFilter({ id: { $bind: 'params.id' }, _or: [{ en: 'x' }, { views: { _gt: { $expr: '1 + 1' } } }] }, (v: any) => (v.$bind ? '12' : 2));
    assert.deepEqual(out, { id: '12', _or: [{ en: 'x' }, { views: { _gt: 2 } }] });
  });
});
