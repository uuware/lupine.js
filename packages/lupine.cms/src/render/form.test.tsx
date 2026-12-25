// A Form used as a visitor does: what it says before it sends, fields that follow others, what it sends.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { flush } from 'lupine.core';
import { createRenderer } from '../../../lupine.native.core/src/render';
import { createTestHost, TestNode } from '../../../lupine.native.core/src/test-host';
import '../index';
import { CmsPage } from './view';
import { setCmsServer } from './client';
import type { CheckRule } from '../shared/checks';
import { CmsNode, PageDoc, RouteResult, SiteInfo } from '../shared/model';
import { errorsOf, validateDoc } from '../shared/validate';

const site: SiteInfo = { langs: ['en'] };
const node = (id: string, type: string, props: any = {}, extra: Partial<CmsNode> = {}): CmsNode => ({ id, type, props, ...extra });
const field = (name: string, props: any = {}, extra: Partial<CmsNode> = {}) => node(`f_${name}`, 'FormField', { field: name, ...props }, extra);
const all = (n: TestNode): TestNode[] => [n, ...n.children.flatMap(all)];
const settle = async (ms = 0) => {
  for (let i = 0; i < 4; i++) {
    flush();
    await new Promise((r) => setTimeout(r, i ? 0 : ms));
  }
};
const FIELDS = [
  { name: 'name', type: 'text', required: true }, { name: 'invoice', type: 'bool' }, { name: 'company', type: 'text' }, { name: 'qty', type: 'int' }, { name: 'price', type: 'int' },
  { name: 'total', type: 'int' }, { name: 'start', type: 'text' }, { name: 'end', type: 'text' }, { name: 'province', type: 'int' }, { name: 'city', type: 'ref', ref: 'city' },
];
const names = FIELDS.map((f) => f.name);

const open = async (o: { form?: any; fields: CmsNode[]; rules?: CheckRule[]; checks?: RouteResult['checks']; answer?: (url: string, body: any) => any; more?: CmsNode[] }) => {
  const sent: { url: string; body: any }[] = [];
  (globalThis as any).fetch = async (url: string, init: any) => {
    const body = init?.body ? JSON.parse(init.body) : undefined;
    sent.push({ url: decodeURIComponent(url.replace('http://cms.test/api/cms/', '')), body });
    return { status: 200, json: async () => o.answer?.(sent.at(-1)!.url, body) ?? { status: 'ok', item: { id: 1 }, errors: {}, items: [] } };
  };
  setCmsServer('http://cms.test');
  const form = node('fm', 'Form', { collection: 'c', reset: false, ...o.form }, { slots: { default: [...o.fields, node('send', 'FormSubmit', { text: 'Send', offWhen: o.form?.offWhen })] } });
  const doc: PageDoc = { schemaVersion: 1, id: 'p', kind: 'page', path: '/', root: node('root', 'Page', {}, { slots: { default: [form, ...(o.more || [])] } }) };
  assert.deepEqual(errorsOf(validateDoc(doc)), []);
  const route: RouteResult = { status: 200, lang: 'en', path: '/', params: {}, page: doc, globals: {}, data: {}, collections: { c: { name: 'c', fields: FIELDS as any, create: names, update: names, rules: o.rules } }, checks: o.checks };
  const t = createTestHost();
  const stop = createRenderer(t.host).render(() => <CmsPage route={route} site={site} />, t.root);
  await settle();
  const find = (id: string) => all(t.root).find((n) => n.props.testID === id);
  const texts = () => all(t.root).filter((n) => n.type === 'text').map((n) => String(n.props.text ?? ''));
  return {
    sent, stop, find, texts,
    input: (name: string) => find(`c.${name}`),
    type: async (name: string, v: string, ms = 0) => {
      const n = find(`c.${name}`);
      assert.ok(n, `no field ${name}`);
      (n.events.changeText ?? n.events.onChangeText)!(v as any);
      await settle(ms);
    },
    press: async (id: string) => {
      const n = find(id);
      assert.ok(n?.events.press, `no ${id}`);
      n.events.press!(undefined as any);
      await settle();
    },
    errors: () => Object.fromEntries(all(t.root).filter((n) => String(n.props.testID || '').endsWith('-error')).map((n) => [n.props.testID.slice(2, -6), n.props.text])),
  };
};
const dates: CheckRule = { id: 'd', type: 'check.rule', opts: { cond: { $expr: 'input.end >= input.start' }, field: 'end', message: 'Too early' } };

