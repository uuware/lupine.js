// A small expression language for pages and flows, parsed here (no eval, no Function): literals, paths into the data
// (item.title, news[0].price, params.id), + - * / %, comparisons, && || !, a ? b : c, and the functions of FUNCTIONS
// only. A path never reaches __proto__, constructor or prototype. Strings in pages may hold {{ expression }} parts.

type Node =
  | { k: 'lit'; v: unknown }
  | { k: 'path'; parts: (string | Node)[] }
  | { k: 'un'; op: string; a: Node }
  | { k: 'bin'; op: string; a: Node; b: Node }
  | { k: 'cond'; c: Node; a: Node; b: Node }
  | { k: 'call'; name: string; args: Node[] }
  | { k: 'list'; items: Node[] }
  | { k: 'obj'; keys: string[]; values: Node[] }
  | { k: 'member'; o: Node; key: string | Node };

type Tok = { t: 'num' | 'str' | 'id' | 'op' | 'end'; v: string; at: number };

export class ExprError extends Error {}

const OPS = ['===', '!==', '==', '!=', '<=', '>=', '&&', '||', '??', '<', '>', '+', '-', '*', '/', '%', '!', '?', ':', '(', ')', '[', ']', '{', '}', ',', '.'];

const tokenize = (src: string): Tok[] => {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      const m = /^[0-9]*\.?[0-9]+([eE][-+]?[0-9]+)?/.exec(src.slice(i))!;
      out.push({ t: 'num', v: m[0], at: i });
      i += m[0].length;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let s = '';
      while (j < src.length && src[j] !== c) {
        if (src[j] === '\\' && j + 1 < src.length) {
          const n = src[j + 1];
          s += n === 'n' ? '\n' : n === 't' ? '\t' : n;
          j += 2;
        } else s += src[j++];
      }
      if (j >= src.length) throw new ExprError(`unclosed string at ${i}`);
      out.push({ t: 'str', v: s, at: i });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_$À-￿]/.test(c)) {
      const m = /^[A-Za-z_$À-￿][A-Za-z0-9_$À-￿]*/.exec(src.slice(i))!;
      out.push({ t: 'id', v: m[0], at: i });
      i += m[0].length;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new ExprError(`unexpected '${c}' at ${i}`);
    out.push({ t: 'op', v: op, at: i });
    i += op.length;
  }
  out.push({ t: 'end', v: '', at: src.length });
  return out;
};

const BIN: { [op: string]: number } = { '??': 1, '||': 2, '&&': 3, '==': 4, '!=': 4, '===': 4, '!==': 4, '<': 5, '>': 5, '<=': 5, '>=': 5, '+': 6, '-': 6, '*': 7, '/': 7, '%': 7 };

