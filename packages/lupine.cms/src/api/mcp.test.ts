import test from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { apiCache, apiStorage, asyncLocalStorage, CryptoUtils, DbHelper, DEV_ADMIN_PASS_KEY_NAME, DEV_ADMIN_USER_KEY_NAME } from 'lupine.api';
import type { BlockSchema } from '../blocks/registry';
import { newDoc } from '../shared/model';
import './flow-actions';
import { mcpGet, mcpPost, saveBlockCatalog } from './mcp';
import { testDb } from './test-db';

/** a request to /api/cms/mcp and what was answered */
const send = async (body: unknown, key: string | null = 'devadmin:Mcp#Pass1', ip = '10.0.0.1') => {
  const req: any = {
    method: 'POST',
    headers: key === null ? {} : { authorization: `Bearer ${key}` },
    socket: { remoteAddress: ip },
    locals: { body: Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)) },
  };
  const out: { status: number; headers: any; body: any } = { status: 0, headers: {}, body: undefined };
  const res: any = {
    headersSent: false,
    writeHead(status: number, headers: any) {
      out.status = status;
      out.headers = headers;
      this.headersSent = true;
    },
    end(text?: string) {
      out.body = text ? JSON.parse(text) : undefined;
    },
  };
  await asyncLocalStorage.run({ uuid: 't', appName: 'test-mcp', lang: 'en', hostPath: {} as any, locals: {} as any, req }, () => mcpPost(req, res));
  return out;
};
let id = 0;
const rpc = (method: string, params?: object) => send({ jsonrpc: '2.0', id: ++id, method, params });
/** a tool's answer: its JSON (or text), and whether it is an error */
const tool = async (name: string, args: object = {}) => {
  const r = await rpc('tools/call', { name, arguments: args });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const res = r.body.result;
  const t = res.content[0].text;
  let value: any = t;
  try {
    value = JSON.parse(t);
  } catch {
    // a text (the guide)
  }
  return { error: !!res.isError, value };
};

