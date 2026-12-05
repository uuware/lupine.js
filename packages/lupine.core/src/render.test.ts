import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSignal, flush, onCleanup, onMount } from './index';
import { createRenderer, For, Show, VNODE } from './render';
import { createServerElement, renderToHtml, serverHost, serverNodeToHtml } from './html';
import type { Host } from './render';

// The renderer with the html host of servers: a tree that can be read as html, in a browser's mode (signals update).
const h = (type: any, props: any = {}, ...children: any[]) => ({ $$typeof: VNODE, type, props: children.length ? { ...props, children: children.length === 1 ? children[0] : children } : props });
const { mount, render } = createRenderer(serverHost);
const show = (child: any) => {
  const root = createServerElement('');
  const mounted = mount(child, root);
  return { root, mounted, html: () => root.kids.map(serverNodeToHtml).join('') };
};

test('elements, text, attributes, styles', () => {
  const { html } = show(
    h('div', { class: 'a', id: 'x', style: { fontSize: 12, opacity: 0.5, '--gap': '4px' }, onClick: () => {} }, 'hi ', 3, h('b', {}, '<b>'), null, false, h('img', { src: 'javascript:alert(1)', alt: 'a"b' }))
  );
  assert.equal(html(), '<div class="a" id="x" style="font-size:12px;opacity:0.5;--gap:4px;">hi 3<b>&lt;b&gt;</b><img alt="a&quot;b" src="#" /></div>');
});

test('components, fragments, raw html, booleans', () => {
  const Item = (p: any) => h('li', { 'data-n': p.n }, p.children);
  const { html } = show(
    h('Fragment', {}, h('ul', {}, h(Item, { n: 1 }, 'one'), h(Item, { n: 2 }, 'two')), h('Fragment', { dangerouslySetInnerHTML: '<i>raw</i>' }), h('input', { disabled: true, readOnly: false, value: 'v' }))
  );
  assert.equal(html(), '<ul><li data-n="1">one</li><li data-n="2">two</li></ul><i>raw</i><input disabled value="v" />');
});

test('data is not an element: JSON in JSX, on* text, tag names, </style> in css', () => {
  // an object of a server's answer: an error, never an element (JSON can't make the mark)
  const fromServer = JSON.parse('{"type":"img","props":{"src":"x","onerror":"alert(1)"}}');
  assert.throws(() => show(h('div', {}, fromServer)), /Not an element: an object \{type, props\}/);
  assert.throws(() => show(h('div', {}, JSON.parse('{"type":"Fragment","props":{"dangerouslySetInnerHTML":"<img src=x onerror=alert(1)>"}}'))), /Not an element/);
  assert.throws(() => show(h('div', {}, { name: 'a', id: 1 })), /Not an element: an object \{name, id\}/);
  // {type, props} without the mark may also be the JSX of an older lupine.web: the message says how to fix that
  assert.throws(() => show(h('div', {}, fromServer)), /lupine\.web older than 1\.3\.1 .* update them together/);
  assert.throws(() => show(h('div', {}, { name: 'a', id: 1 })), (e: any) => !/older than/.test(e.message));
  // a component needs no mark (JSON has no functions)
  const Comp = (p: any) => h('i', {}, p.t);
  assert.equal(show({ type: Comp, props: { t: 'ok' } }).html(), '<i>ok</i>');
  // on* as text is never an attribute (onClick={fn} is an event)
  assert.equal(show(h('img', { onerror: 'alert(1)', ONLOAD: 'x', onClick: 'alert(2)', alt: 'a' })).html(), '<img alt="a" />');
  // a tag name that would add attributes
  assert.throws(() => show(h('img src=x onerror=alert(1)', {})), /Not a tag name/);
  assert.throws(() => show(h('a"', {})), /Not a tag name/);
  assert.equal(show(h('my-tag', {}, h('svg:rect', {}))).html(), '<my-tag><svg:rect></svg:rect></my-tag>');
  // a value of the css prop can't end the <style>
  const css = show(h('div', { css: { '.x': { fontFamily: '"</style><script>alert(1)</script>"' } } })).html();
  assert.ok(!/<\/style><script>/i.test(css), css);
});

test('the css prop: a class, its style first, & in class names below', () => {
  const { html } = show(h('div', { css: { color: 'red', '.t': { margin: 0 } }, class: 'box &-main' }, h('span', { class: '&-title' }, 't')));
  const m = html().match(/^<div class="(l\w+) box \1-main"><style id="sty-\1">\.\1\{color:red;\}\.\1 \.t\{margin:0;\}<\/style><span class="\1-title">t<\/span><\/div>$/);
  assert.ok(m, html());
});

test('reactive text, attributes and content', () => {
  const [name, setName] = createSignal('Ann');
  const [on, setOn] = createSignal(true);
  const { root, html } = show(h('p', { class: () => (on() ? 'on' : 'off') }, 'Hi ', name, h(Show, { when: on, fallback: h('i', {}, 'no') }, h('b', {}, 'yes'))));
  assert.equal(html(), '<p class="on">Hi Ann<b>yes</b></p>');
  const text = (root.kids[0] as any).kids[1];
  setName('Bo');
  setOn(false);
  flush();
  assert.equal(html(), '<p class="off">Hi Bo<i>no</i></p>');
  // the same text node, changed in place
  assert.equal((root.kids[0] as any).kids[1], text);
});

