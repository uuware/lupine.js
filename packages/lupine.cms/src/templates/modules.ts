// The modules of the starter site: a blog, news, docs and articles. Each is a collection (what is published is for
// visitors), its pages for visitors, and its page in the admin's menu (Manage › Blog …: every record, a column to add
// one, a page to change one) with the flows that save, publish and delete. Pages and flows only: nothing here is code
// of the app, all of it is changed in the designer.

import type { CollectionDef } from '../shared/collections';
import type { FlowDef } from '../shared/flows';
import type { CmsNode, PageDoc, Value } from '../shared/model';
import { doc, n, start, t } from './build';
import { crudFlows, managePages, moduleCollection } from './crud';

const bind = (path: string): Value => ({ $bind: path });
const muted = { color: '$textSecondary', fontSize: 14 };
const published = { status: 'published' };
/** a picture of the record, or (none) a gradient */
const cover = (path: string, ratio: number, radius: number, angle: number) => [
  n('Image', { src: bind(`${path}.image`), alt: bind(`${path}.title`), ratio }, null, { when: { $expr: `!!${path}.image` }, style: { base: { borderRadius: radius } } }),
  n('Box', null, null, {
    when: { $expr: `!${path}.image` },
    style: { base: { aspectRatio: ratio, borderRadius: radius, backgroundImage: `linear-gradient(${angle}deg, #6d28d9 0%, #db2777 100%)` } },
  }),
];

// ---- collections

// the blog: tags, comments that wait for an admin (moderate), a page of its own for each tag and words looked for
const post: CollectionDef = (() => {
  const c = moduleCollection('post', t('博客', 'Blog'));
  return {
    ...c,
    fields: [...c.fields.slice(0, 3), { name: 'tags', type: 'tags', label: t('标签', 'Tags') }, ...c.fields.slice(3)],
    comments: { roles: ['login'], moderate: true, moderators: ['admin'], link: '/blog/{{id}}' },
  };
})();
/** who asked for the newsletter (a form anyone may send; the editors see them) */
const subscriber: CollectionDef = {
  name: 'subscriber',
  label: t('订阅', 'Subscribers'),
  titleField: 'email',
  fields: [
    { name: 'email', type: 'email', label: t('邮箱', 'Email'), required: true, unique: true },
    { name: 'lang', type: 'text', label: t('语言', 'Language'), max: 10 },
  ],
  access: {},
};
const subscribe: FlowDef = {
  name: 'subscribe',
  label: t('订阅通讯', 'Subscribe'),
  trigger: { type: 'form' },
  access: { roles: ['public'] },
  collection: 'subscriber',
  input: [{ name: 'email' }, { name: 'lang' }],
  steps: [
    { id: 'filled', type: 'check.required', opts: { fields: ['email'] } },
    { id: 'mail_ok', type: 'check.email', opts: { value: '{{input.email}}', field: 'email' } },
    // once each (again: nothing new)
    { id: 'save', type: 'record.save', opts: { collection: 'subscriber', filter: { email: '{{ lower(trim(input.email)) }}' }, data: { lang: '{{input.lang}}' } } },
    { id: 'answer', type: 'respond', opts: { value: { ok: true } } },
  ],
};
const news = moduleCollection('news', t('新闻', 'News'));
const docCollection: CollectionDef = {
  name: 'doc',
  label: t('文档', 'Docs'),
  titleField: 'title',
  sort: ['order', 'id'],
  fields: [
    { name: 'title', type: 'i18n', label: t('标题', 'Title'), required: true },
    {
      name: 'status', type: 'select', label: t('状态', 'Status'), default: 'published',
      options: [{ value: 'published', label: t('已发布', 'Published') }, { value: 'draft', label: t('草稿', 'Draft') }],
    },
    { name: 'order', type: 'int', label: t('顺序（小的在前）', 'Order (smaller first)'), default: 10 },
    { name: 'body', type: 'i18n', label: t('正文（Markdown）', 'Text (Markdown)') },
  ],
  access: post.access,
};
const article: CollectionDef = {
  name: 'article',
  label: t('文章', 'Articles'),
  titleField: 'title',
  sort: ['-date', '-id'],
  fields: [
    // texts in each language of the site
    { name: 'title', type: 'i18n', label: t('标题', 'Title'), required: true },
    {
      name: 'status', type: 'select', label: t('状态', 'Status'), default: 'published',
      options: [{ value: 'published', label: t('已发布', 'Published') }, { value: 'draft', label: t('草稿', 'Draft') }],
    },
    { name: 'date', type: 'date', label: t('日期', 'Date') },
    { name: 'summary', type: 'i18n', label: t('摘要', 'Summary') },
    { name: 'body', type: 'i18n', label: t('正文（Markdown）', 'Text (Markdown)') },
  ],
  access: post.access,
};

