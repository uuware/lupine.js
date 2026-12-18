// The blocks of data: List (its item slot for each record of a list, with links to the other pages), Form (a record of
// a collection: a new one, or one to change), FormField (a field of the form's collection: an input by its type) and
// FormSubmit (sends the form; any button may too, with the action form.submit).

import { Child, createSignal, For, onCleanup, serverRequest, Text, untrack, View } from 'lupine.native.core';
import { Checkbox, col, DatePicker, DateTimePicker, Field, PasswordField, Radio, Select, TextField, Toast, webHref } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import './basic';
import { defineBlock, getBlock, labelOf } from './registry';
import { num, slotOrDrop } from './common';
import { buttonView } from './basic';
import { cellWidth, colsFields } from './layout';
import { isObject, Value } from '../shared/model';
import { resolveNamed } from '../shared/values';
import { scopeOf } from '../render/context';
import { checkValue, CollectionField, errorText, FormCollection, ValueError } from '../shared/collections';
import { navigator, pathIn } from '../render/nav';
import { runActions } from '../render/actions';
import { cmsData, cmsFlow, cmsMember, reloadPages } from '../render/client';
import { ACCOUNT_LABELS, accountForm, AccountForm } from '../shared/account';
import type { BlockArgs } from '../render/args';
import type { RenderCtx } from '../render/context';

const L = (en: string, zh: string) => ({ en, zh });
/** a text of a field now */
const textNow = (b: BlockArgs, name: string) => {
  const v = b.text(name);
  return typeof v === 'function' ? untrack(v) : v;
};

// ---- List

/** the items of a value: a list, or what a collection gives ({ items, page, pages }) */
const listOf = (v: unknown): { items: readonly unknown[]; page: number; pages: number } => {
  if (Array.isArray(v)) return { items: v, page: 1, pages: 1 };
  if (isObject(v) && Array.isArray((v as any).items)) return { items: (v as any).items, page: num((v as any).page, 1), pages: num((v as any).pages, 1) };
  return { items: [], page: 1, pages: 1 };
};

defineBlock({
  type: 'List',
  label: L('List', '列表'),
  category: 'data',
  icon: icons.layoutList,
  fields: [
    {
      name: 'items', type: 'json', label: L('Data', '数据'), default: [], bindable: true,
      hint: L('A data source of the page (records of a collection), or a list', '页面的数据源（集合的记录），或一个列表'),
    },
    ...colsFields([1, 0, 0, 0]),
    { name: 'gap', type: 'number', label: L('Gap', '间距'), default: 16 },
    { name: 'max', type: 'number', label: L('At most', '最多显示'), default: 0, min: 0, hint: L('0: all', '0：全部') },
    { name: 'pager', type: 'switch', label: L('Page links', '分页链接'), default: true, hint: L('When the data has more pages (?page=2)', '数据有多页时（?page=2）') },
  ],
  slots: [{ name: 'item', label: L('Each item', '每一项') }, { name: 'empty', label: L('When there is none', '没有数据时') }],
  render: (b) => {
    const gap = num(b.get('gap'), 16);
    const max = num(b.get('max'), 0);
    const { width, one } = cellWidth(b);
    const data = () => listOf(b.get('items'));
    const items = () => (max > 0 ? data().items.slice(0, max) : data().items);
    const zh = b.ctx.lang.startsWith('zh');
    const itemCtx = (item: unknown, index: number): Partial<RenderCtx> => ({ locals: { ...b.ctx.locals, item, index } });
    if (b.ctx.editing) {
      // the designer: the item once (with the first record), then what is shown without data
      const all = untrack(items);
      const note = { fontSize: 12, color: col('textTertiary') };
      return (
        <View testID={b.testID} style={{ gap: 8, ...b.view }}>
          {slotOrDrop(b, 'item', zh ? '+ 每一项（用 item 取数据）' : '+ each item (its data: item)', itemCtx(all[0] ?? {}, 0))}
          <Text style={note}>{zh ? `列表：${all.length} 项，这里只显示第一项` : `List: ${all.length} items, only the first is shown here`}</Text>
          <Text style={note}>{zh ? '没有数据时：' : 'When there is none:'}</Text>
          {slotOrDrop(b, 'empty', zh ? '+ 没有数据时显示' : '+ shown when there is none')}
        </View>
      );
    }
    const cell = (item: unknown, i: () => number) => b.slot('item', itemCtx(item, untrack(i)));
    const rows = () =>
      one ? (
        <View style={{ gap }}>
          <For each={items}>{(item, i) => <View>{cell(item, i)}</View>}</For>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -gap / 2, marginBottom: -gap }}>
          <For each={items}>{(item, i) => <View style={{ width, paddingHorizontal: gap / 2, paddingBottom: gap }}>{cell(item, i)}</View>}</For>
        </View>
      );
    const empty = () => items().length === 0;
    return (
      <View testID={b.testID} style={b.view}>
        {() => (empty() ? b.slot('empty') : rows())}
        {() => {
          const d = data();
          return b.get('pager') !== false && d.pages > 1 ? <Pager b={b} page={d.page} pages={d.pages} gap={gap} /> : null;
        }}
      </View>
    );
  },
});

