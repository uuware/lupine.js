// Pages for a collection (the CRUD generator of the designer): its list, a record, a new record and a change of one;
// and the admin's pages (manage): the list of every record with a column to add one, a page to change one, an entry
// of the admin's menu, and the flows that save, publish and delete (crudFlows). They are ordinary pages and flows:
// changed in the designer like any other afterwards.

import type { CollectionDef, CollectionField } from '../shared/collections';
import type { FlowDef, FlowStep } from '../shared/flows';
import type { CmsNode, I18nText, PageDoc, Value } from '../shared/model';
import { langText } from '../shared/model';
import { doc, n, start, t } from './build';

export type CrudPage = 'list' | 'detail' | 'create' | 'edit' | 'manage';

export interface CrudOptions {
  /** the address of the list ('/news'); the others under it: /news/:id, /news/new, /news/:id/edit */
  base: string;
  /** the start of the page ids: 'news' (news, news-item, news-new, news-edit) */
  id: string;
  /** which pages (default all) */
  pages?: CrudPage[];
  /** records on a page of the list */
  limit?: number;
  /** manage: the address of the admin's list ('/manage/news'; a record: /manage/news/:id) */
  manageBase?: string;
  /** manage: the text of the admin's menu (default: the label of the collection) and its icon */
  menu?: I18nText | string;
  icon?: string;
}

/** the collection has a field status with the choice published: visitors see only those */
export const hasStatus = (def: CollectionDef) => !!def.fields.find((f) => f.name === 'status' && f.type === 'select' && f.options?.some((o) => o.value === 'published'));
const PUBLISHED = { status: 'published' };
/** the names of the flows of a collection's admin pages */
export const crudFlowNames = (id: string) => ({ save: `${id}-save`, delete: `${id}-delete`, publish: `${id}-publish` });

const nameOf = (label: I18nText | string | undefined, fallback: string): I18nText =>
  typeof label === 'string' && label ? t(label, label) : label && typeof label === 'object' ? { ...label } : t(fallback, fallback);
/** a text with the label of a field before it: 'Price: ' */
const labelled = (f: CollectionField, value: Value): CmsNode =>
  n('Row', null, [n('Text', { text: nameOf(f.label, f.name) }, null, { style: { base: { color: '$textSecondary', fontSize: 14, width: 120 } } }), n('Text', { text: value })], {
    style: { base: { gap: 12, alignItems: 'flex-start' } },
  });

/** the field that names a record, the picture, and a few short ones for the list */
const roles = (def: CollectionDef) => {
  const title = def.fields.find((f) => f.name === def.titleField) || def.fields.find((f) => ['text', 'i18n'].includes(f.type));
  const image = def.fields.find((f) => f.type === 'image');
  const short = def.fields.filter((f) => f !== title && f !== image && ['text', 'int', 'number', 'date', 'datetime', 'select', 'bool', 'email', 'url', 'ref'].includes(f.type)).slice(0, 3);
  return { title, image, short };
};

const bind = (path: string): Value => ({ $bind: path });
/** a label in a language (the other one when it has none) */
const labelIn = (label: I18nText | string | undefined, lang: string) =>
  !label ? '' : typeof label === 'string' ? label : langText(label, lang) || Object.values(label)[0] || '';
/** how a value is shown in a text: a choice by its label (in each language), yes / no, a reference by its title */
const shown = (f: CollectionField, path: string): Value => {
  if (f.type === 'bool') return { $expr: `${path} ? "✓" : "–"` };
  if (f.type === 'ref') return bind(`${path}.title`);
  if (f.type === 'select' && f.options?.length) {
    const out: I18nText = {};
    for (const lang of ['zh', 'en']) {
      let e = `default(${path}, "")`;
      for (const o of [...f.options].reverse()) e = `${path} == ${JSON.stringify(o.value)} ? ${JSON.stringify(labelIn(o.label, lang) || o.value)} : ${e}`;
      out[lang] = `{{ ${e} }}`;
    }
    return out;
  }
  return bind(path);
};
/** the references of a collection: shown by their titles */
const refsOf = (def: CollectionDef) => def.fields.filter((f) => f.type === 'ref').map((f) => f.name);

const section = (children: CmsNode[], name: string) => n('Section', { width: 'contained', maxWidth: 960 }, children, { name, style: { base: { gap: 16, paddingVertical: 32 } } });

