// A sample site: the layouts that sites have most (frames), and pages from simple to complex. A new site may start
// from them (the designer's templates), and they are the pages that the CMS is tested with.
//
//   frames  site       header on top (stays while the page scrolls), the page, a footer
//           docs       header, a menu on the left and the page, a footer
//           dashboard  a menu on the left as high as the window, then a header and the page; phones: a tab bar
//           portal     header, a menu on the left, the page, a column on the right, a footer
//           app        the page and a tab bar at the bottom
//   pages   / (landing), /about (and an English copy), /blog (card wall), /blog/:id (article), /docs (article with
//           contents), /dashboard, /news (portal), /app, /contact, /promo (no frame, state and expressions), 404

import * as icons from 'lupine.core/icons';
import type { CmsNode, PageDoc, SiteInfo } from '../shared/model';
import { below, doc, from, go, menuDoc, mi, n, pagesLinked, start, t } from './build';

export const sampleSite: SiteInfo = {
  langs: ['zh', 'en'],
  langNames: { zh: '中文', en: 'English' },
  name: t('示例站点', 'Sample Site'),
  defaultFrame: 'site',
  colors: { brand: { light: '#6d28d9', dark: '#a78bfa' }, brandSoft: { light: '#f3e8ff', dark: '#2e1065' } },
  texts: {
    readMore: t('阅读更多', 'Read more'),
    contact: t('联系我们', 'Contact us'),
  },
  // /rss.xml: the newest posts of the blog (published)
  rss: { title: t('示例站点的博客', 'The blog of Sample Site'), collection: 'post', filter: { status: 'published' }, link: '/blog/{id}', titleField: 'title', textField: 'summary', dateField: 'date' },
};

const MENU: [string, string, string][] = [
  ['/', '首页', 'Home'],
  ['/blog', '博客', 'Blog'],
  ['/docs', '文档', 'Docs'],
  ['/news', '新闻', 'News'],
  ['/dashboard', '后台', 'Dashboard'],
  ['/about', '关于', 'About'],
];
// ---- the menus of the site (Site › Menus): the header shows main, the footer footer

const menuMain = (): PageDoc => {
  start();
  return menuDoc('main', t('主菜单', 'Main menu'), MENU.map(([to, zh, en]) => mi(t(zh, en), { to: 'url', url: to })));
};
const menuFooter = (): PageDoc => {
  start();
  return menuDoc('footer-menu', t('页脚菜单', 'Footer menu'), [
    mi(t('页面', 'Pages'), { to: 'none', items: [mi(t('首页', 'Home'), { to: 'url', url: '/' }), mi(t('关于', 'About'), { to: 'url', url: '/about' })] }),
    mi(t('帮助', 'Help'), { to: 'none', items: [mi(t('联系我们', 'Contact'), { to: 'url', url: '/contact' })] }),
  ]);
};
/** the main menu (Menu block), in a row */
const mainMenu = (style?: object) => n('Menu', { menu: 'main', gap: 20 }, null, { style: { base: { fontSize: 15, ...(style || {}) } } });
const container = { maxWidth: 1200, width: '100%', alignSelf: 'center', paddingHorizontal: 16 };

// ---- global blocks

const header = (): PageDoc => {
  start();
  return doc('header', 'global', n('Box', null, [
    n('Box', null, [
      n('Heading', { text: { $expr: "lang == 'zh' ? '示例站点' : 'Sample Site'" }, level: 4 }, null, { events: go('/'), style: { base: { color: '$brand' } } }),
      n('Box', null, null, { style: { base: { flexGrow: 1 } } }),
      n('Box', null, [mainMenu()], { visible: from('mobileAbove') }),
      n('LangSwitch', { look: 'button' }, null, { style: { base: { fontSize: 14 } } }),
    ], { style: { base: { ...container, height: 56, flexDirection: 'row', alignItems: 'center', gap: 12 } } }),
    // phones: the menu below, sideways
    n('Scroll', { horizontal: true }, [n('Box', null, [n('Menu', { menu: 'main', gap: 18 }, null, { style: { base: { fontSize: 14 } } })], { style: { base: { paddingHorizontal: 16, paddingBottom: 10 } } })], {
      visible: below('mobileAbove'), style: { base: { flex: 0 } },
    }),
  ], { style: { base: { backgroundColor: '$header', borderBottomWidth: 1, borderBottomColor: '$separator' } } }), { meta: { title: t('页头（标志 + 菜单）', 'Header (logo + menu)') } });
};

