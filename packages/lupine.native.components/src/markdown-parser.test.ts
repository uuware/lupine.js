import assert from 'node:assert';
import { describe, it } from 'node:test';
import { Block, inline, parseHtml, parseMarkdown, Span } from './markdown-parser';

const show = (spans: Span[]) => spans.map(({ text, link, ...m }) => Object.keys(m).join('+') + '[' + text + ']' + (link ? `(${link})` : '')).join('');
const brief = (b: Block): any =>
  b.type === 'heading' ? `h${b.level} ${show(b.spans)}` : b.type === 'paragraph' ? show(b.spans) : b.type === 'code' ? `code ${b.language}:${b.text}` : b.type === 'quote' ? { quote: b.blocks.map(brief) }
  : b.type === 'list' ? { list: b.start, items: b.items.map((i) => (i.checked === undefined ? i.blocks.map(brief) : [i.checked, ...i.blocks.map(brief)])) } : b.type === 'image' ? `image ${b.src} ${b.alt}` : b.type === 'table' ? { align: b.align.join(), rows: b.rows.map((r) => r.map(show).join(' | ')) } : 'rule';
const md = (s: string) => parseMarkdown(s).map(brief);
const html = (s: string) => parseHtml(s).map(brief);

describe('markdown', () => {
  it('inline', () => {
    const is = (s: string, want: string) => assert.equal(show(inline(s)), want);
    is('a **b** c', '[a ]bold[b][ c]');
    is('*i* _j_ snake_case_name 2*3*4', 'italic[i][ ]italic[j][ snake_case_name 2*3*4]');
    is('***x*** ~~y~~ `c*d*`', 'bold+italic[x][ ]strike[y][ ]code[c*d*]');
    is('**a *b* c**', 'bold[a ]bold+italic[b]bold[ c]');
    is('[t **b**](http://x.y "title") <https://a.b> https://c.d/e.', '[t ](http://x.y)bold[b](http://x.y)[ ][https://a.b](https://a.b)[ ][https://c.d/e](https://c.d/e)[.]');
    is('\\*no\\* &amp; &#8364; a<br>b', '[*no* & € a\nb]');
    is('``a`b``', 'code[a`b]');
    is('** no ** * no *', '[** no ** * no *]');
  });
  it('blocks', () => {
    assert.deepEqual(md('# A #\n\nB\n---\ntext\nmore  \nbroken\n\n***\n'), ['h1 [A]', 'h2 [B]', '[text more\nbroken]', 'rule']);
    assert.deepEqual(md('```ts\nlet *x*\n\n```\nafter'), ['code ts:let *x*\n', '[after]']);
    assert.deepEqual(md('    indented\n\nx'), ['code :indented', '[x]']);
    assert.deepEqual(md('> a\nb\n>\n> > c'), [{ quote: ['[a b]', { quote: ['[c]'] }] }]);
    assert.deepEqual(md('![alt](p.png)\n\n[![a](b.png)](http://c)'), ['image p.png alt', 'image b.png a']);
    assert.deepEqual(md('# 1\n## 2\n####### no'), ['h1 [1]', 'h2 [2]', '[####### no]']);
  });
  it('lists', () => {
    assert.deepEqual(md('- a\n- b\n  - c\n\n    d\n- [x] e\n- [ ] f'), [{ list: null, items: [['[a]'], ['[b]', { list: null, items: [['[c]', '[d]']] }], [true, '[e]'], [false, '[f]']] }]);
    assert.deepEqual(md('3. a\n4. b\n\ntext'), [{ list: 3, items: [['[a]'], ['[b]']] }, '[text]']);
    assert.deepEqual(md('text\n- a\n* b'), ['[text]', { list: null, items: [['[a]']] }, { list: null, items: [['[b]']] }]);
    assert.deepEqual(md('- a\n\n- b'), [{ list: null, items: [['[a]'], ['[b]']] }]);
  });
  it('table', () => assert.deepEqual(md('a | b\n:-: | --:\n1 | **2**\n| x |\nend'), [{ align: 'center,right', rows: ['[a] | [b]', '[1] | bold[2]', '[x] | '] }, '[end]']));
});