/** the previous and the next page (?page=n of this address) */
const Pager = (p: { b: BlockArgs; page: number; pages: number; gap: number }) => {
  const { b } = p;
  const zh = b.ctx.lang.startsWith('zh');
  const id = b.testID || 'list';
  const link = (n: number, text: string, part: string) => {
    const path = pathIn(n > 1 ? `${b.ctx.path}?page=${n}` : b.ctx.path, b.ctx.lang, b.ctx.site);
    return (
      <Text testID={`${id}:${part}`} href={webHref(path)} onPress={() => navigator.go(path)} style={{ fontSize: 15, color: col('primary'), paddingVertical: 6, paddingHorizontal: 12 }}>
        {text}
      </Text>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: p.gap }}>
      {p.page > 1 ? link(p.page - 1, zh ? '‹ 上一页' : '‹ Previous', 'prev') : null}
      <Text testID={`${id}:page`} style={{ fontSize: 14, color: col('textSecondary') }}>{`${p.page} / ${p.pages}`}</Text>
      {p.page < p.pages ? link(p.page + 1, zh ? '下一页 ›' : 'Next ›', 'next') : null}
    </View>
  );
};

// ---- Form

/** what the blocks inside a Form get (ctx.up.form) */
export interface FormApi {
  /** the start of the testIDs of its fields: its anchor, or the collection */
  key: string;
  collection: () => FormCollection | undefined;
  field: (name: string) => CollectionField | undefined;
  value: (name: string) => unknown;
  set: (name: string, value: unknown) => void;
  error: (name: string) => string | undefined;
  busy: () => boolean;
  /** true: it was saved */
  submit: () => Promise<boolean>;
  /** a FormField says that the form has its field (only those are sent) */
  register: (name: string) => void;
}
export const formOf = (ctx: RenderCtx) => ctx.up?.form as FormApi | undefined;

const GENERAL: { [code: string]: { en: string; zh: string } } = {
  sign_in: L('Sign in first.', '请先登录。'),
  wrong_login: L('The email or the password is wrong.', '邮箱或密码不对。'),
  disabled: L('This account is switched off.', '这个账号已停用。'),
  no_signup: L('Signing up is closed.', '现在不能注册。'),
  no_members: L('This site has no accounts.', '这个网站没有会员账号。'),
  forbidden: L('You may not do this.', '没有权限。'),
  too_many: L('Too many at once. Try again in a minute.', '提交太频繁，请稍后再试。'),
  offline: L('No connection to the site.', '无法连接服务器。'),
  no_record: L('The record is not there (any more).', '这条记录不存在了。'),
  no_collection: L('The form has no collection.', '表单没有对应的集合。'),
  invalid: L('Some values are not valid.', '有些内容不正确。'),
};
const general = (code: string, message: string, lang: string) => {
  const m = GENERAL[code];
  return m ? (lang.startsWith('zh') ? m.zh : m.en) : message || code;
};

