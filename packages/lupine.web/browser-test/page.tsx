// Scenarios run in real browsers by run.js
import {
  bindRouter, createEffect, createMemo, createSignal, dynamicNode, flush, For, isFrontEnd, mountInnerComponent, onCleanup, onMount, PageRouter, rawHtml,
} from '../src';


// content that comes later (it was HtmlLoad of lupine.web.components): a string is html; hook.render replaces it
const HtmlLoad = (props: { html: () => Promise<any>; initialHtml?: any; hook?: { render?: (html: any) => void } }) => {
  const [content, setContent] = createSignal<{ shown: any }>({ shown: props.initialHtml || '' });
  const render = (html: any) => setContent({ shown: typeof html === 'string' ? rawHtml(html) : html });
  if (props.hook) props.hook.render = render;
  if (isFrontEnd()) Promise.resolve().then(props.html).then(render);
  return dynamicNode(() => content().shown);
};
// primitives of lupine.native in the page: the web shell brings their hosts
import { Button, Text, View } from 'lupine.native.core';
import 'lupine.native.core/web';

const log: string[] = [];
const [view, setView] = createSignal<any>('<start>');
const [viewRow, setViewRow] = createSignal<any>(<tr><td>r0</td></tr>);
const loadHook: any = {};
const later = async (ms: number, value: any) => (await new Promise((r) => setTimeout(r, ms)), value);
const [count, setCount] = createSignal(0);
const [name, setName] = createSignal('abc');
const [show, setShow] = createSignal(true);
const [rows, setRows] = createSignal(['a', 'b']);
const [color, setColor] = createSignal('red');
const [choice, setChoice] = createSignal('2');
const [title, setTitle] = createSignal<string | undefined>('t1');

const Child = (props: { label: string }) => {
  const [n, setN] = createSignal(0);
  const double = createMemo(() => n() * 2);
  createEffect(() => {
    const el = document.getElementById('child');
    log.push(`effect ${props.label} ${n()} ${el ? 'mounted' : 'missing'}`);
    onCleanup(() => log.push(`cleanup ${props.label} ${n()}`));
  });
  return (
    <button id='child' onClick={() => setN(n() + 1)}>
      {props.label}:{n}:{double}
    </button>
  );
};

// the root is another component, and nothing forwards a ref
const Wrapper = () => {
  createEffect(() => {
    log.push(`wrapper ${count()}`);
  });
  onCleanup(() => log.push('wrapper gone'));
  return <Child label='inner' />;
};

const Async = async () => {
  await new Promise((r) => setTimeout(r, 5));
  return <i id='async'>{() => `async ${count()}`}</i>;
};

const X = { name: 'x' }, Y = { name: 'y' }, Z = { name: 'z' };
const [list, setList] = createSignal([X, Y]);
const [picked, setPicked] = createSignal<HTMLElement | null>(null);
const Row = (p: { item: { name: string }; index: () => number }) => {
  onCleanup(() => log.push(`row ${p.item.name} gone`));
  createEffect(() => void log.push(`row ${p.item.name} in`));
  return (
    <li ref={(el) => log.push(`ref ${p.item.name} ${el.isConnected}`)} css={{ '.&-name': { color: 'rgb(4, 5, 6)' } }}>
      <i class='&-name' onClick={() => log.push(`row ${p.item.name} clicked`)}>{p.item.name}</i>
      {p.index}
    </li>
  );
};

// order: ref, then onMount; the listener goes with the component
const Cleaned = () => {
  let el: HTMLElement | undefined;
  onMount(() => {
    const onResize = () => log.push('resized');
    log.push(`mounted ${el?.id} ${el?.isConnected}`);
    window.addEventListener('resize', onResize);
    onCleanup(() => window.removeEventListener('resize', onResize));
  });
  return <p id='cleaned' ref={(e) => (el = e)}>x</p>;
};

const Plain = () => () => <u id='plain'>{count}</u>;

