import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Base62, camelToHyphens, decodeHtml, deepMerge, encodeHtml, formatBytes, Logger, pathUtils, sanitizeSvgContent, SimpleStorage, uniqueIdGenerator } from './index';

test('pathUtils', () => {
  assert.equal(pathUtils.basename('a/file.txt'), 'file');
  assert.equal(pathUtils.basename('dir.v2/file'), 'file');
  assert.equal(pathUtils.basename('a/.hidden'), '.hidden');
  assert.equal(pathUtils.basename('a/file.tar.gz'), 'file.tar');
  assert.equal(pathUtils.basename('a/file.txt', '.txt'), 'file');
  assert.equal(pathUtils.basename('a/file.txt', '.md'), 'file.txt');
  assert.equal(pathUtils.filename('a/b/file.txt/'), 'file.txt');
  assert.equal(pathUtils.extname('a/file.txt'), '.txt');
  assert.equal(pathUtils.extname('dir.v2/file'), '');
  assert.equal(pathUtils.extname('.hidden'), '');
  assert.equal(pathUtils.join('/a/', '/b'), '/a/b');
  assert.equal(pathUtils.dirname('/a/b/c'), '/a/b');
});

test('formatBytes', () => {
  assert.equal(formatBytes(0), '0 Bytes');
  assert.equal(formatBytes(1023), '1023 Bytes');
  assert.equal(formatBytes(1536), '1.5 KiB');
  assert.equal(formatBytes(0.5), '0.5 Bytes');
  assert.equal(formatBytes(-2048), '-2 KiB');
  assert.match(formatBytes(1e30), / YiB$/);
});

test('Base62', () => {
  for (const n of [0, 61, 62, 123456789, Number.MAX_SAFE_INTEGER]) assert.equal(Base62.fromString(Base62.toString(n)), n);
  assert.throws(() => Base62.toString(1.5));
  assert.throws(() => Base62.toString(-1));
  assert.ok(Number.isNaN(Base62.fromString('a!')));
});

test('deepMerge does not reach Object.prototype', () => {
  const merged = deepMerge({ a: { b: 1 } }, JSON.parse('{"__proto__": {"polluted": 1}, "a": {"c": 2}}'));
  assert.equal(({} as any).polluted, undefined);
  assert.deepEqual(merged, { a: { b: 1, c: 2 } });
});

