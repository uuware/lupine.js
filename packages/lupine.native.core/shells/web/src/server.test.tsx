import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Camera, Html, media, fetchData, For, language, networkState, serverRequest, setMeta, setStatus, setTitle, Show, Image, Spinner, storage, Text, TextInput, View, Button, Switch } from 'lupine.native.core';
import { createEffect, createMemo, createSignal, flush } from 'lupine.core';
import { renderToHtml } from 'lupine.core/html';
import { renderToString } from './server';

describe('SSR', () => {
  it('renders the current values, escapes text, runs no effect', async () => {
    const [n, setN] = createSignal(1);
    let effects = 0;
    const App = () => {
      const double = createMemo(() => n() * 2);
      createEffect(() => void effects++);
      return (
        <View style={{ padding: 8, flex: 1, marginHorizontal: 4 }}>
          <Text style={{ color: () => (n() ? 'red' : 'blue') }}>{'<b>'}{double}</Text>
          <For each={['a', 'b']}>{(i, at) => <Text>{at}{i}</Text>}</For>
          <Show when={() => n() > 5} fallback={<Text>no</Text>}><Text>yes</Text></Show>
          <TextInput value={'"x"'} placeholder='p' />
          <Button title='ok' disabled />
          <Switch value={() => n() === 1} />
        </View>
      );
    };
    const { html } = await renderToString(App);
    assert.equal(
      html,
      '<div class="ln-root"><div class="ln ln-view" style="padding:8px;flex:1 1 0px;margin-left:4px;margin-right:4px;">' +
        '<div class="ln ln-text" style="color:red;">&lt;b&gt;2</div>' +
        '<div class="ln ln-text">0a</div><div class="ln ln-text">1b</div><div class="ln ln-text">no</div>' +
        '<input class="ln ln-input" value="&quot;x&quot;" placeholder="p" />' +
        '<button class="ln ln-button" type="button" disabled>ok</button>' +
        '<input class="ln ln-switch" type="checkbox" checked /></div></div>'
    );
    setN(2);
    flush();
    assert.equal(effects, 0);
  });

  it('pictures, spans, text areas', async () => {
    const App = () => (
      <>
        <Image src='/a.png' resizeMode='contain' style={{ rotate: 90 }} />
        <Text>a<Text style={{ color: 'red', fontWeight: '700' }}>{'<b>'}</Text></Text>
        <TextInput multiline value='x' editable={false} />
        <Spinner size='large' />
      </>
    );
    assert.equal(
      (await renderToString(App)).html,
      '<div class="ln-root"><img class="ln ln-image" src="/a.png" style="object-fit:contain;transform:perspective(1000px) translate(var(--ln-x,0px),var(--ln-y,0px)) rotate(var(--ln-r,0deg)) rotateX(var(--ln-rx,0deg)) rotateY(var(--ln-ry,0deg)) scale(var(--ln-s,1)) scale(var(--ln-sx,1),var(--ln-sy,1));--ln-r:90deg;" />' +
        '<div class="ln ln-text"><span>a</span><span style="color:red;font-weight:700;">&lt;b&gt;</span></div>' +
        '<textarea class="ln ln-textarea" readonly>x</textarea><div class="ln ln-spinner ln-spinner-large"></div></div>'
    );
  });

  it('what needs the session of the browser, and parts that can be pressed', async () => {
    const { html } = await renderToString(() => [<Image src='http://x/a.png' headers={{ Authorization: 'secret' }} />, <Text>a <Text onPress={() => {}}>b</Text></Text>]);
    assert.equal(html, '<div class="ln-root"><img class="ln ln-image" /><div class="ln ln-text"><span>a </span><span>b</span></div></div>');
  });

  it('what only a device has', async () => {
    const { html } = await renderToString(() => [<Camera facing='front' onBarcode={() => {}} style={{ height: 9 }} />, <Text>{() => networkState().kind}</Text>]);
    assert.equal(html, '<div class="ln-root"><div class="ln ln-view" style="height:9px;"></div><div class="ln ln-text">unknown</div></div>');
  });

  it('renders raw html in the browser only: a box on the server (its scripts run once)', async () => {
    const { html } = await renderToString(() => <Html html='<script>ad()</script><b>x</b>' style={{ minHeight: 90 }} />);
    assert.equal(html, '<div class="ln-root"><div class="ln ln-view" style="min-height:90px;"></div></div>');
  });

  it('waits for async components, also inside them', async () => {
    const later = <T,>(value: T, ms: number) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
    const Inner = async () => <Text>{await later('inner', 5)}</Text>;
    const Outer = async () => <View><Text>{await later('outer', 5)}</Text><Inner /></View>;
    const { html } = await renderToString(() => <View><Outer /><Text>now</Text></View>);
    assert.equal(html, '<div class="ln-root"><div class="ln ln-view"><div class="ln ln-view"><div class="ln ln-text">outer</div><div class="ln ln-text">inner</div></div><div class="ln ln-text">now</div></div></div>');
  });

  it('the request of the server: its own address, cookies, title, meta, status and data, also when they overlap', async () => {
    const als = new AsyncLocalStorage<any>();
    (globalThis as any).__SSR_ALS_PROPS__ = als;
    const request = (url: string, theme: string) => ({
      renderPageProps: {
        url,
        query: { a: '1 2' },
        renderPageFunctions: { fetchData: async (path: string) => ({ json: { path, theme } }) },
      },
      requestContext: { pageTitle: '', metaData: {}, serverCookies: { get: (key: string, d: string) => (key === 'theme' ? theme : d) } },
      req: { headers: { 'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8' } },
    });
    const App = async () => {
      const data = await fetchData<{ path: string; theme: string }>(`/api${serverRequest()!.url}`);
      await new Promise((r) => setTimeout(r, data!.theme === 'dark' ? 10 : 1));
      setTitle(`title ${storage.get('theme')}`);
      setMeta('og:title', `<${data!.theme}>`);
      setStatus(404);
      return <Text>{`${data!.path} ${data!.theme} ${storage.get('theme')} ${storage.get('other')} ${language()}`}</Text>;
    };
    try {
      const one = request('/one', 'dark');
      const two = request('/two', 'light');
      const [a, b] = await Promise.all([als.run(one, () => renderToString(App)), als.run(two, () => renderToString(App))]);
      assert.equal(a.html, '<div class="ln-root"><div class="ln ln-text">/api/one?a=1%202 dark dark null zh-CN</div></div>');
      assert.equal(b.html, '<div class="ln-root"><div class="ln ln-text">/api/two?a=1%202 light light null zh-CN</div></div>');
      assert.equal(one.requestContext.pageTitle, 'title dark');
      assert.deepEqual(two.requestContext.metaData, { 'property:og:title': '<meta property="og:title" content="&lt;light&gt;">' });
      assert.equal((one.requestContext as any).statusCode, 404);
      // outside of a request: nothing of them
      assert.equal(serverRequest(), undefined);
    } finally {
      delete (globalThis as any).__SSR_ALS_PROPS__;
    }
  });

  it('values by the width of the window: css rules, the wider last', async () => {
    const out = await renderToString(() => (
      <View style={{ flexDirection: media({ base: 'column', tabletAbove: 'row', mobileAbove: 'row-reverse' }), width: media({ base: 100, mobileAbove: 240 }) }}>
        <Text style={{ width: media({ base: 1, mobileAbove: 240 }) }}>a</Text>
      </View>
    ));
    // the class of a rule is its hash: ln-m0, ln-m1 … here in the order they come
    const names: string[] = [];
    const numbered = (t: string) => t.replace(/ln-m[0-9a-z]+/g, (c) => (names.includes(c) || names.push(c), `ln-m${names.indexOf(c)}`));
    const html = numbered(out.html);
    const css = numbered(out.css);
    // a width of its own: not held to the width of a row (--ln-w); a row from a width on: its children are
    assert.equal(html, '<div class="ln-root"><div class="ln ln-view ln-m0 ln-m1 ln-m2" style="flex-direction:column;width:100px;--ln-w:none;"><div class="ln ln-text ln-m2" style="width:1px;--ln-w:none;">a</div></div></div>');
    assert.ok(css.endsWith('@media (min-width:768px){.ln-m0{flex-direction:row-reverse !important;}.ln-view.ln-m0>.ln{max-width:var(--ln-w,var(--ln-b,100%))}}@media (min-width:768px){.ln-m2{width:240px !important;--ln-w:none !important;}}@media (min-width:992px){.ln-m1{flex-direction:row !important;}.ln-view.ln-m1>.ln{max-width:var(--ln-w,var(--ln-b,100%))}}'), css.slice(-300));
  });

  it('a text in a row wraps at the width of the row, as on the native platforms', async () => {
    const { html, css } = await renderToString(() => (
      <View style={{ flexDirection: 'row', width: 200 }}>
        <Text>a long line</Text>
        <View style={{ flexDirection: media({ base: 'column', mobileAbove: 'row' }) }} />
      </View>
    ));
    const m = html.match(/^<div class="ln-root"><div class="ln ln-view ln-dr" style="flex-direction:row;width:200px;--ln-w:none;"><div class="ln ln-text">a long line<\/div><div class="ln ln-view (ln-m[0-9a-z]+)" style="flex-direction:column;"><\/div><\/div><\/div>$/);
    assert.ok(m, html);
    assert.ok(css.includes('.ln-view.ln-dr>.ln{max-width:var(--ln-w,var(--ln-b,100%))}'), 'the base rule');
    assert.ok(css.endsWith(`@media (min-width:768px){.${m![1]}{flex-direction:row !important;}.ln-view.${m![1]}>.ln{max-width:var(--ln-w,var(--ln-b,100%))}}`), css.slice(-200));
  });

  it('primitives in a page of html and html in an app: one tree', async () => {
    const h = (type: string, props: any, ...children: any[]) => ({ $$typeof: Symbol.for('lupine.vnode'), type, props: { ...props, children } });
    assert.equal(await renderToHtml(h('p', {}, 'no primitives, no css')), '<p>no primitives, no css</p>');
    const page = await renderToHtml(h('main', { class: 'page' }, h('h1', {}, 'Title'), <View style={{ padding: 4, width: media({ base: 10, mobileAbove: 20 }) }}><Text>a</Text></View>));
    const m = page.match(/^<style>(:root\{[\s\S]*)<\/style><main class="page"><h1>Title<\/h1><div class="ln ln-view (ln-m[0-9a-z]+)" style="padding:4px;width:10px;--ln-w:none;"><div class="ln ln-text">a<\/div><\/div><\/main>$/);
    assert.ok(m, page.slice(-300));
    assert.ok(m![1].endsWith(`@media (min-width:768px){.${m![2]}{width:20px !important;--ln-w:none !important;}}`), m![1].slice(-200));
    const { html } = await renderToString(() => <View>{h('a', { href: '/x', class: 'link' }, 'go ', h('b', {}, 'on'))}<Text>t</Text></View>);
    assert.equal(html, '<div class="ln-root"><div class="ln ln-view"><a class="link" href="/x">go <b>on</b></a><div class="ln ln-text">t</div></div></div>');
  });

  it('a heading text is an <h1>…<h6>; a link stays an <a>', async () => {
    const { html } = await renderToString(() => (
      <View>
        <Text heading={1}>Title</Text>
        <Text heading={3} style={{ fontSize: 18 }}>Part</Text>
        <Text heading={2} href='/x'>Linked</Text>
        <Text>plain</Text>
      </View>
    ));
    assert.equal(html, '<div class="ln-root"><div class="ln ln-view"><h1 class="ln ln-text">Title</h1><h3 class="ln ln-text" style="font-size:18px;">Part</h3><a class="ln ln-text" href="/x">Linked</a><div class="ln ln-text">plain</div></div></div>');
  });

  it('a link of content never runs a script: no javascript: href or src', async () => {
    const { html } = await renderToString(() => (
      <View>
        <Text href={'java\tscript:alert(1)'}>a</Text>
        <Text href='https://example.com/?a=1&b=2'>b</Text>
        <Text href='//cdn.example.com/x'>c</Text>
        <Image source={{ uri: 'javascript:alert(1)' }} />
      </View>
    ));
    assert.ok(!/javascript/i.test(html), html);
    assert.match(html, /href="https:\/\/example.com\/\?a=1&amp;b=2"/);
    assert.match(html, /href="https:\/\/cdn.example.com\/x"/);
  });
});
