import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import type { FlowDef } from '../shared/flows';
import { createRecord, getRecord, listRecords, saveCollection, Who } from './collections';
import {
  autoRunJobs, defineAction, deleteFlow, enqueue, FlowError, flowVersion, getRun, hookFlows, hookKey, hookKeyIs, listJobs, listRuns, mayRunFlow, flowJobs, scheduleOf,
  problemsOf, inRequest, retryJob, runFlow, runJobs, saveFlow, setFlowServices, warningsNow,
} from './flows';
import './flow-actions';
import { testDb } from './test-db';

const ed: Who = { user: { id: 'ed', name: 'ed' }, editor: true };
const ann: Who = { user: { id: 'ann', roles: ['member'] } };
const nobody: Who = { user: null };
const errorsOf = (r: { errors?: { [k: string]: { error: string } } }) =>
  Object.entries(r.errors || {})
    .map(([k, v]) => `${k}:${v.error}`)
    .join(',');

test('flows: checks, writes undone, logic, record triggers, jobs, schedules', async (t) => {
  const db = await testDb('f_');
  apiCache.set(apiCache.KEYS.DB, db);
  autoRunJobs(false);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  hookFlows();
  // an action that fails when it saves (to see the undo)
  defineAction({ type: 'test.fail', label: 'fail', group: 'other', mode: 'save', options: [], run: () => { throw new FlowError(500, 'boom', 'Boom.'); } });
  let flaky = 2;
  defineAction({ type: 'test.flaky', label: 'flaky', group: 'other', mode: 'save', options: [], run: () => { if (flaky-- > 0) throw new FlowError(503, 'busy', 'Busy.'); return 'done'; } });

  const contact: CollectionDef = {
    name: 'contact',
    fields: [{ name: 'name', type: 'text' }, { name: 'email', type: 'text' }, { name: 'note', type: 'text' }, { name: 'no', type: 'text' }],
    titleField: 'name',
  };
  await saveCollection(contact, 0, 'ed');
  const form: FlowDef = {
    name: 'contact',
    trigger: { type: 'form' },
    access: { roles: ['public'] },
    collection: 'contact',
    steps: [
      { id: 'need', type: 'check.required', opts: { fields: ['name', 'email'] } },
      { id: 'mail_ok', type: 'check.email', opts: { value: '{{input.email}}', field: 'email' } },
      { id: 'long', type: 'check.length', opts: { value: '{{input.note}}', field: 'note', max: 5, message: { zh: '太长了', en: 'Too long' } } },
      { id: 'no', type: 'counter.next', opts: { name: 'contact', prefix: 'C', digits: 4 } },
      { id: 'save', type: 'record.create', opts: { collection: 'contact', data: { name: '{{input.name}}', email: '{{input.email}}', no: '{{steps.no}}' } } },
      { id: 'answer', type: 'respond', opts: { value: '{{steps.save}}' } },
    ],
  };
  assert.strictEqual(await saveFlow(form, 0, 'ed'), 1);

  await t.test('what is sent is a value of a filter, never its operators', async () => {
    const one = (await createRecord(contact, { name: 'Secret', no: 'SAVE-2026' }, ed)) as any;
    const find: FlowDef = { name: 'find', trigger: { type: 'manual' }, access: { roles: ['public'] }, steps: [
      { id: 'c', type: 'record.get', opts: { collection: 'contact', filter: { no: '{{input.no}}' } } },
      { id: 'r', type: 'respond', opts: { value: '{{steps.c.name}}' } },
    ] };
    const ask = async (no: unknown) => { const r = await runFlow(find, { input: { no }, who: nobody, log: false }); return r.ok ? r.output : r.code; };
    assert.strictEqual(await ask('SAVE-2026'), 'Secret');
    for (const bad of [{ _neq: '' }, { _starts: 'S' }, [{ _neq: '' }]]) assert.strictEqual(await ask(bad), 'bad_filter');
    // operators written in the step stay, with values from the input
    find.steps[0].opts!.filter = { no: { _starts: '{{input.no}}' } };
    assert.strictEqual(await ask('SAVE'), 'Secret');
    // the whole filter from the input
    find.steps[0].opts!.filter = '{{ input.no ? { no: { _starts: input.no } } : {} }}';
    assert.strictEqual(await ask('SAVE'), 'Secret', 'operators written in an expression');
    assert.strictEqual(await ask({ _neq: '' }), 'bad_filter');
    find.steps[0].opts!.filter = '{{input.no}}';
    assert.strictEqual(await ask({ no: { _neq: '' } }), 'bad_filter');
    const taken: FlowDef = { name: 'taken', trigger: { type: 'form' }, steps: [{ id: 'u', type: 'check.unique', opts: { collection: 'contact', by: 'no', value: '{{input.no}}', field: 'no' } }] };
    assert.strictEqual(errorsOf(await runFlow(taken, { input: { no: 'SAVE-2026' }, who: nobody, log: false })), 'no:unique');
    assert.strictEqual(errorsOf(await runFlow(taken, { input: { no: { _neq: 'x' } }, who: nobody, log: false })), 'no:type');
    await db.execute('DELETE FROM $__c_contact WHERE id = ?', [one.id]);
  });

  await t.test('a page (init): what a flow answers after its checks is not given: they did not run', async () => {
    const steps = [
      { id: 'who', type: 'check.rule', opts: { cond: '{{ input.phone == "123" }}', field: 'phone', message: 'no' } },
      { id: 'r', type: 'respond', opts: { value: 'the record' } },
    ];
    const run = async (def: Partial<FlowDef>, mode: 'init' | 'save', input = {}) => { const r = await runFlow({ name: 'peek', trigger: { type: 'manual' }, steps, ...def } as FlowDef, { input, mode, who: nobody, log: false }); return r.ok ? r.output : r.code; };
    assert.strictEqual(await run({}, 'save', { phone: '123' }), 'the record');
    assert.strictEqual(await run({}, 'save'), 'invalid');
    assert.strictEqual(await run({}, 'init'), undefined);
    // the data of a form: answered before the checks, or by a step for the page
    assert.strictEqual(await run({ steps: [steps[1], steps[0]] }, 'init'), 'the record');
    assert.strictEqual(await run({ steps: [steps[0], { ...steps[1], mode: 'init' }] }, 'init'), 'the record');
    // the check as a condition
    assert.strictEqual(await run({ steps: [{ id: 'if', type: 'if', opts: { cond: '{{ input.phone == "123" }}' }, steps: [steps[1]] }] }, 'init', { phone: '123' }), 'the record');
  });

  await t.test('checks of one group: all errors at once; nothing saved', async () => {
    const r = await runFlow(form, { input: { email: 'nope', note: 'much too long' }, who: nobody });
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.code, 'invalid');
    assert.strictEqual(errorsOf(r), 'name:required,email:email,note:too_long');
    assert.deepStrictEqual((r.errors as any).note.params, { max: 5, message: { zh: '太长了', en: 'Too long' } });
    assert.strictEqual((await listRecords(contact, { limit: 5 }, ed)).total, 0);
    assert.deepStrictEqual(r.steps.map((s) => `${s.id}:${s.status}`), ['need:invalid', 'mail_ok:invalid', 'long:invalid']);
  });

  await t.test('check mode: only the checks; save: the record, numbered, as the answer', async () => {
    const c = await runFlow(form, { input: { name: 'Ann', email: 'ann@x.io' }, mode: 'check', who: nobody });
    assert.strictEqual(c.ok, true, JSON.stringify(c));
    assert.strictEqual((await listRecords(contact, { limit: 5 }, ed)).total, 0);
    assert.deepStrictEqual(c.steps.filter((s) => s.status === 'skip').map((s) => s.id), ['no', 'save']);
    const r = await runFlow(form, { input: { name: 'Ann', email: 'ann@x.io', password: 'secret1' }, who: ann });
    assert.strictEqual(r.ok, true, r.message);
    const rec = r.output as any;
    assert.strictEqual(rec.name, 'Ann');
    assert.strictEqual(rec.no, 'C0001');
    assert.strictEqual(rec.created_by, 'ann');
    const r2 = await runFlow(form, { input: { name: 'Bob', email: 'bob@x.io' }, who: nobody });
    assert.strictEqual((r2.output as any).no, 'C0002');
    // the log: secrets hidden
    const runs = await listRuns('contact');
    assert.strictEqual(runs.length, 4);
    const full = await getRun(runs[1].id);
    assert.strictEqual(full.input.password, '***');
    assert.strictEqual(full.status, 'ok');
    assert.strictEqual(runs[3].status, 'invalid');
  });

  await t.test('a failure after writes: they are undone (created, changed, deleted)', async () => {
    const keep = await createRecord(contact, { name: 'Keep', email: 'k@x.io' }, ed);
    const gone = await createRecord(contact, { name: 'Gone', email: 'g@x.io' }, ed);
    const before = (await listRecords(contact, { limit: 50 }, ed)).total;
    const def: FlowDef = {
      name: 'undo',
      trigger: { type: 'manual' },
      steps: [
        { id: 'add', type: 'record.create', opts: { collection: 'contact', data: { name: 'New' } } },
        { id: 'change', type: 'record.update', opts: { collection: 'contact', id: (keep as any).id, data: { name: 'Changed' } } },
        { id: 'remove', type: 'record.delete', opts: { collection: 'contact', id: (gone as any).id } },
        { id: 'boom', type: 'test.fail' },
      ],
    };
    const r = await runFlow(def, { who: ed });
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.code, 'boom');
    assert.strictEqual(r.step, 'boom');
    assert.strictEqual((await listRecords(contact, { limit: 50 }, ed)).total, before);
    assert.strictEqual(((await getRecord(contact, (keep as any).id, ed)) as any).name, 'Keep');
    const back = (await getRecord(contact, (gone as any).id, ed)) as any;
    assert.strictEqual(back?.name, 'Gone');
    assert.strictEqual(back?.created_at, (gone as any).created_at);
  });

  await t.test('save a record: created with the filter, then changed; undone after a failure', async () => {
    const save = (note: string, fail = false): FlowDef => ({
      name: 'save',
      trigger: { type: 'manual' },
      steps: [
        { id: 'save', type: 'record.save', opts: { collection: 'contact', filter: { email: 's@x.io', name: { _neq: '' } }, data: { name: 'Sam', note } } },
        ...(fail ? [{ id: 'boom', type: 'test.fail' }] : []),
        { id: 'answer', type: 'respond', opts: { value: '{{steps.save}}' } },
      ],
    });
    const of = async () => (await listRecords(contact, { filter: { email: 's@x.io' }, limit: 5 }, ed)).items as any[];
    const a = await runFlow(save('one'), { who: ed });
    assert.strictEqual(a.ok, true);
    assert.deepStrictEqual((await of()).map((x) => [x.name, x.email, x.note]), [['Sam', 's@x.io', 'one']]);
    const b = await runFlow(save('two'), { who: ed });
    assert.strictEqual((b.output as any).id, (a.output as any).id);
    assert.deepStrictEqual((await of()).map((x) => x.note), ['two']);
    assert.strictEqual((await runFlow(save('three', true), { who: ed })).ok, false);
    assert.deepStrictEqual((await of()).map((x) => x.note), ['two']);
  });

  await t.test('logic: if, loop, set, when, onError, stop, another flow', async () => {
    await saveFlow({ name: 'double', trigger: { type: 'manual' }, steps: [{ id: 'r', type: 'respond', opts: { value: { $expr: 'input.n * 2' } } }] }, 0, 'ed');
    const def: FlowDef = {
      name: 'logic',
      trigger: { type: 'manual' },
      steps: [
        { id: 'total', type: 'set', opts: { name: 'total', value: 0 } },
        {
          id: 'each', type: 'loop', opts: { list: '{{input.items}}', as: 'it' },
          steps: [
            { id: 'add', type: 'set', opts: { name: 'total', value: { $expr: 'vars.total + it.price * it.qty' } } },
            { id: 'big', type: 'set', when: { $expr: 'it.price > 50' }, opts: { name: 'big', value: '{{it.name}}' } },
          ],
        },
        { id: 'check', type: 'if', opts: { cond: { $expr: 'vars.total > 100' } }, steps: [{ id: 'yes', type: 'set', opts: { name: 'level', value: 'high' } }], else: [{ id: 'no', type: 'set', opts: { name: 'level', value: 'low' } }] },
        { id: 'oops', type: 'test.fail', onError: 'continue' },
        { id: 'twice', type: 'flow.run', opts: { flow: 'double', input: { n: '{{vars.total}}' } } },
        { id: 'answer', type: 'respond', opts: { value: { total: '{{vars.total}}', big: '{{vars.big}}', level: '{{vars.level}}', twice: '{{steps.twice}}', error: '{{error.code}}', at: '{{error.step}}' } } },
        { id: 'end', type: 'stop' },
        { id: 'never', type: 'test.fail' },
      ],
    };
    const r = await runFlow(def, { input: { items: [{ name: 'a', price: 10, qty: 3 }, { name: 'b', price: 80, qty: 1 }] }, who: ed });
    assert.strictEqual(r.ok, true, r.message);
    assert.deepStrictEqual(r.output, { total: 110, big: 'b', level: 'high', twice: 220, error: 'boom', at: 'oops' });
    assert.ok(!r.steps.some((s) => s.id === 'never'));
    assert.ok(r.steps.some((s) => s.id === 'double/r'));
  });

  await t.test('switch: the first case that matches, else; dates that exist; a case only in a switch', async () => {
    const def: FlowDef = {
      name: 'sw',
      trigger: { type: 'manual' },
      steps: [
        {
          id: 'by', type: 'switch', opts: { value: '{{input.status}}' },
          steps: [
            { id: 'c_new', type: 'case', opts: { equals: 'new' }, steps: [{ id: 'a1', type: 'respond', opts: { value: 'fresh' } }] },
            { id: 'c_done', type: 'case', opts: { equals: 'paid, done' }, steps: [{ id: 'a2', type: 'respond', opts: { value: 'closed' } }] },
            { id: 'c_late', type: 'case', opts: { equals: 'done' }, steps: [{ id: 'a3', type: 'respond', opts: { value: 'never' } }] },
          ],
          else: [{ id: 'a4', type: 'respond', opts: { value: 'other' } }],
        },
      ],
    };
    const run = async (status: unknown) => (await runFlow(def, { input: { status }, who: ed })).output;
    assert.strictEqual(await run('new'), 'fresh');
    assert.strictEqual(await run('done'), 'closed');
    assert.strictEqual(await run('paid'), 'closed');
    assert.strictEqual(await run('lost'), 'other');
    assert.strictEqual(await run(undefined), 'other');
    const r = await runFlow(def, { input: { status: 'done' }, who: ed });
    assert.strictEqual((r.steps.find((s) => s.id === 'by') as any).output, 'c_done');
    assert.ok(!r.steps.some((s) => s.id === 'c_late' || s.id === 'a3'));
    // a case outside a switch, a step that is not a case inside one
    await assert.rejects(saveFlow({ name: 'bad', trigger: { type: 'manual' }, steps: [{ id: 'c', type: 'case', opts: { equals: 'x' }, steps: [] }] }, 0, 'ed'), /case belongs in a switch/);
    await assert.rejects(saveFlow({ name: 'bad', trigger: { type: 'manual' }, steps: [{ id: 's', type: 'switch', opts: { value: 'x' }, steps: [{ id: 'x', type: 'stop' }] }] }, 0, 'ed'), /holds cases only/);
    // formats: a date must exist, times and date-times
    const fmt = (format: string, value: string) =>
      runFlow({ name: 'fmt', trigger: { type: 'manual' }, steps: [{ id: 'f', type: 'check.format', opts: { value, format, field: 'x' } }] }, { who: ed }).then((x) => x.ok);
    assert.strictEqual(await fmt('date', '2028-02-29'), true);
    assert.strictEqual(await fmt('date', '2026-02-29'), false);
    assert.strictEqual(await fmt('date', '2026-13-01'), false);
    assert.strictEqual(await fmt('time', '23:59'), true);
    assert.strictEqual(await fmt('time', '24:00'), false);
    assert.strictEqual(await fmt('datetime', '2026-12-31 09:30:15'), true);
    assert.strictEqual(await fmt('datetime', '2026-12-31T25:30'), false);
  });

  await t.test('before a record is written: its answer is written too; a refusal stops the write', async () => {
    await saveFlow({
      name: 'tidy',
      trigger: { type: 'record.before', collection: 'contact', actions: ['create'] },
      steps: [
        { id: 'stop_spam', type: 'reject', when: { $expr: "contains(lower(input.name), 'spam')" }, opts: { message: 'No spam', field: 'name' } },
        { id: 'r', type: 'respond', opts: { value: { email: { $expr: 'lower(input.email)' } } } },
      ],
    }, 0, 'ed');
    const rec = (await createRecord(contact, { name: 'Cy', email: 'CY@X.IO' }, ed)) as any;
    assert.strictEqual(((await getRecord(contact, rec.id, ed)) as any).email, 'cy@x.io');
    await assert.rejects(createRecord(contact, { name: 'SPAM bot', email: 'a@b.c' }, ed), (e: any) => e.code === 'invalid' && e.errors?.name?.params?.message === 'No spam');
    // the form's flow writes through the same hook
    const r = await runFlow(form, { input: { name: 'Dee', email: 'DEE@X.IO' }, who: nobody });
    assert.strictEqual((r.output as any).email, 'dee@x.io');
  });

  await t.test('after a record is written: a job; tried again; failed jobs again from the step that failed', async () => {
    const mails: string[] = [];
    setFlowServices({ mail: async (m) => void mails.push(`${m.to.join(',')}|${m.subject}`) });
    await saveFlow({
      name: 'notify',
      trigger: { type: 'record.after', collection: 'contact', actions: ['create'] },
      steps: [
        { id: 'mail', type: 'mail.send', opts: { to: 'office@x.io', subject: 'New: {{input.name}}' } },
        { id: 'flaky', type: 'test.flaky', retry: { max: 1, delay: 0 } },
        { id: 'mark', type: 'record.update', opts: { collection: 'contact', id: '{{input.id}}', data: { note: 'seen' } } },
      ],
    }, 0, 'ed');
    const rec = (await createRecord(contact, { name: 'Eve', email: 'e@x.io' }, ed)) as any;
    let jobs = await listJobs('notify');
    assert.strictEqual(jobs.length, 1);
    assert.strictEqual(jobs[0].status, 'queued');
    // 1st: mail sent, flaky fails, tried again later (delay 0)
    assert.strictEqual(await runJobs(), 1);
    jobs = await listJobs('notify');
    assert.strictEqual(jobs[0].status, 'queued');
    assert.strictEqual(jobs[0].attempts, 1);
    // 2nd: from the failed step (no second mail), fails again: no more tries
    await runJobs(new Date(Date.now() + 1000).toISOString());
    jobs = await listJobs('notify');
    assert.strictEqual(jobs[0].status, 'failed');
    assert.deepStrictEqual(mails, ['office@x.io|New: Eve']);
    // again by hand: works; the record it marks does not start the flow again (an update; and it is running)
    await retryJob(jobs[0].id);
    await runJobs(new Date(Date.now() + 2000).toISOString());
    jobs = await listJobs('notify');
    assert.strictEqual(jobs[0].status, 'done');
    assert.strictEqual(jobs.length, 1);
    assert.strictEqual(((await getRecord(contact, rec.id, ed)) as any).note, 'seen');
    assert.deepStrictEqual(mails, ['office@x.io|New: Eve']);
  });

  await t.test('mails: now, never tried again; who sent the form or wrote the record is told', async () => {
    let sent = 0;
    let down = true;
    setFlowServices({ mail: async () => { if (down) throw new Error('SMTP 421 try later'); sent++; } });
    const mail = { id: 'mail', type: 'mail.send', opts: { to: 'office@x.io', subject: 'Hi' }, retry: { max: 3, delay: 0 } } as any;
    // a form: the error at once, its writes undone, the words of the mail server only in the log
    const send: FlowDef = { name: 'send', trigger: { type: 'form' }, access: { roles: ['public'] }, steps: [
      { id: 'save', type: 'record.create', opts: { collection: 'contact', data: { name: 'Ida' } } }, mail,
    ] };
    await deleteFlow('notify');
    const r = await runFlow(send, { input: {}, who: nobody });
    assert.deepStrictEqual([r.ok, r.code, /421/.test(r.message!), r.detail], [false, 'mail_failed', false, 'SMTP 421 try later']);
    assert.match(String((await getRun(r.runId!))!.steps[1].error), /421/);
    const ida = async () => (await listRecords(contact, { filter: { name: 'Ida' }, limit: 5 }, ed)).items.length;
    assert.strictEqual(await ida(), 0);
    // it goes on after the error: saved, with a warning
    await inRequest(async () => {
      const w = await runFlow({ ...send, steps: [send.steps[0], { ...mail, onError: 'continue' }] }, { input: {}, who: nobody });
      assert.strictEqual(w.ok, true);
      assert.deepStrictEqual(warningsNow().map((x) => x.code), ['mail_failed']);
    });
    assert.strictEqual(await ida(), 1);

    // after a write: with the request that writes, no try later
    await saveFlow({ name: 'tell', trigger: { type: 'record.after', collection: 'contact', actions: ['create'] }, steps: [mail] }, 0, 'ed');
    await inRequest(async () => {
      await createRecord(contact, { name: 'Jo' }, ed);
      assert.deepStrictEqual(warningsNow().map((x) => x.code), ['mail_failed']);
    });
    let [job] = await listJobs('tell');
    assert.strictEqual(job.status, 'failed');
    assert.match(JSON.stringify(job.error), /421/);
    down = false;
    await inRequest(async () => {
      await createRecord(contact, { name: 'Jo' }, ed);
      assert.deepStrictEqual([warningsNow().length, sent], [0, 1]);
      // many writes of one request (an import): the rest from the queue
      for (let i = 0; i < 6; i++) await createRecord(contact, { name: 'Many' }, ed);
      assert.strictEqual(sent, 5);
    });
    await runJobs(new Date(Date.now() + 1000).toISOString());
    assert.strictEqual(sent, 7);
    // from the queue it isn't tried again either
    down = true;
    await createRecord(contact, { name: 'Kim' }, ed);
    await runJobs(new Date(Date.now() + 1000).toISOString());
    [job] = await listJobs('tell');
    assert.deepStrictEqual([job.status, job.attempts], ['failed', 1]);
    await deleteFlow('tell');
    setFlowServices({ mail: async () => {} });
  });

  await t.test('a flow that writes its own collection after a write does not start itself again', async () => {
    await saveFlow({
      name: 'echo',
      trigger: { type: 'record.after', collection: 'contact', actions: ['create'] },
      steps: [{ id: 'again', type: 'record.create', opts: { collection: 'contact', data: { name: 'echo of {{input.name}}' } } }],
    }, 0, 'ed');
    await createRecord(contact, { name: 'Fay' }, ed);
    await runJobs(new Date(Date.now() + 3000).toISOString());
    await runJobs(new Date(Date.now() + 4000).toISOString());
    const echoes = (await listRecords(contact, { filter: { name: { _starts: 'echo of' } }, limit: 10 }, ed)).items.map((x: any) => x.name);
    assert.deepStrictEqual(echoes, ['echo of Fay']);
  });

  await t.test('webhooks: a key apart from the flow, compared; a new key; gone with the flow; not from pages', async () => {
    const hook: FlowDef = { name: 'paid', trigger: { type: 'webhook' }, access: { roles: ['public'] }, steps: [{ id: 'a', type: 'respond', opts: { value: 'success' } }] };
    await saveFlow(hook, 0, 'ed');
    const key = await hookKey('paid');
    assert.match(key, /^[A-Za-z0-9_-]{32}$/);
    assert.strictEqual(await hookKey('paid'), key);
    assert.strictEqual(await hookKeyIs('paid', key), true);
    assert.strictEqual(await hookKeyIs('paid', key.slice(1)), false);
    assert.strictEqual(await hookKeyIs('paid', undefined), false);
    assert.strictEqual(await hookKeyIs('other', key), false);
    const key2 = await hookKey('paid', true);
    assert.notStrictEqual(key2, key);
    assert.strictEqual(await hookKeyIs('paid', key), false);
    assert.ok(!JSON.stringify(await flowVersion('paid', 1)).includes(key2));
    // a page may not run it, even with public in its roles
    assert.strictEqual(mayRunFlow(hook, nobody), false);
    await deleteFlow('paid');
    assert.strictEqual(await hookKeyIs('paid', key2), false);
  });

  await t.test('versions; who may run; schedules', async () => {
    const v2 = await saveFlow({ ...form, steps: form.steps.slice(0, 2) }, 1, 'ed');
    assert.strictEqual(v2, 2);
    await assert.rejects(saveFlow(form, 1, 'ed'), (e: any) => e.code === 'conflict');
    assert.strictEqual((await flowVersion('contact', 1))?.steps.length, 6);
    assert.strictEqual((await flowVersion('contact', 2))?.steps.length, 2);
    await assert.rejects(saveFlow({ name: 'Bad Name', trigger: { type: 'manual' }, steps: [] }, 0, 'ed'), (e: any) => e.code === 'bad_flow');
    await assert.rejects(saveFlow({ name: 'x', trigger: { type: 'manual' }, steps: [{ id: 'a', type: 'nope' }] }, 0, 'ed'), (e: any) => e.code === 'bad_flow');

    const members: FlowDef = { name: 'm', trigger: { type: 'manual' }, access: { roles: ['member'] }, steps: [] };
    assert.strictEqual(mayRunFlow(members, ann), true);
    assert.strictEqual(mayRunFlow(members, nobody), false);
    assert.strictEqual(mayRunFlow({ ...members, access: undefined }, ann), false);
    assert.strictEqual(mayRunFlow({ ...members, trigger: { type: 'record.after', collection: 'contact' } }, ann), false);
    assert.strictEqual(mayRunFlow({ ...members, access: undefined }, ed), true);

    await saveFlow({ name: 'nightly', trigger: { type: 'schedule', every: 60, days: [1, 3], tz: 'Asia/Shanghai' }, steps: [{ id: 'n', type: 'record.count', opts: { collection: 'contact' } }] }, 0, 'ed');
    await assert.rejects(saveFlow({ name: 'weekly', trigger: { type: 'schedule', every: 10080 }, steps: [] }, 0, 'ed'), (e: any) => e.code === 'bad_flow');
    await assert.rejects(saveFlow({ name: 'weekly', trigger: { type: 'schedule', at: '03:00', tz: 'Mars/Base' }, steps: [] }, 0, 'ed'), (e: any) => e.code === 'bad_flow');
    // a job of lupine.api each: its time, and it queues a run
    const jobs = await flowJobs();
    const nightly = jobs.find((j) => j.name === 'flow:nightly')!;
    assert.deepStrictEqual(nightly.when, { every: 60, days: [1, 3], tz: 'Asia/Shanghai' });
    assert.deepStrictEqual(scheduleOf({ at: '03:30, 15:00' }), { at: ['03:30', '15:00'] });
    assert.strictEqual((await listJobs('nightly')).length, 0);
    await nightly.fn({ slot: '2026-12-16T11:00' });
    assert.strictEqual((await listJobs('nightly')).length, 1);
    await runJobs(new Date(Date.now() + 5000).toISOString());
    assert.strictEqual((await listJobs('nightly'))[0].status, 'done');
    assert.strictEqual(typeof (await enqueue('nightly', {}, { who: ed, via: 'manual' })), 'number');
  });
});

test('a step without an option it needs is a problem before it is saved', () => {
  const def = (opts: object, off?: boolean) =>
    ({ name: 'f', trigger: { type: 'manual' }, steps: [{ id: 'rule', type: 'check.rule', opts, ...(off ? { off } : {}) }] }) as any;
  assert.deepStrictEqual(problemsOf(def({ cond: { $expr: 'true' }, field: 'x', message: 'm' })), []);
  const missing = problemsOf(def({ cond: { $expr: 'true' }, message: '' }));
  assert.strictEqual(missing.length, 1);
  assert.strictEqual(missing[0].step, 'rule');
  assert.match(missing[0].message, /field, message are needed/);
  // a step that is switched off is not run
  assert.deepStrictEqual(problemsOf(def({}, true)), []);
  // nested steps too
  const nested = { name: 'g', trigger: { type: 'manual' }, steps: [{ id: 'when', type: 'if', opts: { cond: { $expr: 'true' } }, steps: [{ id: 'save', type: 'record.create', opts: {} }] }] } as any;
  assert.ok(problemsOf(nested).some((p) => p.step === 'save' && /collection/.test(p.message)));
});
