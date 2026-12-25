import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { cookieNameOf, readCookies } from './cookie-util';
import { looksLikeFile } from './file-type';
import { parseFormData } from './form-data-parser';

describe('STRICT_HOSTS: the cookies of the sign-ins', () => {
  afterEach(() => delete process.env.STRICT_HOSTS);
  const read = (cookie: string, browser = true) => readCookies({ headers: { cookie, ...(browser && { 'sec-fetch-site': 'same-origin' }) } });

  it('without it nothing changes', () => {
    assert.equal(cookieNameOf('cms_member', { secure: true }), 'cms_member');
    assert.equal(read('cms_member=a').cms_member, 'a');
  });
  it('are __Host- on https, and the plain name of a browser counts no more', () => {
    process.env.STRICT_HOSTS = 'true';
    assert.equal(cookieNameOf('cms_member', { secure: true, path: '/' }), '__Host-cms_member');
    assert.equal(cookieNameOf('cms_member', { secure: false }), 'cms_member', 'http (a development server)');
    assert.equal(cookieNameOf('lang', { secure: true }), 'lang');
    assert.equal(read('cms_member=evil').cms_member, undefined);
    assert.equal(read('cms_member=evil; __Host-cms_member=mine').cms_member, 'mine');
    assert.equal(read('_token=app; lang=en', false)._token, 'app', 'a native app sends its own');
    assert.equal(read('_token=evil; lang=en').lang, 'en');
  });
});

describe('looksLikeFile, checkContent', () => {
  it('goes by the first bytes', () => {
    const png = Buffer.from('\x89PNG\r\n\x1a\n....', 'latin1');
    assert.equal(looksLikeFile('image/png', png), true);
    assert.equal(looksLikeFile('.PNG', png), true);
    assert.equal(looksLikeFile('jpg', png), false);
    assert.equal(looksLikeFile('text/plain', Buffer.from('<html><script>')), false);
    assert.equal(looksLikeFile('application/x-thing', png), undefined);
  });
  it('a page that says it is a picture is refused', async () => {
    const form = (type: string, body: string) => {
      const b = Buffer.from(`--x\r\nContent-Disposition: form-data; name="f"; filename="a.png"\r\nContent-Type: ${type}\r\n\r\n${body}\r\n--x--`, 'latin1');
      return parseFormData({ headers: { 'content-type': 'multipart/form-data; boundary=x' } } as any, b, { checkContent: true });
    };
    await assert.rejects(form('image/png', '<script>alert(1)</script>'), /is not of the type/);
    assert.equal((await form('image/png', '\x89PNG1234')).files.f.filename, 'a.png');
  });
});