defineBlock({
  type: 'Form',
  label: L('Form', '表单'),
  category: 'form',
  icon: icons.clipboardList,
  fields: [
    { name: 'collection', type: 'collection', label: L('Collection', '集合'), default: '', showIf: { field: 'account', in: [''] } },
    {
      name: 'account', type: 'select', label: L('Or: an account of a member', '或者：会员账号'), default: '',
      options: [
        { value: '', label: L('(none)', '（无）') },
        ...(Object.keys(ACCOUNT_LABELS) as AccountForm[]).map((k) => ({ value: k, label: L(ACCOUNT_LABELS[k].en, ACCOUNT_LABELS[k].zh) })),
      ],
      hint: L('Sign in, sign up … of the members of the site (CmsApi members): its fields are email, password …', '会员登录、注册……（CmsApi 的 members）：字段是 email、password……'),
    },
    {
      name: 'flow', type: 'flow', label: L('Send to a flow', '提交给流程'), default: '', showIf: { field: 'account', in: [''] },
      hint: L('Empty: saved in the collection by its rules. A flow: it checks and saves (its answer is record)', '空：按集合的规则保存。选了流程：由流程检查和保存（它的回答就是 record）'),
    },
    {
      name: 'id', type: 'number', label: L('Record to change', '要修改的记录'), default: 0, bindable: true,
      hint: L('0: a new one. A record of the page: news.id', '0：新建。修改页面上的一条记录：news.id'),
    },
    {
      name: 'values', type: 'json', label: L('Values at the start', '初始值'), default: {}, bindable: true,
      hint: L('To change a record of the page: news', '修改页面上的记录：news'),
    },
    {
      name: 'extra', type: 'json', label: L('More values for the flow', '另外发给流程的值'), default: {}, bindable: false, showIf: { field: 'account', in: [''] },
      hint: L('Sent with the fields: { "items": { "$bind": "state.cart" }, "table": "{{params.t}}" }', '和字段一起发送：{ "items": { "$bind": "state.cart" }, "table": "{{params.t}}" }'),
    },
    { name: 'reset', type: 'switch', label: L('Empty after it is sent', '提交后清空'), default: true },
    { name: 'gap', type: 'number', label: L('Gap', '间距'), default: 16 },
  ],
  slots: ['default'],
  events: ['success', 'error'],
  defaults: { slots: { default: [{ type: 'FormSubmit' }] } },
  render: (b) => {
    const lang = b.ctx.lang;
    const zh = lang.startsWith('zh');
    const account = String(untrack(() => b.get('account')) || '');
    const name = String(untrack(() => b.get('collection')) || '');
    const accountDef = account ? accountForm(account) : undefined;
    const def = () => accountDef || b.ctx.collections?.[name];
    // the defaults of the collection's fields (a new record), then the values of the block
    const start = () => {
      const v = untrack(() => b.get('values'));
      const first: { [k: string]: unknown } = {};
      if (!untrack(() => Number(b.get('id')) > 0))
        for (const f of untrack(def)?.fields ?? []) if (f.default !== undefined && f.default !== null && f.default !== '') first[f.name] = f.default;
      return isObject(v) ? { ...first, ...(v as { [k: string]: unknown }) } : first;
    };
    const [values, setValues] = createSignal<{ [k: string]: unknown }>(start());
    const [errors, setErrors] = createSignal<{ [k: string]: string }>({});
    const [busy, setBusy] = createSignal(false);
    const names = new Set<string>();
    const recordId = () => {
      const n = Number(untrack(() => b.get('id')));
      return Number.isInteger(n) && n > 0 ? n : 0;
    };
    // the actions of an event, with the record (success) or the error
    const after = async (event: string, locals: { [k: string]: unknown }) => {
      const list = b.node.events?.[event];
      if (!list?.length) return false;
      await runActions(list, { ...b.ctx, locals: { ...b.ctx.locals, ...locals } });
      return true;
    };
    // the values sent to a flow besides the fields (a cart, a table): each resolved now
    const extraValues = () => {
      const raw = b.node.props?.extra;
      return isObject(raw) ? resolveNamed(raw as { [k: string]: Value }, scopeOf(b.ctx)) : {};
    };
    const submit = async (): Promise<boolean> => {
      if (b.ctx.editing || untrack(busy)) return false;
      const c = def();
      if (!c) {
        Toast.error(general('no_collection', '', lang));
        return false;
      }
      const id = recordId();
      const flow = accountDef ? '' : String(untrack(() => b.get('flow')) || '');
      // through a flow: every field of the form (the flow decides)
      const allowed = flow || accountDef ? undefined : id ? c.update : c.create;
      const v = untrack(values);
      const data: { [k: string]: unknown } = {};
      const errs: { [k: string]: string } = {};
      for (const n of names) {
        const f = c.fields.find((x) => x.name === n);
        if (!f || (allowed && !allowed.includes(n))) continue;
        let raw = v[n];
        if (f.type === 'json' && typeof raw === 'string') {
          try {
            raw = raw.trim() ? JSON.parse(raw) : null;
          } catch {
            errs[n] = errorText({ error: 'type' }, lang);
            continue;
          }
        }
        const r = checkValue(f, raw);
        if ('error' in r) errs[n] = errorText(r, lang);
        else if (f.required && r.value === null) errs[n] = errorText({ error: 'required' }, lang);
        else data[n] = r.value;
      }
      setErrors(errs);
      if (Object.keys(errs).length) return false;
      setBusy(true);
      const answer = accountDef
        ? await cmsMember(account as AccountForm, data)
        : flow
          ? await cmsFlow(flow, { ...extraValues(), ...data, ...(id ? { id } : {}) })
          : await cmsData(id ? 'update' : 'create', id ? { c: c.name, id, data } : { c: c.name, data });
      setBusy(false);
      if (answer.status === 'ok') {
        if (!id && b.get('reset') !== false && account !== 'profile') setValues(start());
        const record = accountDef ? answer.user : flow ? answer.output : answer.item;
        if (!(await after('success', { record }))) Toast.success(accountDef ? (zh ? '好了' : 'Done.') : zh ? '已提交' : 'Sent.');
        return true;
      }
      const e: { [k: string]: string } = {};
      for (const k of Object.keys(answer.errors || {})) e[k] = errorText(answer.errors![k] as ValueError, lang);
      setErrors(e);
      // the errors of fields that the form doesn't show, or what went wrong
      const hidden = Object.keys(e).filter((k) => !names.has(k));
      const message = hidden.length
        ? hidden.map((k) => `${labelOf(c.fields.find((f) => f.name === k)?.label, lang) || k}: ${e[k]}`).join('\n')
        : Object.keys(e).length
          ? ''
          : general(answer.code, answer.message, lang);
      if (!(await after('error', { error: { code: answer.code, message: message || general(answer.code, answer.message, lang) } })) && message) Toast.error(message);
      return false;
    };
    const form: FormApi = {
      key: !b.ctx.editing && b.testID ? b.testID : account || name || 'form',
      collection: def,
      field: (n) => def()?.fields.find((f) => f.name === n),
      value: (n) => values()[n],
      set: (n, v) => {
        setValues((s) => ({ ...s, [n]: v }));
        if (untrack(errors)[n]) setErrors((s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== n)));
      },
      error: (n) => errors()[n],
      busy,
      submit,
      register: (n) => void names.add(n),
    };
    return (
      <View testID={b.testID} style={{ gap: num(b.get('gap'), 16), ...b.view }}>
        {b.ctx.editing && !def() ? (
          <Text style={{ fontSize: 12, color: col('error') }}>{name ? (zh ? `没有集合 ${name}` : `No collection ${name}`) : zh ? '选择表单的集合' : 'Choose the collection of the form'}</Text>
        ) : null}
        {slotOrDrop(b, 'default', undefined, { up: { ...b.ctx.up, form } })}
      </View>
    );
  },
});

