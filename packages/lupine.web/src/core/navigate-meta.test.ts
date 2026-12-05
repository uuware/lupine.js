import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { isNavigableUrl, refreshPage } from './render';
import { addMetaDataTags, getMetaDataTags } from './bind-meta';

describe('urls to go to and meta tags', () => {
  afterEach(() => {
    delete (globalThis as any).__SSR_ALS_PROPS__;
    delete (globalThis as any).window;
    delete (globalThis as any).document;
  });

  it('isNavigableUrl: paths and http(s), mailto:, tel:, not javascript: or data:', () => {
    for (const ok of ['/a/b?c=1#d', 'page', '?q=1', '#top', 'https://example.com/x', 'HTTP://example.com', '//example.com', 'mailto:a@example.com', 'tel:+64123']) {
      assert.equal(isNavigableUrl(ok), true, ok);
    }
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,<script>x</script>', 'vbscript:x', 'blob:https://example.com/1', 'file:///etc/passwd']) {
      assert.equal(isNavigableUrl(bad), false, bad);
    }
  });

  it('refreshPage refuses a javascript: url', async () => {
    const location = { href: 'https://site.example/now' };
    (globalThis as any).window = { location };
    (globalThis as any).document = { querySelector: () => null };
    const error = console.error;
    console.error = () => {};
    try {
      await refreshPage('javascript:alert(1)');
      assert.equal(location.href, 'https://site.example/now');
      await refreshPage('/next');
      assert.equal(location.href, '/next');
    } finally {
      console.error = error;
    }
  });

  it('addMetaDataTags: name and content are text', () => {
    const store = { requestContext: { metaData: {} as Record<string, string> } };
    (globalThis as any).__SSR_ALS_PROPS__ = { getStore: () => store };
    addMetaDataTags('description', '"><script>alert(1)</script>');
    addMetaDataTags('og:title', 'A & B');
    const html = getMetaDataTags();
    assert.ok(!html.includes('<script>'), html);
    assert.ok(html.includes('<meta name="description" content="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;">'), html);
    assert.ok(html.includes('<meta property="og:title" content="A &amp; B">'), html);
    addMetaDataTags('description', undefined);
    assert.ok(!getMetaDataTags().includes('description'));
  });
});