// ---- records to start with

const POSTS: [string, string, string, string][] = [
  ['把页面做得又快又好看', 'Pages that are fast and look good', '服务器先渲染，打开就有内容；样式按屏幕宽度给值。', 'The server renders first, so a page has content at once; styles change with the width.'],
  ['用设计器做一个落地页', 'A landing page in the designer', '区段、分栏、按钮：十分钟做出一个落地页。', 'Sections, columns and buttons: a landing page in ten minutes.'],
  ['集合：网站的数据', 'Collections: the data of a site', '文章、新闻、留言都是集合的记录，页面按条件取出来显示。', 'Articles, news and messages are records of collections; pages show those that a filter picks.'],
  ['流程：服务器上的步骤', 'Flows: steps on the server', '表单发来的内容先检查、再保存、再发邮件，不用写代码。', 'What a form sends is checked, saved and mailed, without code.'],
  ['一个页面，所有平台', 'One page, every platform', '同样的页面在 iOS、Android、macOS、Windows 和小程序里显示。', 'The same page in the apps for iOS, Android, macOS, Windows and in mini programs.'],
  ['多语言网站', 'A site in several languages', '每个文字都有各种语言；默认语言的地址没有前缀。', 'Each text in every language; the default language has no prefix in the address.'],
  ['全局区块和框架', 'Global blocks and frames', '页头页脚做成全局区块，改一次，所有页面都变。', 'A header and a footer as global blocks: changed once, changed on every page.'],
  ['在后台管理内容', 'Content in the admin', '「管理」菜单里的页面也是设计器做的：列表、添加、发布、删除。', 'The pages of Manage are made in the designer too: the list, add, publish, delete.'],
];
/** the tags of each post (in order) */
const POST_TAGS = [['design', 'pages'], ['design'], ['data'], ['data', 'flows'], ['apps'], ['languages'], ['design', 'pages'], ['admin']];
const NEWS: [string, string, string, string][] = [
  ['lupine.cms 发布了模块功能', 'lupine.cms has modules now', '一个集合、几个页面、后台菜单和流程，一次做好。', 'A collection, its pages, an admin menu and flows, made in one go.'],
  ['设计器支持把区块存成全局区块', 'Blocks saved as global blocks', '右键一个区块，存成全局区块，别的页面直接用。', 'Right-click a block, save it as a global block, and other pages use it.'],
  ['流程可以用代码写新的步骤', 'Flows get steps written in code', '没有合适的步骤时，devadmin 写几行代码就有了。', 'When no step fits, devadmin writes a few lines of code.'],
  ['会员可以成为管理员', 'Members may be admins', '给会员 admin 角色，他就能登录后台管理内容。', 'Give a member the role admin, and they sign in to the admin to manage the content.'],
  ['一键恢复默认模板', 'The default template back in one go', '「导出 / 导入」的危险区域里，可以清空网站并恢复默认。', 'The danger zone of Export / import empties the site and puts the default back.'],
  ['小程序里也能看这个网站', 'This site in mini programs too', '同样的页面数据，小程序里由 lupine native 显示。', 'The same pages, shown by lupine native in mini programs.'],
];
const DOCS: [string, string, string, string][] = [
  ['入门', 'Getting started',
    '## 开始\n\n打开 **/admin**，用 .env 里的 ADMIN_USER 登录（或 DEV_ADMIN_USER）。\n\n- 「网站 › 页面」：页面、框架和全局区块\n- 「数据」：集合和记录\n- 「流程」：服务器上的步骤\n- 「管理」：博客、新闻、文档、文章的内容',
    '## Start\n\nOpen **/admin** and sign in with ADMIN_USER of .env (or DEV_ADMIN_USER).\n\n- Site › Pages: pages, frames and global blocks\n- Data: collections and records\n- Flows: steps on the server\n- Manage: the blog, news, docs and articles'],
  ['页面', 'Pages',
    '页面是一棵节点树：每个节点是一个区块。框架是页面外面的部分（页头、菜单、页脚），页面放在框架的「页面内容」里。\n\n一个页面可以「存成框架」或「存成全局区块」（页面列表的 ⋯）；选中的区块也可以右键「存成全局区块」。',
    'A page is a tree of nodes, each a block. A frame is what is around pages (header, menus, footer); the page goes into the frame\'s "page content".\n\nA page may be saved as a frame or as a global block (⋯ of the list of pages); a block that is selected too (right-click: Save as a global block).'],
  ['模块和后台', 'Modules and the admin',
    '「数据 › + 模块」做一个集合，以及它的页面：访客看的列表和详情，后台的管理页（在「管理」菜单里），还有保存、发布、删除用的流程。\n\n页面设置里的「在后台菜单」把任何页面放进「管理」菜单。',
    'Data › + Module makes a collection with its pages: the list and the record for visitors, the admin page (in Manage), and the flows that save, publish and delete.\n\n"In the admin menu" of a page\'s settings puts any page into Manage.'],
  ['流程的步骤', 'Steps of flows',
    '流程是一串步骤：检查、记录、逻辑、邮件、请求别的服务器……没有合适的步骤时，devadmin 在「网站 › 步骤」里用代码写一个，保存以后流程里就能用。',
    'A flow is a list of steps: checks, records, logic, mail, requests to other servers … When no step fits, devadmin writes one in code in Site › Steps; saved, flows use it at once.'],
];

