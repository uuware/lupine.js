import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { describe, it } from 'node:test';
import { setHeadHtml, setMeta, setPageMetaTarget, setTitle } from './page-meta';

describe('setTitle, setMeta', () => {
  it('while the server renders a page: into the store of that request', () => {
    const als = new AsyncLocalStorage<any>();
    (globalThis as any).__SSR_ALS_PROPS__ = als;
    const context: any = {};
    als.run({ requestContext: context }, () => {
      setTitle('A note');
      setMeta('description', 'Says "hi" <b>');
      setMeta('og:title', 'A note');
      setMeta('article:author', 'me');
      setMeta('http-equiv:refresh', '5');
      setMeta('twitter:card', 'summary');
    });
    delete (globalThis as any).__SSR_ALS_PROPS__;
    assert.equal(context.pageTitle, 'A note');
    assert.deepEqual(context.metaData, {
      'name:description': '<meta name="description" content="Says &quot;hi&quot; &lt;b&gt;">',
      'property:og:title': '<meta property="og:title" content="A note">',
      'property:article:author': '<meta property="article:author" content="me">',
      'http-equiv:refresh': '<meta http-equiv="refresh" content="5">',
      'name:twitter:card': '<meta name="twitter:card" content="summary">',
    });
  });
  it('elsewhere: what the platform registered', () => {
    const got: string[] = [];
    setPageMetaTarget({ title: (t) => void got.push(`title ${t}`), meta: (n, c, p) => void got.push(`${p ? 'property' : 'name'} ${n}=${c}`) });
    setTitle('Window');
    setMeta('og:image', '/a.png');
    setMeta('description', undefined);
    assert.deepEqual(got, ['title Window', 'property og:image=/a.png', 'name description=undefined']);
  });
});

describe('setHeadHtml', () => {
  it('while the server renders a page: between its marks, once per key', () => {
    const als = new AsyncLocalStorage<any>();
    (globalThis as any).__SSR_ALS_PROPS__ = als;
    const context: any = {};
    als.run({ requestContext: context }, () => {
      setHeadHtml('site', '<script async src="https://ads.example.com/a.js"></script>');
      setHeadHtml('site', '<meta name="x" content="1">');
      setHeadHtml('other', '<b>');
      setHeadHtml('other', '');
    });
    delete (globalThis as any).__SSR_ALS_PROPS__;
    assert.deepEqual(context.metaData, { 'html:site': '<!--head:site--><meta name="x" content="1"><!--/head:site-->' });
  });
});
