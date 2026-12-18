// The actions that flows have from the start: checks of the input, records, logic, mail, numbers in turn, requests to
// other servers. An app adds its own with defineAction (lupine.cms/api).

import { lookup } from 'dns/promises';
import { isIP } from 'net';
import { getPath } from '../shared/expr';
import { isObject } from '../shared/model';
import { CollectionDef, Filter } from '../shared/collections';
import { createRecord, DataError, deleteRecord, getCollection, getRecord, listRecords, restoreRecord, updateRecord, Who } from './collections';
import { changed, db, now } from './db';
import { defineAction, FlowContext, FlowError } from './flows';
import type { OptionDef } from '../shared/flows';

const zhen = (zh: string, en: string) => ({ zh, en });
const msg: OptionDef = { name: 'message', type: 'text', label: zhen('错误提示', 'Message'), hint: zhen('空：默认的提示', 'Empty: the usual one') };
const field: OptionDef = { name: 'field', type: 'text', label: zhen('哪个字段', 'Field'), raw: true, required: true, hint: zhen('错误显示在表单的这个字段下面', 'The form shows the error under this field') };
const value: OptionDef = { name: 'value', type: 'value', label: zhen('值', 'Value'), hint: zhen('{{input.email}}', '{{input.email}}') };
const coll: OptionDef = { name: 'collection', type: 'collection', label: zhen('集合', 'Collection'), required: true, raw: true };

const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
const params = (o: { message?: unknown }, more?: { [k: string]: unknown }) => (o.message ? { ...(more || {}), message: o.message } : more);
const fail = (ctx: FlowContext, o: { [key: string]: any }, error: string, more?: { [k: string]: unknown }) =>
  ctx.invalid(String(o.field), error, params(o, more));

/** a collection, or an error of the step */
const collection = async (name: unknown): Promise<CollectionDef> => {
  const def = typeof name === 'string' ? await getCollection(name) : undefined;
  if (!def) throw new FlowError(500, 'no_collection', `No collection ${name}.`);
  return def;
};
/** flows write as editors (any field, any record), in the name of who started the run (created_by) */
const asFlow = (ctx: FlowContext): Who => ({ user: ctx.who.user, editor: true });
const idOf = (v: unknown) => {
  const n = Number(isObject(v) ? (v as any).id : v);
  if (!Number.isInteger(n) || n <= 0) throw new FlowError(400, 'no_record', `Not an id: ${JSON.stringify(v)}.`);
  return n;
};
const filterOf = (v: unknown): Filter | undefined => (isObject(v) ? (v as Filter) : undefined);

// ---- checks (the run goes on to the end of the checks; all their errors come back together)

defineAction({
  type: 'check.required',
  label: zhen('检查：必填', 'Check: required'),
  group: 'check',
  mode: 'check',
  options: [{ name: 'fields', type: 'paths', label: zhen('字段', 'Fields'), raw: true, required: true, hint: zhen('输入的名字：name, email（或路径 input.a.b）', 'Names of the input: name, email (or paths: input.a.b)') }, msg],
  run: (o, ctx) => {
    const list = Array.isArray(o.fields) ? o.fields.map(String) : String(o.fields || '').split(',').map((x) => x.trim()).filter(Boolean);
    const missing: string[] = [];
    for (const p of list) {
      const v = p.includes('.') ? getPath(ctx.scope, p) : getPath(ctx.scope.input, p);
      const name = p.split('.').pop()!;
      if (empty(typeof v === 'string' ? v.trim() : v)) {
        missing.push(name);
        ctx.invalid(name, 'required', params(o));
      }
    }
    return missing.length ? { missing } : true;
  },
});

defineAction({
  type: 'check.email',
  label: zhen('检查：邮箱', 'Check: email'),
  group: 'check',
  mode: 'check',
  options: [value, field, msg],
  run: (o, ctx) => {
    if (empty(o.value)) return true;
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(o.value).trim());
    if (!ok) fail(ctx, o, 'email');
    return ok;
  },
});