const day = (i: number) => `2026-12-${String(15 - i).padStart(2, '0')}`;
const records = {
  post: POSTS.map(([zh, en, szh, sen], i) => ({
    id: i + 1, title: t(zh, en), status: 'published', date: day(i), summary: t(szh, sen), tags: POST_TAGS[i],
    body: t(`${szh}\n\n## 小标题\n\n正文在后台「管理 › 博客」里改。`, `${sen}\n\n## A subtitle\n\nThe text is changed in the admin: Manage › Blog.`),
  })),
  news: NEWS.map(([zh, en, szh, sen], i) => ({
    id: i + 1, title: t(zh, en), status: 'published', date: day(i), summary: t(szh, sen), body: t(`${szh}\n\n更多内容……`, `${sen}\n\nMore …`),
  })),
  doc: DOCS.map(([zh, en, bzh, ben], i) => ({ id: i + 1, title: t(zh, en), status: 'published', order: (i + 1) * 10, body: t(bzh, ben) })),
};

// ---- pages for visitors

const pageRoot = (children: CmsNode[]) => n('Page', null, children);

/** a tag as a chip that lists its posts */
const tagChip = (text: string, tag: string, anchor: string) =>
  n('Box', { anchor }, [n('Text', { text }, null, { style: { base: { fontSize: 13, color: '$brand' } } })], { events: { press: [{ action: 'go', to: `/blog?tag=${tag}` }] }, style: { base: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: '$brandSoft' } } });