test('html', () => {
  assert.equal(encodeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(decodeHtml('&lt;b&gt;x&lt;/b&gt; &amp;amp;'), '<b>x</b> &amp;');
  assert.equal(encodeHtml(null), '');
});

test('moved from lupine.web and lupine.api', () => {
  assert.equal(camelToHyphens('backgroundColor'), 'background-color');
  const id = uniqueIdGenerator('t');
  const a = id();
  assert.notEqual(a, id());
  assert.ok(a.startsWith('t'));
  const s = new SimpleStorage(JSON.parse('{"a": "1", "b": "true", "__proto__": {"x": 1}}'));
  assert.equal(s.getInt('a', 0), 1);
  assert.equal(s.getBoolean('b', false), true);
  assert.equal(s.get('toString', 'none'), 'none');
  assert.deepEqual(s.getContent(), { a: '1', b: 'true' });
  // without a browser there is no %c
  const lines: unknown[][] = [];
  const log = console.log;
  console.log = (...a: unknown[]) => lines.push(a);
  try {
    new Logger('n', 'red').log('hello');
  } finally {
    console.log = log;
  }
  assert.equal(lines.length, 1);
  assert.ok(!String(lines[0][0]).includes('%c'));
  assert.ok(String(lines[0][0]).endsWith('[n] hello'));
});

test('sanitizeSvgContent', () => {
  const svg = sanitizeSvgContent('<svg onload="x()"><script>alert(1)</script><a href="javascript:x()"><path d="M0 0"/></a></svg>');
  assert.ok(!/script|onload|javascript/i.test(svg), svg);
  assert.ok(svg.includes('<path d="M0 0"/>'));
});

test('sanitizeSvgContent: written again from what is allowed, no way around it', () => {
  const clean = (s: string) => sanitizeSvgContent(s);
  const noActive = (s: string) => assert.ok(!/<script|<img|<iframe|<foreignobject|\son\w+=|javascript:/i.test(s), s);
  // what is left of a removed tag doesn't join into a new one
  assert.equal(clean('<svg><scr<foreignObject/>ipt>alert(1)</script></svg>'), '<svg>ipt&gt;alert(1)</svg>');
  assert.equal(clean('<svg><scr<script>x</script>ipt>alert(1)</script></svg>'), '<svg>xipt&gt;alert(1)</svg>');
  // an animation that would put javascript: into a link goes, the link stays
  assert.equal(clean('<svg><a><set attributeName="href" to="javascript:alert(1)"/><text>x</text></a></svg>'), '<svg><a><text>x</text></a></svg>');
  assert.equal(clean('<svg><a><animate attributeName="xlink:href" values="javascript:alert(1)"><desc>d</desc></animate>x</a></svg>'), '<svg><a>x</a></svg>');
  // urls: entities, tabs; javascript&colon; goes out as text (&amp;colon;), not as a scheme
  const links = clean('<svg><a href="&#x6a;avascript&#58;alert(1)">a</a><a href="jav&#x09;ascript:alert(1)">b</a><a href="javascript&colon;x">c</a></svg>');
  assert.equal(links, '<svg><a>a</a><a>b</a><a href="javascript&amp;colon;x">c</a></svg>');
  assert.equal(clean('<svg><use href="http://evil/x.svg#a"/><use href="#a"/></svg>'), '<svg><use/><use href="#a"/></svg>');
  assert.equal(
    clean('<svg><image href="data:image/png;base64,AAAA"/><image href="data:image/svg+xml;base64,AAAA"/></svg>'),
    '<svg><image href="data:image/png;base64,AAAA"/><image/></svg>'
  );
  // html in svg, title/desc only text, anything outside the <svg>
  noActive(clean('<p>x</p><svg><img/src=x/onerror=alert(1)><title><img src=x onerror=alert(1)></title></svg><img src=x onerror=1>'));
  assert.equal(clean('<svg><desc><style>*{x:1}</style>hi</desc></svg>'), '<svg><desc>*{x:1}hi</desc></svg>');
  assert.equal(clean('<svg><style></style><img src=x onerror=alert(1)></style></svg>'), '<svg><style></style></svg>');
  // prefixes: svg:script, an xhtml element, editor attributes
  assert.equal(clean('<svg><svg:script>alert(1)</svg:script><q:a xmlns:q="http://www.w3.org/1999/xhtml">x</q:a></svg>'), '<svg>x</svg>');
  assert.equal(
    clean('<svg xmlns:inkscape="i" inkscape:v="1"><use xlink:href="#a"/></svg>'),
    '<svg xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="#a"/></svg>'
  );
  // css: @import, url() of another file (also escaped), expression; url(#id) stays
  const css = clean('<svg><style>@import url(x.css); .a{fill:url(#g);background:url(http://e/x)} .b{background:u\\72l(http://e)}</style></svg>');
  assert.equal(css, '<svg><style> .a{fill:url("#g");background:none} .b{background:none}</style></svg>');
  assert.equal(clean('<svg><rect fill="url(#g)" stroke="url(http://evil)" cursor="url(x),auto"/></svg>'), '<svg><rect fill="url(#g)"/></svg>');
  assert.ok(!/expression\(|behavior:/i.test(clean('<svg><g style="behavior:url(x.htc);width:expression(alert(1))"/></svg>')));
  // doctype entities are not used, text is escaped again
  assert.equal(
    clean('<!DOCTYPE svg [<!ENTITY x "<script>alert(1)</script>">]><svg><text>&x; &amp; &lt;b&gt; a<b</text></svg>'),
    '<svg><text>&amp;x; &amp; &lt;b&gt; a</text></svg>'
  );
  // element names in their svg case, attributes in quotes
  assert.equal(clean('<SVG><CLIPPATH id=c><RECT/></CLIPPATH></SVG>'), '<svg><clipPath id="c"><rect/></clipPath></svg>');
  assert.equal(clean('<svg><a href="https://e.com/?a=1&b=2" onclick = "x()">y</a></svg>'), '<svg><a href="https://e.com/?a=1&amp;b=2">y</a></svg>');
  assert.equal(clean('not an svg'), '');
  // hostile input stays linear
  const t = Date.now();
  clean(`<svg>${'<g>'.repeat(100000)}${'</rect>'.repeat(100000)}<style>a{b:url(${' '.repeat(500000)}</style>${'<!x>'.repeat(100000)}</svg>`);
  assert.ok(Date.now() - t < 3000, `${Date.now() - t} ms`);
});