defineAction({
  type: 'check.length',
  label: zhen('检查：长度', 'Check: length'),
  group: 'check',
  mode: 'check',
  options: [value, field, { name: 'min', type: 'number', label: zhen('最少几个字', 'At least') }, { name: 'max', type: 'number', label: zhen('最多几个字', 'At most') }, msg],
  run: (o, ctx) => {
    if (empty(o.value)) return true;
    const n = [...String(o.value)].length;
    if (o.min !== undefined && n < Number(o.min)) return (fail(ctx, o, 'too_short', { min: o.min }), false);
    if (o.max !== undefined && n > Number(o.max)) return (fail(ctx, o, 'too_long', { max: o.max }), false);
    return true;
  },
});

defineAction({
  type: 'check.range',
  label: zhen('检查：数的范围', 'Check: a number between'),
  group: 'check',
  mode: 'check',
  options: [value, field, { name: 'min', type: 'number', label: zhen('最小', 'Smallest') }, { name: 'max', type: 'number', label: zhen('最大', 'Largest') }, msg],
  run: (o, ctx) => {
    if (empty(o.value)) return true;
    const n = Number(o.value);
    if (!Number.isFinite(n)) return (fail(ctx, o, 'number'), false);
    if (o.min !== undefined && n < Number(o.min)) return (fail(ctx, o, 'too_small', { min: o.min }), false);
    if (o.max !== undefined && n > Number(o.max)) return (fail(ctx, o, 'too_big', { max: o.max }), false);
    return true;
  },
});

defineAction({
  type: 'check.same',
  label: zhen('检查：两个值一样', 'Check: the same'),
  group: 'check',
  mode: 'check',
  hint: zhen('密码和确认密码', 'A password and its repeat'),
  options: [value, { name: 'other', type: 'value', label: zhen('另一个值', 'The other'), hint: zhen('{{input.password2}}', '{{input.password2}}') }, field, msg],
  run: (o, ctx) => {
    const ok = String(o.value ?? '') === String(o.other ?? '');
    if (!ok) fail(ctx, o, 'same');
    return ok;
  },
});

/** a date that exists (2026-02-30 does not) */
const realDate = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};
const realTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(s);
const FORMATS: { [name: string]: (s: string) => boolean } = {
  digits: (s) => /^[0-9]+$/.test(s),
  letters: (s) => /^[A-Za-z]+$/.test(s),
  alnum: (s) => /^[A-Za-z0-9]+$/.test(s),
  phone: (s) => /^\+?[0-9][0-9 \-()]{5,19}$/.test(s),
  mobile_cn: (s) => /^1[3-9][0-9]{9}$/.test(s),
  zip_cn: (s) => /^[0-9]{6}$/.test(s),
  date: realDate,
  time: realTime,
  datetime: (s) => {
    const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(:\d{2})?)$/.exec(s);
    return !!m && realDate(m[1]) && realTime(m[2]);
  },
  url: (s) => /^https?:\/\/[^\s]+$/.test(s),
};

defineAction({
  type: 'check.format',
  label: zhen('检查：格式', 'Check: a format'),
  group: 'check',
  mode: 'check',
  options: [
    value,
    {
      name: 'format', type: 'select', label: zhen('格式', 'Format'), required: true, raw: true,
      options: [
        { value: 'digits', label: zhen('数字', 'Digits') }, { value: 'letters', label: zhen('字母', 'Letters') }, { value: 'alnum', label: zhen('字母和数字', 'Letters and digits') },
        { value: 'phone', label: zhen('电话', 'Phone') }, { value: 'mobile_cn', label: zhen('中国手机号', 'Mobile (China)') }, { value: 'zip_cn', label: zhen('中国邮编', 'Post code (China)') },
        { value: 'date', label: zhen('日期 2026-12-31', 'Date 2026-12-31') }, { value: 'time', label: zhen('时间 09:30', 'Time 09:30') },
        { value: 'datetime', label: zhen('日期时间 2026-12-31 09:30', 'Date and time 2026-12-31 09:30') }, { value: 'url', label: zhen('网址', 'Web address') },
      ],
    },
    field,
    msg,
  ],
  run: (o, ctx) => {
    if (empty(o.value)) return true;
    const test = FORMATS[String(o.format)];
    if (!test) throw new FlowError(500, 'bad_step', `No format ${o.format}.`);
    const ok = test(String(o.value).trim());
    if (!ok) fail(ctx, o, 'format');
    return ok;
  },
});

