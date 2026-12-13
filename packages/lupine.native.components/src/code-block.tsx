// CodeBlock: code with colors (a small tokenizer of its own: js/ts/jsx/tsx, json, css, html/xml, bash, python), line
// numbers, a copy button, horizontal scrolling, a diff (+ and - lines), highlighted lines and a title. tokenize() and
// codeMarks() are the pure part.
import { For, MaybeSignal, ScrollView, Style, Text, TextChild, View, ViewStyle } from 'lupine.native.core';
import { createMemo } from 'lupine.core';
import { withAlpha } from './color';
import { CopyButton } from './controls';
import { FileTypeIcon } from './file-type';
import { theme } from './theme';
import { Str, val } from './ui';

export type TokenType = 'plain' | 'keyword' | 'string' | 'number' | 'comment' | 'function' | 'type' | 'tag' | 'attr' | 'property' | 'operator' | 'punct' | 'variable';
export interface Token {
  type: TokenType;
  text: string;
}

/** the language of a name: ts, tsx, javascript, py, sh, xml … -> js, json, css, html, bash, python; '' for others */
export const codeLanguage = (name = ''): '' | 'js' | 'jsx' | 'json' | 'css' | 'html' | 'bash' | 'python' => {
  const n = name.toLowerCase();
  if (/^(ts|typescript|mts|cts)$/.test(n)) return 'js';
  if (/^(js|javascript|mjs|cjs|jsx|tsx)$/.test(n)) return 'jsx';
  if (/^(json|jsonc|json5)$/.test(n)) return 'json';
  if (/^(css|scss|less)$/.test(n)) return 'css';
  if (/^(html|htm|xml|svg|xhtml|vue)$/.test(n)) return 'html';
  if (/^(bash|sh|shell|zsh|console|shellscript)$/.test(n)) return 'bash';
  if (/^(python|py)$/.test(n)) return 'python';
  return '';
};

const words = (s: string) => new Set(s.split(' '));
const jsKeywords = words(
  'abstract as async await break case catch class const continue debugger declare default delete do else enum export extends false finally for from function get if implements import in instanceof interface keyof let namespace new null of private protected public readonly return satisfies set static super switch this throw true try type typeof undefined var void while with yield',
);
const pyKeywords = words('False None True and as assert async await break case class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return self try while with yield');
const shKeywords = words('if then else elif fi for while until do done case esac in function return local export source alias unset set shift exit break continue select time');

/** a tokenizer: the text from `at` on -> what it begins with (or nothing) */
type Lexer = (code: string, at: number, out: Token[]) => Token | undefined;

const take = (re: RegExp, code: string, at: number): string | undefined => {
  re.lastIndex = at;
  const m = re.exec(code);
  return m && m[0] ? m[0] : undefined;
};
const tok = (type: TokenType, text: string | undefined): Token | undefined => (text === undefined ? undefined : { type, text });
/** the last token that is not white space */
const before = (out: Token[]): Token | undefined => {
  for (let i = out.length - 1; i >= 0; i--) if (out[i].text.trim()) return out[i];
};
/** the next character that is not a space or a tab */
const nextChar = (code: string, at: number) => {
  while (code[at] === ' ' || code[at] === '\t') at++;
  return code[at];
};

