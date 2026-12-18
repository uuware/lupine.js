// Examples of the starter site that show how pages, data (collections) and flows work together, each a small story:
//
//   /examples            what each example uses; its numbers come from a flow (a flow as a data source of a page)
//   /events, /events/:id events (collection event) and a signup form that a flow checks and saves (signup: seats
//                        left, once per email, a number in turn); a flow after each write of a signup counts the
//                        signups of the event (signup-count); a flow at night closes the events that are over
//                        (close-events)
//   /faq, /faq/:cat      the categories are fixed values of the page (a static data source); each category page asks
//                        the collection faq with a filter from its address
//
// All of it is changed in the designer afterwards (Site › Pages, Data, Flows).

import type { CollectionDef } from '../shared/collections';
import type { FlowDef } from '../shared/flows';
import type { CmsNode, I18nText, PageDoc, Value } from '../shared/model';
import { doc, n, start, t } from './build';

const bind = (path: string): Value => ({ $bind: path });
const expr = (e: string): Value => ({ $expr: e });

// ---- collections

export const eventCollection: CollectionDef = {
  name: 'event',
  label: t('活动', 'Events'),
  titleField: 'title',
  sort: ['date'],
  fields: [
    { name: 'title', type: 'i18n', label: t('标题', 'Title'), required: true },
    { name: 'date', type: 'date', label: t('日期', 'Date'), required: true },
    { name: 'place', type: 'i18n', label: t('地点', 'Place') },
    { name: 'summary', type: 'i18n', label: t('介绍（Markdown）', 'About it (Markdown)') },
    { name: 'seats', type: 'int', label: t('名额', 'Seats'), required: true, min: 1, default: 20 },
    // written by the flow signup-count (after each signup)
    { name: 'taken', type: 'int', label: t('已报名', 'Signed up'), default: 0, hint: t('流程 signup-count 自动更新', 'Kept up to date by the flow signup-count') },
    // closed by the flow close-events when the day is over (or by hand)
    { name: 'open', type: 'bool', label: t('可以报名', 'Open for signups'), default: true },
  ],
  access: { list: [{ roles: ['public'] }], get: [{ roles: ['public'] }] },
};

export const signupCollection: CollectionDef = {
  name: 'signup',
  label: t('报名', 'Signups'),
  titleField: 'name',
  sort: ['-created_at'],
  fields: [
    { name: 'event', type: 'ref', ref: 'event', label: t('活动', 'Event'), required: true },
    { name: 'name', type: 'text', label: t('名字', 'Name'), required: true, max: 80 },
    { name: 'email', type: 'email', label: t('邮箱', 'Email'), required: true },
    { name: 'ticket', type: 'text', label: t('号码', 'Number'), max: 20 },
  ],
  // nobody but the editors: the form sends to the flow signup, which checks and saves
  access: {},
};

export const faqCollection: CollectionDef = {
  name: 'faq',
  label: t('常见问题', 'Questions'),
  titleField: 'question',
  sort: ['order'],
  fields: [
    { name: 'question', type: 'i18n', label: t('问题', 'Question'), required: true },
    { name: 'answer', type: 'i18n', label: t('回答（Markdown）', 'Answer (Markdown)') },
    {
      name: 'category', type: 'select', label: t('分类', 'Category'), required: true,
      options: [
        { value: 'start', label: t('入门', 'Getting started') },
        { value: 'pages', label: t('页面', 'Pages') },
        { value: 'data', label: t('数据和流程', 'Data and flows') },
      ],
    },
    { name: 'order', type: 'int', label: t('顺序', 'Order'), default: 0 },
  ],
  access: { list: [{ roles: ['public'] }], get: [{ roles: ['public'] }] },
};

// ---- flows