const parse = (src: string): Node => {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  const expect = (v: string) => {
    const t = next();
    if (t.v !== v || (t.t !== 'op' && t.t !== 'id')) throw new ExprError(`expected '${v}' at ${t.at}`);
  };
  // a value, then .name or [expr] after it: lookup(list, 'id', 3).price, (a ?? b).name, [1, 2][0]
  const primary = (): Node => {
    let n = atom();
    if (n.k === 'path') return n;
    for (;;) {
      if (peek().v === '.' && peek().t === 'op') {
        next();
        const k = next();
        if (k.t !== 'id' && k.t !== 'num') throw new ExprError(`expected a name at ${k.at}`);
        n = { k: 'member', o: n, key: k.v };
      } else if (peek().v === '[' && peek().t === 'op') {
        next();
        n = { k: 'member', o: n, key: expr() };
        expect(']');
      } else return n;
    }
  };
  const atom = (): Node => {
    const t = next();
    if (t.t === 'num') return { k: 'lit', v: Number(t.v) };
    if (t.t === 'str') return { k: 'lit', v: t.v };
    if (t.t === 'op' && t.v === '(') {
      const e = expr();
      expect(')');
      return e;
    }
    if (t.t === 'op' && t.v === '[') {
      const items: Node[] = [];
      if (peek().v !== ']') {
        do items.push(expr());
        while (peek().v === ',' && next());
      }
      expect(']');
      return { k: 'list', items };
    }
    if (t.t === 'op' && t.v === '{') {
      // { id: item.id, 'the name': x, qty } (a name alone: its value of the scope)
      const keys: string[] = [];
      const values: Node[] = [];
      if (peek().v !== '}') {
        do {
          if (peek().v === '}') break;
          const k = next();
          if (k.t !== 'id' && k.t !== 'str' && k.t !== 'num') throw new ExprError(`expected a name at ${k.at}`);
          if (BLOCKED.has(k.v)) throw new ExprError(`${k.v} is not a name`);
          keys.push(k.v);
          if (peek().v === ':' && peek().t === 'op') {
            next();
            values.push(expr());
          } else if (k.t === 'id') values.push({ k: 'path', parts: [k.v] });
          else throw new ExprError(`expected ':' at ${peek().at}`);
        } while (peek().v === ',' && next());
      }
      expect('}');
      return { k: 'obj', keys, values };
    }
    if (t.t === 'id') {
      if (t.v === 'true') return { k: 'lit', v: true };
      if (t.v === 'false') return { k: 'lit', v: false };
      if (t.v === 'null') return { k: 'lit', v: null };
      if (peek().v === '(') {
        next();
        const args: Node[] = [];
        if (peek().v !== ')') {
          do args.push(expr());
          while (peek().v === ',' && next());
        }
        expect(')');
        if (!Object.prototype.hasOwnProperty.call(FUNCTIONS, t.v)) throw new ExprError(`unknown function ${t.v}()`);
        return { k: 'call', name: t.v, args };
      }
      const parts: (string | Node)[] = [t.v];
      for (;;) {
        if (peek().v === '.' && peek().t === 'op') {
          next();
          const n = next();
          if (n.t !== 'id' && n.t !== 'num') throw new ExprError(`expected a name at ${n.at}`);
          parts.push(n.v);
        } else if (peek().v === '[' && peek().t === 'op') {
          next();
          parts.push(expr());
          expect(']');
        } else break;
      }
      return { k: 'path', parts };
    }
    throw new ExprError(t.t === 'end' ? 'unexpected end' : `unexpected '${t.v}' at ${t.at}`);
  };
  const unary = (): Node => {
    const t = peek();
    if (t.t === 'op' && (t.v === '!' || t.v === '-' || t.v === '+')) {
      next();
      return { k: 'un', op: t.v, a: unary() };
    }
    return primary();
  };
  const binary = (min: number): Node => {
    let a = unary();
    for (;;) {
      const t = peek();
      const prec = t.t === 'op' ? BIN[t.v] : undefined;
      if (prec === undefined || prec < min) return a;
      next();
      a = { k: 'bin', op: t.v, a, b: binary(prec + 1) };
    }
  };
  const expr = (): Node => {
    const c = binary(1);
    if (peek().v === '?' && peek().t === 'op') {
      next();
      const a = expr();
      expect(':');
      const b = expr();
      return { k: 'cond', c, a, b };
    }
    return c;
  };
  const e = expr();
  if (peek().t !== 'end') throw new ExprError(`unexpected '${peek().v}' at ${peek().at}`);
  return e;
};

const BLOCKED = new Set(['__proto__', 'prototype', 'constructor']);
/** a property of data: own properties (and list lengths) only */
export const getProp = (o: unknown, key: string | number): unknown => {
  if (o === null || o === undefined) return undefined;
  const k = String(key);
  if (BLOCKED.has(k)) return undefined;
  if (Array.isArray(o) || typeof o === 'string') {
    if (k === 'length') return o.length;
    return Object.prototype.hasOwnProperty.call(o, k) ? (o as any)[k] : undefined;
  }
  if (typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k)) return (o as any)[k];
  return undefined;
};