const footer = (): PageDoc => {
  start();
  return doc('footer', 'global', n('Section', null, [
    n('Columns', { from: 'mobileAbove', gap: 32 }, [
      n('Column', null, [
        n('Heading', { text: t('示例站点', 'Sample Site'), level: 4 }),
        n('Text', { text: t('用 lupine.cms 做的站点：网页、手机应用、桌面应用和小程序是同一套页面。', 'A site made with lupine.cms: the web, phone and desktop apps and mini programs show the same pages.') }, null, { style: { base: { color: '$textSecondary', fontSize: 14 } } }),
      ]),
      // the menu footer-menu: a column for each of its first items (a few links only: the whole menu is in the header)
      n('Column', null, [n('FooterMenu', { menu: 'footer-menu', columnWidth: 140 }, null, { style: { base: { fontSize: 14 } } })]),
      n('Column', null, [
        n('Heading', { text: { $t: 'contact' }, level: 5 }),
        n('Text', { text: 'hello@example.com' }, null, { style: { base: { fontSize: 14, color: '$textSecondary' } } }),
        n('Text', { text: t('上海市 · 东京', 'Shanghai · Tokyo') }, null, { style: { base: { fontSize: 14, color: '$textSecondary' } } }),
      ], { style: { base: { gap: 8 } } }),
    ]),
    n('Divider'),
    n('Text', { text: '© 2026 Sample Site' }, null, { id: 'copyright', style: { base: { fontSize: 13, color: '$textTertiary', textAlign: 'center' } } }),
  ], { style: { base: { backgroundColor: '$bgSecondary', marginTop: 32 } } }), { meta: { title: t('页脚', 'Footer') }, exposed: { note: { node: 'copyright', prop: 'text', label: t('版权行', 'Copyright line') } } });
};

// the menus as global blocks, to put on any page or frame (Global blocks in the designer); each shows a menu of
// Site › Menus, chosen in its block
const navRow = (): PageDoc => {
  start();
  return doc('nav-row', 'global', n('Box', null, [
    n('Menu', { menu: 'main', look: 'underline', collapse: 'mobileAbove', gap: 24 }, null, { style: { base: { fontSize: 15 } } }),
  ], { style: { base: { ...container, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '$separator' } } }), { meta: { title: t('横向菜单', 'Menu in a row') } });
};
const navSide = (): PageDoc => {
  start();
  return doc('nav-side', 'global', n('Box', null, [
    n('SideMenu', { menu: 'main', look: 'line', collapse: 'mobileAbove' }),
  ], { style: { base: { width: '100%' }, mobileAbove: { width: 240 } } }), { meta: { title: t('侧边菜单', 'Side menu') } });
};
const navFooter = (): PageDoc => {
  start();
  return doc('nav-footer', 'global', n('Box', null, [
    n('FooterMenu', { menu: 'footer-menu', columnWidth: 160 }, null, { style: { base: { fontSize: 14 } } }),
  ], { style: { base: { ...container, paddingVertical: 24 } } }), { meta: { title: t('页脚菜单', 'Footer menu') } });
};
const navBreadcrumb = (): PageDoc => {
  start();
  return doc('nav-breadcrumb', 'global', n('Box', null, [
    n('Breadcrumb', { menu: 'main' }, null, { style: { base: { fontSize: 13 } } }),
  ], { style: { base: { ...container, paddingVertical: 10 } } }), { meta: { title: t('面包屑', 'Breadcrumb') } });
};
const navButton = (): PageDoc => {
  start();
  return doc('nav-button', 'global', n('Box', null, [
    n('MenuButton', { text: t('菜单', 'Menu'), icon: icons.menu, menu: 'main' }),
  ], { style: { base: { flexDirection: 'row' } } }), { meta: { title: t('带菜单的按钮', 'Button with a menu') } });
};

// ---- frames

const frameSite = (): PageDoc => {
  start();
  return doc('site', 'frame', n('Page', null, [n('Slot'), n('$ref')], { slots: { top: [n('$ref')] } }));
};

const withRefs = (d: PageDoc): PageDoc => {
  // the $ref nodes of a frame: the header at the top, the footer at the end
  const fix = (node: CmsNode, slot?: string): CmsNode => {
    if (node.type === '$ref' && !node.ref) return { ...node, ref: slot === 'top' ? 'header' : 'footer', ...(slot === 'top' ? {} : { overrides: { note: '© 2026 Sample Site · lupine.cms' } }) };
    if (!node.slots) return node;
    const slots: { [k: string]: CmsNode[] } = {};
    for (const k of Object.keys(node.slots)) slots[k] = node.slots[k].map((c) => fix(c, k === 'top' ? 'top' : slot));
    return { ...node, slots };
  };
  return { ...d, root: fix(d.root) };
};

const frameDocs = (): PageDoc => {
  start();
  const items: [string, string, string][] = [
    ['/docs', '入门', 'Getting started'], ['/docs#install', '安装', 'Install'], ['/docs#pages', '页面', 'Pages'], ['/docs#blocks', '区块', 'Blocks'], ['/docs#languages', '多语言', 'Languages'],
  ];
  return doc('docs', 'frame', n('Page', null, [
    n('Section', null, [
      n('Columns', { from: 'mobileAbove', gap: 32 }, [
        n('Column', { width: 220 }, [
          n('Heading', { text: t('文档', 'Docs'), level: 5 }),
          ...items.map(([to, zh, en]) => n('Link', { text: t(zh, en), to }, null, { style: { base: { fontSize: 15, color: '$textSecondary' } } })),
        ], { style: { base: { gap: 10, paddingVertical: 8 }, mobileAbove: { borderRightWidth: 1, borderRightColor: '$separator', paddingRight: 16 } } }),
        n('Column', null, [n('Slot')]),
      ]),
    ], { style: { base: { paddingVertical: 24 } } }),
    n('$ref'),
  ], { slots: { top: [n('$ref')] } }));
};