/** the pages; edit and create only for collections that have fields */
export const crudPages = (def: CollectionDef, o: CrudOptions): PageDoc[] => {
  const which = new Set<CrudPage>(o.pages?.length ? o.pages : ['list', 'detail', 'create', 'edit']);
  const base = o.base.replace(/\/+$/, '') || '/';
  const at = (rest: string) => (base === '/' ? rest : `${base}${rest}`);
  const label = nameOf(def.label, def.name);
  const { title, image, short } = roles(def);
  const titleText = (path: string): Value => (title ? bind(`${path}.${title.name}`) : { $expr: `"#" + ${path}.id` });
  const out: PageDoc[] = [];
  const page = (id: string, path: string, root: CmsNode, extra: Partial<PageDoc>) => out.push(doc(id, 'page', { ...root, id: 'root' }, { path, ...extra }));
  const pageRoot = (children: CmsNode[]) => n('Page', null, children, { slots: { top: [], bottom: [] } });

  if (which.has('list')) {
    start();
    const card = n(
      'Box', null,
      [
        ...(image ? [n('Image', { src: bind(`item.${image.name}`), alt: titleText('item'), ratio: 1.78 }, null, { style: { base: { borderRadius: 8 } } })] : []),
        n('Heading', { text: titleText('item'), level: 3 }),
        ...short.map((f) => labelled(f, shown(f, `item.${f.name}`))),
      ],
      {
        name: 'Card', events: { press: [{ action: 'go', to: at('/{{item.id}}') }] },
        style: { base: { gap: 8, padding: 16, borderWidth: 1, borderColor: '$border', borderRadius: 12, backgroundColor: '$bg' } },
      },
    );
    const head = n('Row', null, [
      n('Heading', { text: label, level: 1 }),
      n('Spacer', { fill: true }),
      ...(which.has('create') ? [n('Button', { text: t('新建', 'New'), icon: '' }, null, { events: { press: [{ action: 'go', to: at('/new') }] } })] : []),
    ], { style: { base: { alignItems: 'center', gap: 12 } } });
    const list = n('List', { items: bind('list'), cols: 1, colsMobileAbove: 2, colsTabletAbove: 3 }, null, {
      slots: { item: [card], empty: [n('Text', { text: t('还没有记录。', 'Nothing here yet.') }, null, { style: { base: { color: '$textSecondary' } } })] },
    });
    page(o.id, base, pageRoot([section([head, list], 'List')]), {
      meta: { title: label },
      data: { list: { from: 'collection', collection: def.name, limit: o.limit || 24, page: bind('params.page'), ...(hasStatus(def) ? { filter: PUBLISHED } : {}), ...(refsOf(def).length ? { expand: refsOf(def) } : {}) } },
    });
  }

  if (which.has('detail')) {
    start();
    const rest = def.fields.filter((f) => f !== title && f !== image);
    const body = rest.map((f) =>
      f.type === 'markdown'
        ? n('Markdown', { text: bind(`record.${f.name}`) })
        : f.type === 'longtext' || f.type === 'i18n'
          ? n('Text', { text: bind(`record.${f.name}`) })
          : f.type === 'file'
            ? // a file: a button that opens it (when there is one)
              n('Button', { text: Object.fromEntries(Object.entries(nameOf(f.label, f.name)).map(([k, v]) => [k, `${v} ↗`])), kind: 'outline', size: 'small', icon: '' }, null, {
                when: { $expr: `!!record.${f.name}` },
                events: { press: [{ action: 'open', url: bind(`record.${f.name}`) }] },
              })
            : labelled(f, shown(f, `record.${f.name}`)),
    );
    const buttons = n('Row', null, [
      n('Link', { text: t('‹ 返回列表', '‹ Back to the list'), to: base }),
      n('Spacer', { fill: true }),
      ...(which.has('edit') ? [n('Button', { text: t('修改', 'Change'), kind: 'secondary', icon: '' }, null, { events: { press: [{ action: 'go', to: at('/{{record.id}}/edit') }] } })] : []),
    ], { style: { base: { alignItems: 'center', gap: 12 } } });
    page(`${o.id}-item`, at('/:id'), pageRoot([section([buttons, ...(image ? [n('Image', { src: bind(`record.${image.name}`), alt: titleText('record'), ratio: 1.78 }, null, { style: { base: { borderRadius: 12 } } })] : []), n('Heading', { text: titleText('record'), level: 1 }), ...body], 'Record')]), {
      meta: { title: titleText('record') },
      data: { record: { from: 'collection', collection: def.name, id: bind('params.id'), notFound: true, ...(hasStatus(def) ? { filter: PUBLISHED } : {}), ...(refsOf(def).length ? { expand: refsOf(def) } : {}) } },
    });
  }

  const form = (edit: boolean) => {
    const fields = def.fields.map((f) => n('FormField', { field: f.name }));
    return n('Form', { collection: def.name, ...(edit ? { id: bind('record.id'), values: bind('record'), reset: false } : {}) }, [...fields, n('FormSubmit', { text: edit ? t('保存', 'Save') : t('提交', 'Send') })], {
      events: { success: [{ action: 'toast', text: edit ? t('已保存', 'Saved') : t('已提交', 'Sent'), kind: 'success' }, { action: 'go', to: at('/{{record.id}}'), replace: true }] },
    });
  };
  if (which.has('create')) {
    start();
    page(`${o.id}-new`, at('/new'), pageRoot([section([n('Link', { text: t('‹ 返回列表', '‹ Back to the list'), to: base }), n('Heading', { text: t('新建', 'New'), level: 1 }), form(false)], 'New')]), {
      meta: { title: label },
    });
  }
  if (which.has('edit')) {
    start();
    page(`${o.id}-edit`, at('/:id/edit'), pageRoot([section([n('Link', { text: t('‹ 返回', '‹ Back'), to: at('/{{record.id}}') }), n('Heading', { text: titleText('record'), level: 1 }), form(true)], 'Change')]), {
      meta: { title: titleText('record') },
      data: { record: { from: 'collection', collection: def.name, id: bind('params.id'), notFound: true } },
    });
  }
  if (which.has('manage')) out.push(...managePages(def, o));
  return out;
};

