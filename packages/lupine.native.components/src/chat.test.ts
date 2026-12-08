import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chatGroups, clockTime, countLines, daysAgo, formatJson, streamChunks, typedNewline } from './chat';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();

describe('chat', () => {
  it('times and days', () => {
    assert.equal(clockTime(at(8, 9, 5)), '09:05');
    assert.equal(daysAgo(at(8, 0, 1), at(8, 23, 59)), 0);
    assert.equal(daysAgo(at(7, 23, 59), at(8, 0, 1)), 1);
    assert.equal(daysAgo(at(1, 12), at(8, 12)), 7);
  });

  it('groups of one sender, days', () => {
    const show = (list: Parameters<typeof chatGroups>[0]) => chatGroups(list).map((g) => `${g.first ? 'F' : '-'}${g.last ? 'L' : '-'}${g.day !== null ? 'D' : ''}`).join(' ');
    const a = { name: 'Ada' };
    const me = { mine: true };
    assert.equal(show([{ ...a, time: at(7, 10) }, { ...a, time: at(7, 10, 2) }, { ...a, time: at(7, 10, 3) }]), 'F-D -- -L');
    // another sender, a long pause, another day
    assert.equal(show([{ ...a, time: at(7, 10) }, { ...me, time: at(7, 10, 1) }, { ...me, time: at(7, 10, 30) }, { ...me, time: at(8, 9) }]), 'FLD FL FL FLD');
    // without times: by the sender; a plain one stands alone
    assert.equal(show([a, a, { ...a, plain: true }, a]), 'F- -L FL FL');
    assert.equal(show([]), '');
  });

  it('streamed Markdown in parts that stay', () => {
    assert.deepEqual(streamChunks('# Title\n\nOne\ntwo\n\n\nThree'), ['# Title', 'One\ntwo', 'Three']);
    assert.deepEqual(streamChunks('a\n\n'), ['a', '']);
    assert.deepEqual(streamChunks(''), ['']);
    // no parts inside code
    assert.deepEqual(streamChunks('```js\nconst a = 1;\n\nconst b = 2;\n```\n\nafter'), ['```js\nconst a = 1;\n\nconst b = 2;\n```', 'after']);
    assert.deepEqual(streamChunks('~~~\n\n```\n\n~~~\n\nx'), ['~~~\n\n```\n\n~~~', 'x']);
    // as the text grows, the parts before the last one don't change
    const text = '# Plan\n\nFirst **bold** words.\n\n- one\n- two\n\n```ts\nlet x = 1;\n\nx++;\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nThe end.';
    let before: string[] = [];
    for (let n = 0; n <= text.length; n++) {
      const now = streamChunks(text.slice(0, n));
      assert.deepEqual(now.slice(0, before.length - 1), before.slice(0, -1), `at ${n}`);
      before = now;
    }
    assert.equal(before.length, 6);
  });

  it('lines of a field', () => {
    const measure = (s: string) => s.length * 10;
    assert.equal(countLines('', 100, measure), 1);
    assert.equal(countLines('a\nb\n', 100, measure), 3);
    assert.equal(countLines('aaaa bbbb', 100, measure), 1);
    assert.equal(countLines('aaaa bbbb cccc', 100, measure), 2);
    assert.equal(countLines('x'.repeat(25), 100, measure), 3);
    assert.equal(countLines('anything', 0, measure), 1);
  });

  it('Enter typed', () => {
    assert.equal(typedNewline('hello', 'hello\n'), 'hello');
    assert.equal(typedNewline('helo', 'he\nlo'), 'helo');
    assert.equal(typedNewline('hello', 'hello!'), null);
    assert.equal(typedNewline('a', 'a\n\n'), null);
    assert.equal(typedNewline('', '\n'), '');
  });

  it('JSON', () => {
    assert.equal(formatJson({ a: 1 }), '{\n  "a": 1\n}');
    assert.equal(formatJson('text'), 'text');
    assert.equal(formatJson(undefined), '');
    const loop: any = {};
    loop.self = loop;
    assert.equal(formatJson(loop), '[object Object]');
  });
});