const tabBar = (items: [string, string, string, string][]) =>
  n('Row', null, items.map(([to, icon, zh, en]) =>
    n('Box', null, [
      n('Icon', { icon: ICONS[icon], size: 22, color: '$textSecondary' }),
      n('Text', { text: t(zh, en) }, null, { style: { base: { fontSize: 11, color: '$textSecondary' } } }),
    ], { events: go(to), style: { base: { flexGrow: 1, alignItems: 'center', gap: 2, paddingVertical: 6 } } }),
  ), { style: { base: { flexWrap: 'nowrap', gap: 0, backgroundColor: '$tabBar', borderTopWidth: 1, borderTopColor: '$separator' } } });

// the icons of the samples (lupine.core/icons: the path data that every platform draws)
const ICONS: { [name: string]: { [name: string]: string } } = {
  home: icons.home, grid: icons.grid, user: icons.user, chart: icons.chartColumn, settings: icons.settings, list: icons.list, star: icons.star, bolt: icons.zap, globe: icons.globe,
};

const frameDashboard = (): PageDoc => {
  start();
  const side: [string, string, string, string][] = [
    ['/dashboard', 'chart', '概览', 'Overview'], ['/dashboard?tab=orders', 'list', '订单', 'Orders'], ['/dashboard?tab=customers', 'user', '客户', 'Customers'], ['/dashboard?tab=settings', 'settings', '设置', 'Settings'],
  ];
  return doc('dashboard', 'frame', n('Page', { scroll: false }, [
    n('Box', null, [
      n('Box', null, [
        n('Heading', { text: t('管理后台', 'Admin'), level: 4 }, null, { style: { base: { color: '$brand', marginBottom: 16 } } }),
        ...side.map(([to, icon, zh, en]) =>
          n('Row', null, [n('Icon', { icon: ICONS[icon], size: 20, color: '$sidebarText' }), n('Text', { text: t(zh, en) }, null, { style: { base: { color: '$sidebarText', fontSize: 15 } } })], {
            events: go(to), style: { base: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8, flexWrap: 'nowrap' } },
          }),
        ),
        n('Box', null, null, { style: { base: { flexGrow: 1 } } }),
        n('Link', { text: t('← 回到网站', '← Back to the site'), to: '/' }, null, { style: { base: { fontSize: 14 } } }),
      ], { visible: from('mobileAbove'), style: { base: { width: 220, backgroundColor: '$sidebar', padding: 16, gap: 4, borderRightWidth: 1, borderRightColor: '$separator' } } }),
      n('Box', null, [
        n('Box', null, [
          n('Heading', { text: t('后台', 'Dashboard'), level: 4 }),
          n('Box', null, null, { style: { base: { flexGrow: 1 } } }),
          n('Text', { text: t('管理员', 'Admin user') }, null, { style: { base: { color: '$textSecondary', fontSize: 14 } } }),
        ], { style: { base: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, backgroundColor: '$header', borderBottomWidth: 1, borderBottomColor: '$separator' } } }),
        n('Scroll', null, [n('Slot')], { style: { base: { flex: 1 } } }),
      ], { style: { base: { flex: 1 } } }),
    ], { style: { base: { flex: 1, flexDirection: 'row' } } }),
  ], {
    style: { base: { backgroundColor: '$bgSecondary' } },
    slots: { bottom: [{ ...tabBar(side.map(([to, icon, zh, en]) => [to, icon, zh, en])), visible: below('mobileAbove') }] },
  }));
};

const framePortal = (): PageDoc => {
  start();
  const cats: [string, string][] = [['要闻', 'Top stories'], ['科技', 'Tech'], ['财经', 'Business'], ['体育', 'Sports'], ['文化', 'Culture'], ['旅行', 'Travel']];
  return doc('portal', 'frame', n('Page', null, [
    n('Section', null, [
      n('Columns', { from: 'tabletAbove', gap: 24 }, [
        n('Column', { width: 180 }, [
          n('Heading', { text: t('分类', 'Sections'), level: 5 }),
          ...cats.map(([zh, en]) => n('Text', { text: t(zh, en) }, null, { style: { base: { fontSize: 15, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '$separator' } } })),
        ], { style: { base: { gap: 4 } } }),
        n('Column', null, [n('Slot')]),
        n('Column', { width: 260 }, [
          n('Heading', { text: t('热门', 'Most read'), level: 5 }),
          ...[1, 2, 3, 4, 5].map((i) =>
            n('Row', null, [
              n('Text', { text: String(i) }, null, { style: { base: { fontSize: 22, fontWeight: '700', color: '$brand', width: 24 } } }),
              n('Text', { text: t(`第 ${i} 篇热门文章的标题`, `The title of the story read most, number ${i}`), lines: 2 }, null, { style: { base: { fontSize: 14, flexShrink: 1 } } }),
            ], { style: { base: { flexWrap: 'nowrap', alignItems: 'flex-start' } } }),
          ),
        ], { style: { base: { gap: 12, padding: 16, backgroundColor: '$bgSecondary', borderRadius: 12 } } }),
      ]),
    ], { style: { base: { paddingVertical: 24 } } }),
    n('$ref'),
  ], { slots: { top: [n('$ref')] } }));
};