defineAction({
  type: 'check.unique',
  label: zhen('检查：没有重复', 'Check: not taken'),
  group: 'check',
  mode: 'check',
  options: [
    coll,
    { name: 'by', type: 'text', label: zhen('按集合的字段', 'Field of the collection'), raw: true, required: true },
    value,
    { name: 'except', type: 'value', label: zhen('除了这条记录', 'Except the record'), hint: zhen('修改时：{{input.id}}', 'When changing one: {{input.id}}') },
    field,
    msg,
  ],
  run: async (o, ctx) => {
    if (empty(o.value)) return true;
    const def = await collection(o.collection);
    const filter: Filter = { [String(o.by)]: o.value };
    if (!empty(o.except)) filter.id = { _neq: idOf(o.except) };
    const r = await listRecords(def, { filter, limit: 1, fields: ['id'] }, asFlow(ctx));
    if (r.total) fail(ctx, o, 'unique');
    return !r.total;
  },
});

defineAction({
  type: 'check.rule',
  label: zhen('检查：条件', 'Check: a condition'),
  group: 'check',
  mode: 'check',
  hint: zhen('条件不成立时报错：{{ input.end > input.start }}', 'An error when it is not true: {{ input.end > input.start }}'),
  options: [{ name: 'cond', type: 'expr', label: zhen('要成立的条件', 'Must be true'), required: true }, field, { ...msg, required: true }],
  run: (o, ctx) => {
    if (!o.cond) fail(ctx, o, 'message');
    return !!o.cond;
  },
});

// ---- records

defineAction({
  type: 'record.create',
  label: zhen('新建记录', 'Create a record'),
  group: 'record',
  mode: 'save',
  options: [coll, { name: 'data', type: 'data', label: zhen('数据', 'Data'), required: true, hint: zhen('{{input}}，或每个字段一个值', '{{input}}, or a value for each field') }],
  run: async (o, ctx) => {
    const def = await collection(o.collection);
    if (!isObject(o.data)) throw new FlowError(500, 'bad_step', 'Data: an object.');
    const r = await createRecord(def, o.data as { [k: string]: unknown }, asFlow(ctx));
    const id = Number((r as any).id);
    ctx.undo(() => deleteRecord(def, id, { user: null, editor: true }));
    return r;
  },
});

defineAction({
  type: 'record.update',
  label: zhen('修改记录', 'Change a record'),
  group: 'record',
  mode: 'save',
  options: [coll, { name: 'id', type: 'value', label: 'id', required: true }, { name: 'data', type: 'data', label: zhen('改成', 'New values'), required: true }],
  run: async (o, ctx) => {
    const def = await collection(o.collection);
    const id = idOf(o.id);
    if (!isObject(o.data)) throw new FlowError(500, 'bad_step', 'Data: an object.');
    const editor: Who = { user: null, editor: true };
    const old = await getRecord(def, id, editor);
    if (!old) throw new DataError(404, 'no_record', `No record ${id}.`);
    const r = await updateRecord(def, id, o.data as { [k: string]: unknown }, asFlow(ctx));
    const back: { [k: string]: unknown } = {};
    for (const k of Object.keys(o.data as object)) if (k in old) back[k] = (old as any)[k];
    ctx.undo(() => updateRecord(def, id, back, editor));
    return r;
  },
});