// ---- the admin's pages

const muted = { color: '$textSecondary', fontSize: 13 };
const card = { padding: 16, gap: 12, borderWidth: 1, borderColor: '$border', borderRadius: 12, backgroundColor: '$bg' };

/** the list of every record (to change, publish, delete) with a column to add one, and the page to change one */
export const managePages = (def: CollectionDef, o: CrudOptions): PageDoc[] => {
  const base = (o.manageBase || `/manage${o.base === '/' ? '' : o.base}`).replace(/\/+$/, '');
  const label = nameOf(def.label, def.name);
  const { title, short } = roles(def);
  const flows = crudFlowNames(o.id);
  const status = hasStatus(def);
  const titleText = (path: string): Value => (title ? bind(`${path}.${title.name}`) : { $expr: `"#" + ${path}.id` });
  const fields = def.fields.filter((f) => f.type !== 'json');
  const form = (edit: boolean) =>
    n('Form', { collection: def.name, flow: flows.save, ...(edit ? { id: bind('record.id'), values: bind('record'), reset: false } : {}) }, [
      ...fields.map((f) => n('FormField', { field: f.name, ...(f.type === 'markdown' || f.name === 'body' ? { kind: 'lines', rows: 8 } : {}) })),
      n('FormSubmit', { text: edit ? t('保存', 'Save') : status ? t('保存', 'Save') : t('添加', 'Add') }),
    ], {
      events: {
        success: edit
          ? [{ action: 'toast', text: t('已保存', 'Saved'), kind: 'success' }, { action: 'go', to: base, replace: true }]
          : [{ action: 'toast', text: t('已添加', 'Added'), kind: 'success' }, { action: 'reload' }],
      },
    });
  start();
  const meta = short.filter((f) => f.name !== 'status').slice(0, 2).map((f) => shown(f, `item.${f.name}`));
  const statusText: Value = { $expr: `item.status == "published" ? (lang == "zh" ? "已发布" : "Published") : (lang == "zh" ? "草稿" : "Draft")` };
  const row = n('Row', null, [
    n('Box', null, [
      n('Text', { text: titleText('item'), lines: 1 }, null, { style: { base: { fontWeight: '600' } }, events: { press: [{ action: 'go', to: `${base}/{{item.id}}` }] } }),
      n('Row', null, [
        ...(status ? [n('Text', { text: statusText }, null, { name: 'Status', style: { base: { ...muted, fontWeight: '600' } } })] : []),
        ...meta.map((v) => n('Text', { text: v }, null, { style: { base: muted } })),
      ], { style: { base: { gap: 10 } } }),
    ], { style: { base: { flexGrow: 1, flexShrink: 1, gap: 2 } } }),
    n('Button', { text: t('修改', 'Change'), kind: 'outline', size: 'small' }, null, { events: { press: [{ action: 'go', to: `${base}/{{item.id}}` }] } }),
    ...(status
      ? [n('Button', { text: { $expr: 'item.status == "published" ? (lang == "zh" ? "撤回" : "Unpublish") : (lang == "zh" ? "发布" : "Publish")' }, kind: 'secondary', size: 'small' }, null, {
        name: 'Publish',
        events: { press: [{ action: 'flow.run', flow: flows.publish, input: { id: bind('item.id'), status: { $expr: 'item.status == "published" ? "draft" : "published"' } }, onSuccess: [{ action: 'reload' }] }] },
      })]
      : []),
    n('Button', { text: t('删除', 'Delete'), kind: 'destructive', size: 'small' }, null, {
      events: { press: [{ action: 'flow.run', flow: flows.delete, input: { id: bind('item.id') }, confirm: t('删除「{{item.' + (title?.name || 'id') + '}}」？删除后不能恢复。', 'Delete "{{item.' + (title?.name || 'id') + '}}"? It can\'t be undone.'), onSuccess: [{ action: 'toast', text: t('已删除', 'Deleted'), kind: 'success' }, { action: 'reload' }] }] },
    }),
  ], { name: 'Row', style: { base: { alignItems: 'center', gap: 8, flexWrap: 'nowrap', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '$separator' } } });
  const access = { roles: ['admin'] };
  const pageRoot = (children: CmsNode[]) => n('Page', null, [n('Box', null, children, { name: 'Content', style: { base: { padding: 16, gap: 16 }, tabletAbove: { padding: 24 } } })]);
  const manage = doc(`${o.id}-manage`, 'page', pageRoot([
    n('Row', null, [
      n('Heading', { text: label, level: 2 }),
      n('Spacer', { fill: true }),
      n('Text', { text: t('共 {{list.total}} 条', '{{list.total}} in all') }, null, { style: { base: muted } }),
      ...(o.base ? [n('Link', { text: t('看网站上的样子 ↗', 'See it on the site ↗'), to: o.base }, null, { style: { base: { fontSize: 13 } } })] : []),
    ], { style: { base: { alignItems: 'center', gap: 12 } } }),
    n('Columns', { from: 'tabletAbove', gap: 24 }, [
      n('Column', { share: 3 }, [
        n('List', { items: bind('list'), cols: 1, gap: 0, pager: 'none' }, null, {
          slots: { item: [row], empty: [n('Text', { text: t('还没有内容：在旁边添加第一条。', 'Nothing yet: add the first one beside.') }, null, { style: { base: { color: '$textSecondary', paddingVertical: 16 } } })] },
        }),
        // the pages of the list (the system's page numbers, a box to jump, how many on a page: ?page= &size=)
        n('Pager', { data: bind('list'), jump: true, sizes: '10, 30, 50, 100', always: true }, null, { style: { base: { marginTop: 12 } } }),
      ], { name: 'All' }),
      n('Column', { share: 2 }, [
        n('Heading', { text: t('添加', 'Add'), level: 4 }),
        ...(status ? [n('Text', { text: t('选「已发布」，网站上马上就能看到；草稿只有这里看得到。', 'Published: on the site at once; a draft is seen only here.') }, null, { style: { base: muted } })] : []),
        form(false),
      ], { name: 'Add', style: { base: card } }),
    ]),
  ]), {
    path: base,
    frame: 'none',
    access,
    adminMenu: { label: o.menu || label, ...(o.icon ? { icon: o.icon } : {}) },
    meta: { title: label },
    data: { list: { from: 'collection', collection: def.name, limit: 10, page: bind('params.page'), ...(refsOf(def).length ? { expand: refsOf(def) } : {}) } },
  });
  start();
  const edit = doc(`${o.id}-manage-edit`, 'page', pageRoot([
    n('Link', { text: t('‹ 返回', '‹ Back'), to: base }),
    n('Heading', { text: titleText('record'), level: 2 }),
    n('Box', null, [form(true)], { name: 'Change', style: { base: { ...card, maxWidth: 760 } } }),
  ]), {
    path: `${base}/:id`,
    frame: 'none',
    access,
    meta: { title: titleText('record') },
    data: { record: { from: 'collection', collection: def.name, id: bind('params.id'), notFound: true } },
  });
  return [manage, edit];
};