const frameApp = (): PageDoc => {
  start();
  return doc('app', 'frame', n('Page', null, [n('Slot')], {
    style: { base: { backgroundColor: '$bgSecondary' } },
    slots: { bottom: [tabBar([['/app', 'home', '首页', 'Home'], ['/blog', 'grid', '发现', 'Explore'], ['/news', 'star', '收藏', 'Saved'], ['/about', 'user', '我的', 'Me']])] },
  }));
};

// ---- pages

const card = (i: number) =>
  n('Box', null, [
    n('Box', null, null, { style: { base: { aspectRatio: 1.7778, backgroundImage: `linear-gradient(${30 * i}deg, #6d28d9 0%, #db2777 100%)` } } }),
    n('Box', null, [
      n('Text', { text: t(`教程 · ${i} 分钟`, `Guide · ${i} min`) }, null, { style: { base: { fontSize: 12, color: '$brand', fontWeight: '600' } } }),
      n('Heading', { text: t(`第 ${i} 篇：把页面做得又快又好看`, `Post ${i}: pages that are fast and look good`), level: 4 }),
      n('Text', { text: t('一段简短的摘要，说明这篇文章讲了什么，最多显示三行，多出来的部分会被省略。', 'A short summary of what the post is about, at most three lines; the rest is cut off with an ellipsis when it is longer than that.'), lines: 3 }, null, { style: { base: { fontSize: 14, color: '$textSecondary', lineHeight: 21 } } }),
      n('Link', { text: { $t: 'readMore' }, to: `/blog/${i}` }, null, { style: { base: { fontSize: 14 } } }),
    ], { style: { base: { padding: 16, gap: 8 } } }),
  ], { style: { base: { backgroundColor: '$bgElevated', borderRadius: 12, borderWidth: 1, borderColor: '$separator', overflow: 'hidden' } } });

const pageHome = (): PageDoc => {
  start();
  const feature = (icon: string, zh: string, en: string, dzh: string, den: string) =>
    n('Box', null, [
      n('Box', null, [n('Icon', { icon: ICONS[icon], size: 24, color: '$brand' })], { style: { base: { width: 44, height: 44, borderRadius: 12, backgroundColor: '$brandSoft', alignItems: 'center', justifyContent: 'center' } } }),
      n('Heading', { text: t(zh, en), level: 3 }),
      n('Text', { text: t(dzh, den) }, null, { style: { base: { color: '$textSecondary', fontSize: 15 } } }),
    ], { style: { base: { padding: 20, gap: 10, borderRadius: 16, backgroundColor: '$bgElevated', borderWidth: 1, borderColor: '$separator' } } });
  return doc('home', 'page', n('Page', null, [
    n('Section', null, [
      n('Text', { text: t('新 · 一套页面，所有平台', 'New · one set of pages, every platform') }, null, { style: { base: { color: '#fde68a', fontWeight: '600', fontSize: 14 } } }),
      n('Heading', { text: t('做一次页面，网页和应用里都有', 'Make a page once: it is on the web and in the apps'), level: 1 }, null, {
        style: { base: { color: '#ffffff', fontSize: 32, lineHeight: 40 }, tabletAbove: { fontSize: 48, lineHeight: 58 } },
      }),
      n('Text', { text: t('在设计器里拖放区块，发布以后，网站（搜索引擎能看到）、手机和桌面应用、小程序立刻显示新的页面。', 'Drag blocks in the designer and publish: the site (which search engines see), the phone and desktop apps and the mini programs show the new page at once.') }, null, {
        style: { base: { color: '#ede9fe', fontSize: 17, lineHeight: 26, maxWidth: 640 } },
      }),
      n('Row', null, [
        n('Button', { text: t('开始', 'Get started'), kind: 'secondary', size: 'large' }, null, { events: go('/docs') }),
        n('Button', { text: t('看看例子', 'See examples'), kind: 'outline', size: 'large' }, null, { events: go('/blog'), style: { base: { borderColor: '#ffffff', color: '#ffffff' } } }),
      ], { style: { base: { marginTop: 8 } } }),
    ], { style: { base: { backgroundImage: 'linear-gradient(135deg, #4c1d95 0%, #7c3aed 55%, #db2777 100%)', paddingVertical: 64 }, tabletAbove: { paddingVertical: 120 } } }),
    n('Section', null, [
      n('Heading', { text: t('为什么用它', 'Why it'), level: 2 }, null, { style: { base: { textAlign: 'center' } } }),
      n('Grid', { cols: 1, colsMobileAbove: 2, colsTabletAbove: 3, gap: 20 }, [
        feature('bolt', '快', 'Fast', '服务器先渲染页面，打开就有内容。', 'The server renders the page first: it has content as soon as it opens.'),
        feature('globe', '多语言', 'Languages', '每个文字都可以有各种语言，也可以每种语言一个页面。', 'Each text in every language, or a page for each language.'),
        feature('grid', '响应式', 'Responsive', '每个样式都可以按屏幕宽度设定。', 'Every style can change with the width of the screen.'),
        feature('star', '原生应用', 'Native apps', 'iOS、Android、macOS、Windows、鸿蒙和小程序用同样的页面。', 'iOS, Android, macOS, Windows, HarmonyOS and mini programs show the same pages.'),
        feature('settings', '代码区块', 'Code blocks', '应用的代码可以加入自己的区块，和设计的区块一起用。', 'An app adds blocks of its own code, used with those of the designer.'),
        feature('user', '权限', 'Access', '页面可以只给登录的用户或某些角色看。', 'A page may be only for signed-in users, or for some roles.'),
      ]),
    ]),
    n('Section', null, [
      n('Heading', { text: t('准备好了吗？', 'Ready?'), level: 2 }, null, { style: { base: { textAlign: 'center' } } }),
      n('Button', { text: { $t: 'contact' }, kind: 'primary', size: 'large' }, null, { events: go('/contact'), style: { base: { alignSelf: 'center' } } }),
    ], { style: { base: { backgroundColor: '$brandSoft', alignItems: 'center' } } }),
  ]), { path: '/', meta: { title: t('首页', 'Home'), description: t('lupine.cms 示例站点的首页', 'The home page of the sample site of lupine.cms') } });
};