// ---- FormField

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateOf = (v: unknown, day: boolean): Date | null => {
  if (typeof v !== 'string' || !v) return null;
  const d = day && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(Number(v.slice(0, 4)), Number(v.slice(5, 7)) - 1, Number(v.slice(8, 10))) : new Date(v);
  return isNaN(d.getTime()) ? null : d;
};

defineBlock({
  type: 'FormField',
  label: L('Field', '字段'),
  category: 'form',
  icon: icons.textCursor,
  fields: [
    { name: 'field', type: 'formField', label: L('Field of the collection', '集合的字段'), default: '' },
    { name: 'label', type: 'text', label: L('Label', '标签'), default: '', hint: L('Empty: the name of the field', '留空：用字段的名称') },
    { name: 'placeholder', type: 'text', label: L('Placeholder', '占位文字'), default: '' },
    { name: 'hint', type: 'text', label: L('Hint', '提示'), default: '' },
    {
      name: 'kind', type: 'select', label: L('Shown as', '显示为'), default: 'auto',
      options: [
        { value: 'auto', label: L('By its type', '按字段类型') },
        { value: 'lines', label: L('Several lines', '多行文字') },
        { value: 'password', label: L('Password', '密码') },
        { value: 'radio', label: L('Choices side by side', '单选按钮') },
      ],
    },
    { name: 'rows', type: 'number', label: L('Lines', '行数'), default: 4, min: 1, max: 30, showIf: { field: 'kind', in: ['lines'] } },
  ],
  render: (b) => <FieldView b={b} />,
});