describe('html', () => {
  it('text', () => {
    assert.deepEqual(html('<h2>A &amp; B</h2><p>one <b>two <i>three</i></b>\n four<br/>five</p>'), ['h2 [A & B]', '[one ]bold[two ]bold+italic[three][ four\nfive]']);
    assert.deepEqual(html('loose <a href="x">link</a><div>in div</div>tail'), ['[loose ][link](x)', '[in div]', '[tail]']);
    assert.deepEqual(html('<style>p{}</style><script>alert("<p>")</script><!-- c --><p>ok'), ['[ok]']);
  });
  it('blocks', () => {
    assert.deepEqual(html('<ul><li>a<li>b<ol start=2><li>c</li></ol></li></ul><hr><img src="p.png" alt="x">'), [{ list: null, items: [['[a]'], ['[b]', { list: 2, items: [['[c]']] }]] }, 'rule', 'image p.png x']);
    assert.deepEqual(html('<pre><code class="language-js">a &lt; b\n  c</code></pre><blockquote><p>q</p></blockquote>'), ['code js:a < b\n  c', { quote: ['[q]'] }]);
    assert.deepEqual(html('<table><tr><th>a<th>b<tr><td>1</td></tr></table>'), [{ align: 'left,left', rows: ['[a] | [b]', '[1] | '] }]);
  });
  it('html in markdown, pictures in lines', () => {
    // a span: its picture, or its marks and text
    const pic = (s: Span) => (s.image ? `<${s.image.src}${s.image.width !== undefined ? ' ' + s.image.width : ''}${s.link ? ' ' + s.link : ''}>` : show([s]));
    const line = (spans: Span[]) => spans.map(pic).join('');
    assert.equal(line(inline('a <b>b <i>c</i></b> <sub>s</sub><sup>t</sup> <a href="/x">x</a> <span>y</span> <app> <unknown>')), '[a ]bold[b ]bold+italic[c][ ]small[st][ ][x](/x)[ y <app> <unknown>]');
    assert.equal(line(inline('<img src="a.png" width="200" alt="A"> <img src=b.png width=50%><br><sub>B</sub> ![c](c.png)')), '<a.png 200>[ ]<b.png 50%>[\n]small[B][ ]<c.png>');
    assert.equal(line(inline('`<img src="x">` <b>open')), 'code[<img src="x">][ ]bold[open]');
    // a picture alone is a block; several are a line
    const one = parseMarkdown('<img src="p.png" width="300px" alt="P">')[0];
    assert.deepEqual(one, { type: 'image', src: 'p.png', alt: 'P', width: 300 });
    assert.deepEqual(parseMarkdown('[![a](b.png)](http://c)')[0], { type: 'image', src: 'b.png', alt: 'a', link: 'http://c' });
    const row = parseMarkdown('<img src="a.png" width="200"> <img src="b.png" width="200">')[0];
    assert.equal(row.type === 'paragraph' && line(row.spans), '<a.png 200>[ ]<b.png 200>');
    // a block of HTML until an empty line, then Markdown again
    const blocks = parseMarkdown('text\n<table>\n  <tr>\n    <td><img src="m.png" width="360"><br><sub>macOS</sub></td>\n    <td><img src="i.png" width="200"><br><sub>iOS</sub></td>\n  </tr>\n</table>\n\n**after**');
    assert.equal(blocks.length, 3);
    assert.deepEqual(brief(blocks[0]), '[text]');
    const t = blocks[1];
    assert.ok(t.type === 'table' && t.head === false);
    assert.deepEqual(t.type === 'table' && t.rows.map((r) => r.map(line).join(' | ')), ['<m.png 360>[\n]small[macOS] | <i.png 200>[\n]small[iOS]']);
    assert.deepEqual(brief(blocks[2]), 'bold[after]');
    // a Markdown table with pictures in its cells; its first row is a heading
    const md2 = parseMarkdown('| A | B |\n| :---: | :---: |\n| <img src="a.png" width="300"> | ![b](b.png) |')[0];
    assert.ok(md2.type === 'table' && md2.head === true);
    assert.deepEqual(md2.type === 'table' && md2.rows.map((r) => r.map(line).join(' | ')), ['[A] | [B]', '<a.png 300> | <b.png>']);
    // comments and pre
    assert.deepEqual(md('<!-- a\nnote -->\nx\n\n<pre>\na\n\nb</pre>\ny'), ['[x]', 'code :a\n\nb', '[y]']);
    // a <div> breaks a paragraph; an <a> doesn't start a block
    assert.deepEqual(md('p\n<div>d</div>\n\n<a href="/z">z</a> w'), ['[p]', '[d]', '[z](/z)[ w]']);
  });
});
