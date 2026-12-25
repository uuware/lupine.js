import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSignal, flush } from 'lupine.core';
import { Image, loadFont, measureText, ScrollView, Text } from './index';
import { installServices, services } from './app-services';
import { createRenderer } from './render';
import { createTestHost, TestNode } from './test-host';

let t: ReturnType<typeof createTestHost>;
const render = (child: any) => (createRenderer<TestNode>(t.host).render(child, t.root), t.root.children[t.root.children.length - 1]);
beforeEach(() => (t = createTestHost()));
const parts = (n: TestNode) => n.props.spans.split('\u001e').filter(Boolean).map((s: string) => s.split('\u001f'));

describe('parts of a text', () => {
  it('each that can be pressed has an id; what is inside has that of what is around it', () => {
    const log: string[] = [];
    const n = render(
      <Text>
        a <Text onPress={() => log.push('b')}>b <Text style={{ color: 'red' }}>c</Text></Text> d <Text onPress={() => log.push('e')}>e</Text>
      </Text>
    );
    assert.deepEqual(parts(n).map((p: string[]) => `${p[0].trim()}${p[6]}`), ['a', 'b0', 'c0', 'd', 'e1'].map((s) => s));
    n.events.spanPress(1);
    n.events.spanPress(0);
    n.events.spanPress(7);
    assert.deepEqual(log, ['e', 'b']);
  });
  it('the handlers are those of the last content', () => {
    const [n, setN] = createSignal(1);
    const log: number[] = [];
    const node = render(<Text>x <Text onPress={() => log.push(n())}>{n}</Text></Text>);
    setN(2);
    flush();
    assert.equal(parts(node)[1][0], '2');
    node.events.spanPress(0);
    assert.deepEqual(log, [2]);
  });
  it('without a press there is no event and a text stays a text', () => {
    assert.deepEqual(Object.keys(render(<Text>a <Text style={{ color: 'red' }}>b</Text></Text>).events), []);
    assert.equal(render(<Text>plain</Text>).props.spans, undefined);
  });
});

describe('headers', () => {
  it('are lines, and there before the source', () => {
    const [token, setToken] = createSignal('a');
    t.take();
    const n = render(<Image src='http://x/y.png' headers={() => ({ Authorization: token(), 'X-B': '1' })} />);
    const calls = t.take();
    assert.equal(n.props.headers, 'Authorization: a\nX-B: 1');
    assert.ok(calls.findIndex((c) => c.startsWith('prop headers')) < calls.findIndex((c) => c.startsWith('prop src')));
    setToken('b');
    flush();
    assert.equal(n.props.headers, 'Authorization: b\nX-B: 1');
    assert.ok(!('headers' in render(<Image src='a.png' />).props));
  });
});

describe('pull to refresh where the platform has none', () => {
  const spinners = (n: TestNode) => n.children.filter((c) => c.type === 'view').length;
  it('far enough, then let go', () => {
    let count = 0;
    const [busy, setBusy] = createSignal(false);
    const n = render(<ScrollView refreshing={busy} onRefresh={() => (count++, setBusy(true))} />);
    const pull = (d: number) => (n.events.overscroll(d), flush());
    assert.equal(spinners(n), 0);
    pull(30);
    assert.equal(spinners(n), 1);
    pull(0);
    assert.deepEqual([count, spinners(n)], [0, 0]);
    pull(80);
    pull(0);
    assert.deepEqual([count, spinners(n)], [1, 1]);
    pull(80);
    pull(0);
    assert.equal(count, 1, 'not while it is refreshing');
    setBusy(false);
    flush();
    assert.equal(spinners(n), 0);
  });
});

describe('fonts', () => {
  it('a loaded font changes what is measured', async () => {
    let width = 10;
    installServices({ ...services(), measureText: () => width, loadFont: async () => void (width = 20) });
    assert.equal(measureText('a', '10px F').width, 10);
    width = 15;
    assert.equal(measureText('a', '10px F').width, 10, 'remembered');
    await loadFont('F', 'f.ttf');
    flush();
    assert.equal(measureText('a', '10px F').width, 20);
  });
});