const blogList = (): PageDoc => {
  start();
  const card = n('Box', null, [
    ...cover('item', 1.7778, 0, 135),
    n('Box', null, [
      n('Text', { text: bind('item.date') }, null, { style: { base: { fontSize: 12, color: '$brand', fontWeight: '600' } } }),
      n('Heading', { text: bind('item.title'), level: 4 }),
      n('Text', { text: bind('item.summary'), lines: 3 }, null, { style: { base: { ...muted, lineHeight: 21 } } }),
      n('Link', { text: { $t: 'readMore' }, to: '/blog/{{item.id}}' }, null, { style: { base: { fontSize: 14 } } }),
    ], { style: { base: { padding: 16, gap: 8 } } }),
  ], { name: 'Card', events: { press: [{ action: 'go', to: '/blog/{{item.id}}' }] }, style: { base: { backgroundColor: '$bgElevated', borderRadius: 12, borderWidth: 1, borderColor: '$separator', overflow: 'hidden' } } });
  return doc('blog', 'page', pageRoot([
    n('Section', null, [
      n('Heading', { text: t('博客', 'Blog'), level: 1 }),
      n('Text', { text: t('文章是集合 post 的记录：在后台「管理 › 博客」里添加和发布。', 'The posts are records of the collection post: added and published in the admin, Manage › Blog.') }, null, { style: { base: { color: '$textSecondary' } } }),
      n('Row', null, [
        n('Input', { name: 'q', value: bind('params.q'), placeholder: t('搜索文章', 'Search the posts'), anchor: 'blog-search' }, null, { events: { submit: [{ action: 'go', to: '/blog?q={{state.q}}' }] }, style: { base: { flex: 1 } } }),
        n('Button', { text: t('搜索', 'Search'), kind: 'secondary', icon: '' }, null, { events: { press: [{ action: 'go', to: '/blog?q={{state.q}}' }] } }),
      ], { style: { base: { gap: 8, alignItems: 'center', flexWrap: 'nowrap', maxWidth: 560 } } }),
      n('List', { items: bind('tags'), layout: 'chips', gap: 8, pager: 'none' }, null, { name: 'Tags', slots: { item: [tagChip("{{ '#' + item.tags }}", '{{item.tags}}', 'blog-tag-{{item.tags}}')] } }),
      n('Text', { text: { $expr: "params.tag ? '#' + params.tag : params.q ? (lang == 'zh' ? '搜索：' : 'Search: ') + params.q : ''" }, anchor: 'blog-shown' }, null, { when: { $expr: 'params.tag || params.q' }, style: { base: { fontSize: 18, fontWeight: '600' } } }),
      n('List', { items: bind('list'), cols: 1, colsMobileAbove: 2, colsTabletAbove: 3, colsDesktopAbove: 4, gap: 20 }, null, {
        slots: { item: [card], empty: [n('Text', { text: t('还没有文章。', 'No posts yet.') }, null, { style: { base: { color: '$textSecondary' } } })] },
      }),
      // the newsletter: an address, once (a flow anyone may run; the editors see them in Data › subscriber)
      n('Box', null, [
        n('Heading', { text: t('订阅通讯', 'The newsletter'), level: 4 }),
        n('Text', { text: t('有新文章时发邮件给你。', 'A mail when there is a new post.') }, null, { style: { base: { color: '$textSecondary', fontSize: 14 } } }),
        n('Form', { collection: 'subscriber', flow: 'subscribe', anchor: 'subscribe-form', extra: { lang: { $expr: 'lang' } } }, [
          n('FormField', { field: 'email' }),
          n('FormSubmit', { text: t('订阅', 'Subscribe') }),
        ], { name: 'Subscribe', events: { success: [{ action: 'toast', text: t('订阅好了，谢谢！', 'Subscribed: thank you!'), kind: 'success' }] } }),
      ], { name: 'Newsletter', style: { base: { gap: 8, padding: 20, borderRadius: 12, backgroundColor: '$brandSoft', maxWidth: 560 } } }),
    ]),
  ]), {
    path: '/blog',
    meta: { title: t('博客', 'Blog') },
    data: {
      list: { from: 'collection', collection: 'post', filter: { $expr: "params.tag ? { status: 'published', tags: { _has: params.tag } } : { status: 'published' }" }, search: { q: bind('params.q'), fields: ['title', 'summary', 'body'] }, limit: 12, page: bind('params.page') },
      tags: { from: 'aggregate', collection: 'post', filter: published, group: ['tags:each'], measures: { n: 'count' }, sort: ['-n'], limit: 30 },
    } as any,
  });
};

const article_ = (id: string, path: string, back: [string, string, string], collection: string, frame?: string): PageDoc => {
  start();
  return doc(id, 'page', pageRoot([
    n('Section', { maxWidth: 760 }, [
      n('Link', { text: t(back[1], back[2]), to: back[0] }, null, { style: { base: { fontSize: 14 } } }),
      n('Heading', { text: bind('record.title'), level: 1 }),
      n('Text', { text: bind('record.date') }, null, { style: { base: { ...muted, fontSize: 14 } } }),
      ...cover('record', 2, 12, 135),
      n('Markdown', { text: bind('record.body') }),
      ...(collection === 'post'
        ? [
            n('List', { items: bind('record.tags'), layout: 'chips', gap: 8, pager: 'none' }, null, { name: 'Tags', slots: { item: [tagChip("{{ '#' + item }}", '{{item}}', 'post-tag-{{item}}')] } }),
            n('Comments', { collection: 'post', record: bind('record.id'), anchor: 'comments' }),
          ]
        : []),
    ]),
  ]), {
    path,
    ...(frame ? { frame } : {}),
    // search engines: each published one in the sitemap; the tags of a shared link
    sitemap: { collection, filter: published },
    meta: { title: bind('record.title'), description: bind('record.summary'), image: bind('record.image'), type: 'article' },
    data: { record: { from: 'collection', collection, id: bind('params.id'), filter: published, notFound: true } },
  });
};

