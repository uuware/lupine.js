// The values of media() go into a rule of the page's <style>. They may come from content (the style of a node of a CMS,
// {{ }} of a record or of the address), so what could end the rule or the <style> never gets there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { media, Text, View } from 'lupine.native.core';
import { renderToHtml } from 'lupine.core/html';
import { safeCss } from './css';
import { renderToString } from './server';

const BAD = 'red}</style><script>alert(document.domain)</script><style>x{';

test('a value of media() can not end the <style> of a page, nor its rule', async () => {
  const App = () => (
    <View style={{ backgroundColor: media({ base: 'red', mobileAbove: BAD, tabletAbove: 'blue' }), [`x}</style><script>`]: media({ base: '1', mobileAbove: '2' }) } as any}>
      <Text style={{ color: media({ base: 'red', mobileAbove: 'red;position:fixed' }) }}>hello</Text>
    </View>
  );
  const html = await renderToHtml({ type: App, props: {} } as any);
  assert.equal(html.split('</style>').length, 2, 'one style, closed once');
  assert.ok(!html.includes('<script'));
  const { css } = await renderToString(App);
  assert.ok(!css.includes('<'));
  assert.ok(!css.includes('position:fixed'));
  assert.ok(css.includes('background-color:blue !important;'), 'the good value of a wider step stays');
});

test('safeCss: what may be written into a rule', () => {
  for (const v of ['red', '12px', 'calc(100% - (2 * 8px))', 'url("data:image/png;base64,AA==")', 'url(data:image/png;base64,AA==)', "'Noto Sans', serif", '"a\\"b"', null]) assert.equal(safeCss('background', v), true, String(v));
  for (const v of ['a}b', '{', '</style>', 'red;color:blue', 'url(x', 'x)', '"open', 'a\\', '/* x', 'a\nb']) assert.equal(safeCss('background', v), false, v);
  assert.equal(safeCss('--ln-w', 'none'), true);
  for (const n of ['a}b', 'a:b', 'color ', '', '1a']) assert.equal(safeCss(n, 'red'), false, n);
});