describe('WebSocket', () => {
  let calls: any[][];
  let send: (p: any) => void = () => {};
  const global = globalThis as any;
  // Node has its own
  const load = async () => {
    const own = global.WebSocket;
    delete global.WebSocket;
    await import('./websocket');
    const made = global.WebSocket;
    global.WebSocket = own;
    return made;
  };
  let Socket: any;
  beforeEach(async () => {
    calls = [];
    const on = (name: string, fn: any) => (name === 'ws' && (send = fn), () => {});
    installServices({ ...services(), on, call: async (...a: any[]) => void calls.push(a) });
    Socket = Socket || (await load());
  });
  const id = () => calls.find((c) => c[0] === 'ws.open')![1];

  it('opens, talks, closes', async () => {
    const log: string[] = [];
    const s = new Socket('ws://h/p#x', ['a', 'b']);
    assert.deepEqual([calls[0][0], calls[0][2], calls[0][3], s.readyState], ['ws.open', 'ws://h/p', 'a, b', 0]);
    assert.throws(() => s.send('too early'));
    s.onopen = () => log.push(`open ${s.protocol}`);
    s.addEventListener('message', (e: any) => log.push(typeof e.data === 'string' ? e.data : `${[...new Uint8Array(e.data)]}`));
    s.onclose = (e: any) => log.push(`close ${e.code} ${e.wasClean} ${e.reason}`);
    send(`${id()},open,b`);
    send(`${id()},text,a,b,c`);
    const bytes = new Uint8Array([0, 0, 0, 0, 7, 8]);
    new DataView(bytes.buffer).setUint32(0, id(), true);
    send(bytes.buffer);
    s.send(new Uint8Array([1, 2, 3, 4]).subarray(1, 3));
    assert.deepEqual([...new Uint8Array(calls[1][2])], [2, 3]);
    s.close(3001, 'x');
    assert.equal(s.readyState, 2);
    s.send('not sent any more');
    s.close();
    assert.deepEqual(calls.slice(2), [['ws.close', id(), 3001, 'x']]);
    send(`${id()},close,3001,1,x, with a comma`);
    assert.deepEqual([...log, s.readyState], ['open b', 'a,b,c', '7,8', 'close 3001 true x, with a comma', 3]);
    send(`${id()},text,late`);
    assert.equal(log.length, 4);
  });
  it('refuses what is wrong', () => {
    assert.throws(() => new Socket('http//h'), SyntaxError);
    const s = new Socket('wss://h');
    assert.throws(() => s.close(1001));
    assert.throws(() => s.close(1000, 'ä'.repeat(62)), SyntaxError);
  });
});

describe('links', () => {
  it('linkOf: never a script, data or a file; the schemes of other apps on phones, not on Windows and macOS', async () => {
    const { linkOf, allowLinkSchemes } = await import('./links');
    for (const os of ['web', 'android', 'ios', 'windows', 'macos'] as const) {
      for (const bad of ['javascript:alert(1)', ' JavaScript:x', 'java\tscript:x', 'vbscript:x', 'data:text/html,<script>x</script>', 'file:///etc/passwd', 'C:\\Windows\\calc.exe', 'c:/x.exe', '\\\\server\\share\\x.exe', '', undefined])
        assert.equal(linkOf(bad as any, os), '', `${os} ${bad}`);
      assert.equal(linkOf('https://example.com/a', os), 'https://example.com/a');
      assert.equal(linkOf('mailto:a@example.com', os), 'mailto:a@example.com');
      assert.equal(linkOf('//example.com/a', os), 'https://example.com/a');
    }
    assert.equal(linkOf('/about', 'web'), '/about');
    assert.equal(linkOf('#part', 'web'), '#part');
    assert.equal(linkOf('/about', 'windows'), '', 'a path is a file of the computer there');
    assert.equal(linkOf('weixin://dl/scan', 'android'), 'weixin://dl/scan');
    assert.equal(linkOf('weixin://dl/scan', 'windows'), '');
    assert.equal(linkOf('ms-msdt:/id x', 'windows'), '');
    assert.equal(linkOf('itms-services://?action=download-manifest', 'ios', true), '', 'from content');
    assert.equal(linkOf('tel:123', 'ios', true), 'tel:123');
    assert.equal(linkOf('/about', 'web', true), '/about');
    assert.equal(linkOf('smb://host/share', 'macos'), '');
    allowLinkSchemes('myapp:');
    assert.equal(linkOf('myapp://open', 'windows'), 'myapp://open');
  });

  it('openURL opens what linkOf lets through only', async () => {
    const calls: any[] = [];
    const before = services();
    installServices({ ...before, call: async (...a: any[]) => void calls.push(a) });
    const { openURL, canOpenURL } = await import('./index');
    assert.equal(await openURL('javascript:alert(1)'), false);
    assert.equal(await openURL('https://example.com'), true);
    assert.equal(await canOpenURL('data:text/html,x'), false);
    assert.deepEqual(calls, [['link.open', 'https://example.com']]);
    installServices(before);
  });
});
