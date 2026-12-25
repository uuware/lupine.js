// Comments (S10), notices (S11) and live numbers (S12) on the server: who sees and writes comments (the rules of the
// record), replies one level deep, ratings, moderation, the notices a comment makes (the record's watchers, the author
// answered, @names), notices read, the numbers of changes that a waiting request sees grow.
import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import { createRecord, DataError, deleteRecord, saveCollection, updateRecord, Who } from './collections';
import { addComment, deleteComment, editComment, listComments, setCommentStatus } from './comments';
import { listNotices, notify, readNotices } from './notices';
import { changesOf, waitForChange } from './live';
import { testDb } from './test-db';

const ed: Who = { user: { id: 'ed' }, editor: true };
const ann: Who = { user: { id: 'm1', name: 'Ann', roles: ['member'] } };
const bob: Who = { user: { id: 'm2', name: 'Bob', roles: ['member'] } };
const cid: Who = { user: { id: 'm3', name: 'Cid', roles: ['member'] } };
const mod: Who = { user: { id: 'm9', name: 'Mo', roles: ['admin'] } };
const nobody: Who = { user: null };
const refused = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof DataError) return e.code;
    throw e;
  }
  return 'done';
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('comments, notices, live numbers', async (t) => {
  const db = await testDb('so_');
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(() => apiCache.set(apiCache.KEYS.DB, undefined));

  // tasks: members see the open ones and their own; comments tell the assignee and the author
  const task: CollectionDef = {
    name: 'task', titleField: 'title',
    fields: [{ name: 'title', type: 'text', required: true }, { name: 'assignee', type: 'text' }, { name: 'secret', type: 'bool' }],
    access: { get: [{ roles: ['login'], filter: { secret: { _neq: true } } }], list: [{ roles: ['login'] }], create: [{ roles: ['login'] }] },
    comments: { rating: true, notify: ['created_by', 'assignee'], link: '/tasks/{{id}}' },
  };
  assert.strictEqual(await saveCollection(task, 0, 'ed'), 1);
  await createRecord(task, { title: 'Paint', assignee: 'm2' }, ann);
  await createRecord(task, { title: 'Hidden', secret: true }, ed);

  // ---- who may
  assert.strictEqual(await refused(listComments(task, 1, nobody)), 'sign_in');
  assert.strictEqual(await refused(addComment(task, 2, { body: 'x' }, ann)), 'no_record');
  assert.strictEqual(await refused(addComment(task, 1, { body: '   ' }, ann)), 'invalid');
  assert.strictEqual(await refused(addComment(task, 1, { body: 'x', rating: 9 }, ann)), 'invalid');

  const c1 = await addComment(task, 1, { body: 'Which colour?', rating: 4 }, cid, { lang: 'en' });
  assert.strictEqual(c1.status, 'shown');
  // notices: the author of the task (Ann) and the assignee (Bob), not Cid who wrote
  assert.deepStrictEqual((await listNotices('m1')).items.map((n) => [n.title, n.link]), [['Cid commented on "Paint"', '/tasks/1']]);
  assert.strictEqual((await listNotices('m2')).unread, 1);
  assert.strictEqual((await listNotices('m3')).unread, 0);

  // a reply to the comment (and a reply to the reply: the same comment); @Cid is told, so is Cid as the author answered
  const r1 = await addComment(task, 1, { body: 'Blue, @Cid!', parent: c1.id }, bob, { lang: 'en' });
  const r2 = await addComment(task, 1, { body: 'ok', parent: r1.id }, ann, { lang: 'en' });
  assert.strictEqual(r2.parent_id, c1.id);
  assert.strictEqual(await refused(addComment(task, 1, { body: 'x', parent: c1.id, rating: 3 }, ann)), 'invalid');
  assert.deepStrictEqual((await listNotices('m3')).items.map((n) => n.title), ['Ann answered on "Paint"', 'Bob answered on "Paint"']);

  const list = await listComments(task, 1, ann);
  assert.strictEqual(list.items.length, 1);
  assert.deepStrictEqual(list.items[0].replies!.map((x) => x.body), ['Blue, @Cid!', 'ok']);
  assert.deepStrictEqual(list.rating, { avg: 4, n: 1 });
  assert.deepStrictEqual(list.may, { comment: true, moderate: false, rating: true });
  assert.strictEqual(list.total, 3);

  // ---- its author edits; others may not; a moderator may delete; the author deletes (the replies go too)
  assert.strictEqual((await editComment(task, r1.id, 'Navy blue', bob)).body, 'Navy blue');
  assert.strictEqual(await refused(editComment(task, r1.id, 'x', ann)), 'forbidden');
  assert.strictEqual(await refused(deleteComment(task, r1.id, ann)), 'forbidden');
  assert.strictEqual(await deleteComment(task, r2.id, mod), true);

  // ---- moderation: a new comment waits; only its author and moderators see it; shown: its notices go
  await updateRecord(task, 1, {}, ed);
  const moderated: CollectionDef = { ...task, comments: { ...task.comments, moderate: true } };
  await saveCollection(moderated, 1, 'ed');
  const before = (await listNotices('m2')).unread;
  const p = await addComment(moderated, 1, { body: 'spam?' }, cid, { lang: 'en' });
  assert.strictEqual(p.status, 'pending');
  assert.strictEqual((await listNotices('m2')).unread, before, 'no notice while it waits');
  assert.ok(!(await listComments(moderated, 1, ann)).items.some((x) => x.id === p.id));
  assert.ok((await listComments(moderated, 1, cid)).items.some((x) => x.id === p.id));
  assert.ok((await listComments(moderated, 1, mod)).items.some((x) => x.id === p.id));
  assert.strictEqual(await refused(setCommentStatus(moderated, p.id, 'shown', ann)), 'forbidden');
  await setCommentStatus(moderated, p.id, 'shown', mod, { lang: 'en' });
  assert.ok((await listComments(moderated, 1, ann)).items.some((x) => x.id === p.id));
  assert.strictEqual((await listNotices('m2')).unread, before + 1, 'shown: told');
  // changed after it was approved: it waits again; a moderator's own doesn't
  assert.strictEqual((await editComment(moderated, p.id, 'buy my things', cid)).status, 'pending');
  assert.ok(!(await listComments(moderated, 1, ann)).items.some((x) => x.id === p.id));
  // no answer to one that others don't see
  assert.strictEqual(await refused(addComment(moderated, 1, { body: 'ok', parent: p.id }, ann)), 'no_comment');
  assert.ok((await addComment(moderated, 1, { body: 'mine', parent: p.id }, cid)).id);
  await setCommentStatus(moderated, p.id, 'shown', mod, { lang: 'en' });
  // one rating a member: the last one
  for (const rating of [1, 1, 5]) await addComment(task, 1, { body: 'rated', rating }, bob);
  const rated = await db.select<any>("SELECT rating FROM $__cms_comment WHERE member_id = 'm2' AND rating IS NOT NULL", []);
  assert.deepStrictEqual(rated.map((x: any) => Number(x.rating)), [5]);

  // ---- notices: read some, read all; only their own
  const n = await listNotices('m1');
  await readNotices('m1', [n.items[0].id]);
  assert.strictEqual((await listNotices('m1')).unread, n.unread - 1);
  await readNotices('m2', [n.items[1]?.id ?? n.items[0].id]);
  assert.strictEqual((await listNotices('m1')).unread, n.unread - 1, "another member's read changes nothing");
  await readNotices('m1');
  assert.strictEqual((await listNotices('m1')).unread, 0);
  assert.deepStrictEqual(await notify({ to: 'not-a-member, m5, m5', title: 'Hi' }), ['m5']);
  assert.deepStrictEqual(await notify({ to: ['m5'], title: '' }), []);

  // ---- live numbers: the writes of a moment add one (a little later); a waiting request returns when it grows
  await sleep(300);
  const at = await changesOf(['task', 'comment:task', 'notice:m5']);
  assert.ok(at.task >= 1 && at['comment:task'] >= 1 && at['notice:m5'] === 1, JSON.stringify(at));
  const started = Date.now();
  const waiting = waitForChange(['task'], { task: at.task }, 5000);
  setTimeout(() => void createRecord(task, { title: 'New' }, ed), 300);
  const after = await waiting;
  assert.strictEqual(after.task, at.task + 1);
  assert.ok(Date.now() - started < 3000);
  // nothing new: back after the time it waits
  const t0 = Date.now();
  await waitForChange(['task'], after, 1200);
  assert.ok(Date.now() - t0 >= 1000);

  // a record that goes takes its comments
  await deleteRecord(task, 1, ed);
  assert.strictEqual(await refused(listComments(task, 1, ed)), 'no_record');
});