const pageAbout = (): PageDoc => {
  start();
  return doc('about', 'page', n('Page', null, [
    n('Section', { maxWidth: 760 }, [
      n('Heading', { text: '关于我们', level: 1 }),
      n('Markdown', { text: '我们是一个小团队，做**一次编写、到处运行**的工具。\n\n## 我们做什么\n\n- 网站和应用用同一套页面\n- 页面在设计器里做，不用写代码\n- 需要的时候，代码可以加入自己的区块\n\n## 联系\n\n写信到 [hello@example.com](mailto:hello@example.com)，或者看看[文档](/docs)。' }),
    ]),
  ]), { path: '/about', meta: { title: '关于' } });
};

/** the English about page: a copy of its own (another text, not only a translation) */
const pageAboutEn = (): PageDoc => {
  start();
  return doc('en:about', 'page', n('Page', null, [
    n('Section', { maxWidth: 760 }, [
      n('Heading', { text: 'About us', level: 1 }),
      n('Markdown', { text: 'We are a small team that makes tools to **write once and run everywhere**.\n\nThis page is a copy of its own for English (`en:about`): its content is not a translation field by field, it may be different.\n\n## Contact\n\nWrite to [hello@example.com](mailto:hello@example.com), or read the [docs](/docs).' }),
      n('Box', null, [n('Text', { text: 'Offices: Shanghai, Tokyo, Berlin' }, null, { style: { base: { fontWeight: '600' } } })], { style: { base: { padding: 16, backgroundColor: '$infoBg', borderRadius: 8 } } }),
    ]),
  ]), { path: '/about', meta: { title: 'About' } });
};

const pageBlog = (): PageDoc => {
  start();
  return doc('blog', 'page', n('Page', null, [
    n('Section', null, [
      n('Heading', { text: t('博客', 'Blog'), level: 1 }),
      n('Text', { text: t('卡片墙：手机一列，平板两列，笔记本三列，大屏四列。', 'A wall of cards: one column on phones, two on tablets, three on laptops, four on large screens.') }, null, { style: { base: { color: '$textSecondary' } } }),
      n('Grid', { cols: 1, colsMobileAbove: 2, colsTabletAbove: 3, colsDesktopAbove: 4, gap: 20 }, [1, 2, 3, 4, 5, 6, 7, 8].map(card)),
    ]),
  ]), { path: '/blog', meta: { title: t('博客', 'Blog') } });
};

const pagePost = (): PageDoc => {
  start();
  return doc('post', 'page', n('Page', null, [
    n('Section', { maxWidth: 760 }, [
      n('Link', { text: t('← 博客', '← Blog'), to: '/blog' }, null, { style: { base: { fontSize: 14 } } }),
      n('Heading', { text: t('第 {{params.id}} 篇：把页面做得又快又好看', 'Post {{params.id}}: pages that are fast and look good'), level: 1 }),
      n('Text', { text: t('2026 年 12 月 · {{params.id}} 分钟', 'December 2026 · {{params.id}} min read') }, null, { style: { base: { color: '$textSecondary', fontSize: 14 } } }),
      n('Box', null, null, { style: { base: { aspectRatio: 2, borderRadius: 12, backgroundImage: 'linear-gradient(135deg, #6d28d9 0%, #db2777 100%)' } } }),
      n('Markdown', { text: t('这是第 {{params.id}} 篇文章。地址里的数字（`/blog/:id`）是这一页的参数 `params.id`，文字里可以用 `{{params.id}}` 显示。\n\n## 小标题\n\n正文……', 'This is post {{params.id}}. The number in the address (`/blog/:id`) is the param `params.id` of the page, and a text shows it with `{{params.id}}`.\n\n## A subtitle\n\nThe text …') }),
    ]),
  ]), { path: '/blog/:id', meta: { title: t('第 {{params.id}} 篇', 'Post {{params.id}}') } });
};