defineAction({
  type: 'record.save',
  label: zhen('保存记录（有就改，没有就建）', 'Save a record (change it, or create it)'),
  group: 'record',
  mode: 'save',
  hint: zhen('按条件找：找到了改第一条，没有就新建（条件里 字段 = 值 的也写进新记录）', 'The filter finds it: the first one is changed, or a new one is made (with the field = value of the filter)'),
  options: [
    coll,
    { name: 'filter', type: 'filter', label: zhen('哪一条', 'Which one'), required: true, hint: zhen('{"member": "{{user.id}}"}', '{"member": "{{user.id}}"}') },
    { name: 'data', type: 'data', label: zhen('数据', 'Data'), required: true },
  ],
  run: async (o, ctx) => {
    const def = await collection(o.collection);
    const filter = filterOf(o.filter);
    if (!filter || !Object.keys(filter).length) throw new FlowError(500, 'bad_step', 'Which one: a filter.');
    if (!isObject(o.data)) throw new FlowError(500, 'bad_step', 'Data: an object.');
    const data = o.data as { [k: string]: unknown };
    const editor: Who = { user: null, editor: true };
    const old = (await listRecords(def, { filter, limit: 1 }, editor)).items[0] as { [k: string]: unknown } | undefined;
    if (old) {
      const id = Number(old.id);
      const r = await updateRecord(def, id, data, asFlow(ctx));
      const back: { [k: string]: unknown } = {};
      for (const k of Object.keys(data)) if (k in old) back[k] = old[k];
      ctx.undo(() => updateRecord(def, id, back, editor));
      return r;
    }
    // the plain field = value of the filter go into the new record (not the conditions: {price: {_gt: 0}})
    const keys: { [k: string]: unknown } = {};
    for (const [k, v] of Object.entries(filter)) if (!k.startsWith('_') && (v === null || typeof v !== 'object')) keys[k] = v;
    const r = await createRecord(def, { ...keys, ...data }, asFlow(ctx));
    const id = Number((r as any).id);
    ctx.undo(() => deleteRecord(def, id, editor));
    return r;
  },
});

defineAction({
  type: 'record.delete',
  label: zhen('删除记录', 'Delete a record'),
  group: 'record',
  mode: 'save',
  options: [coll, { name: 'id', type: 'value', label: 'id', required: true }],
  run: async (o, ctx) => {
    const def = await collection(o.collection);
    const id = idOf(o.id);
    const old = await getRecord(def, id, { user: null, editor: true });
    if (!old) throw new DataError(404, 'no_record', `No record ${id}.`);
    await deleteRecord(def, id, asFlow(ctx));
    ctx.undo(() => restoreRecord(def, old as { [k: string]: unknown }));
    return true;
  },
});

const expand: OptionDef = { name: 'expand', type: 'fields', label: zhen('展开关联', 'Expand references'), raw: true };
defineAction({
  type: 'record.get',
  label: zhen('取一条记录', 'Get a record'),
  group: 'record',
  mode: 'any',
  options: [coll, { name: 'id', type: 'value', label: zhen('id（或用条件）', 'id (or a filter)') }, { name: 'filter', type: 'filter', label: zhen('条件', 'Filter') }, expand],
  run: async (o, ctx) => {
    const def = await collection(o.collection);
    const ex = Array.isArray(o.expand) ? o.expand.map(String) : undefined;
    if (!empty(o.id)) return getRecord(def, idOf(o.id), asFlow(ctx), ex);
    const r = await listRecords(def, { filter: filterOf(o.filter), limit: 1, expand: ex }, asFlow(ctx));
    return r.items[0] ?? null;
  },
});

