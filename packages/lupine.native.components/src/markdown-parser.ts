// Markdown and a small part of HTML -> blocks.

export interface Mark {
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  underline?: boolean;
  code?: boolean;
  /** sub, sup, small (HTML): a smaller text */
  small?: boolean;
  link?: string;
}
/** a picture in a text (HTML <img>, Markdown ![alt](src)); width: pixels or a percent ('50%') */
export interface Picture {
  src: string;
  alt: string;
  width?: number | string;
}
export interface Span extends Mark {
  text: string;
  /** a picture in the line instead of a text (text: '') */
  image?: Picture;
}
export type Block =
  | { type: 'heading'; level: number; spans: Span[] }
  | { type: 'paragraph'; spans: Span[] }
  | { type: 'code'; text: string; language: string }
  | { type: 'quote'; blocks: Block[] }
  | { type: 'list'; start: number | null; items: { blocks: Block[]; checked?: boolean }[] }
  | { type: 'image'; src: string; alt: string; width?: number | string; link?: string }
  // head: the first row is a heading (Markdown; HTML with <th>)
  | { type: 'table'; align: ('left' | 'center' | 'right')[]; rows: Span[][][]; head?: boolean }
  | { type: 'rule' };

const entities: { [name: string]: string } = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', middot: '·', laquo: '«', raquo: '»', times: '×', deg: '°', euro: '€' };
export const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e: string) => (e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (entities[e] ?? all)));

const sameMark = (a: Span, b: Span) =>
  !a.image && !b.image && a.bold === b.bold && a.italic === b.italic && a.strike === b.strike && a.underline === b.underline && a.code === b.code && a.small === b.small && a.link === b.link;
const push = (list: Span[], text: string, mark: Mark) => {
  if (!text) return;
  const span = { ...mark, text };
  const last = list[list.length - 1];
  if (last && sameMark(last, span)) last.text += text;
  else list.push(span);
};