const pageDocs = (): PageDoc => {
  start();
  const toc: [string, string][] = [['安装', 'Install'], ['页面', 'Pages'], ['区块', 'Blocks'], ['多语言', 'Languages']];
  const body = t(
    '## 安装\n\n```\nnpm install lupine.cms\n```\n\n把 `CmsApi` 加到应用的 API，把 `CmsApp` 作为应用。\n\n## 页面\n\n页面是一棵节点树：每个节点是一个区块。框架是页面外面的部分（页头、菜单、页脚），页面放在框架的“页面内容”里。\n\n## 区块\n\n区块是代码：布局（区段、容器、分栏、网格）、文字、图片、按钮……应用可以用 `defineBlock` 加入自己的。\n\n## 多语言\n\n每个文字可以有各种语言；默认语言的地址没有前缀，其它语言是 `/en/...`。也可以给一种语言单独做一个页面（`en:about`）。',
    '## Install\n\n```\nnpm install lupine.cms\n```\n\nAdd `CmsApi` to the API of the app, and make `CmsApp` the app.\n\n## Pages\n\nA page is a tree of nodes, each a block. A frame is what is around pages (header, menus, footer); the page goes into the frame\'s "page content".\n\n## Blocks\n\nBlocks are code: layout (sections, boxes, columns, grids), texts, pictures, buttons … An app adds its own with `defineBlock`.\n\n## Languages\n\nEach text in every language; the default language has no prefix in the address, the others `/en/...`. A language may also have a page of its own (`en:about`).',
  );
  return doc('docs-start', 'page', n('Page', null, [
    n('Columns', { from: 'tabletAbove', gap: 32 }, [
      n('Column', null, [
        n('Heading', { text: t('入门', 'Getting started'), level: 1 }),
        n('Text', { text: t('一页长文，右边是目录（笔记本以上才显示）。左边的菜单在框架里。', 'A long article, the contents on the right (on laptops and wider). The menu on the left is in the frame.') }, null, { style: { base: { color: '$textSecondary' } } }),
        n('Markdown', { text: body }),
      ], { style: { base: { gap: 12 } } }),
      n('Column', { width: 200 }, [
        n('Text', { text: t('本页内容', 'On this page') }, null, { style: { base: { fontSize: 13, fontWeight: '600', color: '$textSecondary' } } }),
        ...toc.map(([zh, en]) => n('Link', { text: t(zh, en), to: `/docs#${en.toLowerCase()}` }, null, { style: { base: { fontSize: 14 } } })),
      ], { visible: from('tabletAbove'), style: { base: { gap: 8, paddingLeft: 16, borderLeftWidth: 1, borderLeftColor: '$separator' } } }),
    ]),
  ]), { path: '/docs', frame: 'docs', meta: { title: t('文档', 'Docs') } });
};

const pageDashboard = (): PageDoc => {
  start();
  const stat = (zh: string, en: string, value: string, delta: string, up: boolean) =>
    n('Box', null, [
      n('Text', { text: t(zh, en) }, null, { style: { base: { fontSize: 13, color: '$textSecondary' } } }),
      n('Text', { text: value }, null, { style: { base: { fontSize: 28, fontWeight: '700' } } }),
      n('Text', { text: delta }, null, { style: { base: { fontSize: 13, color: up ? '$success' : '$error' } } }),
    ], { style: { base: { padding: 16, gap: 4, backgroundColor: '$bgElevated', borderRadius: 12, borderWidth: 1, borderColor: '$separator' } } });
  const row = (a: string, b: string, c: string) =>
    n('Row', null, [
      n('Text', { text: a }, null, { style: { base: { flexGrow: 1, fontSize: 14 } } }),
      n('Text', { text: b }, null, { style: { base: { width: 90, fontSize: 14, color: '$textSecondary' } } }),
      n('Text', { text: c }, null, { style: { base: { width: 70, fontSize: 14, textAlign: 'right', fontWeight: '600' } } }),
    ], { style: { base: { flexWrap: 'nowrap', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '$separator' } } });
  return doc('dashboard-home', 'page', n('Page', null, [
    n('Box', null, [
      n('Heading', { text: { $expr: "params.tab == 'orders' ? (lang == 'zh' ? '订单' : 'Orders') : (lang == 'zh' ? '概览' : 'Overview')" }, level: 2 }),
      n('Grid', { cols: 2, colsTabletAbove: 4, gap: 12 }, [
        stat('今日订单', 'Orders today', '128', '+12%', true),
        stat('营业额', 'Revenue', '¥ 9,420', '+4.1%', true),
        stat('新客户', 'New customers', '37', '-3%', false),
        stat('退款', 'Refunds', '2', '-50%', true),
      ]),
      n('Columns', { from: 'tabletAbove', gap: 16 }, [
        n('Column', { share: 2 }, [
          n('Heading', { text: t('最近七天', 'The last seven days'), level: 5 }),
          n('Row', null, [40, 65, 50, 80, 72, 95, 60].map((h, i) => n('Box', null, null, { name: `bar ${i + 1}`, style: { base: { flexGrow: 1, height: h * 1.6, backgroundColor: '$brand', borderTopLeftRadius: 4, borderTopRightRadius: 4 } } })), {
            style: { base: { alignItems: 'flex-end', flexWrap: 'nowrap', gap: 8, height: 170 } },
          }),
        ], { style: { base: { padding: 16, gap: 12, backgroundColor: '$bgElevated', borderRadius: 12, borderWidth: 1, borderColor: '$separator' } } }),
        n('Column', null, [
          n('Heading', { text: t('最近订单', 'Recent orders'), level: 5 }),
          row('#1042 Ann', '10:24', '¥ 86'), row('#1041 李明', '10:02', '¥ 142'), row('#1040 Tom', '09:47', '¥ 38'), row('#1039 王芳', '09:30', '¥ 215'),
        ], { style: { base: { padding: 16, gap: 4, backgroundColor: '$bgElevated', borderRadius: 12, borderWidth: 1, borderColor: '$separator' } } }),
      ]),
    ], { style: { base: { padding: 16, gap: 16 }, tabletAbove: { padding: 24 } } }),
  ]), { path: '/dashboard', frame: 'dashboard', meta: { title: t('后台', 'Dashboard') } });
};

