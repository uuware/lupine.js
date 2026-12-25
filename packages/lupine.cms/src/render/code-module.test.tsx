import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { flush } from 'lupine.core';
import { createRenderer } from '../../../lupine.native.core/src/render';
import { createTestHost, TestNode } from '../../../lupine.native.core/src/test-host';
import { Platform } from 'lupine.native.core';
import '../index';
import { CmsPage } from './view';
import { CmsNode, PageDoc, RouteResult, SiteInfo } from '../shared/model';

const site: SiteInfo = { langs: ['en'] };
const node = (id: string, type: string, props: any = {}, extra: Partial<CmsNode> = {}): CmsNode => ({ id, type, props, ...extra });
const all = (n: TestNode): TestNode[] => [n, ...n.children.flatMap(all)];
const show = async (block: CmsNode, more: Partial<RouteResult> = {}, os = 'web') => {
  const doc: PageDoc = { schemaVersion: 1, id: 'p', kind: 'page', path: '/', root: node('root', 'Page', {}, { slots: { default: [block] } }) };
  const route: RouteResult = { status: 200, lang: 'en', path: '/', params: {}, page: doc, globals: {}, data: {}, modules: { 'ad@1': { html: '<b title="{{t}}">{{t}}</b>', fields: [{ name: 't', type: 'text', label: 'T', required: true, max: 20 }], minHeight: 90 } }, ...more };
  const was = Platform.OS;
  (Platform as any).OS = os;
  const warn = console.warn;
  const warned: string[] = [];
  console.warn = (m: string) => void warned.push(m);
  const t = createTestHost();
  const stop = createRenderer(t.host).render(() => <CmsPage route={route} site={site} />, t.root);
  for (let i = 0; i < 4; i++) (flush(), await new Promise((r) => setTimeout(r, 0)));
  const out = { html: all(t.root).find((n) => n.type === 'html.view')?.props.markup as string | undefined, texts: all(t.root).filter((n) => n.type === 'text').map((n) => n.props.text), warned };
  stop();
  console.warn = warn;
  (Platform as any).OS = was;
  return out;
};
const mod = (values: any, more: any = {}): CmsNode => node('m', 'CodeModule', { module: { id: 'ad', v: 1, values }, ...more }, { slots: { app: [node('a', 'Text', { text: 'In the app' })] } });

describe('the block Code module', () => {
  it('shows the module with the values of the page, escaped, also from data', async () => {
    assert.match((await show(mod({ t: 'Hi' }))).html!, /^<div data-lupine-module="\d+"><b title="Hi">Hi<\/b><\/div>$/);
    const evil = await show(mod({ t: '{{ rec.x }}' }), { data: { rec: { x: '"><script>x()' } } });
    assert.ok(evil.html!.includes('&lt;script&gt;') && !evil.html!.includes('<script'));
  });
  it('shows nothing when a value is not what the parameter takes, or the module is not given', async () => {
    const long = await show(mod({ t: 'x'.repeat(21) }));
    assert.equal(long.html, '');
    assert.match(long.warned[0], /ad@1: t is too long/);
    assert.equal((await show(mod({}))).html, '');
    assert.equal((await show(mod({ t: 'a' }), { modules: undefined })).html, undefined);
    // html that a page brings itself is no module
    assert.equal((await show(node('m', 'CodeModule', { module: { id: 'ad', v: 1, html: '<script>x()</script>', values: { t: 'a' } } }))).html!.includes('script'), false);
    // a template that isn't right is refused when it is shown too (it can only come from a broken database)
    assert.equal((await show(mod({ t: 'a' }), { modules: { 'ad@1': { html: '<script>{{t}}</script>', fields: [{ name: 't', type: 'text', label: 'T' }] } } })).html, '');
  });
  it('the apps show what stands in for it', async () => {
    const app = await show(mod({ t: 'Hi' }), {}, 'ios');
    assert.equal(app.html, undefined);
    assert.ok(app.texts.includes('In the app'));
    assert.ok(!(await show(mod({ t: 'Hi' }))).texts.includes('In the app'));
  });
  it('values whose names look like languages are values', async () => {
    const r = await show(node('m', 'CodeModule', { module: { id: 'ad', v: 1, values: { t: 'x', no: 'y' } } }));
    assert.match(r.html!, />x</);
  });
});
