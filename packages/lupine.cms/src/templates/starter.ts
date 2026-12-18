// The site a new app starts with (create-lupine's cms template: CmsApi({ seedBundle: starterBundle })): the sample
// pages, a collection of articles with their list and pages (records to start with), and the contact page with a form
// that a flow checks and saves. All of it is changed in the designer afterwards.

import { BUNDLE_FORMAT, CmsBundle } from '../shared/bundle';
import type { CollectionDef } from '../shared/collections';
import type { FlowDef } from '../shared/flows';
import type { CmsNode, PageDoc } from '../shared/model';
import { n, t } from './build';
import { crudPages } from './crud';
import { sampleDocs, sampleSite } from './samples';

const article: CollectionDef = {
  name: 'article',
  label: t('文章', 'Articles'),
  titleField: 'title',
  sort: ['-date'],
  fields: [
    // texts in each language of the site
    { name: 'title', type: 'i18n', label: t('标题', 'Title'), required: true },
    { name: 'date', type: 'date', label: t('日期', 'Date') },
    { name: 'summary', type: 'i18n', label: t('摘要', 'Summary') },
    { name: 'body', type: 'i18n', label: t('正文（Markdown）', 'Text (Markdown)') },
  ],
  // everybody reads them; editors write them (in the admin: Site › Data)
  access: { list: [{ roles: ['public'] }], get: [{ roles: ['public'] }] },
};

const message: CollectionDef = {
  name: 'message',
  label: t('留言', 'Messages'),
  titleField: 'name',
  fields: [
    { name: 'name', type: 'text', label: t('名字', 'Name'), required: true, max: 80 },
    { name: 'email', type: 'email', label: t('邮箱', 'Email'), required: true },
    { name: 'text', type: 'longtext', label: t('留言', 'Message'), required: true, max: 2000 },
  ],
  // nobody but the editors (the form sends to the flow, which saves)
  access: {},
};

const contactFlow: FlowDef = {
  name: 'contact',
  label: t('联系表单', 'Contact form'),
  trigger: { type: 'form' },
  access: { roles: ['public'] },
  collection: 'message',
  steps: [
    { id: 'need', type: 'check.required', opts: { fields: ['name', 'email', 'text'] } },
    { id: 'mail_ok', type: 'check.email', opts: { value: '{{input.email}}', field: 'email' } },
    { id: 'short', type: 'check.length', opts: { value: '{{input.text}}', field: 'text', max: 2000 } },
    { id: 'save', type: 'record.create', opts: { collection: 'message', data: { name: '{{input.name}}', email: '{{input.email}}', text: '{{input.text}}' } } },
    { id: 'answer', type: 'respond', opts: { value: '{{steps.save}}' } },
  ],
};

const ARTICLES = [
  [t('欢迎', 'Welcome'), '2026-12-15', t('这个网站是 lupine.cms 做的：页面、数据和流程都在后台改。', 'This site is made with lupine.cms: its pages, data and flows are changed in the admin.'),
    t('## 从这里开始\n\n打开 **/admin**，用 .env 里的 ADMIN_USER 登录。「网站 › 页面」里改页面，「数据」里改这些文章，「流程」里看联系表单是怎么保存的。',
      '## Start here\n\nOpen **/admin** and sign in with ADMIN_USER of .env. Pages are changed in Site › Pages, these articles in Data, and Flows shows how the contact form is saved.')],
  [t('一个页面，所有平台', 'One page, every platform'), '2026-12-14', t('同一个页面在网页上由服务器渲染，在 iOS、Android、macOS、Windows 和小程序里也一样显示。', 'The same page is rendered by the server for the web, and shown the same in the apps for iOS, Android, macOS, Windows and mini programs.'),
    t('设计器里切换 手机 / 平板 / 桌面 看每种宽度的样子；样式可以按宽度给不同的值。', 'Switch between phone, tablet and desktop in the designer to see each width; styles may have a value for each width.')],
  [t('数据和流程', 'Data and flows'), '2026-12-13', t('集合是网站的数据，流程是服务器上的步骤：检查、保存、发邮件、定时整理。', 'Collections are the data of the site; flows are steps on the server: checks, saving, mail, tidying up at night.'),
    t('这些文章就是集合 article 的记录，列表页和文章页是「生成页面」做的。', 'These articles are records of the collection article; their list and pages were made with "Make pages".')],
] as const;

/** each node of a tree (and those in its slots) */
const walk = (node: CmsNode, fn: (x: CmsNode) => void) => {
  fn(node);
  for (const list of Object.values(node.slots || {})) for (const c of list) walk(c, fn);
};

export const starterBundle = (): CmsBundle => {
  const docs: PageDoc[] = sampleDocs();
  const pages = crudPages(article, { base: '/articles', id: 'articles', pages: ['list', 'detail'] });
  // the text of an article is Markdown (in each language)
  for (const p of pages) walk(p.root, (x) => {
    if (x.type === 'Text' && (x.props?.text as { $bind?: string })?.$bind === 'record.body') x.type = 'Markdown';
  });
  // the menus of the header and the footer (a row or a column of links to pages): the articles too
  for (const id of ['header', 'footer']) walk(docs.find((d) => d.id === id)!.root, (x) => {
    const kids = x.slots?.default || [];
    const links = kids.filter((c) => c.type === 'Link' && String(c.props?.to ?? '').startsWith('/'));
    if ((x.type !== 'Row' && x.type !== 'Column') || links.length < 2) return;
    const last = links[links.length - 1];
    kids.splice(kids.indexOf(last) + 1, 0, { ...JSON.parse(JSON.stringify(last)), id: `${last.id}-articles`, props: { ...last.props, text: t('文章', 'Articles'), to: '/articles' } });
  });
  // the contact page: a form that the flow checks and saves
  const contact = docs.find((d) => d.id === 'contact')!;
  walk(contact.root, (x) => {
    const kids = x.slots?.default || [];
    if (x.type !== 'Columns' || kids.length < 2) return;
    kids[1] = n('Column', null, [
      n('Form', { collection: 'message', flow: 'contact' }, [
        n('FormField', { field: 'name' }), n('FormField', { field: 'email' }), n('FormField', { field: 'text' }),
        n('FormSubmit', { text: t('发送', 'Send') }),
      ], { events: { success: [{ action: 'toast', text: t('谢谢，我们会尽快回复。', 'Thank you: we will answer soon.'), kind: 'success' }] } }),
    ], { id: 'contact-form-column' });
  });
  return {
    lupineCms: BUNDLE_FORMAT,
    site: { ...sampleSite, texts: { ...sampleSite.texts } },
    pages: [...docs, ...pages].map((draft) => ({ draft, published: 'draft' as const })),
    collections: [article, message],
    records: { article: ARTICLES.map(([title, date, summary, body], i) => ({ id: i + 1, title: { ...title }, date, summary: { ...summary }, body: { ...body } })) },
    flows: [contactFlow],
  };
};