test('MCP: the key, the protocol and the tools', async (t) => {
  const db = await testDb('c_');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-mcp-'));
  apiCache.set(apiCache.KEYS.DB, db);
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  // an access token of the admin (Access tokens), kept by lupine.api as its hash
  const TOKEN = 'tok_0123456789abcdefghij';
  const store: { [k: string]: string } = { 'access-tokens': JSON.stringify([{ id: '1', token: CryptoUtils.sha256(TOKEN), description: 'agent' }]) };
  apiStorage.setAppSharedStorage({
    getApi: async (_app: string, k: string) => store[k] || '',
    setApi: (_app: string, k: string, v: any) => void (v === undefined ? delete store[k] : (store[k] = String(v))),
    getWithPrefix: async (_app: string, prefix: string) => Object.fromEntries(Object.keys(store).filter((k) => `API.${k}`.startsWith(prefix)).map((k) => [`API.${k}`, store[k]])),
    save: async () => {},
  } as any);
  const env = { user: process.env[DEV_ADMIN_USER_KEY_NAME], pass: process.env[DEV_ADMIN_PASS_KEY_NAME] };
  process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
  process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('Mcp#Pass1');
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
    await fs.rm(dir, { recursive: true, force: true });
    if (env.user === undefined) delete process.env[DEV_ADMIN_USER_KEY_NAME];
    else process.env[DEV_ADMIN_USER_KEY_NAME] = env.user;
    if (env.pass === undefined) delete process.env[DEV_ADMIN_PASS_KEY_NAME];
    else process.env[DEV_ADMIN_PASS_KEY_NAME] = env.pass;
  });

  // the key: none, a wrong one (another address, so the right one isn't locked out), the right one
  const none = await send({ jsonrpc: '2.0', id: 1, method: 'ping' }, null);
  assert.strictEqual(none.status, 401);
  assert.match(none.headers['WWW-Authenticate'], /Bearer/);
  assert.strictEqual((await send({ jsonrpc: '2.0', id: 1, method: 'ping' }, 'devadmin:wrong', '10.0.0.9')).status, 401);
  assert.strictEqual((await send({ jsonrpc: '2.0', id: 1, method: 'ping' }, 'devadmin:Mcp#Pass1', '10.0.0.9')).status, 200);
  assert.strictEqual((await send({ jsonrpc: '2.0', id: 1, method: 'ping' }, TOKEN, '10.0.0.8')).status, 200);
  assert.strictEqual((await send({ jsonrpc: '2.0', id: 1, method: 'ping' }, TOKEN + 'x', '10.0.0.8')).status, 401);
  // too many wrong keys: that address is locked out, the right key too
  for (let i = 0; i < 12; i++) await send({ jsonrpc: '2.0', id: 1, method: 'ping' }, 'devadmin:nope', '10.0.0.7');
  assert.strictEqual((await send({ jsonrpc: '2.0', id: 1, method: 'ping' }, 'devadmin:Mcp#Pass1', '10.0.0.7')).status, 429);

  // the protocol
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.strictEqual(init.body.result.protocolVersion, '2025-06-18');
  assert.strictEqual(init.body.result.serverInfo.name, 'lupine-cms');
  assert.ok(init.body.result.capabilities.tools);
  assert.strictEqual((await rpc('initialize', { protocolVersion: '2099-01-01' })).body.result.protocolVersion, '2025-11-25');
  const note = await send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.strictEqual(note.status, 202);
  assert.strictEqual(note.body, undefined);
  assert.strictEqual((await send('{ not json')).body.error.code, -32700);
  assert.strictEqual((await rpc('nothing/here')).body.error.code, -32601);
  const batch = await send([{ jsonrpc: '2.0', id: 'a', method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/x' }, { jsonrpc: '2.0', id: 'b', method: 'ping' }]);
  assert.deepStrictEqual(batch.body.map((x: any) => x.id), ['a', 'b']);
  const got: any = {};
  await mcpGet({} as any, { writeHead: (s: number) => (got.status = s), end: () => undefined } as any);
  assert.strictEqual(got.status, 405);

  const list = (await rpc('tools/list')).body.result.tools;
  const names = list.map((x: any) => x.name);
  for (const n of ['guide', 'list_pages', 'get_page', 'save_page', 'publish_page', 'preview', 'save_collection', 'create_record', 'save_flow', 'test_flow', 'export_bundle'])
    assert.ok(names.includes(n), n);
  assert.strictEqual(list.find((x: any) => x.name === 'delete_page').annotations.destructiveHint, true);
  assert.strictEqual(list.find((x: any) => x.name === 'get_page').annotations.readOnlyHint, true);
  assert.match((await tool('guide')).value, /## A page/);
  assert.strictEqual((await rpc('tools/call', { name: 'no_such_tool', arguments: {} })).body.error.code, -32602);

  // blocks: none until the designer reports them
  assert.match((await tool('blocks')).value.note, /designer/);

  // a collection with records
  const coll = { name: 'event', titleField: 'title', fields: [{ name: 'title', type: 'text', required: true }, { name: 'seats', type: 'int' }], access: { list: [{ roles: ['public'] }], get: [{ roles: ['public'] }] } };
  assert.strictEqual((await tool('save_collection', { def: coll, rev: 0 })).value.rev, 1);
  const made = await tool('create_record', { collection: 'event', data: { title: 'Picnic', seats: 3 } });
  assert.strictEqual(made.value.item.created_by, 'mcp');
  const bad = await tool('create_record', { collection: 'event', data: { seats: 2 } });
  assert.ok(bad.error);
  assert.ok(bad.value.errors.title);
  assert.strictEqual((await tool('list_records', { collection: 'event' })).value.total, 1);
  assert.ok((await tool('list_records', { collection: 'nope' })).error);
  assert.strictEqual((await tool('get_record', { collection: 'event', id: made.value.item.id })).value.item.title, 'Picnic');

  // a page: made, read, a stale save refused, published, seen with its data
  const doc = {
    ...newDoc('events', 'page', '/events'),
    data: { events: { from: 'collection', collection: 'event' } },
    root: { id: 'root', type: 'Page', slots: { default: [{ id: 't1', type: 'Text', props: { text: { $bind: 'events.total' } } }] } },
  };
  delete (doc as any).schemaVersion;
  const saved = await tool('save_page', { doc });
  assert.strictEqual(saved.error, false, JSON.stringify(saved.value));
  assert.strictEqual(saved.value.created, true);
  const page = await tool('get_page', { id: 'events' });
  assert.strictEqual(page.value.rev, saved.value.rev);
  assert.strictEqual(page.value.doc.root.slots.default[0].id, 't1');
  assert.deepStrictEqual(page.value.doc.data, doc.data);
  assert.strictEqual((await tool('save_page', { doc })).value.code, 'id_taken');
  const again = await tool('save_page', { doc: page.value.doc, rev: page.value.rev });
  assert.strictEqual(again.value.rev, page.value.rev + 1);
  const stale = await tool('save_page', { doc: page.value.doc, rev: page.value.rev });
  assert.strictEqual(stale.value.code, 'conflict');
  const dup = { ...page.value.doc, root: { ...page.value.doc.root, slots: { default: [{ id: 'x', type: 'Text' }, { id: 'x', type: 'Text' }] } } };
  const checked = await tool('check_page', { doc: dup });
  assert.strictEqual(checked.value.ok, false);
  assert.strictEqual(checked.value.problems[0].code, 'duplicate_id');
  assert.strictEqual((await tool('list_pages', { q: 'event' })).value.items[0].published, false);
  assert.strictEqual((await tool('preview', { path: '/events', published: true })).value.status, 404);
  assert.strictEqual((await tool('publish_page', { id: 'events' })).error, false);
  const seen = await tool('preview', { path: '/events', published: true });
  assert.strictEqual(seen.value.status, 200);
  assert.strictEqual(seen.value.data.events.total, 1);
  assert.ok((await tool('page_revisions', { id: 'events' })).value.revisions.length >= 1);

  // the blocks of the designer: then pages are checked with them
  const schemas = [
    { type: 'Page', version: 1, label: 'Page', category: 'layout', fields: [], slots: [{ name: 'default' }], styleKind: 'view', events: [], icon: { x: 'M0' } },
    { type: 'Text', version: 1, label: { en: 'Text', zh: '文字' }, category: 'basic', fields: [{ name: 'text', type: 'text', label: 'Text' }], slots: [], styleKind: 'text', events: [] },
    { type: 'Column', version: 1, label: 'Column', category: 'layout', fields: [], slots: [{ name: 'default' }], parents: ['Columns'], styleKind: 'view', events: [] },
  ] as unknown as BlockSchema[];
  assert.strictEqual(await saveBlockCatalog(schemas, [{ name: 'cart' }]), true);
  assert.strictEqual(await saveBlockCatalog(schemas, [{ name: 'cart' }]), false);
  const blocks = (await tool('blocks')).value;
  assert.deepStrictEqual(blocks.blocks.map((b: any) => b.type), ['Page', 'Text', 'Column']);
  assert.deepStrictEqual(blocks.blocks[1].fields, ['text:text']);
  assert.strictEqual(blocks.functions[0].name, 'cart');
  assert.strictEqual((await tool('blocks', { type: 'Column' })).value.parents[0], 'Columns');
  assert.strictEqual((await tool('blocks', { type: 'Page' })).value.icon, undefined);
  const lost = { ...newDoc('lost', 'page', '/lost'), root: { id: 'root', type: 'Page', slots: { default: [{ id: 'c', type: 'Column' }] } } };
  assert.strictEqual((await tool('save_page', { doc: lost })).value.code, 'bad_parent');

  // a flow: saved, a text condition refused, tested without writing
  const flow = {
    name: 'count-events', trigger: { type: 'manual' },
    steps: [
      { id: 'n', type: 'record.count', opts: { collection: 'event' } },
      { id: 'enough', type: 'check.rule', opts: { cond: { $expr: 'steps.n > 0' }, field: 'n', message: 'None.' } },
      { id: 'answer', type: 'respond', opts: { value: { count: '{{steps.n}}' } } },
    ],
  };
  assert.strictEqual((await tool('save_flow', { def: flow, version: 0 })).value.version, 1);
  const textCond = await tool('save_flow', { def: { ...flow, name: 'bad', steps: [{ id: 'x', type: 'check.rule', opts: { cond: 'steps.n > 0', field: 'n', message: 'm' } }] }, version: 0 });
  assert.ok(textCond.error);
  const run = await tool('test_flow', { name: 'count-events' });
  assert.strictEqual(run.value.ok, true, JSON.stringify(run.value));
  assert.strictEqual(String(run.value.output.count), '1');
  assert.strictEqual((await tool('get_flow', { name: 'count-events' })).value.version, 1);
  assert.ok((await tool('flow_actions')).value.actions.some((a: any) => a.type === 'record.create'));

  // the site in one file
  const bundle = (await tool('export_bundle', { pages: ['events'] })).value;
  assert.deepStrictEqual(bundle.pages.map((p: any) => p.draft.id), ['events']);
  assert.strictEqual(bundle.records, undefined);
  const check = await tool('import_bundle', { bundle });
  assert.strictEqual(check.error, false, JSON.stringify(check.value));

  // gone
  assert.strictEqual((await tool('delete_page', { id: 'events' })).value.done, true);
  assert.strictEqual((await tool('get_page', { id: 'events' })).value.code, 'no_page');
});