const FieldView = (p: { b: BlockArgs }): Child => {
  const b = p.b;
  const form = formOf(b.ctx);
  const lang = b.ctx.lang;
  const zh = lang.startsWith('zh');
  const name = String(untrack(() => b.get('field')) || '');
  const f = name ? form?.field(name) : undefined;
  if (form && name) form.register(name);
  const label = (textNow(b, 'label') || labelOf(f?.label, lang) || name || (zh ? '字段' : 'Field')) + (f?.required ? ' *' : '');
  const placeholder = textNow(b, 'placeholder') || undefined;
  /** the placeholder of a field that is chosen from a list */
  const choose = placeholder || (zh ? '请选择' : 'Choose');
  const hint = textNow(b, 'hint') || labelOf(f?.hint, lang) || undefined;
  const kind = String(untrack(() => b.get('kind')) || 'auto');
  const id = b.ctx.editing ? undefined : b.testID || `${form?.key || 'form'}.${name}`;
  const value = () => form?.value(name);
  const set = (v: unknown) => form?.set(name, v);
  const error = () => form?.error(name);
  const text = () => {
    const v = value();
    return v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v);
  };
  const wrap = (input: Child) => (
    <View testID={b.ctx.editing ? b.testID : undefined} style={b.view}>
      {input}
    </View>
  );
  if (!form || !f) {
    // the designer before the field is chosen (visitors: a field they may not fill in is not shown)
    if (!b.ctx.editing) return null;
    return wrap(<TextField label={label} placeholder={name ? (zh ? `没有字段 ${name}` : `No field ${name}`) : zh ? '选择集合的字段' : 'Choose a field of the collection'} editable={false} />);
  }
  const lines = kind === 'lines' || ['longtext', 'markdown', 'json'].includes(f.type);
  const rows = num(untrack(() => b.get('rows')), 4);
  switch (f.type) {
    case 'bool':
      return wrap(
        <Field error={error} hint={hint} testID={id}>
          <Checkbox value={() => value() === true || value() === 1} onChange={set} label={label} testID={id} />
        </Field>,
      );
    case 'select': {
      const options = (f.options || []).map((o) => ({ value: o.value, label: labelOf(o.label, lang) || o.value }));
      if (kind === 'radio')
        return wrap(
          <Field label={label} error={error} hint={hint} testID={id}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
              {options.map((o) => <Radio on={() => value() === o.value} onPress={() => set(o.value)} label={o.label} testID={id && `${id}:${o.value}`} />)}
            </View>
          </Field>,
        );
      return wrap(<Select options={options} value={() => (typeof value() === 'string' ? (value() as string) : null)} onChange={set} label={label} placeholder={choose} error={error} hint={hint} testID={id} />);
    }
    case 'ref': {
      // the records it may point to (in the browser and the app, not while the server renders the page)
      const [options, setOptions] = createSignal<{ value: number; label: string }[]>([]);
      const title = form.collection()?.refTitles?.[f.name];
      if (!serverRequest() && !b.ctx.editing && f.ref)
        cmsData('list', { c: f.ref, limit: 200, ...(title ? { fields: [title] } : {}) }).then((a) => {
          if (a.status === 'ok' && Array.isArray(a.items))
            setOptions(a.items.map((x: any) => ({ value: Number(x.id), label: title && x[title] !== undefined && x[title] !== null ? String(isObject(x[title]) ? labelOf(x[title], lang) : x[title]) : `#${x.id}` })));
        });
      return wrap(
        <>
          {() => (
            <Select options={options()} search={options().length > 12} value={() => (typeof value() === 'number' ? (value() as number) : null)} onChange={set} label={label} placeholder={choose} error={error} hint={hint} testID={id} />
          )}
        </>,
      );
    }
    case 'date':
      return wrap(<DatePicker value={() => dateOf(value(), true)} onChange={(d) => set(ymd(d))} label={label} placeholder={choose} error={error} hint={hint} testID={id} />);
    case 'datetime':
      return wrap(<DateTimePicker value={() => dateOf(value(), false)} onChange={(d) => set(d.toISOString())} label={label} placeholder={choose} error={error} hint={hint} testID={id} />);
    case 'i18n': {
      // the text in the language of the page
      const own = () => {
        const v = value();
        return isObject(v) ? String((v as any)[lang] ?? '') : typeof v === 'string' ? v : '';
      };
      const setOwn = (t: string) => set({ ...(isObject(value()) ? (value() as object) : {}), [lang]: t });
      return wrap(<TextField label={label} placeholder={placeholder} hint={hint} error={error} value={own} onChangeText={setOwn} multiline={kind === 'lines'} minRows={rows} testID={id} />);
    }
  }
  if (kind === 'password' || (kind === 'auto' && f.secret)) return wrap(<PasswordField label={label} placeholder={placeholder} hint={hint} error={error} value={text} onChangeText={set} testID={id} />);
  const keyboard = f.type === 'int' ? 'number' : f.type === 'number' ? 'decimal' : f.type === 'email' ? 'email' : 'default';
  return wrap(
    <TextField
      label={label} placeholder={placeholder} hint={hint} error={error} value={text} onChangeText={set} multiline={lines} minRows={lines ? rows : undefined} keyboardType={keyboard} testID={id}
    />,
  );
};