const re = {
  space: /\s+/y,
  lineComment: /\/\/[^\n]*/y,
  blockComment: /\/\*[\s\S]*?(?:\*\/|$)/y,
  single: /'(?:\\[\s\S]|[^\\'\n])*'?/y,
  double: /"(?:\\[\s\S]|[^\\"\n])*"?/y,
  template: /`(?:\\[\s\S]|[^\\`])*`?/y,
  number: /(?:0[xXbBoO][\da-fA-F_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?/y,
  ident: /[A-Za-z_$][\w$]*/y,
  operator: /[+\-*/%=&|^!~?:<>]+/y,
  punct: /[{}()[\];,.@#\\]/y,
};

const jsLexer = (jsx: boolean): Lexer => {
  // the tags (<Tag …) that are open: for each, the depth of { } in it
  const tags: number[] = [];
  return (code, at, out) => {
    const c = code[at];
    const inTag = tags.length > 0 && tags[tags.length - 1] === 0;
    if (inTag && (c === '>' || (c === '/' && code[at + 1] === '>'))) {
      tags.pop();
      return { type: 'punct', text: c === '>' ? '>' : '/>' };
    }
    const comment = tok('comment', take(re.lineComment, code, at) ?? take(re.blockComment, code, at));
    if (comment) return comment;
    if (c === '"' || c === "'") return tok('string', take(c === '"' ? re.double : re.single, code, at));
    if (c === '`') return tok('string', take(re.template, code, at));
    if (jsx && c === '<' && /[A-Za-z/>]/.test(code[at + 1] ?? '')) {
      const b = before(out);
      // after a value it is "less than" or a type parameter (Array<string>)
      const value = b && (/^(plain|number|string|type|property|function)$/.test(b.type) || b.text === ')' || b.text === ']');
      if (!value) {
        const text = take(/<\/?[A-Za-z_$][\w$.:-]*|<\/?>?/y, code, at)!;
        const name = /[A-Za-z_$]/.test(text);
        if (name) tags.push(0);
        return { type: name ? 'tag' : 'punct', text };
      }
    }
    if (/\d/.test(c) || (c === '.' && /\d/.test(code[at + 1] ?? ''))) return tok('number', take(re.number, code, at));
    const word = take(re.ident, code, at);
    if (word) {
      if (inTag) return { type: 'attr', text: word };
      const b = before(out);
      const call = nextChar(code, at + word.length) === '(' || !!take(/<[^;(){}=]*>\(/y, code, at + word.length);
      if (b?.text === '.' || b?.text === '?.') return { type: call ? 'function' : 'property', text: word };
      if (jsKeywords.has(word)) return { type: 'keyword', text: word };
      if (b?.text === 'new' && /^[A-Z]/.test(word)) return { type: 'type', text: word };
      if (call || b?.text === 'function') return { type: 'function', text: word };
      if (/^[A-Z]/.test(word)) return { type: 'type', text: word };
      return { type: 'plain', text: word };
    }
    if (tags.length && (c === '{' || c === '}')) tags[tags.length - 1] += c === '{' ? 1 : -1;
    return tok('operator', take(re.operator, code, at)) ?? tok('punct', take(re.punct, code, at));
  };
};

const jsonLexer: Lexer = (code, at) => {
  const c = code[at];
  const comment = tok('comment', take(re.lineComment, code, at) ?? take(re.blockComment, code, at));
  if (comment) return comment;
  if (c === '"' || c === "'") {
    const text = take(c === '"' ? re.double : re.single, code, at)!;
    return { type: take(/\s*:/y, code, at + text.length) ? 'property' : 'string', text };
  }
  if (/[-\d]/.test(c)) {
    const n = take(/-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y, code, at);
    if (n) return { type: 'number', text: n };
  }
  const word = take(re.ident, code, at);
  if (word) return { type: /^(true|false|null)$/.test(word) ? 'keyword' : 'plain', text: word };
  return tok('punct', take(/[{}[\]:,]/y, code, at));
};

