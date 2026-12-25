// What an expression may cost, and that data is never one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { check, evaluate, limitCost, MAX_STEPS_EXPR, plainText, template } from './expr';

const nested = (n: number, levels: number) => {
  let src = '1';
  for (let i = 0; i < levels; i++) src = `sumOf(range(0,${n}),${JSON.stringify(src)})`;
  return src;
};
const ms = (fn: () => unknown) => {
  const t = process.hrtime.bigint();
  fn();
  return Number(process.hrtime.bigint() - t) / 1e6;
};

test('an expression stops at its steps', () => {
  assert.equal(evaluate(nested(10, 3), {}), 1000);
  // 10^9 before; now it gives nothing, soon
  assert.ok(ms(() => assert.equal(evaluate(nested(1000, 3), {}), undefined)) < 1000);
  assert.equal(evaluate('map(range(0,1000),"range(0,1000)")', {}), undefined);
  // a page's list of 5000 rows is well inside
  const rows = Array.from({ length: 5000 }, (_, i) => ({ price: i, qty: 2 }));
  assert.equal(evaluate("sumOf(rows, 'price * qty')", { rows }), 24995000);
  assert.equal(evaluate("len(filter(rows, 'price > 10 && qty == 2'))", { rows }), 4989);
});

test('the expressions of a request share their steps', () => {
  const scope = limitCost({ rows: Array.from({ length: 1000 }, () => 1) }, 10_000);
  let done = 0;
  for (let i = 0; i < 100; i++) if (evaluate("sumOf(rows, 'item')", scope) === 1000) done++;
  assert.ok(done >= 2 && done < 10, String(done));
  assert.equal(evaluate('1 + 1', scope), undefined, 'nothing is left');
  assert.equal(evaluate('1 + 1', {}), 2, 'others are not touched');
  assert.ok(MAX_STEPS_EXPR > 10_000);
});

test('no big texts', () => {
  const s = 'a'.repeat(5000);
  assert.equal(evaluate("replace(s, 'a', s)", { s }), undefined);
  assert.equal(evaluate("len(replace(s, 'a', 'bb'))", { s }), 10000);
  assert.equal(evaluate('string(map(range(0,1000), "s"))', { s }), undefined);
  assert.equal(evaluate('join(map(range(0,1000), "s"), "")', { s }), undefined);
  assert.equal(template('{{ s }}!', { s }).length, 5001);
  assert.match(String(check('1+'.repeat(6000) + '1')), /longer/);
});

test('the expression for each item is written, never worked out: a text of a visitor is not run', () => {
  assert.match(String(check('map(list, params.q)')), /in quotes/);
  assert.match(String(check("map(list, 'a' + b)")), /in quotes/);
  assert.equal(evaluate('map(list, params.q)', { list: [1], params: { q: 'user.email' }, user: { email: 'a@b.c' } }), undefined);
  assert.match(String(check("map(list, 'item +')")), /unexpected end/, 'what is wrong in it is said when it is saved');
  assert.deepEqual(evaluate("map(list, 'item + 1')", { list: [1, 2] }), [2, 3]);
  assert.deepEqual(evaluate('filter(list)', { list: [0, 1, 2] }), [1, 2], 'without: the item itself');
});

test('plain(): no text of a member makes it slow', () => {
  for (const bit of [' *a', '![', '[', '<', '**a', '__', '~~a ', '\n', '- ', '`a ', '*a  ', '[a](', '- -\n', '* '])
    assert.ok(ms(() => plainText(bit.repeat(Math.ceil(200_000 / bit.length)))) < 600, JSON.stringify(bit));
  assert.ok(ms(() => plainText(' *a'.repeat(70_000), 160)) < 100);
});