/** the signup form of an event: checks, then a number in turn and the record; the form gets { ticket, left } */
export const signupFlow: FlowDef = {
  name: 'signup',
  label: t('活动报名', 'Sign up for an event'),
  trigger: { type: 'form' },
  access: { roles: ['public'] },
  collection: 'signup',
  steps: [
    { id: 'need', type: 'check.required', opts: { fields: ['name', 'email'] } },
    { id: 'mail_ok', type: 'check.email', opts: { value: '{{input.email}}', field: 'email' } },
    // the event of the form (the page sends its id along: the form's "More values for the flow")
    { id: 'event', type: 'record.get', opts: { collection: 'event', id: '{{input.event}}' } },
    { id: 'is_open', type: 'check.rule', opts: { cond: expr('steps.event.open'), field: 'event', message: t('这个活动已经不能报名了。', 'This event is closed for signups.') } },
    { id: 'taken', type: 'record.count', opts: { collection: 'signup', filter: { event: '{{input.event}}' } } },
    { id: 'has_seats', type: 'check.rule', opts: { cond: expr('steps.taken < steps.event.seats'), field: 'event', message: t('名额已满。', 'All seats are taken.') } },
    { id: 'same', type: 'record.count', opts: { collection: 'signup', filter: { event: '{{input.event}}', email: '{{input.email}}' } } },
    { id: 'once', type: 'check.rule', opts: { cond: expr('steps.same == 0'), field: 'email', message: t('这个邮箱已经报过名了。', 'This email has signed up already.') } },
    // E2-001, E2-002 … for each event
    { id: 'number', type: 'counter.next', opts: { name: 'signup-{{input.event}}', prefix: 'E{{input.event}}-', digits: 3 } },
    { id: 'save', type: 'record.create', opts: { collection: 'signup', data: { event: '{{input.event}}', name: '{{input.name}}', email: '{{input.email}}', ticket: '{{steps.number}}' } } },
    { id: 'answer', type: 'respond', opts: { value: { ticket: bind('steps.number'), left: expr('steps.event.seats - steps.taken - 1') } } },
  ],
};

/** after each write of a signup (new, changed, deleted, also in the admin): the event's count */
export const signupCountFlow: FlowDef = {
  name: 'signup-count',
  label: t('更新报名人数', 'Count the signups of an event'),
  trigger: { type: 'record.after', collection: 'signup' },
  steps: [
    { id: 'count', type: 'record.count', opts: { collection: 'signup', filter: { event: '{{input.event}}' } } },
    { id: 'save', type: 'record.update', opts: { collection: 'event', id: '{{input.event}}', data: { taken: '{{steps.count}}' } } },
  ],
};

/** every night: the events whose day is over are closed */
export const closeEventsFlow: FlowDef = {
  name: 'close-events',
  label: t('关闭过期的活动', 'Close the events that are over'),
  trigger: { type: 'schedule', at: '00:05' },
  steps: [
    { id: 'over', type: 'record.list', opts: { collection: 'event', filter: { open: true, date: { _lt: '{{today()}}' } }, limit: 200 } },
    {
      id: 'each', type: 'loop', opts: { list: '{{steps.over}}', as: 'ev' },
      steps: [{ id: 'close', type: 'record.update', opts: { collection: 'event', id: '{{ev.id}}', data: { open: false } } }],
    },
  ],
};

/** the numbers of the examples page (a data source of the page: run when it opens, reading only) */
export const siteStatsFlow: FlowDef = {
  name: 'site-stats',
  label: t('网站数字', 'Numbers of the site'),
  trigger: { type: 'manual' },
  access: { roles: ['public'] },
  steps: [
    { id: 'articles', type: 'record.count', opts: { collection: 'article' } },
    { id: 'events', type: 'record.count', opts: { collection: 'event', filter: { open: true } } },
    { id: 'signups', type: 'record.count', opts: { collection: 'signup' } },
    { id: 'questions', type: 'record.count', opts: { collection: 'faq' } },
    { id: 'messages', type: 'record.count', opts: { collection: 'message' } },
    {
      id: 'answer', type: 'respond',
      opts: { value: { articles: bind('steps.articles'), events: bind('steps.events'), signups: bind('steps.signups'), questions: bind('steps.questions'), messages: bind('steps.messages') } },
    },
  ],
};

// ---- records to start with

