// Pages for a collection (the CRUD generator of the designer): its list, a record, a new record and a change of one.
// They are ordinary pages: changed in the designer like any other afterwards.

import type { CollectionDef, CollectionField } from '../shared/collections';
import type { CmsNode, I18nText, PageDoc, Value } from '../shared/model';
import { langText } from '../shared/model';
import { doc, n, start, t } from './build';

export type CrudPage = 'list' | 'detail' | 'create' | 'edit';

export interface CrudOptions {
  /** the address of the list ('/news'); the others under it: /news/:id, /news/new, /news/:id/edit */
  base: string;
  /** the start of the page ids: 'news' (news, news-item, news-new, news-edit) */
  id: string;
  /** which pages (default all) */
  pages?: CrudPage[];
  /** records on a page of the list */
  limit?: number;
}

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
      data: { list: { from: 'collection', collection: def.name, limit: o.limit || 24, ...(refsOf(def).length ? { expand: refsOf(def) } : {}) } },
    });
  }

  if (which.has('detail')) {
    start();
    const rest = def.fields.filter((f) => f !== title && f !== image);
    const body = rest.map((f) =>
      f.type === 'markdown' ? n('Markdown', { text: bind(`record.${f.name}`) }) : f.type === 'longtext' || f.type === 'i18n' ? n('Text', { text: bind(`record.${f.name}`) }) : labelled(f, shown(f, `record.${f.name}`)),
    );
    const buttons = n('Row', null, [
      n('Link', { text: t('‹ 返回列表', '‹ Back to the list'), to: base }),
      n('Spacer', { fill: true }),
      ...(which.has('edit') ? [n('Button', { text: t('修改', 'Change'), kind: 'secondary', icon: '' }, null, { events: { press: [{ action: 'go', to: at('/{{record.id}}/edit') }] } })] : []),
    ], { style: { base: { alignItems: 'center', gap: 12 } } });
    page(`${o.id}-item`, at('/:id'), pageRoot([section([buttons, ...(image ? [n('Image', { src: bind(`record.${image.name}`), alt: titleText('record'), ratio: 1.78 }, null, { style: { base: { borderRadius: 12 } } })] : []), n('Heading', { text: titleText('record'), level: 1 }), ...body], 'Record')]), {
      meta: { title: titleText('record') },
      data: { record: { from: 'collection', collection: def.name, id: bind('params.id'), notFound: true, ...(refsOf(def).length ? { expand: refsOf(def) } : {}) } },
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
  return out;
};