defineAction({
  type: 'record.list',
  label: zhen('取记录列表', 'List records'),
  group: 'record',
  mode: 'any',
  options: [
    coll,
    { name: 'filter', type: 'filter', label: zhen('条件', 'Filter') },
    { name: 'sort', type: 'fields', label: zhen('排序', 'Order'), raw: true, hint: zhen('-created_at, title', '-created_at, title') },
    { name: 'limit', type: 'number', label: zhen('最多', 'At most'), hint: zhen('默认 50，最多 200', '50 by default, 200 at most') },
    expand,
  ],
  run: async (o, ctx) => {
    const def = await collection(o.collection);
    const r = await listRecords(
      def,
      { filter: filterOf(o.filter), sort: Array.isArray(o.sort) ? o.sort.map(String) : undefined, limit: Number(o.limit) || 50, expand: Array.isArray(o.expand) ? o.expand.map(String) : undefined },
      asFlow(ctx),
    );
    return r.items;
  },
});

defineAction({
  type: 'record.count',
  label: zhen('数记录', 'Count records'),
  group: 'record',
  mode: 'any',
  options: [coll, { name: 'filter', type: 'filter', label: zhen('条件', 'Filter') }],
  run: async (o, ctx) => (await listRecords(await collection(o.collection), { filter: filterOf(o.filter), limit: 1, fields: ['id'] }, asFlow(ctx))).total,
});

// ---- logic

defineAction({
  type: 'if',
  label: zhen('如果', 'If'),
  group: 'logic',
  mode: 'any',
  nested: 'if',
  options: [{ name: 'cond', type: 'expr', label: zhen('条件', 'Condition'), raw: true, required: true, hint: zhen('input.amount > 100', 'input.amount > 100') }],
});

defineAction({
  type: 'loop',
  label: zhen('对每一项', 'For each'),
  group: 'logic',
  mode: 'any',
  nested: 'loop',
  options: [
    { name: 'list', type: 'value', label: zhen('列表', 'List'), raw: true, required: true, hint: zhen('{{steps.list1}}', '{{steps.list1}}') },
    { name: 'as', type: 'text', label: zhen('每一项叫', 'Each is called'), raw: true, hint: 'item' },
  ],
});

defineAction({
  type: 'switch',
  label: zhen('按值分开', 'Switch'),
  group: 'logic',
  mode: 'any',
  nested: 'switch',
  hint: zhen('第一个值对上的情况运行；都不是时运行「都不是」', 'The first case whose value matches runs; none: the else steps'),
  options: [{ name: 'value', type: 'value', label: zhen('看哪个值', 'Value'), raw: true, required: true, hint: zhen('{{input.status}}', '{{input.status}}') }],
});

defineAction({
  type: 'case',
  label: zhen('情况', 'Case'),
  group: 'logic',
  mode: 'any',
  nested: 'case',
  options: [{ name: 'equals', type: 'text', label: zhen('值是', 'Value is'), raw: true, required: true, hint: zhen('多个用逗号分开：paid, done', 'Several with commas: paid, done') }],
});

defineAction({
  type: 'set',
  label: zhen('设置变量', 'Set a variable'),
  group: 'logic',
  mode: 'any',
  options: [{ name: 'name', type: 'text', label: zhen('名字', 'Name'), raw: true, required: true, hint: zhen('vars.名字', 'vars.name') }, { ...value, required: false }],
  run: (o, ctx) => {
    const name = String(o.name);
    if (!/^[A-Za-z_]\w{0,40}$/.test(name)) throw new FlowError(500, 'bad_step', `Not a name: ${name}.`);
    ctx.scope.vars[name] = o.value;
    return o.value;
  },
});

defineAction({
  type: 'respond',
  label: zhen('回答', 'Answer'),
  group: 'logic',
  mode: 'any',
  hint: zhen('表单的「提交成功后」拿到它（record）；记录写入前的流程：和记录一起写入', "A form's success gets it (record); before a record is written: written with it"),
  options: [value],
  run: (o, ctx) => {
    ctx.respond(o.value);
    return o.value;
  },
});