/** the flows of the admin's pages: save (a new record, or a change of one), publish (status), delete; for admins */
export const crudFlows = (def: CollectionDef, id: string): FlowDef[] => {
  const names = crudFlowNames(id);
  const required = def.fields.filter((f) => f.required).map((f) => f.name);
  // a new record: the fields of the form (a date that is not given: today)
  const data: { [k: string]: Value } = {};
  for (const f of def.fields) data[f.name] = f.name === 'date' && f.type === 'date' ? { $expr: 'default(input.date, today())' } : { $bind: `input.${f.name}` };
  const save: FlowStep[] = [
    ...(required.length ? [{ id: 'need', type: 'check.required', opts: { fields: required } } as FlowStep] : []),
    {
      id: 'is_new', type: 'if', opts: { cond: { $expr: '!input.id' } },
      steps: [{ id: 'created', type: 'record.create', opts: { collection: def.name, data } }, { id: 'answer_new', type: 'respond', opts: { value: '{{steps.created}}' } }],
      else: [{ id: 'changed', type: 'record.update', opts: { collection: def.name, id: '{{input.id}}', data: '{{input}}' } }, { id: 'answer', type: 'respond', opts: { value: '{{steps.changed}}' } }],
    },
  ];
  const label = nameOf(def.label, def.name);
  const named = (zh: string, en: string): I18nText => {
    const out: I18nText = {};
    for (const [lang, text] of Object.entries(label)) out[lang] = lang === 'zh' ? `${text}：${zh}` : `${text}: ${en}`;
    return out;
  };
  const flows: FlowDef[] = [
    { name: names.save, label: named('保存', 'save'), trigger: { type: 'form' }, access: { roles: ['admin'] }, collection: def.name, steps: save },
    {
      name: names.delete, label: named('删除', 'delete'), trigger: { type: 'manual' }, access: { roles: ['admin'] }, input: [{ name: 'id', type: 'int' }],
      steps: [{ id: 'gone', type: 'record.delete', opts: { collection: def.name, id: '{{input.id}}' } }],
    },
  ];
  if (hasStatus(def))
    flows.push({
      name: names.publish, label: named('发布 / 撤回', 'publish'), trigger: { type: 'manual' }, access: { roles: ['admin'] },
      input: [{ name: 'id', type: 'int' }, { name: 'status', type: 'text' }],
      steps: [
        { id: 'known', type: 'check.rule', opts: { cond: { $expr: 'input.status == "published" || input.status == "draft"' }, field: 'status', message: t('发布或草稿', 'Published or draft') } },
        { id: 'changed', type: 'record.update', opts: { collection: def.name, id: '{{input.id}}', data: { status: '{{input.status}}' } } },
        { id: 'answer', type: 'respond', opts: { value: '{{steps.changed}}' } },
      ],
    });
  return flows;
};

/**
 * A collection for a module of the site (a blog, news, docs …): a title, a date, a picture, a summary and the text
 * (in each language), and status (published or a draft). Visitors read what is published; admins do everything.
 */
export const moduleCollection = (name: string, label: I18nText | string): CollectionDef => ({
  name,
  label,
  titleField: 'title',
  sort: ['-date', '-id'],
  fields: [
    { name: 'title', type: 'i18n', label: t('标题', 'Title'), required: true },
    {
      name: 'status', type: 'select', label: t('状态', 'Status'), default: 'published',
      options: [{ value: 'published', label: t('已发布', 'Published') }, { value: 'draft', label: t('草稿', 'Draft') }],
    },
    { name: 'date', type: 'date', label: t('日期', 'Date') },
    { name: 'image', type: 'image', label: t('图片（地址）', 'Picture (address)') },
    { name: 'summary', type: 'i18n', label: t('摘要', 'Summary') },
    { name: 'body', type: 'i18n', label: t('正文（Markdown）', 'Text (Markdown)') },
  ],
  access: {
    list: [{ roles: ['public'], filter: { status: 'published' } }, { roles: ['admin'] }],
    get: [{ roles: ['public'], filter: { status: 'published' } }, { roles: ['admin'] }],
  },
});