/** 'news[0].title' → the value in scope */
export const getPath = (scope: unknown, path: string): unknown => {
  const parts = path.replace(/\[(\w+)\]/g, '.$1').split('.').filter(Boolean);
  let v: unknown = scope;
  for (const part of parts) v = getProp(v, part);
  return v;
};

const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);
const str = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
/**
 * a Markdown text as plain text (a description of a page, a feed): blocks of code, pictures and tags away, the text of
 * links, the marks of titles, lists, quotes, bold and code away; at most n characters (n > 0: … at the end)
 */
export const plainText = (v: unknown, n = 0) => {
  let s = str(v)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/^\s*([-*_]\s*){3,}$/gm, ' ')
    .replace(/(\*\*|__|~~)(.+?)\1/g, '$2')
    .replace(/(^|[^\w*])\*(\S(?:.*?\S)?)\*(?!\w)/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (n > 0 && s.length > n) s = `${s.slice(0, n - 1).trimEnd()}…`;
  return s;
};
const pad = (n: number) => String(n).padStart(2, '0');
const toDate = (v: unknown) => (v instanceof Date ? v : typeof v === 'number' ? new Date(v) : new Date(String(v)));
/** a day (2026-12-15, 2026-12, or a date and time: its local day), at 0:00 UTC so that adding days never meets a clock change */
const day = (v: unknown): Date | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(s);
  if (m) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, m[3] ? +m[3] : 1));
    return d.getUTCMonth() === +m[2] - 1 ? d : null;
  }
  if (v === undefined || v === null || v === '') return null;
  const t = toDate(v);
  return Number.isNaN(t.getTime()) ? null : new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()));
};
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** formats a date: YYYY MM DD HH mm ss (date('2026-12-15', 'YYYY/MM/DD')) */
export const formatDate = (v: unknown, fmt = 'YYYY-MM-DD') => {
  const d = toDate(v);
  if (Number.isNaN(d.getTime())) return '';
  return fmt
    .replace(/YYYY/g, String(d.getFullYear()))
    .replace(/MM/g, pad(d.getMonth() + 1))
    .replace(/DD/g, pad(d.getDate()))
    .replace(/HH/g, pad(d.getHours()))
    .replace(/mm/g, pad(d.getMinutes()))
    .replace(/ss/g, pad(d.getSeconds()));
};