// the date: days from the day the site is made (the events stay ahead of a new site, the last one is over)
const EVENTS: [I18nText, number, I18nText, I18nText, number, boolean][] = [
  [t('线上：第一个页面', 'Online: your first page'), 30, t('线上', 'Online'),
    t('一个小时，从空白页面到发布：区块、样式、手机和桌面的宽度。\n\n带上你的问题。', 'One hour from a blank page to publishing: blocks, styles, the widths of phones and desktops.\n\nBring your questions.'), 30, true],
  [t('工作坊：数据和流程', 'Workshop: data and flows'), 51, t('上海 · 3 号会议室', 'Shanghai · Room 3'),
    t('做一个集合和它的页面，再用流程检查和保存表单。\n\n只有两个名额：报两次名，就能看到「名额已满」。', 'Make a collection and its pages, then check and save a form with a flow.\n\nOnly two seats: sign up twice to see "All seats are taken".'), 2, true],
  [t('见面会：去年的作品', 'Meetup: last year\'s sites'), -17, t('东京', 'Tokyo'),
    t('已经结束：流程 close-events 每天夜里关闭过期的活动。', 'Over: the flow close-events closes the events that are over each night.'), 50, false],
];

const QUESTIONS: [string, number, I18nText, I18nText][] = [
  ['start', 1, t('从哪里开始？', 'Where do I start?'), t('打开 **/admin**，用 .env 里的 ADMIN_USER 登录。**网站 › 页面** 改页面，**数据** 改记录，**流程** 看服务器上的步骤。', 'Open **/admin** and sign in with ADMIN_USER of .env. **Site › Pages** changes pages, **Data** the records, **Flows** shows the steps on the server.')],
  ['start', 2, t('改了页面，访客什么时候能看到？', 'When do visitors see a change?'), t('设计器里保存的是草稿；点 **发布** 以后访客才看到。也可以定时发布。', 'The designer saves a draft; visitors see it after **Publish**. Publishing at a time works too.')],
  ['pages', 1, t('页面的数据从哪里来？', 'Where does the data of a page come from?'), t('页面设置里的 **数据** 列出它的数据来源：集合的记录、流程、固定的值、应用的函数。服务器在渲染页面之前取好数据，区块绑定到 `名字.字段` 来显示。', 'The **Data** of the page settings lists its sources: records of a collection, a flow, fixed values, a function of the app. The server gets them before it renders the page; blocks show them through bindings such as `name.field`.')],
  ['pages', 2, t('/events/:id 里的 :id 是什么？', 'What is :id in /events/:id?'), t('地址的参数：`/events/2` 的 `params.id` 是 2。数据来源用它找到记录（这一页的 record），没有这条记录就是 404。', 'A parameter of the address: `params.id` of `/events/2` is 2. The data source finds the record with it (record on that page); without one the page is not found (404).')],
  ['data', 1, t('集合是什么？', 'What is a collection?'), t('一张数据库的表：字段、谁能做什么（权限），和它的记录。每个集合都是服务器数据库里的一张真正的表。', 'A table of the database: its fields, who may do what (rules), and its records. Each collection is a real table in the database of the server.')],
  ['data', 2, t('流程在哪里运行？', 'Where do flows run?'), t('总是在服务器上：表单提交、记录写入之后、定时、或者页面打开时作为数据来源。浏览器和应用只把值发给服务器。', 'Always on the server: when a form is sent, after a record is written, at a time, or as a data source when a page opens. Browsers and apps only send the values.')],
];

// ---- pages

const section = (children: CmsNode[], name: string, maxWidth = 960) =>
  n('Section', { width: 'contained', maxWidth }, children, { name, style: { base: { gap: 16, paddingVertical: 32 } } });
const card = { gap: 8, padding: 16, borderWidth: 1, borderColor: '$border', borderRadius: 12, backgroundColor: '$bg' };
const muted = { color: '$textSecondary', fontSize: 14 };
/** a box at the end of a page: how the page works (pages, data, flows) */
const how = (zh: string, en: string) =>
  n('Box', null, [
    n('Text', { text: t('这一页是怎么做的', 'How this page works') }, null, { style: { base: { fontWeight: '600', fontSize: 14 } } }),
    n('Markdown', { text: t(zh, en) }),
  ], { name: 'How it works', style: { base: { gap: 6, padding: 16, borderRadius: 12, backgroundColor: '$bgSecondary', marginTop: 16 } } });
const pageDoc = (id: string, path: string, children: CmsNode[], extra: Partial<PageDoc>): PageDoc =>
  doc(id, 'page', n('Page', null, children, { slots: { top: [], bottom: [] } }), { path, ...extra });

