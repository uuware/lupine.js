import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { flush } from 'lupine.core';
import { createRenderer } from '../../../lupine.native.core/src/render';
import { createTestHost, TestNode } from '../../../lupine.native.core/src/test-host';
import '../index';
import { CmsPage } from './view';
import { reloadPages, setCmsServer } from './client';
import { CmsNode, PageDoc, RouteResult, SiteInfo } from '../shared/model';

const site: SiteInfo = { langs: ['en'] };
const node = (id: string, type: string, extra: Partial<CmsNode> = {}): CmsNode => ({ id, type, ...extra });
const page = (text: string): PageDoc => ({
  schemaVersion: 1,
  id: 'p',
  kind: 'page',
  path: '/',
  root: node('root', 'Page', { slots: { default: [node('t', 'Text', { props: { text } })] } }),
});
const route = (doc: PageDoc, data: { [name: string]: unknown }): RouteResult => ({ status: 200, lang: 'en', path: '/', params: {}, page: doc, globals: {}, data });
const all = (n: TestNode): TestNode[] => [n, ...n.children.flatMap(all)];
const texts = (root: TestNode) => all(root).filter((n) => n.type === 'text').map((n) => String(n.props.text ?? ''));
const settle = async () => {
  for (let i = 0; i < 4; i++) {
    flush();
    await new Promise((r) => setTimeout(r, 0));
  }
};

// a page shown is asked again in its place: new data in the same views; another page (its document) made again
describe('pages asked again', () => {
  it('new data in place; another document made again; a failure marks it', async () => {
    let answer: RouteResult = route(page('Hi {{name}}'), { name: 'Ann' });
    let fail = false;
    const asked: string[] = [];
    (globalThis as any).fetch = async (url: string) => {
      asked.push(url);
      if (fail) throw new Error('offline');
      return { json: async () => ({ status: 'ok', route: answer, site }) };
    };
    setCmsServer('http://cms.test');
    const t = createTestHost();
    const stop = createRenderer(t.host).render(() => <CmsPage route={answer} site={site} request={() => ({ path: '/', lang: 'en' })} />, t.root);
    await settle();
    assert.ok(texts(t.root).includes('Hi Ann'));
    const textNode = all(t.root).find((n) => n.type === 'text' && n.props.text === 'Hi Ann')!;

    // new data: the same node shows it
    answer = route(page('Hi {{name}}'), { name: 'Bob' });
    reloadPages();
    await settle();
    assert.equal(asked.length, 1);
    assert.ok(asked[0].startsWith('http://cms.test/api/cms/route?'));
    assert.equal(textNode.props.text, 'Hi Bob', 'changed in place');
    assert.ok(all(t.root).includes(textNode), 'the same node');

    // another document: made again
    answer = route(page('Hello {{name}}'), { name: 'Bob' });
    reloadPages();
    await settle();
    assert.ok(texts(t.root).includes('Hello Bob'));
    assert.ok(!all(t.root).includes(textNode), 'made again');

    // asked again without an answer (a reload: not marked) stays as it is
    fail = true;
    reloadPages();
    await settle();
    assert.ok(texts(t.root).includes('Hello Bob'));
    assert.ok(!all(t.root).some((n) => n.props.testID === 'cms-stale'), 'a reload that fails is not marked');
    stop();
  });

  it('what the app kept: marked while it is asked again; offline when it is not answered', async () => {
    let fail = false;
    const fresh = route(page('Hi {{name}}'), { name: 'New' });
    (globalThis as any).fetch = async () => {
      if (fail) throw new Error('offline');
      return { json: async () => ({ status: 'ok', route: fresh, site }) };
    };
    setCmsServer('http://cms.test');
    const t = createTestHost();
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const ask = (globalThis as any).fetch;
    (globalThis as any).fetch = async (...a: any[]) => (await gate, ask(...a));
    const stop = createRenderer(t.host).render(
      () => <CmsPage route={route(page('Hi {{name}}'), { name: 'Kept' })} site={site} stale='updating' request={() => ({ path: '/k', lang: 'en' })} />,
      t.root
    );
    await settle();
    assert.ok(texts(t.root).includes('Hi Kept'));
    assert.ok(all(t.root).some((n) => n.props.testID === 'cms-stale'), 'marked while it is asked again');
    assert.ok(texts(t.root).includes('Updating…'));
    release();
    await settle();
    assert.ok(texts(t.root).includes('Hi New'));
    assert.ok(!all(t.root).some((n) => n.props.testID === 'cms-stale'), 'the mark goes');

    // kept and not answered: offline
    fail = true;
    const t2 = createTestHost();
    const stop2 = createRenderer(t2.host).render(
      () => <CmsPage route={route(page('Hi {{name}}'), { name: 'Kept' })} site={site} stale='updating' request={() => ({ path: '/k2', lang: 'en' })} />,
      t2.root
    );
    await settle();
    assert.ok(texts(t2.root).includes('Hi Kept'));
    assert.ok(texts(t2.root).includes('Offline · updates when online'));
    // (its asking again every 15 s stops with the page)
    stop();
    stop2();
  });
});
