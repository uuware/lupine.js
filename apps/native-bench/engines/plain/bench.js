// plain JS benchmark: each part about the same work on every engine; ms per part
const log = typeof print === 'function' ? print : (s) => console.log('[bench] TEST ' + s);
const now = typeof performance !== 'undefined' && performance.now ? () => performance.now() : Date.now;
const parts = {
  loops() {
    let x = 0;
    for (let i = 0; i < 2e6; i++) { x = (x * 31 + i) | 0; if (x & 1) x ^= i; }
    return x;
  },
  floats() {
    let x = 0.5;
    for (let i = 1; i < 1e6; i++) x = Math.sin(x) + Math.sqrt(i) * 0.5 - x / i;
    return x;
  },
  objects() {
    class V { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } add(o) { return new V(this.x + o.x, this.y + o.y, this.z + o.z); } }
    let v = new V(0, 0, 0); const d = new V(1, 2, 3);
    for (let i = 0; i < 2e5; i++) v = v.add(d);
    return v.z;
  },
  closures() {
    let s = 0;
    const fns = [];
    for (let i = 0; i < 1e5; i++) fns.push(() => i);
    for (const f of fns) s += f();
    return s + [...Array(1e5).keys()].map((a) => a * 2).filter((a) => a % 3).reduce((a, b) => a + b, 0);
  },
  strings() {
    let n = 0;
    for (let i = 0; i < 3e4; i++) { const s = `item ${i} of "list" ${i % 7}`; n += s.split(' ').length + s.replace(/[aeiou]/g, '_').length + s.indexOf('list') + s.toUpperCase().length; }
    let t = ''; for (let i = 0; i < 2e5; i++) t += 'x' + (i & 15);
    return n + t.length;
  },
  json() {
    const a = []; for (let i = 0; i < 5000; i++) a.push({ id: i, name: 'n' + i, tags: ['a', 'b'], pos: { x: i / 3, y: -i } });
    let n = 0; for (let i = 0; i < 4; i++) n += JSON.parse(JSON.stringify(a)).length;
    return n;
  },
  maps() {
    const m = new Map(), s = new Set(); let n = 0;
    for (let i = 0; i < 1e5; i++) { m.set('k' + (i % 5000), i); s.add(i % 777); }
    for (const [, v] of m) n += v;
    return n + s.size;
  },
  typed() {
    const m = new Float32Array(16 * 1000), o = new Float32Array(16);
    for (let i = 0; i < m.length; i++) m[i] = i * 0.001;
    for (let k = 0; k < 1000; k++) for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let t = 0; for (let j = 0; j < 4; j++) t += m[k * 16 + j * 4 + r] * m[((k + 1) % 1000) * 16 + c * 4 + j]; o[c * 4 + r] += t; }
    const u = new Uint8Array(1e6); for (let i = 0; i < u.length; i++) u[i] = i * 7; let x = 0; for (let i = 0; i < u.length; i++) x += u[i];
    return x + o[5];
  },
  signals() {
    let current = null;
    const signal = (v) => { const subs = new Set(); return { get value() { if (current) { subs.add(current); current.deps.add(subs); } return v; }, set value(n) { if (n === v) return; v = n; for (const e of [...subs]) e.run(); } }; };
    const effect = (fn) => { const e = { deps: new Set(), run() { for (const d of e.deps) d.delete(e); e.deps.clear(); const p = current; current = e; try { fn(); } finally { current = p; } } }; e.run(); };
    const list = Array.from({ length: 500 }, (_, i) => signal(i)); let n = 0;
    for (let i = 0; i < 500; i++) effect(() => { n += list[i].value + list[(i + 1) % 500].value; });
    for (let k = 1; k <= 40; k++) for (const s of list) s.value += k;
    return n;
  },
  garbage() {
    // long living tree and short living objects; the longest step is the pause of the collector
    const keep = []; for (let i = 0; i < 1e5; i++) keep.push({ a: i, b: [i], c: { d: i } });
    let worst = 0, n = 0;
    for (let i = 0; i < 400; i++) { const t = now(); const tmp = []; for (let k = 0; k < 500; k++) tmp.push({ k, s: 'x' + k, self: null }); for (const o of tmp) o.self = o; n += tmp.length; worst = Math.max(worst, now() - t); }
    pause = worst;
    return n + keep.length;
  },
};
let pause = 0, sum = 0;
for (const name of Object.keys(parts)) {
  let best = 1e9, r;
  for (let i = 0; i < 5; i++) { const t = now(); r = parts[name](); best = Math.min(best, now() - t); }
  sum += best;
  log(name + ' ' + best.toFixed(1) + (name === 'garbage' ? ' longest step ' + pause.toFixed(1) : '') + ' (' + r + ')');
}
log('all ' + sum.toFixed(1));