// a component that returns a component
const nested: string[] = [];
const Box = (p: any) => {
  createEffect(() => void nested.push(`box ${count()}`));
  return <div id='box' title={() => `t${count()}`} onClick={() => nested.push('box clicked')}>{p.children}</div>;
};
const Nested = () => <Box><s id='inBox' onClick={() => nested.push('in box clicked')}>x</s><s>y</s></Box>;
const Frag = () => {
  createEffect(() => void nested.push(`frag ${count()}`));
  onCleanup(() => nested.push('frag gone'));
  return <><u id='frag'>{count}</u><u>z</u></>;
};
const NestedFrag = () => <Frag />;
const Nothing = () => null;
const NestedNothing = () => <Nothing />;

const [presses, setPresses] = createSignal(0);
let natHandle: any;
const Native = () => (
  <section id='nat'>
    <View testID='natView' style={{ flexDirection: 'row', padding: 4 }} onPress={() => setPresses(presses() + 1)} ref={(h: any) => (natHandle = h)}>
      <Text testID='natText'>pressed {presses}</Text>
      <b id='natB'>html in a view</b>
    </View>
    <Button testID='natButton' title={() => `b${presses()}`} onPress={() => setPresses(presses() + 10)} />
  </section>
);

const Page = () => (
  <div class='&-page' css={{ '.&-big': { color: 'rgb(1, 2, 3)' } }}>
    <p id='text'>{count}</p>
    <p id='mixed'>n={count}, {() => (count() > 2 ? 'many' : null)}!</p>
    <p id='cls' class={() => (count() > 0 ? '&-big' : 'small')}>x</p>
    <p id='style' style={() => ({ color: color(), '--v': String(count()) })}>x</p>
    <a id='attr' title={title} href={() => `/p/${count()}`} data-n={count}>x</a>
    <a id='xss' href={() => (count() ? 'javascript:alert(1)' : '/ok')}>x</a>
    <button id='dis' disabled={() => count() === 0} onClick={() => setCount(count() + 1)}>b</button>
    <input id='controlled' value={name} onInput={(e: any) => setName(e.target.value.toUpperCase())} />
    <input id='check' type='checkbox' checked={() => count() > 0} />
    <select id='sel' value={choice}><option value='1'>1</option><option value='2'>2</option></select>
    <textarea id='area' value={name}></textarea>
    <input id='other' />
    <div id='zone'>{() => (show() ? <Child label='on' /> : <em id='off'>off</em>)}</div>
    <div id='wrap'>{() => (show() ? <Wrapper /> : null)}</div>
    <table><tbody id='tb'>{() => rows().map((r) => <tr><td>{r}{count}</td></tr>)}</tbody></table>
    <ol id='for'><For each={list} fallback={<u>empty</u>}>{(item, index) => <Row item={item} index={index} />}</For></ol>
    <table><tbody id='fortb'><For each={list}>{(item) => <tr><td>{item.name}{count}</td></tr>}</For></tbody></table>
    <p ref={setPicked} id='picked' class={() => (picked() ? 'has' : '')}>{() => picked()?.id}</p>
    <div id='hv'>{view}</div>
    <table><tbody id='hvtb'>{viewRow}</tbody></table>
    <div id='global' class='&-g' css={['g9', { '.&-own': { color: 'rgb(7, 8, 9)' } }]}>{() => <i class='&-own'>{count}</i>}</div>
    <svg id='svg' viewBox='0 0 10 10'><circle id='circle' cx='5' cy='5' r={() => String(count() + 1)} />{rawHtml('<rect id="rect" width="1" height="1"/>')}<foreignObject><p id='inFo'>x</p></foreignObject></svg>
    <Cleaned />
    <div id='hl'><HtmlLoad html={() => later(10, <b>lazy</b>)} initialHtml='wait' hook={loadHook} /></div>
    <Async />
    <Plain />
    <Nested />
    <NestedFrag />
    <NestedNothing />
    <Native />
  </div>
);

const router = new PageRouter();
router.use('*', async () => <Page />);
bindRouter(router);

(window as any).T = {
  log, nested, flush, X, Y, Z, setList, setCount, setName, setShow, setRows, setColor, setChoice, setTitle,
  setView, setViewRow, raw: rawHtml, loadHook, later, bold: (s: string) => <b class='&-hv' onClick={() => log.push(`clicked ${s}`)}>{s}</b>, Child, row: (s: string) => <tr><td>{s}</td></tr>,
  child: () => <Child label='hv' />,
  natHandle: () => natHandle,
  clear: () => mountInnerComponent('.lupine-root', <b>gone</b> as any),
};
