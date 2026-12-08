import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { codeLanguage, Token, tokenize } from './code-block';

/** the tokens that are not plain or punctuation, as 'type:text' */
const marked = (tokens: Token[]) => tokens.filter((t) => t.type !== 'plain' && t.type !== 'punct').map((t) => `${t.type}:${t.text}`);
const whole = (code: string, language: string) => assert.equal(tokenize(code, language).map((t) => t.text).join(''), code);

describe('tokenize', () => {
  it('names of languages', () => {
    assert.equal(codeLanguage('TS'), 'js');
    assert.equal(codeLanguage('tsx'), 'jsx');
    assert.equal(codeLanguage('py'), 'python');
    assert.equal(codeLanguage('sh'), 'bash');
    assert.equal(codeLanguage('xml'), 'html');
    assert.equal(codeLanguage('rust'), '');
  });

  it('gives the code back, whatever it is', () => {
    const samples = [
      'const a = `x ${b}` + "un\\"closed',
      '/* never closed',
      '<div class="a"><!-- c --></div',
      '{"a": [1, -2.5e3, true, null], "b": "c"}',
      'a { color: #fff; } @media (max-width: 10px) { .b:hover { margin: 0 auto !important } }',
      'echo "$HOME" | grep -v x && ls -la ~/dir # done\n$ npm i',
      'def f(x):\n    return f"{x}" # c\n@dec\nclass A: """doc\n"""',
      '',
    ];
    for (const code of samples) for (const l of ['ts', 'tsx', 'json', 'css', 'html', 'bash', 'python', 'none']) whole(code, l);
    assert.deepEqual(tokenize('just text', 'rust'), [{ type: 'plain', text: 'just text' }]);
  });

  it('ts', () => {
    assert.deepEqual(marked(tokenize('// note\nconst n: number = 0x1f; let s = \'a\\\'b\'; foo.bar(1.5);', 'ts')), [
      'comment:// note', 'keyword:const', 'operator::', 'operator:=', 'number:0x1f', 'keyword:let', 'operator:=', "string:'a\\'b'", 'function:bar', 'number:1.5',
    ]);
    assert.deepEqual(marked(tokenize('class A extends Base { get x() { return new Map<string, number>(); } }', 'ts')), [
      'keyword:class', 'type:A', 'keyword:extends', 'type:Base', 'keyword:get', 'function:x', 'keyword:return', 'keyword:new', 'type:Map', 'operator:<', 'operator:>',
    ]);
  });

  it('tsx', () => {
    assert.deepEqual(marked(tokenize('const v = <View style={{ a: 1 }} on>{x < y ? <T /> : null}</View>;', 'tsx')), [
      'keyword:const', 'operator:=', 'tag:<View', 'attr:style', 'operator:=', 'operator::', 'number:1', 'attr:on', 'operator:<', 'operator:?', 'tag:<T', 'operator::', 'keyword:null', 'tag:</View',
    ]);
    // a type parameter is no tag
    assert.deepEqual(marked(tokenize('createSignal<number>(0)', 'tsx')), ['function:createSignal', 'operator:<', 'operator:>', 'number:0']);
  });

  it('json', () => {
    assert.deepEqual(marked(tokenize('{ "name": "lupine", "n": -1.5, "ok": true }', 'json')), ['property:"name"', 'string:"lupine"', 'property:"n"', 'number:-1.5', 'property:"ok"', 'keyword:true']);
  });

  it('css', () => {
    assert.deepEqual(marked(tokenize('.card > p:hover { color: #1677ff; margin: 0 4px; }\n@media print { a { b: c } }', 'css')), [
      'type:.card', 'tag:p', 'keyword::hover', 'property:color', 'number:#1677ff', 'property:margin', 'number:0', 'number:4px', 'keyword:@media', 'tag:print', 'tag:a', 'property:b',
    ]);
  });

  it('html', () => {
    assert.deepEqual(marked(tokenize('<!DOCTYPE html>\n<a href="x" hidden>Tom &amp; Jerry</a><!-- c -->', 'html')), [
      'keyword:<!DOCTYPE html>', 'tag:<a', 'attr:href', 'operator:=', 'string:"x"', 'attr:hidden', 'tag:>', 'number:&amp;', 'tag:</a', 'tag:>', 'comment:<!-- c -->',
    ]);
  });

  it('bash', () => {
    assert.deepEqual(marked(tokenize('$ npm i -D lupine # install\nNAME=x echo "$NAME" ${HOME} | grep -v a && cd ..', 'bash')), [
      'function:npm', 'attr:-D', 'comment:# install', 'variable:NAME', 'operator:=', 'function:echo', 'string:"$NAME"', 'variable:${HOME}', 'operator:|', 'function:grep', 'attr:-v', 'operator:&&', 'function:cd',
    ]);
    assert.deepEqual(marked(tokenize('if [ -f a ]; then\n  rm a\nfi', 'sh')), ['keyword:if', 'attr:-f', 'operator:;', 'keyword:then', 'function:rm', 'keyword:fi']);
  });

  it('python', () => {
    assert.deepEqual(marked(tokenize('@cache\ndef area(r: float) -> float:\n    """doc"""\n    return 3.14 * r ** 2  # pi\nclass Circle(Shape): pass', 'py')), [
      'attr:@cache', 'keyword:def', 'function:area', 'operator::', 'operator:->', 'operator::', 'string:"""doc"""', 'keyword:return', 'number:3.14', 'operator:*', 'operator:**', 'number:2', 'comment:# pi',
      'keyword:class', 'type:Circle', 'type:Shape', 'operator::', 'keyword:pass',
    ]);
    assert.deepEqual(marked(tokenize("x = f'{a}' + rb'\\d' if None else print(x)", 'python')), ['operator:=', "string:f'{a}'", 'operator:+', "string:rb'\\d'", 'keyword:if', 'keyword:None', 'keyword:else', 'function:print']);
  });
});