const pageNews = (): PageDoc => {
  start();
  const item = (i: number) =>
    n('Row', null, [
      n('Box', null, null, { style: { base: { width: 120, height: 80, borderRadius: 8, backgroundImage: `linear-gradient(${40 * i}deg, #0ea5e9 0%, #6d28d9 100%)` } } }),
      n('Box', null, [
        n('Heading', { text: t(`新闻标题 ${i}：一个比较长的标题，看看换行的样子`, `Headline ${i}: a longer title, to see how it wraps`), level: 5 }),
        n('Text', { text: t('一段摘要，两行以内。', 'A summary, two lines at most, about what happened and why it matters to the readers.'), lines: 2 }, null, { style: { base: { fontSize: 14, color: '$textSecondary' } } }),
      ], { style: { base: { flexShrink: 1, flexGrow: 1, gap: 4 } } }),
    ], { events: go(`/blog/${i}`), style: { base: { flexWrap: 'nowrap', alignItems: 'flex-start', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '$separator' } } });
  return doc('news', 'page', n('Page', null, [
    n('Box', null, [
      n('Box', null, [
        n('Text', { text: t('头条', 'Top story') }, null, { style: { base: { color: '#ffffff', fontSize: 13, fontWeight: '600' } } }),
        n('Heading', { text: t('门户网站的布局：左边分类，中间内容，右边热门', 'A portal layout: sections on the left, the stories, the most read on the right'), level: 2 }, null, { style: { base: { color: '#ffffff' } } }),
      ], { style: { base: { padding: 20, gap: 6, borderRadius: 12, minHeight: 200, justifyContent: 'flex-end', backgroundImage: 'linear-gradient(160deg, #0f172a 0%, #1e3a8a 100%)' } } }),
      ...[1, 2, 3, 4, 5, 6].map(item),
    ], { style: { base: { gap: 4 } } }),
  ]), { path: '/news', frame: 'portal', meta: { title: t('新闻', 'News') } });
};

const pageApp = (): PageDoc => {
  start();
  return doc('app-home', 'page', n('Page', null, [
    n('Box', null, [
      n('Heading', { text: t('早上好', 'Good morning'), level: 2 }),
      n('Text', { text: t('这个页面的框架下面有一个标签栏（总是显示），像手机应用。', 'The frame of this page has a tab bar at the bottom (always), as a phone app has.') }, null, { style: { base: { color: '$textSecondary' } } }),
      n('Scroll', { horizontal: true }, [
        n('Row', null, [1, 2, 3, 4, 5].map((i) => n('Box', null, [n('Text', { text: t(`推荐 ${i}`, `Pick ${i}`) }, null, { style: { base: { color: '#ffffff', fontWeight: '600' } } })], {
          style: { base: { width: 160, height: 100, borderRadius: 12, padding: 12, justifyContent: 'flex-end', backgroundImage: `linear-gradient(${50 * i}deg, #f59e0b 0%, #db2777 100%)` } },
        })), { style: { base: { flexWrap: 'nowrap', gap: 12 } } }),
      ], { style: { base: { flex: 0 } } }),
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) =>
        n('Row', null, [
          n('Box', null, null, { style: { base: { width: 44, height: 44, borderRadius: 22, backgroundColor: '$brandSoft' } } }),
          n('Box', null, [n('Text', { text: t(`第 ${i} 项`, `Item ${i}`) }, null, { style: { base: { fontWeight: '600' } } }), n('Text', { text: t('一行说明', 'A line about it') }, null, { style: { base: { fontSize: 13, color: '$textSecondary' } } })], { style: { base: { flexGrow: 1 } } }),
          n('Icon', { icon: ICONS.list, size: 18, color: '$textTertiary' }),
        ], { style: { base: { flexWrap: 'nowrap', padding: 12, backgroundColor: '$bgElevated', borderRadius: 12 } } }),
      ),
    ], { style: { base: { padding: 16, gap: 12 } } }),
  ]), { path: '/app', frame: 'app', meta: { title: 'App' } });
};