describe('Form', () => {
  it('runs the rules of its collection before it sends; the server\'s own errors under the fields', async () => {
    const f = await open({ fields: [field('name'), field('start'), field('end')], rules: [dates, { id: 'x', type: 'check.required', opts: { fields: 'company' } }], answer: (url) => (url === 'data/create' ? { status: 'error', code: 'invalid', message: '', errors: { name: { error: 'unique' } } } : undefined) });
    await f.type('start', '2026-02');
    await f.type('end', '2026-01');
    await f.press('c.submit');
    assert.deepEqual(f.errors(), { name: 'Required', end: 'Too early' }, 'not for a field that the form lacks');
    assert.equal(f.sent.length, 0);
    await f.type('name', 'Ann');
    await f.type('end', '2026-03');
    await f.press('c.submit');
    assert.deepEqual(f.sent.map((s) => [s.url, s.body]), [['data/create', { c: 'c', data: { name: 'Ann', start: '2026-02', end: '2026-03' } }]]);
    assert.deepEqual(f.errors(), { name: 'There is one with this value already' });
    f.stop();
  });

  it('a flow: its checks, not the rules of the collection', async () => {
    const f = await open({ form: { flow: 'order', extra: { items: '{{ [1] }}' } }, fields: [field('start'), field('end')], rules: [dates], checks: { order: [{ id: 'n', type: 'check.required', opts: { fields: 'start, items' } }] } });
    await f.press('c.submit');
    assert.deepEqual([f.errors(), f.sent.length], [{ start: 'Required' }, 0]);
    await f.type('start', 'b');
    await f.type('end', 'a');
    await f.press('c.submit');
    assert.equal(f.sent[0].url, 'flow/run');
    assert.equal(f.sent[0].body.input.start, 'b');
    f.stop();
  });

  it('a field shown by another: needed only then (the star too), not sent when it is hidden', async () => {
    const f = await open({
      fields: [field('name'), field('qty'), field('company', {}, { when: { $expr: 'form.values.qty > 1' } })],
      rules: [{ id: 'c', type: 'check.required', when: { $expr: 'input.qty > 1' }, opts: { fields: 'company' } }],
    });
    await f.type('name', 'Ann');
    assert.equal(f.input('company'), undefined);
    await f.type('qty', '2');
    assert.ok(f.input('company') && f.texts().includes('company *'));
    await f.press('c.submit');
    assert.deepEqual(f.errors(), { company: 'Required' });
    await f.type('company', 'Us');
    await f.type('qty', '1');
    assert.equal(f.input('company'), undefined);
    await f.press('c.submit');
    assert.deepEqual(f.sent[0].body.data, { name: 'Ann', qty: 1 });
    f.stop();
  });

  it('the steps of a long form: what another state hides is still sent; each step is checked', async () => {
    const next: CmsNode = node('next', 'Button', { text: 'Next', anchor: 'next' }, { events: { press: [{ action: 'form.check', fields: 'name' }, { action: 'set', name: 'step', value: 2 }] } });
    const f = await open({ fields: [node('s1', 'Box', {}, { when: { $expr: '(state.step ?? 1) == 1' }, slots: { default: [field('name'), next] } }), node('s2', 'Box', {}, { when: { $expr: 'state.step == 2' }, slots: { default: [field('qty')] } })] });
    await f.press('next');
    assert.deepEqual(f.errors(), { name: 'Required' });
    assert.ok(!f.input('qty'));
    await f.type('name', 'Ann');
    await f.press('next');
    assert.ok(!f.input('name') && f.input('qty'));
    await f.type('qty', '3');
    await f.press('c.submit');
    assert.deepEqual(f.sent[0].body.data, { name: 'Ann', qty: 3 });
    f.stop();
  });

  it('worked out, read only, the button off, the values shown elsewhere in the form', async () => {
    const f = await open({
      form: { offWhen: '!form.valid' },
      fields: [field('name'), field('qty'), field('price'), field('total', { compute: 'form.values.qty * form.values.price' }), field('start', { readOnly: "form.values.name == 'x'" }), node('t', 'Text', { text: '{{ form.values.qty }} pieces' })],
    });
    assert.equal(f.input('total')!.props.editable, false);
    await f.type('qty', '3');
    await f.type('price', '4');
    assert.equal(f.input('total')!.props.value, '12');
    assert.ok(f.texts().includes('3 pieces'));
    await f.press('c.submit');
    assert.equal(f.sent.length, 0, 'off: the name is missing');
    assert.notEqual(f.input('start')!.props.editable, false);
    await f.type('name', 'x');
    assert.equal(f.input('start')!.props.editable, false);
    await f.press('c.submit');
    assert.deepEqual(f.sent[0].body.data, { name: 'x', qty: 3, price: 4, total: 12, start: null });
    f.stop();
  });

  it('events of a field: once it is still, when it is left; conditions, form.set, form.check on the server, form.reset', async () => {
    const f = await open({
      fields: [
        field('name', {}, { events: { blur: [{ action: 'form.check', fields: 'name', server: true }] } }),
        field('qty', {}, { events: { change: [{ action: 'if', cond: { $expr: 'value > 10' }, then: [{ action: 'form.set', field: 'price', value: 1 }], else: [{ action: 'form.set', field: 'price', value: 2 }] }] } }),
        field('price'),
        node('again', 'Button', { text: 'Again', anchor: 'again' }, { events: { press: [{ action: 'form.reset' }] } }),
      ],
      answer: (url) => (url === 'data/check' ? { status: 'ok', errors: { name: { error: 'unique' }, start: { error: 'required' } } } : undefined),
    });
    await f.type('qty', '1');
    assert.equal(f.input('price')!.props.value, '');
    await f.type('qty', '11', 350);
    assert.equal(f.input('price')!.props.value, '1');
    await f.type('qty', '5', 350);
    assert.equal(f.input('price')!.props.value, '2');
    await f.type('name', 'Ann');
    f.input('name')!.events.blur!(undefined as any);
    await settle();
    assert.deepEqual(f.sent.map((s) => s.url), ['data/check']);
    assert.deepEqual(f.errors(), { name: 'There is one with this value already' }, 'only of the field asked');
    await f.press('again');
    assert.deepEqual([f.input('name')!.props.value, f.input('qty')!.props.value, f.errors()], ['', '', {}]);
    f.stop();
  });

  it('a reference that follows another field: its records, and not the one of before', async () => {
    const f = await open({ fields: [field('name'), field('province'), field('city', { optionsFilter: { province: { $bind: 'form.values.province' } } })] });
    assert.equal(f.sent.length, 0, 'no province yet: nothing to choose');
    await f.type('province', '3');
    assert.match(f.sent[0].url, /data\/list\?c=city.*filter=\{"province":"?3"?\}/);
    f.stop();
  });
});