const examplesPage = (): PageDoc => {
  start();
  const stat = (key: string, zh: string, en: string) =>
    n('Box', null, [
      n('Text', { text: `{{default(stats.${key}, 0)}}` }, null, { style: { base: { fontSize: 28, fontWeight: '700' } } }),
      n('Text', { text: t(zh, en) }, null, { style: { base: muted } }),
    ], { name: en, style: { base: { ...card, gap: 2 } } });
  const example = (to: string, title: I18nText, text: I18nText, uses: I18nText) =>
    n('Box', null, [
      n('Heading', { text: title, level: 3 }),
      n('Text', { text }),
      n('Text', { text: uses }, null, { style: { base: { ...muted, fontSize: 13 } } }),
    ], { name: String(title.en), events: { press: [{ action: 'go', to }] }, style: { base: card } });
  return pageDoc('examples', '/examples', [
    section([
      n('Heading', { text: t('示例', 'Examples'), level: 1 }),
      n('Text', { text: t('每个示例都是页面、数据（集合）和流程一起做的。点进去看看，然后在后台打开同名的页面、集合和流程。', 'Each example is pages, data (collections) and flows together. Open one, then open the pages, collections and flows of the same names in the admin.') }, null, { style: { base: { color: '$textSecondary' } } }),
      n('Grid', { cols: 2, colsMobileAbove: 3, colsTabletAbove: 5, gap: 12 }, [
        stat('articles', '篇文章', 'articles'),
        stat('events', '个可以报名的活动', 'events open'),
        stat('signups', '个报名', 'signups'),
        stat('questions', '个常见问题', 'questions'),
        stat('messages', '条留言', 'messages'),
      ]),
      n('Grid', { cols: 1, colsMobileAbove: 2, gap: 16 }, [
        example('/events', t('活动和报名', 'Events and signups'),
          t('活动列表、活动页和报名表单。报名时流程检查名额、每个邮箱只能报一次，再给一个号码。', 'A list of events, a page for each, and a signup form. A flow checks the seats left and that each email signs up once, then gives a number.'),
          t('页面 events、events-item · 集合 event、signup · 流程 signup（表单）、signup-count（写入之后）、close-events（定时）', 'Pages events, events-item · collections event, signup · flows signup (form), signup-count (after a write), close-events (at a time)')),
        example('/faq', t('常见问题', 'Questions'),
          t('分类是页面里固定的值；每个分类的页面用地址里的分类筛选集合 faq。', 'The categories are fixed values of the page; the page of a category filters the collection faq by the category in its address.'),
          t('页面 faq、faq-cat · 数据来源：固定的值、带筛选的集合 · 集合 faq', 'Pages faq, faq-cat · data sources: fixed values, a collection with a filter · collection faq')),
        example('/articles', t('文章', 'Articles'),
          t('集合 article 的记录，列表页和文章页是「生成页面」做的。', 'Records of the collection article; the list and the article pages were made with "Make pages".'),
          t('页面 articles、articles-item · 集合 article', 'Pages articles, articles-item · collection article')),
        example('/contact', t('联系表单', 'Contact form'),
          t('表单发给流程，流程检查后保存一条留言。', 'The form goes to a flow, which checks it and saves a message.'),
          t('页面 contact · 集合 message · 流程 contact（表单）', 'Page contact · collection message · flow contact (form)')),
      ]),
      how('上面的数字来自流程 **site-stats**：它是这一页的数据来源（名字 `stats`），页面打开时在服务器上运行，数各个集合的记录，文字再绑定到 `stats.events` 这样的值来显示。',
        'The numbers above come from the flow **site-stats**: it is a data source of this page (named `stats`) that runs on the server when the page opens; it counts the records of the collections, and texts show them through bindings such as `stats.events`.'),
    ], 'Examples', 1080),
  ], {
    meta: { title: t('示例', 'Examples') },
    data: { stats: { from: 'flow', flow: 'site-stats' } },
  });
};