/** the functions an expression may call; nothing else */
export const FUNCTIONS: { [name: string]: (...a: any[]) => unknown } = {
  len: (v) => (Array.isArray(v) || typeof v === 'string' ? v.length : isObj(v) ? Object.keys(v).length : 0),
  upper: (v) => str(v).toUpperCase(),
  lower: (v) => str(v).toLowerCase(),
  trim: (v) => str(v).trim(),
  concat: (...a) => a.map(str).join(''),
  join: (list, sep = ', ') => (Array.isArray(list) ? list.map(str).join(str(sep)) : str(list)),
  split: (v, sep = ',') => str(v).split(str(sep)),
  slice: (v, a, b) => (Array.isArray(v) ? v.slice(num(a), b === undefined ? undefined : num(b)) : str(v).slice(num(a), b === undefined ? undefined : num(b))),
  replace: (v, a, b) => str(v).split(str(a)).join(str(b)),
  contains: (v, x) => (Array.isArray(v) ? v.includes(x) : str(v).includes(str(x))),
  startsWith: (v, x) => str(v).startsWith(str(x)),
  endsWith: (v, x) => str(v).endsWith(str(x)),
  number: (v) => num(v),
  string: (v) => str(v),
  boolean: (v) => !!v,
  round: (v, d = 0) => Math.round(num(v) * 10 ** num(d)) / 10 ** num(d),
  floor: (v) => Math.floor(num(v)),
  ceil: (v) => Math.ceil(num(v)),
  abs: (v) => Math.abs(num(v)),
  min: (...a) => Math.min(...(a.length === 1 && Array.isArray(a[0]) ? a[0] : a).map(num)),
  max: (...a) => Math.max(...(a.length === 1 && Array.isArray(a[0]) ? a[0] : a).map(num)),
  sum: (list, key) => (Array.isArray(list) ? list.reduce((s, x) => s + num(key === undefined ? x : getProp(x, key)), 0) : 0),
  fixed: (v, d = 2) => num(v).toFixed(Math.max(0, Math.min(10, num(d)))),
  money: (v, sign = '¥', d = 2) => `${str(sign)}${num(v).toFixed(Math.max(0, Math.min(4, num(d))))}`,
  date: (v, fmt) => formatDate(v, fmt === undefined ? undefined : str(fmt)),
  now: () => new Date().toISOString(),
  /** the day (YYYY-MM-DD) where it runs: the server's for a flow (a counter of each day: order-{{today()}}) */
  today: () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },
  /** the day n days later (earlier when n < 0): addDays(today(), 7), addDays(input.from, -1) */
  addDays: (v, n) => {
    const d = day(v);
    if (!d) return '';
    d.setUTCDate(d.getUTCDate() + Math.trunc(num(n)));
    return ymd(d);
  },
  /** the days from a to b (b - a): days(input.from, input.to) */
  days: (a, b) => {
    const x = day(a);
    const y = day(b);
    return x && y ? Math.round((y.getTime() - x.getTime()) / 86400000) : 0;
  },
  /** a time n minutes later (earlier when n < 0): addMinutes(input.start, service.duration) is when it ends */
  addMinutes: (v, n) => {
    const d = toDate(v);
    return Number.isNaN(d.getTime()) ? '' : new Date(d.getTime() + num(n) * 60000).toISOString();
  },
  /** the minutes from a to b (b - a; times): minutes(now(), record.start) >= 120 is two hours before it at least */
  minutes: (a, b) => {
    const x = toDate(a).getTime();
    const y = toDate(b).getTime();
    return Number.isFinite(x) && Number.isFinite(y) ? Math.round((y - x) / 60000) : 0;
  },
  /** the first day of the month of a day, or of 2026-12 (today's month without an argument) */
  monthStart: (v) => {
    const d = day(v === undefined ? FUNCTIONS.today() : v);
    return d ? ymd(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))) : '';
  },
  /** the last day of the month of a day, or of 2026-12 (today's month without an argument) */
  monthEnd: (v) => {
    const d = day(v === undefined ? FUNCTIONS.today() : v);
    return d ? ymd(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))) : '';
  },
  /** a random code of letters and digits (8 by default, 32 at most): the address of an order that only its buyer knows */
  code: (n = 8) => {
    const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
    const len = Math.max(4, Math.min(32, Math.floor(num(n)) || 8));
    const bytes = new Uint8Array(len);
    const c: any = (globalThis as any).crypto;
    if (c?.getRandomValues) c.getRandomValues(bytes);
    else for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
    return Array.from(bytes, (b) => chars[b % chars.length]).join('');
  },
  if: (c, a, b) => (c ? a : b),
  default: (v, d) => (v === undefined || v === null || v === '' ? d : v),
  empty: (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0),
  first: (v) => (Array.isArray(v) ? v[0] : undefined),
  last: (v) => (Array.isArray(v) ? v[v.length - 1] : undefined),
  pluck: (list, key) => (Array.isArray(list) ? list.map((x) => getProp(x, str(key))) : []),
  /** the items whose key is the value (a menu by category: where(products.items, 'category', item.id)) */
  where: (list, key, value) => (Array.isArray(list) ? list.filter((x) => same(getProp(x, str(key)), value)) : []),
  /** the items whose key is not the value (the list without one: without(vars.rows, 'id', input.id)) */
  without: (list, key, value) => (Array.isArray(list) ? list.filter((x) => !same(getProp(x, str(key)), value)) : []),
  /** a new list with the items at the end (append(vars.rows, input)); a list of items is added item by item */
  append: (list, ...items) => [...(Array.isArray(list) ? list : []), ...items.flatMap((x) => (Array.isArray(x) ? x : [x]))],
  /** each value once (unique(pluck(input.rows, 'code'))); with a key: the first item of each value of the key.
   *  A list with no value twice: len(unique(list, 'code')) == len(list) */
  unique: (list, key) => {
    if (!Array.isArray(list)) return [];
    const seen = new Set<string>();
    return list.filter((x) => {
      const v = key === undefined ? x : getProp(x, str(key));
      const k = typeof v === 'object' && v !== null ? JSON.stringify(v) : `${typeof v}:${v}`;
      // a number and the string of it are the same value (as in ==)
      const norm = typeof v === 'number' || (typeof v === 'string' && v !== '' && !Number.isNaN(Number(v))) ? `n:${Number(v)}` : k;
      if (seen.has(norm)) return false;
      seen.add(norm);
      return true;
    });
  },
  keys: (v) => (isObj(v) ? Object.keys(v) : []),
  // with an expression for each item (a text: 'price * qty'), which sees the item's fields, item, index and the rest
  // of the scope; worked out in evaluateNode (EACH)
  map: () => [],
  filter: () => [],
  find: () => undefined,
  sumOf: () => 0,
  countOf: () => 0,
  /** words of a text: Chinese, Japanese characters one by one (with their punctuation), other words by spaces */
  wordCount: (v) => wordCount(str(v)),
  /** stars of a rating: stars(3.6) → '★★★★☆' (rounded), stars(2, 3) → '★★☆' */
  stars: (v, max = 5) => {
    const m = Math.max(1, Math.min(10, Math.round(num(max))));
    const k = Math.max(0, Math.min(m, Math.round(num(v))));
    return '★'.repeat(k) + '☆'.repeat(m - k);
  },
  /** the word for a count: plural(1, 'vote') → 'vote', plural(3, 'vote') → 'votes', plural(2, 'child', 'children') */
  plural: (n, one, many) => (Math.abs(num(n)) === 1 ? str(one) : many === undefined ? `${str(one)}s` : str(many)),
  /** a Markdown text as plain text, at most n characters: plain(record.body, 160) (a description of the page) */
  plain: (v, n) => plainText(v, Math.max(0, Math.round(num(n)))),
  /** a number in short: 950, 1.2k, 34k, 1.5M */
  short: (v) => {
    const n = num(v);
    const a = Math.abs(n);
    const cut = (x: number) => String(Math.round(x * 10) / 10);
    return a >= 1e6 ? `${cut(n / 1e6)}M` : a >= 1e3 ? `${a >= 1e4 ? Math.round(n / 1e3) : cut(n / 1e3)}k` : String(Math.round(n));
  },
  /** an address from a text: a-z, 0-9 and - ('Alice in Wonderland' → 'alice-in-wonderland'; nothing of Chinese) */
  slug: (v, max = 60) =>
    str(v).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, Math.max(1, num(max))).replace(/-+$/, ''),
  /** has Chinese or Japanese characters (a text to indent, to count by characters) */
  cjk: (v) => /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/.test(str(v).slice(0, 2000)),
  /** the lines of a text that have something, without the spaces at their ends (the paragraphs of a chapter) */
  lines: (v) => str(v).split(/\r?\n/).map((l) => l.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '')).filter(Boolean).slice(0, 20000),
  // the text of a value in the language of the page ({ zh, en } → its zh or en); worked out in evaluateNode (it reads lang)
  tr: (v) => trOf(v, undefined),
  sortBy: (list, key, desc) => {
    if (!Array.isArray(list)) return [];
    const k = str(key);
    const out = [...list].sort((a, b) => {
      const x = getProp(a, k) as any;
      const y = getProp(b, k) as any;
      return x === y ? 0 : x === undefined || x === null ? 1 : y === undefined || y === null ? -1 : x < y ? -1 : 1;
    });
    return desc ? out.reverse() : out;
  },
  /** the first item whose key is value (or undefined) */
  lookup: (list, key, value) => (Array.isArray(list) ? list.find((x) => same(getProp(x, str(key)), value)) : undefined),
  range: (a, b) => {
    const from = b === undefined ? 0 : num(a);
    const to = Math.min(from + 1000, b === undefined ? num(a) : num(b));
    return Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
  },
};
/** words of a text: Chinese, Japanese characters one by one (and their punctuation), other words by spaces */
export function wordCount(text: string): number {
  const han = (text.match(/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
  const punct = han ? (text.match(/[\u3001-\u303f\uff01-\uff60\u201c\u201d\u2018\u2019\u2014\u2026\u00b7]/g) || []).length : 0;
  const latin = (text.replace(/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/g, ' ').match(/[A-Za-z0-9]+(?:['\u2019-][A-Za-z0-9]+)*/g) || []).length;
  return han + punct + latin;
}
/** a text in each language ({ zh: '…', en: '…' }) → the one of lang (zh-CN: zh), else the first; anything else as a text */
function trOf(v: unknown, lang: unknown): string {
  if (!isObj(v)) return v === undefined || v === null ? '' : String(v);
  const l = String(lang ?? '').toLowerCase();
  const keys = Object.keys(v);
  const k = keys.find((x) => x.toLowerCase() === l) ?? keys.find((x) => x.toLowerCase() === l.split('-')[0]) ?? keys.find((x) => typeof v[x] === 'string' && v[x] !== '');
  return k === undefined ? '' : String(v[k] ?? '');
}
/** the functions that work out an expression for each item of a list */
const EACH: { [name: string]: (items: unknown[], at: (item: unknown, index: number) => unknown) => unknown } = {
  map: (items, at) => items.map(at),
  filter: (items, at) => items.filter((x, i) => !!at(x, i)),
  find: (items, at) => items.find((x, i) => !!at(x, i)),
  sumOf: (items, at) => items.reduce((s: number, x, i) => s + num(at(x, i)), 0),
  countOf: (items, at) => items.filter((x, i) => !!at(x, i)).length,
};
function isObj(v: unknown): v is { [k: string]: unknown } {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** equal; a number and a string of it too (a field of a form is a string: params.id == 12) */
// null and a value that isn't there are the same (item.price != null: the item has a price); a number and its text too
const same = (a: unknown, b: unknown) =>
  a === b || (a == null && b == null) || (((typeof a === 'number' && typeof b === 'string') || (typeof a === 'string' && typeof b === 'number')) && a !== '' && b !== '' && String(a) === String(b));

const evaluateNode = (n: Node, scope: unknown): unknown => {
  switch (n.k) {
    case 'lit':
      return n.v;
    case 'list':
      return n.items.map((x) => evaluateNode(x, scope));
    case 'member': {
      const o = evaluateNode(n.o, scope);
      return getProp(o, typeof n.key === 'string' ? n.key : (evaluateNode(n.key, scope) as any));
    }
    case 'obj': {
      const out: { [k: string]: unknown } = {};
      n.keys.forEach((k, i) => (out[k] = evaluateNode(n.values[i], scope)));
      return out;
    }
    case 'path': {
      let v: unknown = scope;
      for (const part of n.parts) v = getProp(v, typeof part === 'string' ? part : (evaluateNode(part, scope) as any));
      return v;
    }
    case 'un': {
      const a = evaluateNode(n.a, scope);
      return n.op === '!' ? !a : n.op === '-' ? -num(a) : num(a);
    }
    case 'cond':
      return evaluateNode(n.c, scope) ? evaluateNode(n.a, scope) : evaluateNode(n.b, scope);
    case 'call': {
      const each = EACH[n.name];
      if (each) {
        const list = evaluateNode(n.args[0], scope);
        const src = n.args[1] ? str(evaluateNode(n.args[1], scope)) : 'item';
        const items = Array.isArray(list) ? list.slice(0, 5000) : [];
        // the item's fields first, then item and index, then what is around
        const at = (item: unknown, index: number) => evaluateNode(compile(src), { ...(isObj(scope) ? scope : {}), ...(isObj(item) ? item : {}), item, index });
        return each(items, at);
      }
      if (n.name === 'tr') return trOf(evaluateNode(n.args[0], scope), isObj(scope) ? scope.lang : undefined);
      return FUNCTIONS[n.name](...n.args.map((x) => evaluateNode(x, scope)));
    }
    case 'bin': {
      if (n.op === '&&') return evaluateNode(n.a, scope) && evaluateNode(n.b, scope);
      if (n.op === '||') return evaluateNode(n.a, scope) || evaluateNode(n.b, scope);
      if (n.op === '??') return evaluateNode(n.a, scope) ?? evaluateNode(n.b, scope);
      const a = evaluateNode(n.a, scope) as any;
      const b = evaluateNode(n.b, scope) as any;
      switch (n.op) {
        case '+':
          return typeof a === 'string' || typeof b === 'string' ? str(a) + str(b) : num(a) + num(b);
        case '-':
          return num(a) - num(b);
        case '*':
          return num(a) * num(b);
        case '/':
          return num(b) === 0 ? 0 : num(a) / num(b);
        case '%':
          return num(b) === 0 ? 0 : num(a) % num(b);
        case '==':
        case '===':
          return same(a, b);
        case '!=':
        case '!==':
          return !same(a, b);
        case '<':
          return a < b;
        case '>':
          return a > b;
        case '<=':
          return a <= b;
        case '>=':
          return a >= b;
      }
    }
  }
  return undefined;
};

const cache = new Map<string, Node>();
/** the parsed form of an expression (cached); throws ExprError when it is wrong */
export const compile = (src: string): Node => {
  let n = cache.get(src);
  if (!n) {
    n = parse(src);
    if (cache.size > 2000) cache.clear();
    cache.set(src, n);
  }
  return n;
};

/** the value of an expression in scope; a wrong expression is undefined (check() tells why) */
export const evaluate = (src: string, scope: unknown): unknown => {
  try {
    return evaluateNode(compile(src), scope);
  } catch {
    return undefined;
  }
};

/** null when the expression is right, otherwise what is wrong (the designer shows it) */
export const check = (src: string): string | null => {
  try {
    compile(src);
    return null;
  } catch (e: any) {
    return e instanceof ExprError ? e.message : String(e?.message || e);
  }
};

/** the names an expression reads first (item, news, params …): the designer checks them against the data */
export const roots = (src: string): string[] => {
  const out = new Set<string>();
  const walk = (n: Node) => {
    if (n.k === 'path') {
      if (typeof n.parts[0] === 'string') out.add(n.parts[0]);
      n.parts.forEach((p) => typeof p !== 'string' && walk(p));
    } else if (n.k === 'un') walk(n.a);
    else if (n.k === 'bin') (walk(n.a), walk(n.b));
    else if (n.k === 'cond') (walk(n.c), walk(n.a), walk(n.b));
    else if (n.k === 'call') n.args.forEach(walk);
    else if (n.k === 'list') n.items.forEach(walk);
    else if (n.k === 'obj') n.values.forEach(walk);
    else if (n.k === 'member') (walk(n.o), typeof n.key !== 'string' && walk(n.key));
  };
  try {
    walk(compile(src));
  } catch {
    // nothing
  }
  return [...out];
};

/** 'Hello {{ user.name }}, {{ len(items) }} items' with the values of scope; a text without {{ stays as it is */
export const template = (text: string, scope: unknown): string =>
  text.includes('{{') ? text.replace(/\{\{([\s\S]+?)\}\}/g, (_, src: string) => str(evaluate(src.trim(), scope))) : text;
