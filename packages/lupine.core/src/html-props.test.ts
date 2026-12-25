import test from 'node:test';
import assert from 'node:assert/strict';
import { cssDeclaration } from './html/css-in-js';
import { sanitizeAttr } from './html/html-props';
import { processStyle } from './html';
import { sanitizeSvgContent } from './sanitize-svg';

test('addresses in attributes: no scripts, no pages made of data', () => {
  const kept = (name: string, value: string) => sanitizeAttr(name, value) === value;
  for (const [name, value] of [
    ['href', '/a?b=1'], ['href', 'mailto:a@example.com'], ['href', 'javascript:void(0)'], ['src', 'data:image/png;base64,AA=='],
    ['src', 'data:image/svg+xml,%3Csvg/%3E'], ['src', 'data:audio/mpeg;base64,AA=='], ['poster', 'data:image/svg+xml;base64,AA=='], ['title', 'javascript:x'],
  ]) assert.ok(kept(name, value), `${name} ${value}`);
  for (const [name, value] of [
    ['href', 'java\tscript:alert(1)'], ['HREF', ' JavaScript:alert(1)'], ['href', 'data:text/html,<script>x</script>'], ['href', 'data:image/svg+xml,<svg onload="x"/>'],
    ['data', 'data:image/svg+xml,<svg/>'], ['data', 'javascript:x'], ['src', 'data:text/html,x'], ['src', 'data:text/xml,x'], ['src', 'data:application/xhtml+xml,x'],
    ['src', 'data:,x'], ['xlink:href', 'data:image/svg+xml,x'], ['ping', 'javascript:x'], ['formaction', 'vbscript:x'],
  ]) assert.ok(!kept(name, value), `${name} ${value}`);
});

test('css values: one declaration, whatever a value holds', () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    for (const v of ['red', 12, 'url(data:image/png;base64,AA==)', '";{}"', "'a;b' attr(x)", 'calc((1px + 2px) * 2)', 'var(--a, {)'.slice(0, 8) + ')', '"\\";"', 'red /* ; */', '0 1px 2px rgba(0, 0, 0, 0.2) !important']) assert.equal(cssDeclaration('a-b', v), `a-b:${v};`);
    assert.equal(cssDeclaration('width', '10px; '), 'width:10px;', 'a ; at the end is only a slip');
    for (const v of ['red;position:fixed', 'red}body{display:none', '{', 'url(x', '"a', "'a\n;color:red'", 'red\\', 'red /* x', ') ; x:y']) assert.equal(cssDeclaration('a', v), '', v);
    assert.equal(cssDeclaration('a:b;c', 'red'), '');
    assert.equal(processStyle('l1', { color: 'red;x:y', width: 3, '&:hover': { color: 'a}b{', top: 0 }, '@keyframes k': { from: { left: '1;2', top: 1 } } }).join(''), '.l1{width:3;}.l1:hover{top:0;}@keyframes k{from{top:1;}}');
  } finally {
    console.warn = warn;
  }
});

test('sanitizeSvgContent inline: nothing of it changes the page around', () => {
  const svg = '<svg class="modal" style="position:fixed; inset:0;fill:red;z-index:9"><style>body{display:none}</style><style/><path class="a" d="M0 0" style="fill:blue"/></svg>';
  assert.equal(sanitizeSvgContent(svg, { inline: true }), '<svg style="fill:red"><path d="M0 0" style="fill:blue"/></svg>');
  assert.match(sanitizeSvgContent(svg), /<style>body/);
});