defineAction({
  type: 'reject',
  label: zhen('拒绝', 'Refuse'),
  group: 'logic',
  mode: 'check',
  options: [{ ...msg, required: true }, { ...field, required: false, hint: zhen('空：不是某个字段的错误', 'Empty: not of a field') }],
  run: (o) => {
    const message = String(o.message);
    if (o.field) throw new FlowError(400, 'invalid', message, { [String(o.field)]: { error: 'message', params: { message } } });
    throw new FlowError(400, 'rejected', message);
  },
});

defineAction({
  type: 'stop',
  label: zhen('结束', 'Stop'),
  group: 'logic',
  mode: 'any',
  options: [],
  run: (_, ctx) => ctx.stop(),
});

defineAction({
  type: 'flow.run',
  label: zhen('运行另一个流程', 'Run another flow'),
  group: 'logic',
  mode: 'any',
  options: [{ name: 'flow', type: 'flow', label: zhen('流程', 'Flow'), raw: true, required: true }, { name: 'input', type: 'data', label: zhen('给它的输入', 'Its input') }],
  run: (o, ctx) => ctx.runFlow(String(o.flow), o.input ?? {}),
});

// ---- messages

defineAction({
  type: 'mail.send',
  label: zhen('发邮件', 'Send a mail'),
  group: 'message',
  mode: 'save',
  hint: zhen('应用要提供发信的方式（CmsApi 的 mail）', 'The app gives the way to send (mail of CmsApi)'),
  options: [
    { name: 'to', type: 'text', label: zhen('收件人', 'To'), required: true, hint: zhen('逗号分开；{{env.SITE_MAIL}}', 'Commas between; {{env.SITE_MAIL}}') },
    { name: 'subject', type: 'text', label: zhen('标题', 'Subject'), required: true },
    { name: 'text', type: 'longtext', label: zhen('正文', 'Text') },
    { name: 'html', type: 'longtext', label: 'HTML' },
    { name: 'replyTo', type: 'text', label: zhen('回复到', 'Reply to') },
  ],
  run: async (o, ctx) => {
    const send = ctx.services.mail;
    if (!send) throw new FlowError(500, 'no_mail', 'The app has no way to send mail (the mail option of CmsApi).');
    const to = String(o.to).split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
    if (!to.length || to.some((x) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x))) throw new FlowError(400, 'bad_mail', `Not mail addresses: ${o.to}.`);
    if (to.length > 50) throw new FlowError(400, 'bad_mail', '50 addresses at most.');
    await send({ to, subject: String(o.subject).slice(0, 300), text: o.text ? String(o.text) : undefined, html: o.html ? String(o.html) : undefined, replyTo: o.replyTo ? String(o.replyTo) : undefined });
    return { to };
  },
});

// ---- data

defineAction({
  type: 'counter.next',
  label: zhen('下一个编号', 'Next number'),
  group: 'data',
  mode: 'save',
  hint: zhen('订单号：前缀 + 补零的数字（A000123）', 'Order numbers: a prefix and a padded number (A000123)'),
  options: [
    { name: 'name', type: 'text', label: zhen('计数器', 'Counter'), required: true, hint: zhen('每天从头开始：pickup-{{today()}}', 'From the start each day: pickup-{{today()}}') },
    { name: 'start', type: 'number', label: zhen('从几开始', 'Starts at'), raw: true },
    { name: 'prefix', type: 'text', label: zhen('前缀', 'Prefix') },
    { name: 'digits', type: 'number', label: zhen('位数（补零）', 'Digits (padded)'), raw: true },
  ],
  run: async (o) => {
    const name = `counter:${String(o.name).slice(0, 60)}`;
    const d = await db();
    for (let i = 0; i < 20; i++) {
      const row = await d.selectOneRow<{ value: string }>('$__cms_setting', ['value'], { name });
      if (!row) {
        const first = Number(o.start ?? 1) || 1;
        try {
          await d.insertObject('$__cms_setting', { name, value: String(first), updated_at: now() });
          return shape(first, o);
        } catch {
          continue; // made by another at the same time
        }
      }
      const next = Number(row.value) + 1;
      const r = await d.execute('UPDATE $__cms_setting SET value = ?, updated_at = ? WHERE name = ? AND value = ?', [String(next), now(), name, row.value]);
      if (changed(r)) return shape(next, o);
    }
    throw new FlowError(503, 'busy', 'The counter is busy; try again.');
  },
});
const shape = (n: number, o: { prefix?: unknown; digits?: unknown }) => {
  const digits = Math.min(20, Math.max(0, Number(o.digits) || 0));
  if (!o.prefix && !digits) return n;
  return `${o.prefix ?? ''}${String(n).padStart(digits, '0')}`;
};