/** the state of an event: seats left, full, or closed */
const seatsOf = (path: string) => [
  n('Text', { text: t(`还剩 {{ ${path}.seats - ${path}.taken }} 个名额`, `Seats left: {{ ${path}.seats - ${path}.taken }}`) }, null, { when: expr(`${path}.open && ${path}.taken < ${path}.seats`), style: { base: { color: '$success', fontWeight: '600', fontSize: 14 } } }),
  n('Text', { text: t('名额已满', 'All seats are taken') }, null, { when: expr(`${path}.open && ${path}.taken >= ${path}.seats`), style: { base: { color: '$warning', fontWeight: '600', fontSize: 14 } } }),
  n('Text', { text: t('已结束', 'Closed') }, null, { when: expr(`!${path}.open`), style: { base: { color: '$textTertiary', fontWeight: '600', fontSize: 14 } } }),
];

const eventsPage = (): PageDoc => {
  start();
  const item = n('Box', null, [
    n('Heading', { text: bind('item.title'), level: 3 }),
    n('Row', null, [n('Text', { text: bind('item.date') }, null, { style: { base: muted } }), n('Text', { text: bind('item.place') }, null, { style: { base: muted } })], { style: { base: { gap: 12 } } }),
    ...seatsOf('item'),
  ], { name: 'Event', events: { press: [{ action: 'go', to: '/events/{{item.id}}' }] }, style: { base: card } });
  return pageDoc('events', '/events', [
    section([
      n('Link', { text: t('‹ 示例', '‹ Examples'), to: '/examples' }),
      n('Heading', { text: t('活动', 'Events'), level: 1 }),
      n('List', { items: bind('events'), cols: 1, colsMobileAbove: 2, colsTabletAbove: 3 }, null, {
        slots: { item: [item], empty: [n('Text', { text: t('还没有活动。', 'No events yet.') }, null, { style: { base: { color: '$textSecondary' } } })] },
      }),
      how('数据来源 `events` 是集合 **event** 的记录（按日期排）。名额来自字段 `seats` 和 `taken`：`taken` 由流程 **signup-count** 在每次报名写入之后更新。',
        'The data source `events` is the records of the collection **event** (by date). The seats come from the fields `seats` and `taken`: the flow **signup-count** updates `taken` after each signup is written.'),
    ], 'Events'),
  ], {
    meta: { title: t('活动', 'Events') },
    data: { events: { from: 'collection', collection: 'event', sort: ['date'], limit: 24 } },
  });
};

const eventPage = (): PageDoc => {
  start();
  const form = n('Form', { collection: 'signup', flow: 'signup', extra: { event: bind('record.id') } }, [
    n('FormField', { field: 'name' }),
    n('FormField', { field: 'email' }),
    n('FormSubmit', { text: t('报名', 'Sign up') }),
  ], {
    name: 'Signup form',
    when: expr('record.open && record.taken < record.seats'),
    events: {
      success: [
        { action: 'toast', text: t('报名成功！你的号码是 {{record.ticket}}', 'You are in! Your number is {{record.ticket}}'), kind: 'success' },
        { action: 'reload' },
      ],
    },
    style: { base: { ...card, maxWidth: 480 } },
  });
  return pageDoc('events-item', '/events/:id', [
    section([
      n('Link', { text: t('‹ 所有活动', '‹ All events'), to: '/events' }),
      n('Heading', { text: bind('record.title'), level: 1 }),
      n('Row', null, [n('Text', { text: bind('record.date') }, null, { style: { base: muted } }), n('Text', { text: bind('record.place') }, null, { style: { base: muted } })], { style: { base: { gap: 12 } } }),
      ...seatsOf('record'),
      n('Markdown', { text: bind('record.summary') }),
      n('Heading', { text: t('报名', 'Sign up'), level: 3 }, null, { when: expr('record.open && record.taken < record.seats') }),
      form,
      how('数据来源 `record` 用地址里的 `params.id` 取集合 **event** 的一条记录。表单的字段来自集合 **signup**，但它发给流程 **signup**：检查名额和邮箱，取下一个号码，保存报名，再把号码回答给表单（成功时的提示显示它的 `record.ticket`）。保存之后，流程 **signup-count** 数这个活动的报名，写进 `taken`。',
        'The data source `record` gets a record of the collection **event** by `params.id` of the address. The fields of the form come from the collection **signup**, but it sends to the flow **signup**: it checks the seats and the email, takes the next number, saves the signup and answers the form with the number (the success note shows its `record.ticket`). After the save, the flow **signup-count** counts the signups of the event into `taken`.'),
    ], 'Event', 760),
  ], {
    meta: { title: bind('record.title') },
    data: { record: { from: 'collection', collection: 'event', id: bind('params.id'), notFound: true } },
  });
};