const cssLexer = (): Lexer => {
  let depth = 0;
  return (code, at, out) => {
    const c = code[at];
    const comment = tok('comment', take(re.blockComment, code, at) ?? (code[at + 1] === '/' && c === '/' ? take(re.lineComment, code, at) : undefined));
    if (comment) return comment;
    if (c === '"' || c === "'") return tok('string', take(c === '"' ? re.double : re.single, code, at));
    if (c === '{' || c === '}') {
      depth = Math.max(0, depth + (c === '{' ? 1 : -1));
      return { type: 'punct', text: c };
    }
    if (c === '@') return tok('keyword', take(/@[\w-]+/y, code, at));
    if (depth === 0 || nextBrace(code, at)) {
      // a selector
      const sel = take(/[.#][\w-]+|::?[\w-]+|[\w-]+|\*/y, code, at);
      if (sel) return { type: /^[.#]/.test(sel) ? 'type' : sel[0] === ':' ? 'keyword' : 'tag', text: sel };
      return tok('punct', take(/[>+~,()[\]=]/y, code, at));
    }
    if (c === '#') return tok('number', take(/#[\da-fA-F]{3,8}\b/y, code, at));
    if (c === '!') return tok('keyword', take(/!important/y, code, at));
    if (/[-\d.]/.test(c)) {
      const n = take(/-?(?:\d+\.?\d*|\.\d+)(?:%|[a-zA-Z]+)?/y, code, at);
      if (n) return { type: 'number', text: n };
    }
    const word = take(/-?[A-Za-z_][\w-]*/y, code, at);
    if (word) {
      const b = before(out);
      if (nextChar(code, at + word.length) === ':' && (!b || /^[{;]$/.test(b.text) || b.type === 'comment')) return { type: 'property', text: word };
      return { type: code[at + word.length] === '(' ? 'function' : 'plain', text: word };
    }
    return tok('punct', take(/[:;,()]/y, code, at)) ?? tok('operator', take(/[+\-*/=>~]/y, code, at));
  };
};
/** in a block: a nested selector (scss: `&:hover {`) comes before a { on its line */
const nextBrace = (code: string, at: number) => {
  for (let i = at; i < code.length; i++) {
    const c = code[i];
    if (c === '{') return true;
    if (c === ';' || c === '}' || c === '\n') return false;
  }
  return false;
};

const htmlLexer = (): Lexer => {
  let inTag = false;
  return (code, at) => {
    const c = code[at];
    if (code.startsWith('<!--', at)) return tok('comment', take(/<!--[\s\S]*?(?:-->|$)/y, code, at));
    if (!inTag) {
      if (c === '<') {
        if (code[at + 1] === '!' || code[at + 1] === '?') return tok('keyword', take(/<[!?][^>]*>?/y, code, at));
        const name = take(/<\/?[A-Za-z][\w:.-]*/y, code, at);
        if (name) {
          inTag = true;
          return { type: 'tag', text: name };
        }
      }
      if (c === '&') return tok('number', take(/&#?\w+;/y, code, at));
      return tok('plain', take(/[^<&]+/y, code, at));
    }
    if (c === '>' || (c === '/' && code[at + 1] === '>') || (c === '?' && code[at + 1] === '>')) {
      inTag = false;
      return { type: 'tag', text: c === '>' ? '>' : c + '>' };
    }
    if (c === '"' || c === "'") return tok('string', take(c === '"' ? /"[^"]*"?/y : /'[^']*'?/y, code, at));
    if (c === '=') return { type: 'operator', text: '=' };
    return tok('attr', take(/[^\s=>/"']+/y, code, at));
  };
};

const bashLexer = (): Lexer => {
  // a command comes next (at the start of a line, after | && ; and the like)
  let command = true;
  return (code, at) => {
    const c = code[at];
    let back = at - 1;
    while (back >= 0 && (code[back] === ' ' || code[back] === '\t')) back--;
    const lineStart = back < 0 || code[back] === '\n';
    if (lineStart && !(back >= 1 && code[back - 1] === '\\')) command = true;
    if (lineStart && c === '$' && code[at + 1] === ' ') return { type: 'punct', text: '$' };
    if (c === '#' && (at === 0 || /\s/.test(code[at - 1]))) return tok('comment', take(/#[^\n]*/y, code, at));
    if (c === "'") return tok('string', take(/'[^']*'?/y, code, at));
    if (c === '"') return tok('string', take(re.double, code, at));
    if (c === '$') {
      const v = take(/\$\{[^}\n]*\}?|\$[A-Za-z_]\w*|\$[@#?$!*\d-]/y, code, at);
      if (v) return { type: 'variable', text: v };
      if (code[at + 1] === '(') {
        command = true;
        return { type: 'punct', text: '$(' };
      }
    }
    if (/[|&;]/.test(c) || (c === '(' && command)) {
      command = true;
      return tok('operator', take(/[|&;]+|\(/y, code, at));
    }
    if (c === '[' && command) {
      command = false;
      return tok('punct', take(/\[\[?/y, code, at));
    }
    if (c === '-' && (at === 0 || /\s/.test(code[at - 1]))) {
      const flag = take(/--?[\w-]+=?/y, code, at);
      if (flag) return { type: 'attr', text: flag };
    }
    const word = take(/[A-Za-z_][\w.\-/]*/y, code, at) ?? (command ? take(/[./~][\w.\-/]*/y, code, at) : undefined);
    if (word) {
      if (shKeywords.has(word)) {
        command = !/^(in|function)$/.test(word);
        return { type: 'keyword', text: word };
      }
      if (/^[A-Za-z_]\w*$/.test(word) && code[at + word.length] === '=') return { type: 'variable', text: word };
      // the value of NAME=value: a command may still come
      if (code[at - 1] === '=') return { type: 'plain', text: word };
      const was = command;
      command = false;
      return { type: was ? 'function' : 'plain', text: word };
    }
    if (/\d/.test(c)) {
      const n = take(/\d+\b/y, code, at);
      if (n) return { type: 'number', text: n };
    }
    return tok('operator', take(/[<>=!]+/y, code, at));
  };
};

const pyLexer: Lexer = (code, at, out) => {
  const c = code[at];
  if (c === '#') return tok('comment', take(/#[^\n]*/y, code, at));
  const str = take(/[rRbBuUfF]{0,2}(?:'''[\s\S]*?(?:'''|$)|"""[\s\S]*?(?:"""|$)|'(?:\\.|[^\\'\n])*'?|"(?:\\.|[^\\"\n])*"?)/y, code, at);
  if (str && /['"]/.test(str)) return { type: 'string', text: str };
  if (c === '@' && (at === 0 || code[at - 1] === '\n' || /^\s*$/.test(code.slice(code.lastIndexOf('\n', at - 1) + 1, at)))) return tok('attr', take(/@[\w.]+/y, code, at));
  if (/\d/.test(c) || (c === '.' && /\d/.test(code[at + 1] ?? ''))) return tok('number', take(/(?:0[xXbBoO][\da-fA-F_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d+)?)j?/y, code, at));
  const word = take(/[A-Za-z_]\w*/y, code, at);
  if (word) {
    const b = before(out);
    if (b?.text === 'def') return { type: 'function', text: word };
    if (b?.text === 'class') return { type: 'type', text: word };
    if (pyKeywords.has(word)) return { type: 'keyword', text: word };
    if (b?.text === '.') return { type: nextChar(code, at + word.length) === '(' ? 'function' : 'property', text: word };
    if (nextChar(code, at + word.length) === '(') return { type: 'function', text: word };
    if (/^[A-Z][a-z]/.test(word)) return { type: 'type', text: word };
    return { type: 'plain', text: word };
  }
  return tok('operator', take(/[+\-*/%=&|^!~<>:]+/y, code, at)) ?? tok('punct', take(/[{}()[\];,.]/y, code, at));
};

const lexers: { [language: string]: () => Lexer } = {
  js: () => jsLexer(false),
  jsx: () => jsLexer(true),
  json: () => jsonLexer,
  css: cssLexer,
  html: htmlLexer,
  bash: bashLexer,
  python: () => pyLexer,
};

/** Code -> tokens (together they are the code again). language: a name as after ``` (ts, json, css, html, sh, py …). */
export const tokenize = (code: string, language?: string): Token[] => {
  const make = lexers[codeLanguage(language)];
  if (!make) return code ? [{ type: 'plain', text: code }] : [];
  const lexer = make();
  const out: Token[] = [];
  const push = (t: Token) => {
    const last = out[out.length - 1];
    if (last && last.type === t.type && (t.type === 'plain' || t.type === 'comment' || t.type === 'string')) last.text += t.text;
    else out.push(t);
  };
  for (let at = 0; at < code.length; ) {
    const space = take(re.space, code, at);
    let t = space ? { type: 'plain' as const, text: space } : lexer(code, at, out);
    if (!t || !t.text) t = { type: 'plain', text: code[at] };
    push(t);
    at += t.text.length;
  }
  return out;
};

export type CodeColors = { [type in TokenType]?: string };
const light: CodeColors = {
  keyword: '#a626a4', string: '#3e8a3a', number: '#b0620a', comment: '#8a8c93', function: '#2f6fd8', type: '#a66b00', tag: '#d1383d', attr: '#b0620a', property: '#c2384a', operator: '#0b7fa8', variable: '#c2384a',
};
const dark: CodeColors = {
  keyword: '#cf8ef0', string: '#9fd27f', number: '#e0a56c', comment: '#868b95', function: '#6cb6ff', type: '#ecc67a', tag: '#f07c84', attr: '#e0a56c', property: '#f07c84', operator: '#5fc4d0', variable: '#f07c84',
};
/** the colors of the tokens in the theme now (light or dark) */
export const codeColors = (): CodeColors => (theme().mode === 'dark' ? dark : light);

export interface CodeBlockProps {
  code: Str;
  /** ts, tsx, js, json, css, html, xml, bash, sh, python …; others are shown without colors */
  language?: MaybeSignal<string | undefined>;
  /** numbers in front of the lines */
  lineNumbers?: boolean;
  /** a button that copies the code; default true */
  copy?: boolean;
  fontSize?: number;
  /** other colors for some kinds of tokens */
  colors?: CodeColors;
  /** a diff: lines that start with + are green, with - red */
  diff?: boolean;
  /** these lines (from 1) on a band of color */
  highlightLines?: MaybeSignal<readonly number[]>;
  /** a bar above it: the name of the file (with the icon of its type) or any title */
  title?: Str;
  style?: Style<ViewStyle>;
  testID?: string;
}

/** the lines of a diff and those that are highlighted: [line index from 0, kind] */
export const codeMarks = (code: string, diff = false, highlight: readonly number[] = []): [number, 'add' | 'del' | 'mark'][] => {
  const marked = new Set(highlight);
  const out: [number, 'add' | 'del' | 'mark'][] = [];
  code.split('\n').forEach((line, i) => {
    if (diff && /^\+(?!\+\+ )/.test(line)) out.push([i, 'add']);
    else if (diff && /^-(?!-- )/.test(line)) out.push([i, 'del']);
    else if (marked.has(i + 1)) out.push([i, 'mark']);
  });
  return out;
};

/** Code with colors, scrolling sideways when a line is long: <CodeBlock language='ts' code={source} lineNumbers />. */
export const CodeBlock = (p: CodeBlockProps) => {
  const size = p.fontSize ?? 13;
  const lineHeight = Math.round(size * 1.5);
  const code = createMemo(() => val(p.code).replace(/\n+$/, ''));
  const tokens = createMemo(() => tokenize(code(), val(p.language)));
  const font = { fontFamily: 'monospace', fontSize: size, lineHeight } as const;
  const spans = (): TextChild => {
    const c = { ...codeColors(), ...p.colors };
    const text = theme().c.text;
    return tokens().map((t) => (t.type === 'plain' || t.type === 'punct' ? t.text : <Text style={{ color: c[t.type] ?? text }}>{t.text}</Text>));
  };
  const lines = createMemo(() => code().split('\n').length);
  const copy = p.copy !== false;
  const marks = createMemo(() => codeMarks(code(), p.diff, p.highlightLines === undefined ? [] : val(p.highlightLines)));
  const band = (kind: 'add' | 'del' | 'mark') => {
    const c = theme().c;
    return kind === 'add' ? withAlpha(c.success, 0.16) : kind === 'del' ? withAlpha(c.error, 0.16) : withAlpha(c.warning, 0.18);
  };
  return (
    <View testID={p.testID} style={{ borderRadius: 8, backgroundColor: () => theme().c.hover, overflow: 'hidden', ...p.style }}>
      {p.title !== undefined && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 34, paddingLeft: 10, paddingRight: copy ? 40 : 10, borderBottomWidth: 1, borderBottomColor: () => theme().c.separator }}>
          <FileTypeIcon name={p.title} size={18} label={false} />
          <Text testID={p.testID && `${p.testID}-title`} numberOfLines={1} style={{ flex: 1, fontSize: 13, fontWeight: '500', color: () => theme().c.textSecondary }}>{p.title}</Text>
        </View>
      )}
      <View style={{ flexDirection: 'row' }}>
        <For each={marks}>
          {([i, kind]) => <View testID={p.testID && `${p.testID}-${kind}-${i + 1}`} style={{ position: 'absolute', left: 0, right: 0, top: 12 + i * lineHeight, height: lineHeight, backgroundColor: () => band(kind) }} />}
        </For>
        {p.lineNumbers && (
          <View style={{ paddingVertical: 12, paddingLeft: 10, paddingRight: 8, borderRightWidth: 1, borderRightColor: () => theme().c.separator }}>
            <Text testID={p.testID && `${p.testID}-lines`} style={{ ...font, textAlign: 'right', color: () => theme().c.textTertiary }}>{() => Array.from({ length: lines() }, (_, i) => i + 1).join('\n')}</Text>
          </View>
        )}
        <ScrollView horizontal style={{ flex: 1 }}>
          <View style={{ paddingVertical: 12, paddingLeft: p.lineNumbers ? 10 : 12, paddingRight: copy ? 44 : 12 }}>
            {/* a <Text> inside: the tokens are parts of one text (a function alone would be a plain text) */}
            <Text selectable testID={p.testID && `${p.testID}-code`} style={{ ...font, color: () => theme().c.text }}><Text>{spans}</Text></Text>
          </View>
        </ScrollView>
      </View>
      {copy && (
        <View style={{ position: 'absolute', top: 4, right: 4, borderRadius: 6, backgroundColor: () => theme().c.hover }}>
          <CopyButton testID={p.testID && `${p.testID}-copy`} text={code} size={16} color={() => theme().c.textSecondary} />
        </View>
      )}
    </View>
  );
};