const newsList = (): PageDoc => {
  start();
  const row = n('Row', null, [
    n('Box', null, cover('item', 1.5, 8, 60), { style: { base: { width: 120 } } }),
    n('Box', null, [
      n('Heading', { text: bind('item.title'), level: 5 }),
      n('Text', { text: bind('item.summary'), lines: 2 }, null, { style: { base: { ...muted } } }),
      n('Text', { text: bind('item.date') }, null, { style: { base: { fontSize: 12, color: '$textTertiary' } } }),
    ], { style: { base: { flexShrink: 1, flexGrow: 1, gap: 4 } } }),
  ], { name: 'Story', events: { press: [{ action: 'go', to: '/news/{{item.id}}' }] }, style: { base: { flexWrap: 'nowrap', alignItems: 'flex-start', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '$separator' } } });
  return doc('news', 'page', pageRoot([
    n('Box', null, [
      n('Heading', { text: t('新闻', 'News'), level: 2 }),
      n('List', { items: bind('list'), cols: 1, gap: 0 }, null, {
        slots: { item: [row], empty: [n('Text', { text: t('还没有新闻。', 'No news yet.') }, null, { style: { base: { color: '$textSecondary' } } })] },
      }),
    ], { style: { base: { gap: 8 } } }),
  ]), { path: '/news', frame: 'portal', meta: { title: t('新闻', 'News') }, data: { list: { from: 'collection', collection: 'news', filter: published, limit: 10, page: bind('params.page') } } });
};

/** a doc: the list of the docs on the left, the text (the first doc, or the one of the address) */
const docPage = (id: string, path: string, one: boolean): PageDoc => {
  start();
  const link = n('Link', { text: bind('item.title'), to: '/docs/{{item.id}}' }, null, {
    style: { base: { fontSize: 15, paddingVertical: 4, color: '$textSecondary' } },
  });
  return doc(id, 'page', pageRoot([
    n('Section', null, [
      n('Columns', { from: 'mobileAbove', gap: 32 }, [
        n('Column', { width: 220 }, [
          n('Heading', { text: t('文档', 'Docs'), level: 5 }),
          n('List', { items: bind('docs'), cols: 1, gap: 2, pager: false }, null, { slots: { item: [link] } }),
        ], { name: 'Menu', style: { base: { gap: 8, paddingVertical: 8 }, mobileAbove: { borderRightWidth: 1, borderRightColor: '$separator', paddingRight: 16 } } }),
        n('Column', null, [
          n('Heading', { text: bind('record.title'), level: 1 }),
          n('Markdown', { text: bind('record.body') }),
        ], { name: 'Text', style: { base: { gap: 12 } } }),
      ]),
    ], { style: { base: { paddingVertical: 24 } } }),
  ]), {
    path,
    meta: { title: bind('record.title') },
    data: {
      docs: { from: 'collection', collection: 'doc', filter: published, sort: ['order', 'id'], limit: 100, fields: ['title'] },
      record: one
        ? { from: 'collection', collection: 'doc', filter: published, sort: ['order', 'id'], one: true, notFound: true }
        : { from: 'collection', collection: 'doc', id: bind('params.id'), filter: published, notFound: true },
    },
  });
};

/** the pages, collections, records and flows of the modules; replaces: the sample pages they take the place of */
export const moduleParts = (): { pages: PageDoc[]; collections: CollectionDef[]; records: { [c: string]: { [k: string]: unknown }[] }; flows: FlowDef[]; replaces: string[] } => {
  const admin: [CollectionDef, string, string, string, number][] = [
    [post, 'blog', '/manage/blog', 'edit', 10],
    [news, 'news', '/manage/news', 'globe', 20],
    [docCollection, 'docs', '/manage/docs', 'list', 30],
    [article, 'articles', '/manage/articles', 'file', 40],
  ];
  const pages: PageDoc[] = [blogList(), article_('post', '/blog/:id', ['/blog', '← 博客', '← Blog'], 'post'), newsList(), article_('news-item', '/news/:id', ['/news', '← 新闻', '← News'], 'news', 'portal'), docPage('docs-start', '/docs', true), docPage('docs-page', '/docs/:id', false)];
  const flows: FlowDef[] = [];
  for (const [def, id, base, icon, order] of admin) {
    for (const p of managePages(def, { base: id === 'docs' ? '/docs' : id === 'articles' ? '/articles' : `/${id}`, id, manageBase: base, icon })) {
      if (p.adminMenu) p.adminMenu.order = order;
      pages.push(p);
    }
    flows.push(...crudFlows(def, id));
  }
  flows.push(subscribe);
  return { pages, collections: [post, news, docCollection, article, subscriber], records, flows, replaces: ['blog', 'post', 'news', 'docs-start'] };
};