/** an address on this machine or a private network: not for requests from flows */
const privateAddress = (ip: string): boolean => {
  if (isIP(ip) === 6) {
    const x = ip.toLowerCase();
    if (x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80')) return true;
    const m = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
    return m ? privateAddress(m[1]) : false;
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
};
defineAction({
  type: 'http.request',
  label: zhen('请求别的服务器', 'Request another server'),
  group: 'data',
  mode: 'save',
  hint: zhen('只能是公网的 http(s) 地址；最多 1 MB，最长 30 秒', 'Public http(s) addresses only; 1 MB, 30 seconds at most'),
  options: [
    { name: 'method', type: 'select', label: zhen('方法', 'Method'), raw: true, options: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => ({ value: m })) },
    { name: 'url', type: 'text', label: zhen('地址', 'Address'), required: true },
    { name: 'headers', type: 'data', label: zhen('请求头', 'Headers') },
    { name: 'body', type: 'value', label: zhen('内容（JSON）', 'Body (JSON)') },
    { name: 'timeout', type: 'number', label: zhen('超时（秒）', 'Time out (seconds)'), raw: true },
  ],
  run: async (o) => {
    let url: URL;
    try {
      url = new URL(String(o.url));
    } catch {
      throw new FlowError(400, 'bad_url', `Not an address: ${o.url}.`);
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new FlowError(400, 'bad_url', 'http or https only.');
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) throw new FlowError(400, 'bad_url', 'Not to this machine.');
    const ips = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((x) => x.address);
    if (!ips.length) throw new FlowError(502, 'no_host', `No such host: ${host}.`);
    if (ips.some(privateAddress)) throw new FlowError(400, 'bad_url', 'Not to a private network.');
    const method = String(o.method || 'GET').toUpperCase();
    const headers: { [k: string]: string } = {};
    if (isObject(o.headers)) for (const [k, v] of Object.entries(o.headers)) headers[k] = String(v);
    let body: string | undefined;
    if (o.body !== undefined && o.body !== null && method !== 'GET') {
      body = typeof o.body === 'string' ? o.body : JSON.stringify(o.body);
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/json';
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), Math.min(30, Math.max(1, Number(o.timeout) || 10)) * 1000);
    try {
      const r = await fetch(url, { method, headers, body, signal: ctl.signal, redirect: 'manual' });
      const reader = r.body?.getReader();
      const parts: Uint8Array[] = [];
      let size = 0;
      while (reader) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        size += chunk.length;
        if (size > 1024 * 1024) {
          ctl.abort();
          throw new FlowError(502, 'too_big', 'The answer is bigger than 1 MB.');
        }
        parts.push(chunk);
      }
      const text = Buffer.concat(parts).toString('utf8');
      let data: unknown = text;
      if ((r.headers.get('content-type') || '').includes('json')) {
        try {
          data = JSON.parse(text);
        } catch {
          // as text
        }
      }
      return { status: r.status, ok: r.ok, body: data };
    } catch (e: any) {
      if (e instanceof FlowError) throw e;
      throw new FlowError(502, e?.name === 'AbortError' ? 'timeout' : 'http', e?.name === 'AbortError' ? 'It took too long.' : String(e?.message || e));
    } finally {
      clearTimeout(timer);
    }
  },
});