// ---- FormSubmit

defineBlock({
  type: 'FormSubmit',
  label: L('Send button', '提交按钮'),
  category: 'form',
  icon: icons.send,
  styleKind: 'text',
  primary: 'text',
  // the fields of a Button: sends its form
  fields: (getBlock('Button')?.fields || []).map((f) => (f.name === 'text' ? { ...f, default: L('Send', '提交') } : f.name === 'block' ? { ...f, default: true } : f)),
  render: (b) => {
    const form = formOf(b.ctx);
    const testID = b.ctx.editing ? b.testID : b.testID || `${form?.key || 'form'}.submit`;
    return buttonView({ ...b, testID }, form && !b.ctx.editing ? () => void form.submit() : undefined, undefined, form?.busy);
  },
});

// ---- Input: a value of the page's state (state.<name>): a search box, a filter; Enter runs its actions

defineBlock({
  type: 'Input',
  label: L('Input', '输入框'),
  category: 'form',
  icon: icons.search,
  fields: [
    { name: 'name', type: 'plain', label: L('Kept as state.', '保存为 state.'), default: 'q', hint: L('Other blocks read it: {{state.q}}', '别的块读它：{{state.q}}') },
    { name: 'value', type: 'text', label: L('Value at the start', '初始值'), default: '', hint: L('The search of the address: params.q', '地址里的搜索词：params.q') },
    { name: 'label', type: 'text', label: L('Label', '标签'), default: '' },
    { name: 'placeholder', type: 'text', label: L('Placeholder', '占位文字'), default: L('Search', '搜索') },
    {
      name: 'kind', type: 'select', label: L('Kind', '种类'), default: 'search',
      options: [
        { value: 'search', label: L('Search', '搜索') },
        { value: 'text', label: L('Text', '文字') },
        { value: 'number', label: L('Number', '数字') },
      ],
    },
  ],
  events: ['submit', 'change'],
  render: (b) => {
    const name = String(untrack(() => b.get('name')) || 'q');
    const kind = String(untrack(() => b.get('kind')) || 'search');
    const start = untrack(() => b.get('value'));
    if (start !== undefined && start !== null && start !== '' && b.ctx.state()[name] === undefined) b.ctx.setState(name, kind === 'number' ? Number(start) || 0 : String(start));
    const submit = b.on('submit');
    const change = b.on('change');
    const id = b.ctx.editing ? undefined : b.testID || `input.${name}`;
    return (
      <View testID={b.ctx.editing ? b.testID : undefined} style={b.view}>
        <TextField
          label={textNow(b, 'label') || undefined} placeholder={textNow(b, 'placeholder') || undefined} testID={id}
          value={() => {
            const v = b.ctx.state()[name];
            return v === undefined || v === null ? '' : String(v);
          }}
          onChangeText={(t: string) => {
            b.ctx.setState(name, kind === 'number' ? (t.trim() === '' ? null : Number(t)) : t);
            change?.();
          }}
          keyboardType={kind === 'number' ? 'decimal' : 'default'}
          returnKey={kind === 'search' ? 'search' : 'done'}
          onSubmit={() => submit?.()}
          editable={!b.ctx.editing}
        />
      </View>
    );
  },
});