const attrsOf = (s: string) => {
  const out: { [name: string]: string } = {};
  for (const a of s.matchAll(/([\w:-]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g)) out[a[1].toLowerCase()] = decode((a[2] || '').replace(/^["']|["']$/g, ''));
  return out;
};
// width="200", "200px", "50%"; nothing else
const widthOf = (v?: string): number | string | undefined => {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(px|%)?\s*$/.exec(v || '');
  return !m ? undefined : m[2] === '%' ? `${m[1]}%` : Number(m[1]);
};
const picture = (src: string, alt: string, width?: number | string): Picture => ({ src, alt, ...(width !== undefined ? { width } : null) });
const pushImage = (list: Span[], image: Picture, mark: Mark) => list.push({ ...mark, text: '', image });

// the marks of HTML tags in a text
const marks: { [name: string]: Mark } = {
  b: { bold: true }, strong: { bold: true }, i: { italic: true }, em: { italic: true }, u: { underline: true }, ins: { underline: true }, s: { strike: true }, del: { strike: true }, strike: { strike: true },
  code: { code: true }, kbd: { code: true }, sub: { small: true }, sup: { small: true }, small: { small: true },
};

// ---- Markdown: inside of a line

// an escape, code, an image or a link, an address, or emphasis with something inside
const inlineRe =
  /\\([!-/:-@[-`{-~])|(`+)([\s\S]*?[^`])\2(?!`)|!\[([^\]]*)\]\(\s*<?([^\s)>]*)>?(?:\s+["'(][^)]*)?\)|\[((?:\[[^\]]*\]|[^\[\]])*)\]\(\s*<?([^\s)>]*)>?(?:\s+["'][^"']*["'])?\s*\)|<((?:https?:\/\/|mailto:)[^>\s]+)>|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])|(\*\*\*|___)(?=\S)([\s\S]*?\S)\10|(\*\*|__)(?=\S)([\s\S]*?\S)\12|~~(?=\S)([\s\S]*?\S)~~|(?<![\w*])([*_])(?=[^\s*_])([\s\S]*?[^\s*_])\15(?![\w*])|<(\/?)(b|strong|i|em|u|ins|s|del|strike|code|kbd|sub|sup|small|span|a|img)\b((?:"[^"]*"|'[^']*'|[^'">])*)>|<br\s*\/?>/gi;

export const inline = (text: string, mark: Mark = {}, out: Span[] = []): Span[] => {
  let at = 0;
  // the HTML tags that are open: what was marked before each
  let now = mark;
  const open: { name: string; before: Mark }[] = [];
  for (const m of text.matchAll(inlineRe)) {
    push(out, decode(text.slice(at, m.index)), now);
    at = m.index! + m[0].length;
    if (m[1]) push(out, m[1], now);
    else if (m[2]) push(out, m[3].replace(/\n/g, ' ').replace(/^ (.+) $/, '$1'), { ...now, code: true });
    else if (m[5] !== undefined) pushImage(out, picture(m[5], m[4]), now);
    else if (m[7] !== undefined) inline(m[6], { ...now, link: m[7] }, out);
    else if (m[8] || m[9]) push(out, (m[8] || m[9]).replace(/^mailto:/, ''), { ...now, link: m[8] || m[9] });
    else if (m[11]) inline(m[11], { ...now, bold: true, italic: true }, out);
    else if (m[13]) inline(m[13], { ...now, bold: true }, out);
    else if (m[14]) inline(m[14], { ...now, strike: true }, out);
    else if (m[16]) inline(m[16], { ...now, italic: true }, out);
    else if (m[18]) {
      const name = m[18].toLowerCase();
      const attrs = attrsOf(m[19]);
      if (name === 'img') pushImage(out, picture(attrs.src || '', attrs.alt || '', widthOf(attrs.width)), now);
      else if (m[17]) {
        const i = open.map((o) => o.name).lastIndexOf(name);
        if (i >= 0) {
          now = open[i].before;
          open.length = i;
        }
      } else if (!m[19].trimEnd().endsWith('/')) {
        open.push({ name, before: now });
        now = { ...now, ...marks[name], ...(name === 'a' && attrs.href ? { link: attrs.href } : null) };
      }
    } else push(out, '\n', now);
  }
  push(out, decode(text.slice(at)), now);
  return out;
};
/** one picture and nothing else (spaces) */
const onlyPicture = (spans: Span[]): Span | undefined => {
  const pictures = spans.filter((s) => s.image);
  return pictures.length === 1 && spans.every((s) => s.image || !s.text.trim()) ? pictures[0] : undefined;
};
const pictureBlock = (s: Span): Block => ({ type: 'image', ...s.image!, ...(s.link ? { link: s.link } : null) });

// ---- Markdown: blocks

const listRe = /^( {0,3})([-*+]|\d{1,9}[.)])( +|$)/;
// HTML that is a block (until an empty line; pre, script, style, textarea: until it is closed; a comment: until -->)
const htmlBlockRe =
  /^ {0,3}(?:<!--|<\/?(table|thead|tbody|tfoot|tr|td|th|caption|div|p|section|article|aside|nav|header|footer|main|figure|figcaption|details|summary|center|blockquote|ul|ol|li|dl|dt|dd|h[1-6]|hr|pre|script|style|textarea|picture|video|audio|iframe|form)(?=[\s/>]|$))/i;
const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
// lines in a paragraph are joined, two spaces or a backslash at the end break
const joined = (lines: string[]) => lines.map((l, i) => l.trimStart().replace(/(?: {2,}|\\)$/, i < lines.length - 1 ? '\n' : '').replace(/[ \t]+$/, '')).reduce((a, b) => (a.endsWith('\n') ? a + b : a ? `${a} ${b}` : b), '');

export const parseMarkdown = (source: string): Block[] => {
  const lines = source.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
  const out: Block[] = [];
  let i = 0;
  const startsBlock = (l: string) => /^ {0,3}(#{1,6}(\s|$)|>|```|~~~|([-*_])( *\3){2,} *$)/.test(l) || (listRe.test(l) && l.replace(listRe, '').trim() !== '') || htmlBlockRe.test(l);
  while (i < lines.length) {
    const l = lines[i];
    let m: RegExpExecArray | null;
    if (!l.trim()) i++;
    else if ((m = /^ {0,3}(`{3,}|~{3,})\s*(\S*)/.exec(l))) {
      const text: string[] = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(m[1]); i++) text.push(lines[i]);
      i++;
      out.push({ type: 'code', text: text.join('\n'), language: m[2] });
    } else if ((m = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/.exec(l))) {
      out.push({ type: 'heading', level: m[1].length, spans: inline(m[2] || '') });
      i++;
    } else if (/^ {0,3}([-*_])( *\1){2,} *$/.test(l)) {
      out.push({ type: 'rule' });
      i++;
    } else if (/^ {0,3}>/.test(l)) {
      const inner: string[] = [];
      // a paragraph in a quote may go on without >
      for (; i < lines.length && (/^ {0,3}>/.test(lines[i]) || (lines[i].trim() && !startsBlock(lines[i]) && inner[inner.length - 1]?.trim())); i++) inner.push(lines[i].replace(/^ {0,3}> ?/, ''));
      out.push({ type: 'quote', blocks: parseMarkdown(inner.join('\n')) });
    } else if ((m = htmlBlockRe.exec(l))) {
      const text: string[] = [];
      const name = (m[1] || '').toLowerCase();
      const until = !m[1] ? /-->/ : /^(pre|script|style|textarea)$/.test(name) ? new RegExp(`</${name}\\s*>`, 'i') : null;
      for (; i < lines.length && (until ? !text.some((x) => until.test(x)) : lines[i].trim()); i++) text.push(lines[i]);
      if (m[1]) out.push(...parseHtml(text.join('\n')));
    } else if (listRe.test(l)) {
      i = list(lines, i, out);
    } else if (/^ {4}/.test(l)) {
      const text: string[] = [];
      for (; i < lines.length && (/^ {4}/.test(lines[i]) || !lines[i].trim()); i++) text.push(lines[i].slice(4));
      out.push({ type: 'code', text: text.join('\n').trimEnd(), language: '' });
    } else if (l.includes('|') && /^ *\|?( *:?-+:? *\|)+ *(:?-+:? *)?$/.test(lines[i + 1] || '')) {
      const align = cells(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : 'left') as 'left');
      const rows = [cells(l)];
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) rows.push(cells(lines[i]));
      out.push({ type: 'table', align, rows: rows.map((r) => align.map((_, c) => inline(r[c] || ''))), head: true });
    } else {
      const text = [l];
      let setext = 0;
      for (i++; i < lines.length && lines[i].trim() && !setext; i++) {
        if (/^ {0,3}(=+|-+) *$/.test(lines[i])) setext = lines[i].trim()[0] === '=' ? 1 : 2;
        else if (startsBlock(lines[i])) break;
        else text.push(lines[i]);
      }
      const spans = inline(joined(text));
      const one = onlyPicture(spans);
      if (setext) out.push({ type: 'heading', level: setext, spans });
      else if (one) out.push(pictureBlock(one));
      else out.push({ type: 'paragraph', spans });
    }
  }
  return out;
};

const list = (lines: string[], i: number, out: Block[]): number => {
  const first = listRe.exec(lines[i])!;
  const ordered = /\d/.test(first[2]);
  const kind = first[2].slice(-1);
  const items: { blocks: Block[]; checked?: boolean }[] = [];
  for (let m: RegExpExecArray | null; i < lines.length && (m = listRe.exec(lines[i])) && m[2].slice(-1) === kind; ) {
    const indent = m[0].length - (m[3].length > 4 ? m[3].length - 1 : 0);
    const inner = [lines[i].slice(m[0].length)];
    for (i++; i < lines.length; i++) {
      const l = lines[i];
      if (!l.trim()) {
        // an empty line ends the item, unless what follows is inside of it
        if (!/^ /.test(lines[i + 1] || '') || (lines[i + 1].match(/^ */)![0].length < indent)) break;
        inner.push('');
      } else if (l.match(/^ */)![0].length >= Math.min(indent, 2) && l.startsWith(' ')) inner.push(l.slice(Math.min(indent, l.match(/^ */)![0].length)));
      else if (listRe.test(l) || /^ {0,3}(#{1,6}\s|>|```|~~~)/.test(l)) break;
      else inner.push(l);
    }
    const task = /^\[([ xX])\]\s+/.exec(inner[0]);
    if (task) inner[0] = inner[0].slice(task[0].length);
    items.push({ blocks: parseMarkdown(inner.join('\n')), ...(task ? { checked: task[1] !== ' ' } : null) });
    while (i < lines.length && !lines[i].trim() && listRe.test(lines[i + 1] || '')) i++;
  }
  out.push({ type: 'list', start: ordered ? Number(first[2].slice(0, -1)) : null, items });
  return i;
};

// ---- HTML

interface Element {
  name: string;
  attrs: { [name: string]: string };
  children: (Element | string)[];
}
const voids = new Set(['br', 'img', 'hr', 'input', 'meta', 'link', 'wbr']);
const closedBy: { [name: string]: string[] } = { li: ['li'], p: ['p'], tr: ['tr', 'td', 'th'], td: ['td', 'th'], th: ['td', 'th'] };

const parseTags = (html: string): Element => {
  const root: Element = { name: '', attrs: {}, children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<(script|style|head|title)\b[\s\S]*?<\/\1\s*>|<[!?][^>]*>|<(\/?)([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+|<)/gi;
  for (const m of html.matchAll(re)) {
    const top = () => stack[stack.length - 1];
    if (m[5] !== undefined) top().children.push(decode(m[5]));
    else if (m[3]) {
      const name = m[3].toLowerCase();
      if (m[2]) {
        const at = stack.map((e) => e.name).lastIndexOf(name);
        if (at > 0) stack.length = at;
        continue;
      }
      while (closedBy[name]?.includes(top().name)) stack.pop();
      const el: Element = { name, attrs: {}, children: [] };
      el.attrs = attrsOf(m[4]);
      top().children.push(el);
      if (!voids.has(name) && !m[4].endsWith('/')) stack.push(el);
    }
  }
  return root;
};

// a picture is in the line (a row of pictures; a picture alone is a block)
const blocks = new Set(['p', 'div', 'section', 'article', 'aside', 'nav', 'main', 'header', 'footer', 'body', 'html', 'figure', 'figcaption', 'details', 'summary', 'center', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre', 'hr', 'table', 'thead', 'tbody', 'tr']);
const content = (e: Element | string): string => (typeof e === 'string' ? e : e.name === 'br' ? '\n' : e.children.map(content).join(''));
const all = (e: Element, name: string): Element[] => e.children.flatMap((c) => (typeof c === 'string' ? [] : c.name === name ? [c] : all(c, name)));

const spansOf = (children: (Element | string)[], mark: Mark, out: Span[]) => {
  for (const c of children) {
    if (typeof c === 'string') push(out, c.replace(/[ \t\r\n]+/g, ' '), mark);
    else if (c.name === 'br') push(out, '\n', mark);
    else if (c.name === 'img') pushImage(out, picture(c.attrs.src || '', c.attrs.alt || '', widthOf(c.attrs.width)), mark);
    else spansOf(c.children, { ...mark, ...marks[c.name], ...(c.name === 'a' && c.attrs.href ? { link: c.attrs.href } : null) }, out);
  }
  return out;
};
const trimmed = (spans: Span[]): Span[] => {
  const list = spans.map((s) => ({ ...s }));
  // one space between words, none around a line break and at the ends
  list.forEach((s, i) => {
    const before = list[i - 1]?.text ?? '';
    if (i === 0 || /\s$/.test(before)) s.text = s.text.replace(/^ +/, '');
    s.text = s.text.replace(/ *\n */g, '\n');
    if (s.text.startsWith('\n') && i) list[i - 1].text = before.replace(/ +$/, '');
  });
  const last = list[list.length - 1];
  if (last) last.text = last.text.trimEnd();
  return list.filter((s) => s.text || s.image);
};

const toBlocks = (children: (Element | string)[]): Block[] => {
  const out: Block[] = [];
  let run: (Element | string)[] = [];
  const flush = () => {
    const spans = trimmed(spansOf(run, {}, []));
    const one = onlyPicture(spans);
    if (one) out.push(pictureBlock(one));
    else if (spans.length) out.push({ type: 'paragraph', spans });
    run = [];
  };
  const hasBlock = (e: Element): boolean => e.children.some((c) => typeof c !== 'string' && (blocks.has(c.name) || hasBlock(c)));
  for (const c of children) {
    if (typeof c === 'string' || (!blocks.has(c.name) && !hasBlock(c))) {
      run.push(c);
      continue;
    }
    flush();
    if (/^h[1-6]$/.test(c.name)) out.push({ type: 'heading', level: Number(c.name[1]), spans: trimmed(spansOf(c.children, {}, [])) });
    else if (c.name === 'hr') out.push({ type: 'rule' });
    else if (c.name === 'pre') out.push({ type: 'code', text: content(c).replace(/^\n/, '').trimEnd(), language: (/language-(\w+)/.exec(all(c, 'code')[0]?.attrs.class || '') || [])[1] || '' });
    else if (c.name === 'blockquote') out.push({ type: 'quote', blocks: toBlocks(c.children) });
    else if (c.name === 'ul' || c.name === 'ol') out.push({ type: 'list', start: c.name === 'ol' ? Number(c.attrs.start || 1) : null, items: c.children.flatMap((li) => (typeof li !== 'string' && li.name === 'li' ? [{ blocks: toBlocks(li.children) }] : [])) });
    else if (c.name === 'table') {
      const trs = all(c, 'tr').map((r) => r.children.filter((x): x is Element => typeof x !== 'string' && (x.name === 'td' || x.name === 'th')));
      const rows = trs.map((r) => r.map((x) => trimmed(spansOf(x.children, {}, []))));
      const width = Math.max(0, ...rows.map((r) => r.length));
      const align = Array.from({ length: width }, (_, i) => (/^(center|right)$/i.test(trs[0]?.[i]?.attrs.align || '') ? trs[0][i].attrs.align.toLowerCase() : 'left') as 'left');
      out.push({ type: 'table', align, rows: rows.map((r) => Array.from({ length: width }, (_, i) => r[i] || [])), head: !!trs[0]?.length && trs[0].every((x) => x.name === 'th') });
    } else out.push(...toBlocks(c.children));
  }
  flush();
  return out;
};

export const parseHtml = (html: string): Block[] => toBlocks(parseTags(html).children);
