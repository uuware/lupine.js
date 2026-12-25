import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderToHtml, rawHtml, renderComponentAsync } from './render';
import { For } from './control-flow';

// The html that a server makes of components (the renderer of lupine.core with its server host)
const html = (vnode: any) => renderToHtml(vnode);

describe('renderToHtml', () => {
  it('tags, void tags, attributes', async () => {
    assert.equal(await html(<div></div>), '<div></div>');
    assert.equal(await html(<img src='image.png' alt='logo' />), '<img alt="logo" src="image.png" />');
    assert.equal(await html(<section id='main' data-test='value' role='button'></section>), '<section id="main" data-test="value" role="button"></section>');
    assert.equal(await html(<label htmlFor='x' className='c'>l</label>), '<label class="c" for="x">l</label>');
  });

  it('styles: objects (numbers get px where css needs it) and strings', async () => {
    assert.equal(await html(<div style={{ backgroundColor: 'red', fontSize: 12, zIndex: 2, '--gap': '4px' }}></div>), '<div style="background-color:red;font-size:12px;z-index:2;--gap:4px;"></div>');
    assert.equal(await html(<div style='color: red'></div>), '<div style="color: red;"></div>');
  });

  it('boolean attributes; values are escaped, javascript: links are not', async () => {
    assert.equal(await html(<input disabled readOnly={false} checked defaultValue='a"b' />), '<input disabled checked value="a&quot;b" />');
    assert.equal(await html(<a href='javascript:alert(1)' title={'<x>'}>x</a>), '<a href="#" title="&lt;x&gt;">x</a>');
    assert.equal(await html(<a href='javascript:void(0)'>x</a>), '<a href="javascript:void(0)">x</a>');
  });

  it('children: text and numbers escaped; false, null, undefined left out; textarea value', async () => {
    assert.equal(await html(<div>Balance: {100} {'<b>'}</div>), '<div>Balance: 100 &lt;b&gt;</div>');
    assert.equal(await html(<span>{false}{null}{undefined}visible</span>), '<span>visible</span>');
    assert.equal(await html(<textarea value={'a<b'}></textarea>), '<textarea>a&lt;b</textarea>');
  });

  it('components, sync and async; fragments; raw html', async () => {
    const Title = (p: { text: string }) => <h1>{p.text}</h1>;
    const Data = async () => {
      await new Promise((r) => setTimeout(r, 5));
      return <span>Data Loaded</span>;
    };
    assert.equal(await html(<Title text='Lupine' />), '<h1>Lupine</h1>');
    assert.equal(await html(<div><Data /></div>), '<div><span>Data Loaded</span></div>');
    assert.equal(await html(<>fragment <b>inner</b></>), 'fragment <b>inner</b>');
    assert.equal(await html(<div>{rawHtml('<span>raw</span>')}</div>), '<div><span>raw</span></div>');
    assert.equal(await html(<div dangerouslySetInnerHTML='<i>in</i>'></div>), '<div><i>in</i></div>');
    assert.equal(await html(<ul><For each={['a', 'b']}>{(s: string) => <li>{s}</li>}</For></ul>), '<ul><li>a</li><li>b</li></ul>');
  });

  it('style, css and srcdoc: what a value from data can not do', async () => {
    const warn = console.warn;
    const said: string[] = [];
    console.warn = (text: string) => said.push(text);
    try {
      const bad = 'red;position:fixed;inset:0';
      assert.equal(await html(<div style={{ color: bad, width: 3, background: 'url(data:image/png;base64,AA==)' }}></div>), '<div style="width:3px;background:url(data:image/png;base64,AA==);"></div>');
      assert.ok(!(await html(<div css={{ color: 'red}body{display:none' }}></div>)).includes('display:none'));
      const page = '<script>alert(1)</script>';
      const props: any = { srcdoc: page, srcDoc: page };
      assert.equal(await html(<iframe {...props}></iframe>), '<iframe></iframe>');
      assert.equal(await html(<iframe sandbox='allow-scripts' dangerouslySetSrcdoc='<b>"x"</b>'></iframe>), '<iframe sandbox="allow-scripts" srcdoc="&lt;b&gt;&quot;x&quot;&lt;/b&gt;"></iframe>');
      assert.equal(said.length, 4);
    } finally {
      console.warn = warn;
    }
  });

  it('the css prop: own styles in a <style> first, & in class names below', async () => {
    const out = await html(<div css={{ '.&-item': { color: 'blue' } }}><i class='&-item'></i></div>);
    const id = out.match(/^<div class="(l\w+)">/)?.[1];
    assert.ok(id, out);
    assert.equal(out, `<div class="${id}"><style id="sty-${id}">.${id} .${id}-item{color:blue;}</style><i class="${id}-item"></i></div>`);
  });

  it('css can be the id of a global style, and both', async () => {
    const render = (css: any) => html(<div css={css} class='&-top'><i class='&-x'></i></div>);
    assert.equal(await render('g1'), '<div class="g1 g1-top"><i class="g1-x"></i></div>');
    const both = await render(['g1', { color: 'red' }]);
    assert.match(both, /^<div class="g1 (l\w+) g1-top \1-top"><style id="sty-\1">\.\1\{color:red;\}<\/style><i class="g1-x \1-x"><\/i><\/div>$/);
    assert.equal(await render(['g1', undefined]), await render('g1'));
  });

  it('css of an element below starts its own scope', async () => {
    const out = await html(<div css='a'><p css='b' class='&-p'><i class='&-i'></i></p></div>);
    assert.equal(out, '<div class="a"><p class="b b-p"><i class="b-i"></i></p></div>');
  });

  it('renderComponentAsync (for older code): the html in props._html', async () => {
    const props: any = { children: <b>x</b> };
    await renderComponentAsync('Fragment', props);
    assert.equal(props._html.join(''), '<b>x</b>');
  });
});