const CATEGORIES = [
  { value: 'start', title: t('入门', 'Getting started'), text: t('第一次打开后台', 'The first time in the admin') },
  { value: 'pages', title: t('页面', 'Pages'), text: t('页面怎么拿到数据', 'How pages get their data') },
  { value: 'data', title: t('数据和流程', 'Data and flows'), text: t('集合、记录和服务器上的步骤', 'Collections, records and steps on the server') },
];

const faqPage = (): PageDoc => {
  start();
  const item = n('Box', null, [
    n('Heading', { text: bind('item.title'), level: 3 }),
    n('Text', { text: bind('item.text') }, null, { style: { base: muted } }),
  ], { name: 'Category', events: { press: [{ action: 'go', to: '/faq/{{item.value}}' }] }, style: { base: card } });
  return pageDoc('faq', '/faq', [
    section([
      n('Link', { text: t('‹ 示例', '‹ Examples'), to: '/examples' }),
      n('Heading', { text: t('常见问题', 'Questions'), level: 1 }),
      n('List', { items: bind('categories'), cols: 1, colsMobileAbove: 3 }, null, { slots: { item: [item] } }),
      how('这一页没有集合：分类是页面的数据来源 `categories`，一个固定的值（列表）。每张卡片打开 `/faq/` 加上它的 `item.value`。',
        'This page has no collection: the categories are the data source `categories` of the page, a fixed value (a list). Each card opens `/faq/` and its `item.value`.'),
    ], 'Questions'),
  ], {
    meta: { title: t('常见问题', 'Questions') },
    data: { categories: { from: 'static', value: CATEGORIES as unknown as Value } },
  });
};

const faqCategoryPage = (): PageDoc => {
  start();
  const item = n('Box', null, [
    n('Heading', { text: bind('item.question'), level: 4 }),
    n('Markdown', { text: bind('item.answer') }),
  ], { name: 'Question', style: { base: { ...card, gap: 4 } } });
  return pageDoc('faq-cat', '/faq/:cat', [
    section([
      n('Link', { text: t('‹ 所有分类', '‹ All categories'), to: '/faq' }),
      n('Heading', { text: expr('default(category.title, params.cat)'), level: 1 }),
      n('List', { items: bind('questions') }, null, {
        slots: { item: [item], empty: [n('Text', { text: t('这个分类还没有问题。', 'No questions in this category yet.') }, null, { style: { base: { color: '$textSecondary' } } })] },
      }),
      how('三个数据来源，一个接一个：`categories`（固定的值），`category`（一个表达式，从 `categories` 里找出地址里的 `params.cat`），`questions`（集合 **faq** 的记录，筛选条件 `category = params.cat`，按 `order` 排）。',
        'Three data sources, one after another: `categories` (a fixed value), `category` (an expression that finds `params.cat` of the address in `categories`), `questions` (records of the collection **faq**, filtered by `category = params.cat`, by `order`).'),
    ], 'Questions', 760),
  ], {
    meta: { title: expr('default(category.title, params.cat)') },
    data: {
      categories: { from: 'static', value: CATEGORIES as unknown as Value },
      category: { from: 'static', value: expr("first(where(categories, 'value', params.cat))") },
      questions: { from: 'collection', collection: 'faq', filter: { category: bind('params.cat') }, sort: ['order'], limit: 50 },
    },
  });
};

/** the pages, collections, flows and records of the examples */
export const exampleParts = () => ({
  pages: [examplesPage(), eventsPage(), eventPage(), faqPage(), faqCategoryPage()],
  collections: [eventCollection, signupCollection, faqCollection],
  flows: [signupFlow, signupCountFlow, closeEventsFlow, siteStatsFlow],
  records: {
    event: EVENTS.map(([title, days, place, summary, seats, open], i) => ({ id: i + 1, title: { ...title }, date: new Date(Date.now() + days * 86400000).toLocaleDateString('sv'), place: { ...place }, summary: { ...summary }, seats, taken: 0, open })),
    faq: QUESTIONS.map(([category, order, question, answer], i) => ({ id: i + 1, category, order, question: { ...question }, answer: { ...answer } })),
  },
});