// ---- AutoRefresh: the data of the pages that are shown, loaded again every few seconds (a kitchen's orders, a status)

defineBlock({
  type: 'AutoRefresh',
  label: L('Refresh by itself', '自动刷新'),
  category: 'data',
  icon: icons.refreshCw,
  fields: [{ name: 'seconds', type: 'number', label: L('Every … seconds', '每隔几秒'), default: 10, min: 3, max: 3600 }],
  render: (b) => {
    const seconds = Math.min(3600, Math.max(3, num(untrack(() => b.get('seconds')), 10)));
    if (b.ctx.editing)
      return (
        <View testID={b.testID} style={{ alignSelf: 'flex-start', paddingVertical: 2, paddingHorizontal: 8, borderRadius: 10, backgroundColor: col('bgSecondary') }}>
          <Text style={{ fontSize: 11, color: col('textTertiary') }}>{lang(b) ? `每 ${seconds} 秒刷新` : `Refreshes every ${seconds} s`}</Text>
        </View>
      );
    if (serverRequest()) return null;
    const timer = setInterval(() => {
      // a browser tab that isn't shown: not now
      if ((globalThis as any).document?.hidden) return;
      reloadPages();
    }, seconds * 1000);
    onCleanup(() => clearInterval(timer));
    return null;
  },
});
const lang = (b: BlockArgs) => b.ctx.lang.startsWith('zh');