test('For: rows are kept by identity, moved, removed, cleared', () => {
  const a = { n: 'a' }, b = { n: 'b' }, c = { n: 'c' };
  const [items, setItems] = createSignal([a, b, c]);
  let made = 0;
  let gone = 0;
  const { root, html } = show(
    h('ul', {}, h(For, { each: items, fallback: h('li', {}, 'empty') }, (item: any, i: () => number) => {
      made++;
      onCleanup(() => gone++);
      return h('li', {}, item.n, () => i());
    }))
  );
  assert.equal(html(), '<ul><li>a0</li><li>b1</li><li>c2</li></ul>');
  const ul = root.kids[0] as any;
  const liB = ul.kids[1];
  setItems([c, b, { n: 'd' }]);
  flush();
  assert.equal(html(), '<ul><li>c0</li><li>b1</li><li>d2</li></ul>');
  assert.equal(ul.kids[1], liB);
  assert.deepEqual([made, gone], [4, 1]);
  setItems([]);
  flush();
  assert.equal(html(), '<ul><li>empty</li></ul>');
  assert.equal(gone, 4);
});

test('refs after the nodes are in; a held mount waits for attach, effects too', async () => {
  const order: string[] = [];
  const Comp = () => {
    onMount(() => order.push('mount'));
    return h('div', { ref: (el: any) => order.push(`ref:${el.tag}:${el.kids.length}`) }, h('span', {}, 'x'));
  };
  const root = createServerElement('');
  const m = mount(h(Comp), root, true);
  await Promise.resolve();
  flush();
  assert.deepEqual(order, []);
  // moved into the page
  const page = createServerElement('page');
  page.kids = root.kids.splice(0);
  m.attach(page);
  flush();
  assert.deepEqual(order, ['ref:div:1', 'mount']);
  m.stop();
  assert.equal(page.kids.length, 0);
});

test('async components: ready when all are in, nested ones too', async () => {
  const Inner = async () => {
    await new Promise((r) => setTimeout(r, 5));
    return h('i', {}, 'inner');
  };
  const Outer = async () => {
    await Promise.resolve();
    return h('b', {}, 'outer', h(Inner));
  };
  const { mounted, html } = show(h('div', {}, 'a', h(Outer), 'z'));
  assert.equal(html(), '<div>az</div>');
  await mounted.ready;
  assert.equal(html(), '<div>a<b>outer<i>inner</i></b>z</div>');
});

test('renderToHtml: a page on a server, with async data', async () => {
  const [count] = createSignal(2);
  let effects = 0;
  const Page = async () => {
    onMount(() => effects++);
    const data = await Promise.resolve(['x', 'y']);
    return h('main', {}, h(For, { each: data }, (d: string) => h('p', {}, d)), () => `count ${count()}`);
  };
  assert.equal(await renderToHtml(h(Page)), '<main><p>x</p><p>y</p>count 2</main>');
  flush();
  assert.equal(effects, 0);
});

test('render returns stop', () => {
  const root = createServerElement('');
  const stop = render(h('a', { href: '/x' }, 'x'), root);
  assert.equal(root.kids.map(serverNodeToHtml).join(''), '<a href="/x">x</a>');
  stop();
  assert.equal(root.kids.length, 0);
});

test('a primitive of lupine.native without its host: a message once, an unknown tag', async () => {
  const errors: string[] = [];
  const before = console.error;
  console.error = (m: any) => errors.push(String(m));
  try {
    assert.equal(await renderToHtml(h('p', {}, { $$typeof: VNODE, type: 'view', native: true, props: {} }, { $$typeof: VNODE, type: 'view', native: true, props: {} })), '<p><view></view><view></view></p>');
  } finally {
    console.error = before;
  }
  assert.deepEqual(errors, ["Primitives of lupine.native (View, Text ...) need: import 'lupine.native.core/web/server';"]);
});

test('primitives and html in one tree: each node has its host, with its ref, events and special props', () => {
  const calls: string[] = [];
  const native: Host<any> = {
    ...serverHost,
    createNode: (type, parent, props) => {
      const node = createServerElement(`x-${type}`);
      calls.push(`create ${type} in ${parent.tag || 'root'} ${Object.keys(props).join()}`);
      return node;
    },
    setProp: (node, name, value) => void (node.attrs += ` ${name}=${value}`),
    setStyle: (node, name, value) => void (node.attrs += ` ${name}:${value}`),
    setEvent: (node, name, handler) => {
      calls.push(`event ${name}`);
      handler('1,2');
    },
    handle: (node) => ({ tag: node.tag }),
    event: (_node, _name, handler) => (p: string) => handler(p.split(',').map(Number)),
    special: { draw: (node, value) => ((node.attrs += ` drawn=${value()}`), true) },
  };
  const { mount: mountMixed } = createRenderer({ ...serverHost, native });
  const root = createServerElement('');
  const [n, setN] = createSignal(1);
  let ref: any;
  let got: any;
  mountMixed(
    h('div', { class: 'page', ref: (el: any) => calls.push(`html ref ${el.tag}`) },
      { $$typeof: VNODE, type: 'view', native: true, props: { size: n, style: { width: 3 }, ref: (r: any) => (ref = r), onLayout: (p: any) => (got = p), draw: () => 'yes', children: h('b', {}, 'html in it') } }),
    root
  );
  assert.equal(root.kids.map(serverNodeToHtml).join(''), '<div class="page"><x-view size=1 width:3 drawn=yes><b>html in it</b></x-view></div>');
  assert.deepEqual(ref, { tag: 'x-view' });
  assert.deepEqual(got, [1, 2]);
  assert.deepEqual(calls, ['create view in div size,style,ref,onLayout,draw,children', 'event layout', 'html ref div']);
  setN(2);
  flush();
  assert.match((root.kids[0] as any).kids[0].attrs, / size=2$/);
});
