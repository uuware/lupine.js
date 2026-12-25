import test from 'node:test';
import assert from 'node:assert/strict';
import { CodeModuleDef, codeModuleProblem, fillModule, ModuleField, moduleProps, moduleValue, parseModuleHtml } from './code-modules';

const F = (name: string, type: ModuleField['type'] = 'text', more: Partial<ModuleField> = {}): ModuleField => ({ name, type, label: name, ...more });
const EVIL = `"><script>x()</script>' onx="y" javascript:z()`;
const fill = (html: string, values: object, fields: ModuleField[] = Object.keys(values).map((k) => F(k))) => fillModule({ html, fields }, moduleProps(fields, values as any));

test('a value is made right for where it stands', () => {
  assert.equal(fill('<h3>{{ t }}</h3>', { t: '<b>&' }), '<h3>&lt;b&gt;&amp;</h3>');
  const safe = '&quot;&gt;&lt;script&gt;x()&lt;/script&gt;&#39; onx=&quot;y&quot; javascript:z()';
  assert.equal(fill(`<div title="{{t}}" data-a='{{ t }}'>{{t}}</div>`, { t: EVIL }), `<div title="${safe}" data-a='${safe}'>${safe}</div>`);
  // an address: one, or nothing; a part of one stays a part
  const link = (v: string) => fill('<a href="{{u}}">x</a>', { u: v }).slice(9, -7);
  for (const bad of ['javascript:x()', ' JaVaScRiPt:x()', 'java\tscript:x()', '\u0001javascript:x()', 'data:text/html,x', '//evil.example', '/\\evil.example', 'vbscript:x']) assert.equal(link(bad), '', bad);
  for (const ok of ['https://a.example/?a=1', '/p/1', '#top', 'mailto:a@b.c', 'page.html', 'a/b:c']) assert.equal(link(ok), ok, ok);
  assert.equal(fill('<a href="/p/{{id}}?q={{q}}">x</a>', { id: '../../x', q: 'a&b=c#d' }), '<a href="/p/..%2F..%2Fx?q=a%26b%3Dc%23d">x</a>');
  assert.equal(fill('<a href="https://x.example/{{id}}">x</a>', { id: '"onx=1' }), '<a href="https://x.example/%22onx%3D1">x</a>');
});

test('where a value could become code there is none: when it is saved and when it is shown', () => {
  for (const html of [
    '<script>var a = "{{t}}"</script>', '<script src="{{t}}"></script>', '<SCRIPT>{{t}}</SCRIPT>', '<style>a{color:{{t}}}</style>', '<div onclick="go(\'{{t}}\')">', '<div ONCLICK="{{t}}">',
    '<div class={{t}}>', '<div {{t}}>', '<div a{{t}}="x">', '<{{t}}>', '</{{t}}>', '<b{{t}}>', '<iframe srcdoc="{{t}}"></iframe>', '<div style="color:{{t}}">', '<img srcset="{{t}}">', '<!-- {{t}} -->', '<!-- x',
    '<textarea>{{t}}</textarea>', '<title>{{t}}</title>', '<link href="{{t}}">', '<base href="{{t}}">', '<meta content="0;url={{t}}">', '<object data="{{t}}"></object>', '<svg><set to="{{t}}"/></svg>', '<script>x()',
    '<div title="{{t}}', '<div title=\'{{ t }}', '<a href="x', '<!x {{t}}>', '{{ t.a }}', '{{ 1 + 1 }}', '{{ t', '<noscript>{{t}}</noscript>', '<script>a</scriptx>{{t}}</script>',
  ]) {
    assert.throws(() => parseModuleHtml(html), undefined, html);
    assert.notEqual(codeModuleProblem({ id: 'a', html, fields: [F('t')] }), '', html);
    assert.throws(() => fill(html, { t: 'x' }), undefined, `shown: ${html}`);
  }
  // what is around it is as it was written
  const ok = `<ins class="ads" data-slot="{{slot}}"></ins><script data-id='{{slot}}' async src="https://a.example/x.js"></script><script>if (a < b && c) { x({a: {b: 1}}) }</script><p>1 < 2 {{slot}}</p>`;
  assert.equal(codeModuleProblem({ id: 'ad', html: ok, fields: [F('slot')] }), '');
  assert.equal(fill(ok, { slot: '7' }), ok.replace(/\{\{slot\}\}/g, '7'));
});

test('a value is what its parameter takes, or its default; nothing without one it needs', () => {
  const v = (f: ModuleField, x: unknown) => {
    const r = moduleValue(f, x);
    return 'error' in r ? 'no' : r.value;
  };
  assert.deepEqual([v(F('a', 'number', { min: 1 }), '5'), v(F('a', 'number', { min: 1 }), 0), v(F('a', 'number'), 'x')], [5, 'no', 'no']);
  assert.deepEqual([v(F('a', 'plain', { pattern: '[0-9]{3}' }), '123'), v(F('a', 'plain', { pattern: '[0-9]{3}' }), '1234'), v(F('a', 'plain', { pattern: '[0-9]{3}' }), '123\n')], ['123', 'no', 'no']);
  assert.deepEqual([v(F('a', 'select', { options: [{ value: 'x', label: 'X' }] }), 'x'), v(F('a', 'select', { options: [{ value: 'x', label: 'X' }] }), 'y')], ['x', 'no']);
  assert.deepEqual([v(F('a', 'color'), '#fff'), v(F('a', 'color'), 'red;x'), v(F('a', 'image'), 'javascript:x'), v(F('a'), { a: 1 }), v(F('a', 'text', { max: 2 }), 'abc'), v(F('a', 'switch'), 'true')], ['#fff', 'no', 'no', 'no', 'no', true]);
  const fields = [F('slot', 'plain', { required: true, pattern: '\\d+' }), F('n', 'number', { default: 3 })];
  assert.deepEqual(moduleProps(fields, { slot: '12', n: 'x', other: 1 }), { slot: '12', n: 3 });
  assert.throws(() => moduleProps(fields, { slot: 'a1' }), /slot/);
  assert.throws(() => moduleProps(fields, {}), /slot is needed/);
});

test('what is wrong with a module', () => {
  const m: CodeModuleDef = { id: 'map', html: '<div data-c="{{city}}"></div>', fields: [F('city')] };
  assert.equal(codeModuleProblem(m), '');
  for (const [more, about] of [[{ id: 'Map' }, /id/], [{ html: ' ' }, /empty/], [{ fields: [] }, /no such parameter/], [{ fields: [F('city'), F('city')] }, /twice/], [{ fields: [F('city', 'html' as any)] }, /kind/], [{ fields: [F('city', 'plain', { pattern: '(' })] }, /regular/], [{ fields: [F('city', 'number', { default: 'x' })] }, /default/], [{ fields: [F('city', 'select')] }, /choices/]] as [object, RegExp][])
    assert.match(codeModuleProblem({ ...m, ...more }), about);
});
