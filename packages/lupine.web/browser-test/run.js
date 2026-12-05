// node browser-test/run.js            needs playwright-core and its browsers.
// PLAYWRIGHT=/path/to/node_modules/playwright-core  BROWSERS=chromium,firefox,webkit
const path = require('path');
const assert = require('assert/strict');
const esbuild = require('esbuild');
const playwright = require(process.env.PLAYWRIGHT || 'playwright-core');

const names = (process.env.BROWSERS || 'chromium,firefox,webkit').split(',');

(async () => {
  const bundle = await esbuild.build({
    entryPoints: [path.join(__dirname, 'page.tsx')],
    bundle: true, write: false, format: 'iife', jsx: 'automatic', jsxImportSource: 'lupine.web', logLevel: 'error',
  });
  const html = `<!doctype html><meta charset="utf-8"><script id="web-env" type="application/json">{}</script>
    <script id="web-setting" type="application/json">{}</script><div class="lupine-root"></div>`;
  let failed = 0;
  for (const name of names) {
    const browser = await playwright[name].launch();
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errors.push(m.text()));
    await page.route('http://lupine.test/**', (r) => r.fulfill({ contentType: 'text/html', body: html + `<script>${bundle.outputFiles[0].text}</script>` }));
    await page.goto('http://lupine.test/');
    await page.waitForSelector('#plain');
    await page.waitForTimeout(50);

    const text = (id) => page.evaluate((i) => document.getElementById(i).textContent, id);
    const run = (fn, arg) => page.evaluate(fn, arg);
    const settle = () => page.waitForTimeout(40);
    const test = async (title, fn) => {
      try {
        await fn();
        console.log(`  ok   ${name}: ${title}`);
      } catch (e) {
        failed++;
        console.log(`  FAIL ${name}: ${title}\n       ${e.message.split('\n').slice(0, 6).join('\n       ')}`);
      }
    };

    await test('initial render', async () => {
      assert.equal(await text('text'), '0');
      assert.equal(await text('mixed'), 'n=0, !');
      assert.equal(await text('child'), 'on:0:0');
      assert.equal(await text('tb'), 'a0b0');
      assert.equal(await text('async'), 'async 0');
      assert.equal(await run(() => document.getElementById('sel').value), '2');
      assert.equal(await run(() => document.getElementById('area').value), 'abc');
      assert.equal(await run(() => document.getElementById('dis').disabled), true);
      assert.equal(await run(() => document.getElementById('check').checked), false);
    });
    await test('createEffect runs once, after mount', async () => {
      assert.deepEqual((await run(() => T.log)).filter((l) => l.startsWith('effect on')), ['effect on 0 mounted']);
    });
    await test('text is updated in place', async () => {
      assert.equal(await run(() => {
        const node = [...document.getElementById('text').childNodes].find((n) => n.nodeType === 3);
        T.setCount(1); T.flush();
        return node.isConnected && node.data;
      }), '1');
    });
    await test('attributes, class with &, style, boolean, sanitized url', async () => {
      await run(() => { T.setColor('blue'); T.setTitle(undefined); T.flush(); });
      const r = await run(() => {
        const $ = (i) => document.getElementById(i);
        return [getComputedStyle($('cls')).color, $('style').style.color, $('style').style.getPropertyValue('--v'),
          $('attr').getAttribute('href'), $('attr').dataset.n, $('attr').hasAttribute('title'),
          $('xss').getAttribute('href'), $('dis').disabled, $('check').checked];
      });
      assert.deepEqual(r, ['rgb(1, 2, 3)', 'blue', '1', '/p/1', '1', false, '#', false, true]);
    });
    await test('event on an element with reactive attributes', async () => {
      await page.click('#dis');
      assert.equal(await text('text'), '2');
      assert.equal(await text('async'), 'async 2');
      assert.equal(await text('plain'), '2');
    });
    await test('conditional text appears and disappears', async () => {
      await run(() => { T.setCount(3); T.flush(); });
      assert.equal(await text('mixed'), 'n=3, many!');
      await run(() => { T.setCount(2); T.flush(); });
      assert.equal(await text('mixed'), 'n=2, !');
    });
    await test('content switch: cleanup, new content, events, neighbours keep focus and text', async () => {
      await page.fill('#other', 'typed');
      await page.focus('#other');
      await page.evaluate(() => document.getElementById('child').click());
      assert.equal(await text('child'), 'on:1:2');
      await run(() => T.setShow(false));
      await settle();
      assert.equal(await text('zone'), 'off');
      assert.equal(await text('wrap'), '');
      const log = await run(() => T.log);
      assert.ok(log.includes('cleanup on 1'), log.join('|'));
      assert.ok(log.includes('wrapper gone') && log.includes('cleanup inner 0'), log.join('|'));
      assert.equal(await run(() => document.activeElement.id + document.activeElement.value), 'othertyped');
      const before = log.length;
      await run(() => { T.setCount(4); T.flush(); });
      assert.equal((await run(() => T.log)).length, before, 'a removed component must not react');
      await run(() => T.setShow(true));
      await settle();
      assert.equal(await text('child'), 'on:0:0');
      await page.evaluate(() => document.getElementById('child').click());
      assert.equal(await text('child'), 'on:1:2');
    });
    await test('fast switching ends in the last state', async () => {
      await run(async () => { for (let i = 0; i < 9; i++) { T.setShow(i % 2 === 1); T.flush(); } });
      await settle();
      assert.equal(await text('zone'), 'off');
    });
    await test('rows inside <table>', async () => {
      await run(() => T.setRows(['x', 'y', 'z']));
      await settle();
      assert.equal(await run(() => document.querySelectorAll('#tb > tr').length), 3);
      await run(() => { T.setCount(7); T.flush(); });
      assert.equal(await text('tb'), 'x7y7z7');
    });
    await test('For: adds, removes, moves; the same item keeps its element', async () => {
      const show = () => run(() => [...document.querySelectorAll('#for li, #for u')].map((e) => e.innerText).join(''));
      const set = async (code) => { await run(`T.setList(${code}); T.flush()`); await settle(); return show(); };
      assert.equal(await show(), 'x0y1');
      await run(() => { T.first = document.querySelector('#for li'); });
      assert.equal(await set('[T.Z, T.Y, T.X]'), 'z0y1x2');
      assert.equal(await run(() => document.querySelectorAll('#for li')[2] === T.first), true);
      assert.equal(await set('[T.X, T.Z]'), 'x0z1');
      assert.equal(await run(() => document.querySelector('#for li') === T.first), true);
      assert.equal(await run(() => T.log.filter((l) => /^ref/.test(l)).join()), 'ref x true,ref y true,ref z true');
      assert.equal(await run(() => T.log.filter((l) => /^row/.test(l)).join()), 'row x in,row y in,row z in,row y gone');
      await run(() => document.querySelectorAll('#for li i')[1].click());
      assert.equal(await run(() => T.log.at(-1)), 'row z clicked');
      assert.equal(await run(() => getComputedStyle(document.querySelectorAll('#for li i')[1]).color), 'rgb(4, 5, 6)');
      assert.match(await text('fortb'), /^x\dz\d$/);
      assert.equal(await set('[]'), 'empty');
      assert.equal(await set('[T.X, T.X]'), 'x0x1');
      await run(() => { T.setList([T.Y]); T.flush(); T.setList([T.Z, T.Y]); T.flush(); T.setList([T.Y, T.X]); T.flush(); });
      await settle();
      assert.equal(await show(), 'y0x1');
    });
    await test('ref as a function: the element in a signal', async () => {
      assert.equal(await text('picked'), 'picked');
      assert.equal(await run(() => document.getElementById('picked').className), 'has');
    });
    await test('a component that returns a component', async () => {
      const r = await run(() => {
        const at = T.nested.length;
        T.setCount(8); T.flush();
        document.getElementById('inBox').click();
        return [T.nested.slice(at).sort(), document.getElementById('box').title,
          document.getElementById('frag').textContent, T.nested.filter((l) => l === 'frag 0').length];
      });
      assert.deepEqual(r, [['box 8', 'box clicked', 'frag 8', 'in box clicked'], 't8', '8', 1]);
    });
    await test('controlled input keeps the caret when the text is rewritten', async () => {
      await run(() => { T.setName('HELLO'); T.flush(); });
      await page.focus('#controlled');
      await run(() => document.getElementById('controlled').setSelectionRange(2, 2));
      await page.keyboard.type('q');
      assert.deepEqual(await run(() => {
        const e = document.getElementById('controlled');
        return [e.value, e.selectionStart, document.getElementById('area').value];
      }), ['HEQLLO', 3, 'HEQLLO']);
    });
    await test('content signal: text, html, vnode, events, order, table, css scope', async () => {
      assert.equal(await text('hv'), '<start>');
      const set = async (code) => { await run(`T.setView(${code}); T.flush()`); await settle(); };
      await set(`T.raw('<u>html</u>')`);
      assert.equal(await run(() => document.querySelector('#hv > u').textContent), 'html');
      await set(`T.bold('x')`);
      assert.equal(await run(() => { document.querySelector('#hv b').click(); return T.log.at(-1); }), 'clicked x');
      assert.match(await run(() => document.querySelector('#hv b').className), /^\S+-hv$/);
      await run(() => { for (const s of ['1', '2', '3']) { T.setView(T.bold(s)); T.flush(); } });
      await settle();
      assert.equal(await text('hv'), '3');
      await run(() => T.setViewRow(T.row('r1')));
      await settle();
      assert.equal(await run(() => document.querySelector('#hvtb > tr > td').textContent), 'r1');
      assert.equal(await run(() => document.querySelectorAll('fragment').length), 0);
    });
    await test('content signal: what is replaced is cleaned up', async () => {
      await run(() => T.setView(T.child()));
      await settle();
      const mounted = await run(() => T.log.filter((l) => l.startsWith('effect hv')).length);
      await run(() => T.setView(''));
      await settle();
      assert.deepEqual([mounted, await run(() => T.log.includes('cleanup hv 0')), await text('hv')], [1, true, '']);
    });
    await test('css: the id of a global style together with own styles', async () => {
      const r = await run(() => {
        const el = document.getElementById('global');
        const own = [...el.classList].find((c) => /^l\w+$/.test(c));
        const i = el.querySelector('i');
        return [el.classList.contains('g9'), el.classList.contains('g9-g'), el.classList.contains(own + '-g'),
          i.className === `g9-own ${own}-own`, getComputedStyle(i).color];
      });
      assert.deepEqual(r, [true, true, true, true, 'rgb(7, 8, 9)']);
      await run(() => { T.setCount(9); T.flush(); });
      assert.equal(await run(() => getComputedStyle(document.querySelector('#global i')).color), 'rgb(7, 8, 9)');
    });
    await test('svg: elements, raw html and attributes in its namespace; html in foreignObject', async () => {
      const r = await run(() => {
        const ns = (i) => document.getElementById(i).namespaceURI.replace(/.*\//, '');
        T.setCount(4); T.flush();
        return [ns('svg'), ns('circle'), ns('rect'), ns('inFo'), document.getElementById('circle').getAttribute('r'), document.getElementById('svg').getAttribute('viewBox')];
      });
      assert.deepEqual(r, ['svg', 'svg', 'svg', 'xhtml', '5', '0 0 10 10']);
    });
    await test('primitives of lupine.native in a page: base css, onPress, signals, html inside, a Handle as ref', async () => {
      const r = await run(() => {
        const q = (id) => document.querySelector(`[data-testid=${id}]`);
        const v = q('natView');
        const cs = getComputedStyle(v);
        const out = [v.className, cs.display, cs.flexDirection, cs.paddingTop, !!document.getElementById('ln-css'), q('natText').textContent, document.getElementById('natB').parentElement === v];
        v.click(); T.flush();
        out.push(q('natText').textContent);
        q('natButton').click(); T.flush();
        out.push(q('natText').textContent, q('natButton').textContent);
        const m = T.natHandle().measure();
        out.push(m.width > 0 && m.height > 0);
        return out;
      });
      assert.deepEqual(r, ['ln ln-view ln-press', 'flex', 'row', '4px', true, 'pressed 0', true, 'pressed 1', 'pressed 11', 'b11', true]);
    });
    await test('ref is set before onMount, cleanup removes the listener', async () => {
      assert.ok((await run(() => T.log)).includes('mounted cleaned true'));
      assert.equal(await run(() => { window.dispatchEvent(new Event('resize')); return T.log.at(-1); }), 'resized');
    });
    await test('HtmlLoad', async () => {
      assert.equal(await text('hl'), 'lazy');
      await run(() => T.loadHook.render('<q>again</q>'));
      await settle();
      assert.equal(await run(() => document.querySelector('#hl > q').textContent), 'again');
    });
    await test('an unmounted page no longer reacts', async () => {
      await run(() => T.clear());
      const before = (await run(() => T.log)).length;
      await run(() => { T.setCount(99); T.flush(); window.dispatchEvent(new Event('resize')); });
      assert.equal((await run(() => T.log)).length, before);
    });
    await test('no page errors or warnings', async () => assert.deepEqual(errors, []));
    await browser.close();
  }
  process.exit(failed ? 1 : 0);
})();