const pageContact = (): PageDoc => {
  start();
  return doc('contact', 'page', n('Page', null, [
    n('Section', null, [
      n('Heading', { text: { $t: 'contact' }, level: 1 }),
      n('Columns', { from: 'mobileAbove', gap: 32 }, [
        n('Column', null, [
          n('Text', { text: t('有问题、想法或者合作，都欢迎来信。我们一般一天之内回复。', 'Questions, ideas, working together: write to us. We usually answer within a day.') }),
          n('Text', { text: 'hello@example.com' }, null, { style: { base: { fontWeight: '600', fontSize: 18 } } }),
        ]),
        n('Column', null, [
          n('Button', { text: t('写邮件', 'Write an email'), kind: 'primary', block: true }, null, { events: { press: [{ action: 'open', url: 'mailto:hello@example.com' }] } }),
          n('Button', { text: t('打电话', 'Call'), kind: 'outline', block: true }, null, { events: { press: [{ action: 'open', url: 'tel:+81300000000' }] } }),
          n('Button', { text: t('显示一个提示', 'Show a note'), kind: 'ghost', block: true }, null, { events: { press: [{ action: 'toast', text: t('谢谢！', 'Thank you!'), kind: 'success' }] } }),
        ], { style: { base: { gap: 12 } } }),
      ]),
    ]),
  ]), { path: '/contact', meta: { title: { $t: 'contact' } } });
};

/** no frame; the state of the page (action set) and expressions */
const pagePromo = (): PageDoc => {
  start();
  const qty = '(state.qty ?? 1)';
  return doc('promo', 'page', n('Page', null, [
    n('Section', { maxWidth: 560 }, [
      n('Heading', { text: t('限时优惠', 'Limited offer'), level: 1 }),
      n('Text', { text: t('这个页面没有框架。数量和总价是页面的状态（set 动作）和表达式算出来的，没有脚本。', 'This page has no frame. The quantity and the total are the state of the page (action set) and expressions: no scripts.') }, null, { style: { base: { color: '$textSecondary' } } }),
      n('Row', null, [
        n('Button', { text: '−', kind: 'outline' }, null, { events: { press: [{ action: 'set', name: 'qty', value: { $expr: `max(1, ${qty} - 1)` } }] } }),
        n('Text', { text: { $expr: qty } }, null, { style: { base: { fontSize: 28, fontWeight: '700', width: 48, textAlign: 'center' } } }),
        n('Button', { text: '+', kind: 'outline' }, null, { events: { press: [{ action: 'set', name: 'qty', value: { $expr: `min(9, ${qty} + 1)` } }] } }),
      ], { style: { base: { flexWrap: 'nowrap' } } }),
      n('Text', { text: t('{{ (state.qty ?? 1) }} × ¥ 39 = ¥ {{ (state.qty ?? 1) * 39 }}', '{{ (state.qty ?? 1) }} × $ 6 = $ {{ (state.qty ?? 1) * 6 }}') }, null, { style: { base: { fontSize: 20 } } }),
      n('Text', { text: t('买三件以上包邮！', 'Free shipping from three!') }, null, { when: { $expr: `${qty} >= 3` }, style: { base: { color: '$success', fontWeight: '600' } } }),
      n('Button', { text: t('回到首页', 'Back home'), kind: 'primary' }, null, { events: go('/') }),
    ]),
  ], {
    style: { base: { backgroundColor: '$bgSecondary' } },
    slots: { top: [n('Box', null, [n('Text', { text: t('今天下单立减 10%', '10% off today') }, null, { style: { base: { color: '#ffffff', fontWeight: '600', textAlign: 'center' } } })], { style: { base: { backgroundColor: '$brand', paddingVertical: 10 } } })] },
  }), { path: '/promo', frame: 'none', meta: { title: t('限时优惠', 'Limited offer') } });
};

const page404 = (): PageDoc => {
  start();
  return doc('404', 'page', n('Page', null, [
    n('Section', null, [
      n('Heading', { text: '404', level: 1 }, null, { style: { base: { fontSize: 64, color: '$textTertiary', textAlign: 'center' } } }),
      n('Text', { text: t('这个页面不存在。', 'There is no such page.') }, null, { style: { base: { textAlign: 'center' } } }),
      n('Button', { text: t('回到首页', 'Back home'), kind: 'primary' }, null, { events: go('/'), style: { base: { alignSelf: 'center' } } }),
    ], { style: { base: { paddingVertical: 80 } } }),
  ]), { meta: { title: t('没有这个页面', 'Not found') } });
};

/** every document of the sample site */
/** the documents of the samples; their menus go to addresses (sampleDocs: to the pages of those addresses) */
export const rawSampleDocs = (): PageDoc[] => [
  menuMain(), menuFooter(),
  header(), footer(), navRow(), navSide(), navFooter(), navBreadcrumb(), navButton(),
  withRefs(frameSite()), withRefs(frameDocs()), frameDashboard(), withRefs(framePortal()), frameApp(),
  pageHome(), pageAbout(), pageAboutEn(), pageBlog(), pagePost(), pageDocs(), pageDashboard(), pageNews(), pageApp(), pageContact(), pagePromo(), page404(),
];
export const sampleDocs = (): PageDoc[] => pagesLinked(rawSampleDocs());
