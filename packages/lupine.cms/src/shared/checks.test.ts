import test from 'node:test';
import assert from 'node:assert/strict';
import { forForms, formChecksOf, ruleReads, runRules } from './checks';
import type { FlowStep } from './flows';

test('what a rule reads', () => {
  const r = ruleReads({ type: 'check.rule', when: { $expr: 'user.id != null' }, opts: { cond: { $expr: "len(filter(input.rows, 'qty > input.max')) == 0" }, field: 'rows' } });
  assert.deepEqual([[...r.input].sort(), r.names.has('user')], [['max', 'rows'], true]);
  assert.deepEqual([...ruleReads({ type: 'check.required', opts: { fields: ['a', 'input.b'] } }).input], ['a', 'b']);
  assert.equal(forForms({ type: 'check.same', opts: { value: '{{input.a}}', other: '{{ env.SECRET }}', field: 'a' } }), false);
});

test('the checks of a flow that a form runs: those it starts with, a condition only when it says so', () => {
  const step = (id: string, type: string, more: Partial<FlowStep> = {}): FlowStep => ({ id, type, opts: { fields: 'a', field: 'a', value: '{{input.a}}', cond: { $expr: "input.a == 'VIP'" } }, ...more });
  const ids = (steps: FlowStep[]) => formChecksOf(steps).map((r) => r.id);
  assert.deepEqual(
    ids([step('a', 'check.required'), step('b', 'check.unique'), step('c', 'check.rule'), step('d', 'check.rule', { client: true }), step('e', 'check.email', { off: true }), step('f', 'record.get'), step('g', 'check.required')]),
    ['a', 'd'],
  );
  assert.deepEqual(ids([step('a', 'check.email', { opts: { value: '{{ steps.x }}', field: 'a' } })]), []);
});

test('rules run together: one error for a field, conditions, messages', () => {
  const run = (input: object) => runRules([
    { id: 'a', type: 'check.required', opts: { fields: 'name, email' } },
    { id: 'b', type: 'check.email', opts: { value: '{{input.email}}', field: 'email' } },
    { id: 'c', type: 'check.range', when: '{{ input.kind == "group" }}', opts: { value: '{{input.n}}', field: 'n', min: 2, max: '{{input.most}}' } },
    { id: 'd', type: 'check.rule', opts: { cond: '{{ input.n != 13 }}', field: 'n', message: 'Not {{input.n}}' } },
  ], { input });
  assert.deepEqual(run({ email: 'x' }), { name: { error: 'required' }, email: { error: 'email' } });
  assert.deepEqual(run({ name: ' ', email: '' }), { name: { error: 'required' }, email: { error: 'required' } });
  assert.deepEqual(run({ name: 'a', email: 'a@b.c', kind: 'group', n: 9, most: 5 }), { n: { error: 'too_big', params: { max: 5 } } });
  assert.deepEqual(run({ name: 'a', email: 'a@b.c', n: 13 }), { n: { error: 'message', params: { message: 'Not 13' } } });
});
