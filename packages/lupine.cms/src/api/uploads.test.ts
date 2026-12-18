// Uploads into a field (S9): the rules of a field (its kinds within the defaults, its size within what a request
// takes), who may (editors, the rules of the collection for that field, a form flow into it), and what is refused (a
// field that isn't one, an empty file, a kind or a size it doesn't take, a file that isn't what its name says).
import test from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { apiCache, DbHelper } from 'lupine.api';
import { CollectionDef, checkValue, UPLOAD_MAX, uploadRules } from '../shared/collections';
import { saveCollection, Who } from './collections';
import { saveFlow } from './flows';
import { mayUpload, uploadToField } from './uploads';

const ed: Who = { user: { id: 'ed', name: 'ed' }, editor: true };
const member: Who = { user: { id: 'm1', name: 'm', roles: ['member'] } };
const guest: Who = { user: null };
const PDF = Buffer.from('%PDF-1.4\n%fake\n');
const PNG = Buffer.from('\x89PNG\r\n\x1a\nxxxx', 'latin1');

test('uploads: the rules of a field', () => {
  const pic = uploadRules({ name: 'p', type: 'image' });
  assert.ok(pic.exts.includes('.png') && !pic.exts.includes('.svg') && !pic.exts.includes('.pdf'));
  assert.strictEqual(pic.max, UPLOAD_MAX);
  const doc = uploadRules({ name: 'd', type: 'file', accept: '.PDF, .docx,.exe', maxSize: 2 });
  assert.deepStrictEqual(doc.exts, ['.pdf', '.docx']);
  assert.strictEqual(doc.max, 2 * 1024 * 1024);
  assert.strictEqual(uploadRules({ name: 'd', type: 'file', maxSize: 50 }).max, UPLOAD_MAX);
  // the value is an address, like a picture's
  assert.deepStrictEqual(checkValue({ name: 'd', type: 'file' }, '/api/cms/media/2026-12/a-x.pdf'), { value: '/api/cms/media/2026-12/a-x.pdf' });
  assert.ok('error' in checkValue({ name: 'd', type: 'file' }, 'not an address'));
});

test('uploads: who may, and what is refused', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-up-'));
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'u_' });
  apiCache.set(apiCache.KEYS.DB, db);
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
    await fs.rm(dir, { recursive: true, force: true });
  });

  // members may add a ticket with its attachment (not its photo); a public form flow fills the claims
  const ticket: CollectionDef = {
    name: 'ticket',
    fields: [
      { name: 'title', type: 'text' },
      { name: 'attachment', type: 'file', accept: '.pdf,.txt', maxSize: 0.001 },
      { name: 'photo', type: 'image' },
    ],
    access: { create: [{ roles: ['member'], fields: ['title', 'attachment'] }] },
  };
  const claim: CollectionDef = { name: 'claim', fields: [{ name: 'receipt', type: 'file' }] };
  await saveCollection(ticket, 0, 'ed');
  await saveCollection(claim, 0, 'ed');

  assert.strictEqual(await mayUpload(ticket, 'attachment', member), true);
  assert.strictEqual(await mayUpload(ticket, 'photo', member), false);
  assert.strictEqual(await mayUpload(ticket, 'photo', ed), true);
  assert.strictEqual(await mayUpload(ticket, 'attachment', guest), false);
  assert.strictEqual(await mayUpload(claim, 'receipt', guest), false);
  await saveFlow({ name: 'claim', trigger: { type: 'form' }, access: { roles: ['public'] }, collection: 'claim', steps: [] }, 0, 'ed');
  assert.strictEqual(await mayUpload(claim, 'receipt', guest), true);

  const done = await uploadToField(ticket, 'attachment', 'Report 1.pdf', PDF, member);
  assert.ok('url' in done, JSON.stringify(done));
  assert.match(done.url, /^\/api\/cms\/media\/\d{4}-\d{2}\/report-1-[a-z0-9]+\.pdf$/);
  assert.strictEqual(done.name, 'Report 1.pdf');
  assert.strictEqual(done.size, PDF.length);
  const file = path.join(dir, 'cms-media', done.url.replace('/api/cms/media/', ''));
  assert.deepStrictEqual(await fs.readFile(file), PDF);

  const code = async (field: string, name: string, data: Buffer | undefined, who: Who = member, def = ticket) => {
    const r = await uploadToField(def, field, name, data, who);
    return 'code' in r ? `${r.status} ${r.code}` : 'ok';
  };
  assert.strictEqual(await code('title', 'a.pdf', PDF), '400 no_field');
  assert.strictEqual(await code('nothing', 'a.pdf', PDF), '400 no_field');
  assert.strictEqual(await code('photo', 'a.png', PNG), '403 forbidden');
  assert.strictEqual(await code('attachment', 'a.pdf', PDF, guest), '401 sign_in');
  assert.strictEqual(await code('attachment', 'a.pdf', Buffer.alloc(0)), '400 empty');
  assert.strictEqual(await code('attachment', 'a.docx', PDF), '400 bad_type');
  assert.strictEqual(await code('attachment', 'a.svg', Buffer.from('<svg></svg>')), '400 bad_type');
  assert.strictEqual(await code('attachment', 'big.txt', Buffer.alloc(2000, 'a')), '400 too_big');
  // a page called .txt, a picture that isn't one
  assert.strictEqual(await code('attachment', 'page.txt', Buffer.from('<html><script>x</script></html>')), '400 bad_content');
  assert.strictEqual(await code('photo', 'a.png', PDF, ed), '400 bad_content');
  assert.strictEqual(await code('photo', 'a.png', PNG, ed), 'ok');
  assert.strictEqual(await code('receipt', 'r.pdf', PDF, guest, claim), 'ok');
});

test('media of a template on a new site: the folder of the media is made', async (t) => {
  const { importBundle } = await import('./bundle');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-new-'));
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'n_' });
  apiCache.set(apiCache.KEYS.DB, db);
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await fs.rm(dir, { recursive: true, force: true });
  });
  const r = await importBundle({ lupineCms: 1, media: [{ name: '2026-12/pic-a.png', data: PNG.toString('base64') }] }, { write: true, replace: true, user: 'seed' });
  assert.deepStrictEqual(r.items.filter((x) => x.kind === 'media').map((x) => x.action), ['add']);
  assert.deepStrictEqual(await fs.readFile(path.join(dir, 'cms-media', '2026-12', 'pic-a.png')), PNG);
});
